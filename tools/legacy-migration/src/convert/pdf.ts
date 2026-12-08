/**
 * PDF：登记为媒体 + `pdf_spread` 作品，并抽取纯文本供 FTS5（10 §R1）。
 *
 * 抽取优先调用系统 `pdftotext`（xpdf/poppler 均可，经临时文件），失败时退回
 * fflate 解压内容流 + Tj/TJ 文本算子解析；扫描版 PDF 没有文本层时保持空文本。
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "fflate";

import { redactPii } from "../pii.js";
import { countWords } from "../text.js";
import type { LayoutPreset } from "../types.js";
import type { ConvertedDocument } from "./docx.js";

export interface PdfOptions {
  readonly sourceId: string;
  readonly fallbackTitle: string;
}

const PDFTOTEXT_TIMEOUT_MS = 30_000;

function runPdftotext(buffer: Uint8Array): string | null {
  if (process.env["POWLSHAW_PDFTOTEXT"] === "0") return null;
  const binary = process.env["POWLSHAW_PDFTOTEXT"] ?? "pdftotext";
  const dir = mkdtempSync(join(tmpdir(), "powlshaw-pdf-"));
  const file = join(dir, "input.pdf");
  try {
    writeFileSync(file, buffer);
    const result = spawnSync(binary, ["-enc", "UTF-8", "-layout", file, "-"], {
      encoding: "utf8",
      timeout: PDFTOTEXT_TIMEOUT_MS,
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
    });
    if (result.status === 0 && typeof result.stdout === "string") {
      return result.stdout;
    }
    return null;
  } catch {
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Minimal fallback for text PDFs: inflate FlateDecode streams, read Tj/TJ. */
function extractWithFflate(buffer: Uint8Array): string {
  const text = Buffer.from(buffer).toString("latin1");
  const parts: string[] = [];
  const streamPattern = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamPattern.exec(text)) !== null) {
    const raw = Buffer.from(match[1] ?? "", "latin1");
    let decoded: Buffer;
    try {
      decoded = Buffer.from(inflateSync(raw));
    } catch {
      continue;
    }
    const content = decoded.toString("latin1");
    const literal = /\(((?:\\.|[^()\\])*)\)\s*Tj/g;
    let literalMatch: RegExpExecArray | null;
    while ((literalMatch = literal.exec(content)) !== null) {
      parts.push(unescapePdfLiteral(literalMatch[1] ?? ""));
    }
    const array = /\[((?:\.|[^\]])*)\]\s*TJ/g;
    let arrayMatch: RegExpExecArray | null;
    while ((arrayMatch = array.exec(content)) !== null) {
      const inner = arrayMatch[1] ?? "";
      const stringPattern = /\(((?:\\.|[^()\\])*)\)/g;
      let stringMatch: RegExpExecArray | null;
      while ((stringMatch = stringPattern.exec(inner)) !== null) {
        parts.push(unescapePdfLiteral(stringMatch[1] ?? ""));
      }
    }
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function unescapePdfLiteral(value: string): string {
  return value
    .replace(/\n/g, "\n")
    .replace(/\r/g, "\r")
    .replace(/\t/g, "\t")
    .replace(/\\([()\\])/g, "$1")
    .replace(/\\([0-7]{1,3})/g, (_all, octal: string) =>
      String.fromCharCode(Number.parseInt(octal, 8)),
    );
}

export function extractPdfText(buffer: Uint8Array): string {
  const external = runPdftotext(buffer);
  if (external !== null && external.trim().length > 0) return external.trim();
  return extractWithFflate(buffer);
}

export function convertPdf(
  buffer: Uint8Array,
  options: PdfOptions,
  extractText: (bytes: Uint8Array) => string = extractPdfText,
): ConvertedDocument {
  const redaction = redactPii(extractText(buffer).trim(), options.sourceId);
  const text = redaction.text;
  return {
    html: "",
    title: options.fallbackTitle,
    wordCount: countWords(text),
    layoutPreset: "pdf_spread" satisfies LayoutPreset,
    piiFindings: redaction.report.findings,
    text,
    report: redaction.report,
  };
}
