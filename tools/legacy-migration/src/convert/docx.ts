/**
 * DOCX（OOXML）转换：正文段落 + `w:txbxContent` 文本框 + `m:oMath` 公式 + 脚注。
 *
 * 元数据 `docProps/core.xml` 中的真实姓名（`dc:creator` / `cp:lastModifiedBy`）
 * 一律不进入 HTML 或 bundle，仅记一条 `real_name` 审计发现。
 */
import { unzipSync } from "fflate";
import mammoth from "mammoth";
import { ConversionError } from "../errors.js";
import {
  applyParagraphLanguages,
  escapeHtml,
  htmlToPlainText,
  realNameFinding,
  redactPii,
  sanitizeHtml,
  type PiiFinding,
} from "../pii.js";
import { countWords, normalizeWhitespace, truncateChars } from "../text.js";
import type { LayoutPreset, PiiReport } from "../types.js";
import {
  childNamed,
  findAll,
  nodeAttr,
  nodeChildren,
  nodeName,
  nodeText,
  parseOrderedXml,
  type XmlNode,
} from "../xml.js";

export interface ConvertedDocument {
  readonly html: string;
  readonly title: string;
  readonly wordCount: number;
  readonly layoutPreset: LayoutPreset;
  readonly piiFindings: readonly PiiFinding[];
  readonly text: string;
  readonly report: PiiReport;
}

interface RawParagraph {
  readonly text: string;
  readonly heading: boolean;
  readonly textbox: boolean;
  readonly math: boolean;
}

function decodeEntry(bytes: Uint8Array | undefined): string | null {
  if (!bytes) return null;
  return new TextDecoder("utf-8").decode(bytes);
}

function unzipDocx(buffer: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(buffer);
  } catch (error) {
    throw new ConversionError(
      "unsupported_type",
      `不是有效的 DOCX/ZIP: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

const HEADING_STYLE = /^(?:Heading|标题)\s*[1-6]?$/iu;

function isHeadingParagraph(paragraph: XmlNode): boolean {
  const pPr = childNamed(paragraph, "w:pPr");
  if (!pPr) return false;
  const style = childNamed(pPr, "w:pStyle");
  if (style) {
    const value = nodeAttr(style, "w:val") ?? "";
    if (HEADING_STYLE.test(value)) return true;
  }
  const outline = childNamed(pPr, "w:outlineLvl");
  if (outline) {
    const level = Number.parseInt(nodeAttr(outline, "w:val") ?? "", 10);
    if (Number.isFinite(level) && level >= 0 && level <= 1) return true;
  }
  return false;
}

interface ParagraphScan {
  text: string;
  math: boolean;
}

function scanParagraphRuns(node: XmlNode, state: ParagraphScan, skipTextboxes: boolean): void {
  const name = nodeName(node);
  if (name === null) {
    const text = node["#text"];
    if (typeof text === "string") state.text += text;
    return;
  }
  if (skipTextboxes && name === "w:txbxContent") return;
  if (name === "w:delText" || name === "w:instrText") return;
  if (name === "w:t" || name === "m:t") {
    const text = nodeText(node);
    state.text += text;
    if (name === "m:t" && text.trim().length > 0) state.math = true;
    return;
  }
  if (name === "w:tab") {
    state.text += " ";
    return;
  }
  if (name === "w:br" || name === "w:cr") {
    state.text += "\n";
    return;
  }
  if (name === "w:noBreakHyphen") {
    state.text += "-";
    return;
  }
  for (const child of nodeChildren(node)) {
    scanParagraphRuns(child, state, skipTextboxes);
  }
}

function parseParagraph(paragraph: XmlNode, textbox: boolean): RawParagraph {
  const state: ParagraphScan = { text: "", math: false };
  scanParagraphRuns(paragraph, state, true);
  return {
    text: normalizeWhitespace(state.text),
    heading: isHeadingParagraph(paragraph),
    textbox,
    math: state.math,
  };
}

function collectParagraphs(nodes: readonly XmlNode[]): {
  body: RawParagraph[];
  textboxes: RawParagraph[];
} {
  const textboxNodes = new Set<XmlNode>();
  for (const holder of findAll(nodes, "w:txbxContent")) {
    for (const paragraph of findAll(nodeChildren(holder), "w:p")) {
      textboxNodes.add(paragraph);
    }
  }

  const body: RawParagraph[] = [];
  const textboxes: RawParagraph[] = [];
  for (const paragraph of findAll(nodes, "w:p")) {
    const isTextbox = textboxNodes.has(paragraph);
    const parsed = parseParagraph(paragraph, isTextbox);
    if (parsed.text.length === 0) continue;
    if (isTextbox) textboxes.push(parsed);
    else body.push(parsed);
  }
  return { body, textboxes };
}

function collectFootnotes(zip: Record<string, Uint8Array>): string[] {
  const xml = decodeEntry(zip["word/footnotes.xml"]);
  if (xml === null) return [];
  const parsed = parseOrderedXml(xml);
  const notes: string[] = [];
  for (const footnote of findAll(parsed.nodes, "w:footnote")) {
    const id = nodeAttr(footnote, "w:id");
    if (id === "-1" || id === "0" || id === null) continue;
    const text = normalizeWhitespace(
      findAll(nodeChildren(footnote), "w:p")
        .map((paragraph) => {
          const state: ParagraphScan = { text: "", math: false };
          scanParagraphRuns(paragraph, state, true);
          return state.text;
        })
        .join(" "),
    );
    if (text.length > 0) notes.push(text);
  }
  return notes;
}

function coreMetadataFindings(zip: Record<string, Uint8Array>, sourceId: string): PiiFinding[] {
  const xml = decodeEntry(zip["docProps/core.xml"]);
  if (xml === null) return [];
  const parsed = parseOrderedXml(xml);
  const findings: PiiFinding[] = [];
  for (const tag of ["dc:creator", "cp:lastModifiedBy"]) {
    for (const node of findAll(parsed.nodes, tag)) {
      if (nodeText(node).trim().length > 0) findings.push(realNameFinding(sourceId));
    }
  }
  return findings;
}

function renderParagraph(paragraph: RawParagraph, className?: string): string {
  const lang = applyParagraphLanguages(`<p>${escapeHtml(paragraph.text)}</p>`);
  if (className === undefined) return lang;
  return lang.replace(/^<p/iu, `<p class="${className}"`);
}

async function mammothHtml(buffer: Uint8Array): Promise<string> {
  try {
    const result = await mammoth.convertToHtml({ buffer: Buffer.from(buffer) });
    return result.value;
  } catch {
    return "";
  }
}

export interface DocxOptions {
  readonly sourceId: string;
  readonly fallbackTitle: string;
}

export async function convertDocx(
  buffer: Uint8Array,
  options: DocxOptions,
): Promise<ConvertedDocument> {
  const zip = unzipDocx(buffer);
  const documentXml = decodeEntry(zip["word/document.xml"]);
  if (documentXml === null) {
    throw new ConversionError("unsupported_type", "DOCX 缺少 word/document.xml");
  }

  const parsed = parseOrderedXml(documentXml);
  const { body, textboxes } = collectParagraphs(parsed.nodes);
  const footnotes = collectFootnotes(zip);
  const metadataFindings = coreMetadataFindings(zip, options.sourceId);

  const rawText = normalizeWhitespace(
    [
      ...body.map((p) => p.text),
      ...textboxes.map((p) => p.text),
      ...footnotes.map((note) => `[注] ${note}`),
    ].join("\n\n"),
  );
  if (countWords(rawText) === 0 && htmlToPlainText(await mammothHtml(buffer)).trim().length === 0) {
    throw new ConversionError("empty_document", "DOCX 无有效正文");
  }

  const textRedaction = redactPii(rawText, options.sourceId);
  const baseHtmlRaw = sanitizeHtml(applyParagraphLanguages(await mammothHtml(buffer)));
  const baseRedaction = redactPii(baseHtmlRaw, options.sourceId);
  const baseHtml = baseRedaction.text;

  const existingText = normalizeWhitespace(htmlToPlainText(baseHtml));
  const extras: string[] = [];
  for (const paragraph of [...textboxes, ...body.filter((p) => p.math)]) {
    if (paragraph.text.length === 0) continue;
    if (existingText.includes(paragraph.text)) continue;
    extras.push(renderParagraph(paragraph, "legacy-textbox"));
  }
  for (const note of footnotes) {
    extras.push(
      renderParagraph(
        { text: `[注] ${note}`, heading: false, textbox: false, math: false },
        "legacy-footnote",
      ),
    );
  }

  let html = baseHtml;
  if (htmlToPlainText(html).trim().length === 0) {
    html = body
      .map((paragraph) => {
        const rendered = renderParagraph(paragraph);
        if (!paragraph.heading) return rendered;
        return rendered.replace(/^<p/iu, "<h2").replace(/<\/p>\s*$/iu, "</h2>");
      })
      .join("\n");
  }
  if (extras.length > 0) html = `${html}\n${extras.join("\n")}`;
  html = sanitizeHtml(html);

  // 最终护栏：对所有段落再补 lang，并重新扫描 HTML 纯文本。
  html = applyParagraphLanguages(html);
  const finalRedaction = redactPii(html, options.sourceId);
  html = finalRedaction.text;

  const heading = body.find((paragraph) => paragraph.heading);
  const title = truncateChars(
    normalizeWhitespace(heading?.text ?? options.fallbackTitle) || options.fallbackTitle,
    120,
  );

  const report: PiiReport = {
    highRiskFindings:
      textRedaction.report.highRiskFindings +
      baseRedaction.report.highRiskFindings +
      finalRedaction.report.highRiskFindings,
    lowRiskMasked:
      textRedaction.report.lowRiskMasked +
      baseRedaction.report.lowRiskMasked +
      finalRedaction.report.lowRiskMasked,
    findings: [
      ...textRedaction.report.findings,
      ...baseRedaction.report.findings,
      ...finalRedaction.report.findings,
      ...metadataFindings,
    ],
  };

  return {
    html,
    title,
    wordCount: countWords(textRedaction.text),
    layoutPreset: "classic_book",
    piiFindings: report.findings,
    text: textRedaction.text,
    report,
  };
}
