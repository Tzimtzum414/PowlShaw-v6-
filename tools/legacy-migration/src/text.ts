/** 文本启发式：字数统计、段落语言分类、标题/摘要清理。 */
import { classifyParagraphLang } from "./pii.js";

export function normalizeWhitespace(input: string): string {
  return input
    .replace(/\r\n?/gu, "\n")
    .replace(/[\u00a0\u3000]/gu, " ")
    .replace(/[ \t]+/gu, " ")
    .replace(/ *\n */gu, "\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

export function countWords(text: string): number {
  const cjk = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/gu)?.length ?? 0;
  const latin = text.match(/[A-Za-z0-9]+(?:['’_-][A-Za-z0-9]+)*/gu)?.length ?? 0;
  return cjk + latin;
}

export function firstNonEmptyLine(text: string, maxLength = 80): string | null {
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && trimmed.length <= maxLength) return trimmed;
  }
  return null;
}

export function truncateChars(text: string, maxLength: number): string {
  const chars = Array.from(text);
  if (chars.length <= maxLength) return text;
  return `${chars.slice(0, maxLength).join("")}…`;
}

export interface ParagraphLike {
  readonly text: string;
  readonly isTextbox: boolean;
  readonly isMath: boolean;
  readonly isFootnote: boolean;
  readonly isHeading: boolean;
}

/** 段落语言：纯英文/拉丁文段落加 `lang`，其余中文不加。 */
export function paragraphLanguage(text: string): "en" | "und" | null {
  return classifyParagraphLang(text);
}
