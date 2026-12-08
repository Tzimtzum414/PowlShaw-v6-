/**
 * XLSX 分类：词频表 / D73 规则表 / 评议表 / 普通数据表。
 *
 * P3 不导入评议内容；评议表只用于发现作品标题、PII 扫描与文学时钟取句。
 * 词频表（Noun/ProperNoun/Foreign/Adj/JJ/Adv/Verb 表头）与规则类表格必须跳过。
 */
import ExcelJS from "exceljs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { extractWorkTitle } from "../catalog.js";
import { ConversionError } from "../errors.js";
import { mergePiiReports, redactPii, type PiiFinding } from "../pii.js";
import { countWords, normalizeWhitespace } from "../text.js";
import type { LayoutPreset, PiiReport } from "../types.js";

export type SheetKind = "word_frequency" | "rule_sheet" | "review" | "data";

export interface SheetComment {
  readonly workTitle: string;
  readonly text: string;
}

export interface SheetReviewEntry {
  readonly workTitle: string;
  readonly reviewerLabel: string;
  readonly text: string;
  readonly sheetName: string;
  /** 单元格稳定定位键（sheet:R:C），用于幂等去重。 */
  readonly cellKey: string;
}

export interface ConvertedSheet {
  readonly kind: SheetKind;
  readonly html: string;
  readonly title: string;
  readonly wordCount: number;
  readonly layoutPreset: LayoutPreset;
  readonly piiFindings: readonly PiiFinding[];
  readonly text: string;
  readonly report: PiiReport;
  readonly workTitles: readonly string[];
  readonly comments: readonly SheetComment[];
  readonly reviewEntries: readonly SheetReviewEntry[];
}

const WORD_FREQUENCY_HEADERS = new Set([
  "noun",
  "propernoun",
  "foreign",
  "adj",
  "jj",
  "adv",
  "verb",
]);

const RULE_FILE_PATTERN = /规则|猜词|猜作者|地图|对决|接龙|世界观/u;
const REVIEW_FILE_PATTERN = /评议|评论|打分|评分|评语|审稿/u;
const REVIEWER_HEADER_PATTERN = /评论人|评审|评委|编辑/u;
const NON_WORK_HEADERS = new Set(["分组", "作品", "序号", "组别", "编号"]);

/**
 * 腾讯文档/旧版 WPS 导出的 XLSX 常带两个 ExcelJS 解析缺陷：
 * - `docProps/app.xml` 使用 `properties:` 前缀，导致读取 `company` 时崩溃；
 * - 工作表里的 `<sortState>` 节点不被 ExcelJS 识别。
 * 这里只在内存里修补 ZIP 成员，不改源文件、不引入新依赖。
 */
export function repairXlsxZip(buffer: Uint8Array): Uint8Array {
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(buffer);
  } catch {
    return buffer;
  }
  let changed = false;

  const appKey = "docProps/app.xml";
  const appXml = zip[appKey];
  if (appXml !== undefined) {
    const repaired = strFromU8(appXml)
      .replace(/<(\/?)properties:/gu, "<$1")
      .replace(/<(\/?)vt:/gu, "<$1");
    if (repaired !== strFromU8(appXml)) {
      zip[appKey] = strToU8(repaired);
      changed = true;
    }
  }

  for (const key of Object.keys(zip)) {
    if (!/^xl\/.*\.xml$/u.test(key)) continue;
    const member = zip[key];
    if (member === undefined) continue;
    const xml = strFromU8(member);
    const repaired = xml
      .replace(/<sortState\b[^>]*\/>/gu, "")
      .replace(/<sortState\b[^>]*>[\s\S]*?<\/sortState>/gu, "");
    if (repaired !== xml) {
      zip[key] = strToU8(repaired);
      changed = true;
    }
  }

  return changed ? zipSync(zip) : buffer;
}

function cellToText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === "string") return part;
        return typeof part === "object" && part !== null && "text" in part ? String(part.text) : "";
      })
      .join("");
  }
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("");
    }
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("result" in value) {
      const result = value.result;
      if (typeof result === "string" || typeof result === "number") return String(result);
    }
    if ("error" in value) return "";
  }
  return "";
}

export function sheetMatrix(
  worksheet: ExcelJS.Worksheet,
  maxRows = 6000,
  maxColumns = 200,
): string[][] {
  const matrix: string[][] = [];
  const rowCount = Math.min(worksheet.rowCount, maxRows);
  const columnCount = Math.min(worksheet.columnCount, maxColumns);
  for (let rowIndex = 1; rowIndex <= rowCount; rowIndex += 1) {
    const row = worksheet.getRow(rowIndex);
    const values: string[] = [];
    for (let columnIndex = 1; columnIndex <= columnCount; columnIndex += 1) {
      values.push(normalizeWhitespace(cellToText(row.getCell(columnIndex).value)));
    }
    matrix.push(values);
  }
  return matrix;
}

export function looksLikeWordFrequency(matrix: readonly (readonly string[])[]): boolean {
  for (const row of matrix.slice(0, 5)) {
    const normalized = new Set(
      row.map((cell) => cell.replace(/\s+/gu, "").toLowerCase()).filter((cell) => cell.length > 0),
    );
    let hits = 0;
    for (const header of WORD_FREQUENCY_HEADERS) {
      if (normalized.has(header)) hits += 1;
    }
    if (hits >= 4) return true;
  }
  return false;
}

export function looksLikeReviewMatrix(
  matrix: readonly (readonly string[])[],
  fileName: string,
): boolean {
  if (REVIEW_FILE_PATTERN.test(fileName)) return true;
  const header = matrix[0] ?? [];
  const flatHeader = header.join(" ");
  if (REVIEWER_HEADER_PATTERN.test(flatHeader)) return true;
  if (header.includes("作品")) return true;

  // 转置评议表：第一列是作品名，其余列头是评论人①、评论人②……
  const firstColumn = matrix
    .slice(1, 30)
    .map((row) => row[0] ?? "")
    .filter((cell) => cell.length > 0);
  const reviewerHeaders = header.slice(1).filter((cell) => REVIEWER_HEADER_PATTERN.test(cell));
  const commentishCells = matrix
    .slice(1, 60)
    .flatMap((row) => row.slice(1))
    .filter((cell) => cell.length >= 20);
  return firstColumn.length >= 3 && (reviewerHeaders.length >= 1 || commentishCells.length >= 3);
}

function looksLikeWorkTitle(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 120) return false;
  if (NON_WORK_HEADERS.has(trimmed)) return false;
  if (/^\d+$/u.test(trimmed)) return false;
  if (/^[A-Za-z]\d{1,3}$/u.test(trimmed)) return false;
  return true;
}

interface ReviewExtraction {
  readonly titles: string[];
  readonly comments: SheetComment[];
}

function extractReview(matrix: readonly (readonly string[])[], fileName: string): ReviewExtraction {
  const titleSet = new Set<string>();
  const comments: SheetComment[] = [];
  const header = matrix[0] ?? [];

  for (let rowIndex = 1; rowIndex < matrix.length; rowIndex += 1) {
    const row = matrix[rowIndex];
    if (!row) continue;
    const first = row[0] ?? "";
    if (!looksLikeWorkTitle(first)) continue;
    const title = extractWorkTitle(first);
    if (title.length > 0) titleSet.add(title);

    for (let columnIndex = 1; columnIndex < row.length; columnIndex += 1) {
      const cell = row[columnIndex] ?? "";
      if (cell.length < 8) continue;
      const headerCell = header[columnIndex] ?? "";
      if (NON_WORK_HEADERS.has(headerCell) || headerCell === "作品") continue;
      comments.push({ workTitle: title, text: cell });
    }
  }

  if (comments.length === 0 && REVIEW_FILE_PATTERN.test(fileName)) {
    // 普通横向评议表：列头可能是作品名，行是评议人；只取长文本单元格。
    for (const row of matrix.slice(1)) {
      for (const cell of row) {
        if (cell.length >= 20) comments.push({ workTitle: "", text: cell });
      }
    }
  }

  return { titles: [...titleSet], comments };
}

function normalizeReviewerLabel(label: string, columnIndex: number): string {
  const trimmed = label
    .replace(/[\s　]+/gu, "")
    .replace(/[`*_#<>]/gu, "")
    .slice(0, 32);
  if (trimmed.length === 0) return `评议人${columnIndex}`;
  if (NON_WORK_HEADERS.has(trimmed) || trimmed === "作品" || trimmed === "作品名") {
    return `评议人${columnIndex}`;
  }
  return trimmed;
}

/**
 * 把评议表结构化到单元格级：作品标题 / 评议人标签 / 评议正文。
 * 支持三种历史版面：
 * 1. 横向：首行是「作品 + 评议人列头」，每行首列是作品；
 * 2. 转置：首行是作品名，首列是评议人；
 * 3. 兜底：只有长文本单元格（评议人标签取列头或占位）。
 */
export function extractReviewEntries(
  matrix: readonly (readonly string[])[],
  fileName: string,
  sheetName: string,
): SheetReviewEntry[] {
  const entries: SheetReviewEntry[] = [];
  const seen = new Set<string>();
  const push = (workTitle: string, reviewerLabel: string, rawText: string, key: string): void => {
    let trimmed = rawText.trim();
    if (trimmed.length === 0) return;
    // 评分单元格（"评分：80" / "68分"）不是评语；带分数前缀的评语保留正文。
    if (/^评分[:：]?\s*\d+(?:\.\d+)?$/u.test(trimmed)) return;
    if (/^\d+(?:\.\d+)?\s*分$/u.test(trimmed)) return;
    trimmed = trimmed.replace(/^\s*(?:评分[:：]\s*)?\d+(?:\.\d+)?\s*分[。.、:：]?\s*/u, "").trim();
    if (trimmed.length < 8) return;
    if (/^评分评语填写区$/u.test(trimmed)) return;
    const title = extractWorkTitle(workTitle.trim());
    const dedup = `${title}\u0000${reviewerLabel}\u0000${trimmed}`;
    if (seen.has(dedup)) return;
    seen.add(dedup);
    entries.push({ workTitle: title, reviewerLabel, text: trimmed, sheetName, cellKey: key });
  };

  const isReviewerHeader = (cell: string): boolean =>
    /评委|评议|评审|评论人|评分|编辑评价|写作组|特邀|嘉宾|观点|评议人/u.test(cell);
  const isScoreCell = (cell: string): boolean =>
    /^评分[:：]?\s*\d+(?:\.\d+)?$/u.test(cell.trim()) || /^\d+(?:\.\d+)?\s*分$/u.test(cell.trim());

  let headerIndex = -1;
  let header: readonly string[] = [];
  let layout: "horizontal" | "transposed" | "fallback" = "fallback";
  const isPlaceholder = (cell: string): boolean => /填写区|评分评语表/u.test(cell);
  for (let rowIndex = 0; rowIndex < Math.min(matrix.length, 8); rowIndex += 1) {
    const row = matrix[rowIndex] ?? [];
    const first = (row[0] ?? "").trim();
    if (
      (first === "作品" || first === "作品名" || first === "文章题目" || first === "题目") &&
      row.slice(1).filter((cell) => (cell ?? "").trim().length > 0).length >= 2
    ) {
      headerIndex = rowIndex;
      header = row;
      layout = "horizontal";
      break;
    }
  }
  if (headerIndex < 0) {
    for (let rowIndex = 0; rowIndex < Math.min(matrix.length, 8); rowIndex += 1) {
      const row = matrix[rowIndex] ?? [];
      const first = (row[0] ?? "").trim();
      const workHits = row
        .slice(1)
        .filter(
          (cell) =>
            looksLikeWorkTitle(cell ?? "") &&
            !isScoreCell(cell ?? "") &&
            !isPlaceholder(cell ?? ""),
        ).length;
      if (workHits >= 2 && (isReviewerHeader(first) || first.length === 0)) {
        headerIndex = rowIndex;
        header = row;
        layout = "transposed";
        break;
      }
    }
  }
  if (headerIndex < 0) {
    headerIndex = 0;
    header = matrix[0] ?? [];
    const first = (header[0] ?? "").trim();
    if (
      first === "作品" ||
      first === "作品名" ||
      first === "文章题目" ||
      REVIEWER_HEADER_PATTERN.test(header.join(" "))
    ) {
      layout = "horizontal";
    }
  }

  if (layout === "transposed") {
    for (let rowIndex = headerIndex + 1; rowIndex < matrix.length; rowIndex += 1) {
      const row = matrix[rowIndex];
      if (!row) continue;
      const reviewerLabel = normalizeReviewerLabel(row[0] ?? "", 0);
      for (let columnIndex = 1; columnIndex < header.length; columnIndex += 1) {
        const workTitle = header[columnIndex] ?? "";
        if (!looksLikeWorkTitle(workTitle) || isPlaceholder(workTitle)) continue;
        push(
          workTitle,
          reviewerLabel,
          row[columnIndex] ?? "",
          `${sheetName}:R${rowIndex + 1}C${columnIndex + 1}`,
        );
      }
    }
    return entries;
  }

  // 横向：作品标题可能纵向合并，只有首行有值；向下沿用最近的作品标题。
  let currentWorkTitle = "";
  for (let rowIndex = headerIndex + 1; rowIndex < matrix.length; rowIndex += 1) {
    const row = matrix[rowIndex];
    if (!row) continue;
    const firstRaw = (row[0] ?? "").trim();
    if (
      firstRaw.length > 0 &&
      !isScoreCell(firstRaw) &&
      !/^(作品|作品名|文章题目|题目|序号|编号|分组|组别)$/u.test(firstRaw) &&
      looksLikeWorkTitle(firstRaw)
    ) {
      currentWorkTitle = extractWorkTitle(firstRaw);
    }
    const columnCount = Math.max(header.length, row.length);
    for (let columnIndex = 1; columnIndex < columnCount; columnIndex += 1) {
      const rawHeader = header[columnIndex] ?? "";
      // 无表头兜底：跳过明确非评议列。
      if (NON_WORK_HEADERS.has(rawHeader) || rawHeader === "作品") continue;
      const reviewerLabel = normalizeReviewerLabel(rawHeader, columnIndex);
      push(
        currentWorkTitle,
        reviewerLabel,
        row[columnIndex] ?? "",
        `${sheetName}:R${rowIndex + 1}C${columnIndex + 1}`,
      );
    }
  }
  if (entries.length === 0 && REVIEW_FILE_PATTERN.test(fileName)) {
    for (let rowIndex = headerIndex + 1; rowIndex < matrix.length; rowIndex += 1) {
      const row = matrix[rowIndex];
      if (!row) continue;
      for (let columnIndex = 0; columnIndex < row.length; columnIndex += 1) {
        push(
          row[0] ?? "",
          "评议人",
          row[columnIndex] ?? "",
          `${sheetName}:R${rowIndex + 1}C${columnIndex + 1}`,
        );
      }
    }
  }
  return entries;
}

function buildReviewHtml(titles: readonly string[], comments: readonly SheetComment[]): string {
  const parts: string[] = [];
  if (titles.length > 0) {
    parts.push("<h2>评议涉及作品</h2>");
    parts.push(`<ul>${titles.map((title) => `<li>${escapeText(title)}</li>`).join("")}</ul>`);
  }
  for (const comment of comments.slice(0, 500)) {
    const label = comment.workTitle.length > 0 ? `《${escapeText(comment.workTitle)}》` : "";
    parts.push(`<p>${label}${escapeText(comment.text)}</p>`);
  }
  return parts.join("\n");
}

function escapeText(text: string): string {
  return text
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;");
}

export interface XlsxOptions {
  readonly sourceId: string;
  readonly fileName: string;
  readonly fallbackTitle: string;
}

export async function convertXlsx(
  buffer: Uint8Array,
  options: XlsxOptions,
): Promise<ConvertedSheet> {
  const workbook = new ExcelJS.Workbook();
  try {
    const repaired = repairXlsxZip(buffer);
    const xlsxBuffer = Buffer.from(repaired) as unknown as Parameters<typeof workbook.xlsx.load>[0];
    await workbook.xlsx.load(xlsxBuffer);
  } catch (error) {
    throw new ConversionError(
      "unsupported_type",
      `XLSX 解析失败: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const matrices: string[][][] = [];
  workbook.eachSheet((worksheet) => {
    matrices.push(sheetMatrix(worksheet));
  });
  if (matrices.length === 0) {
    throw new ConversionError("empty_document", "XLSX 无工作表");
  }

  const first = matrices[0] ?? [];
  if (looksLikeWordFrequency(matrices.flat())) {
    return {
      kind: "word_frequency",
      html: "",
      title: options.fallbackTitle,
      wordCount: 0,
      layoutPreset: "classic_book",
      piiFindings: [],
      text: "",
      report: { highRiskFindings: 0, lowRiskMasked: 0, findings: [] },
      workTitles: [],
      comments: [],
      reviewEntries: [],
    };
  }

  if (RULE_FILE_PATTERN.test(options.fileName)) {
    return {
      kind: "rule_sheet",
      html: "",
      title: options.fallbackTitle,
      wordCount: 0,
      layoutPreset: "classic_book",
      piiFindings: [],
      text: "",
      report: { highRiskFindings: 0, lowRiskMasked: 0, findings: [] },
      workTitles: [],
      comments: [],
      reviewEntries: [],
    };
  }

  const isReview = looksLikeReviewMatrix(first, options.fileName);
  if (!isReview) {
    return {
      kind: "data",
      html: "",
      title: options.fallbackTitle,
      wordCount: 0,
      layoutPreset: "classic_book",
      piiFindings: [],
      text: "",
      report: { highRiskFindings: 0, lowRiskMasked: 0, findings: [] },
      workTitles: [],
      comments: [],
      reviewEntries: [],
    };
  }

  const { titles, comments } = extractReview(first, options.fileName);
  const reviewEntries: SheetReviewEntry[] = [];
  workbook.worksheets.forEach((worksheet, index) => {
    const matrix = matrices[index];
    if (!matrix) return;
    reviewEntries.push(...extractReviewEntries(matrix, options.fileName, worksheet.name));
  });
  const rawText = normalizeWhitespace(
    [...titles, ...comments.map((comment) => comment.text)].join("\n"),
  );
  const redacted = redactPii(rawText, options.sourceId);
  const redactedAllSheets = redactPii(
    matrices.flat().flat().join("\n").slice(0, 200_000),
    options.sourceId,
  );
  const report = mergePiiReports([redacted.report, redactedAllSheets.report]);
  const redactedComments = comments.map((comment) => ({
    workTitle: comment.workTitle,
    text: redactPii(comment.text, options.sourceId).text,
  }));

  return {
    kind: "review",
    html: buildReviewHtml(titles, redactedComments),
    title: options.fallbackTitle,
    wordCount: countWords(redacted.text),
    layoutPreset: "classic_book",
    piiFindings: report.findings,
    text: redacted.text,
    report,
    workTitles: titles,
    comments: redactedComments,
    reviewEntries: reviewEntries.map((entry) => ({
      ...entry,
      text: redactPii(entry.text, options.sourceId).text,
    })),
  };
}
