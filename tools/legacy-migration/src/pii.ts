/**
 * 分级 PII 脱敏与纯外文段判定。
 *
 * 高危：QQ / 手机号 / 邮箱。全部替换为 `〔已隐去〕`。
 * `highRiskFindings` 是“脱敏之后重新扫描的残留数”，验收必须为 0。
 * `lowRiskMasked` 是本次脱敏命中数（含高危替换计数）。
 *
 * 真实姓名来自 OOXML `docProps/core.xml`，整份元数据不进入 HTML / bundle；
 * 这里仅以 `real_name` 记录一条“已丢弃元数据”的审计发现，不参与低危计数。
 */
import type { PiiReport } from "./types.js";

export const PII_MASK = "〔已隐去〕";

const QQ_PATTERN = /Q{0,2}[Qq]\s*[:：]?\s*\d{5,12}/g;
const PHONE_PATTERN = /(?<!\d)1[3-9]\d{9}(?!\d)/g;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const CJK_CHAR = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;
const LATIN_CHAR = /[A-Za-z]/u;

export interface PiiScanCounts {
  qq: number;
  phone: number;
  email: number;
}

export interface PiiFinding {
  readonly sourceId: string;
  readonly kind: "qq" | "phone" | "email" | "real_name";
  readonly masked: string;
}

export interface RedactResult {
  readonly text: string;
  readonly report: PiiReport;
  readonly counts: PiiScanCounts;
}

export function countPii(text: string): PiiScanCounts {
  return {
    qq: (text.match(QQ_PATTERN) ?? []).length,
    phone: (text.match(PHONE_PATTERN) ?? []).length,
    email: (text.match(EMAIL_PATTERN) ?? []).length,
  };
}

function maskDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const tail = digits.slice(-4);
  return `***${tail}`;
}

function maskEmail(raw: string): string {
  const at = raw.lastIndexOf("@");
  if (at <= 0) return "***";
  return `${raw.slice(0, 1)}***${raw.slice(at)}`;
}

/** 对任意文本做一次高危 PII 替换，返回脱敏文本与审计报告。 */
export function redactPii(text: string, sourceId: string): RedactResult {
  const findings: PiiFinding[] = [];
  let lowRiskMasked = 0;

  let next = text.replace(QQ_PATTERN, (match) => {
    findings.push({ sourceId, kind: "qq", masked: `qq:${maskDigits(match)}` });
    lowRiskMasked += 1;
    return PII_MASK;
  });
  next = next.replace(PHONE_PATTERN, (match) => {
    findings.push({ sourceId, kind: "phone", masked: `phone:${maskDigits(match)}` });
    lowRiskMasked += 1;
    return PII_MASK;
  });
  next = next.replace(EMAIL_PATTERN, (match) => {
    findings.push({ sourceId, kind: "email", masked: `email:${maskEmail(match)}` });
    lowRiskMasked += 1;
    return PII_MASK;
  });

  // 脱敏后重新扫描；正常情况下必然为 0，作为回归护栏。
  const residual = countPii(next);
  const highRiskFindings = residual.qq + residual.phone + residual.email;

  return {
    text: next,
    report: {
      highRiskFindings,
      lowRiskMasked,
      findings,
    },
    counts: {
      qq: findings.filter((f) => f.kind === "qq").length,
      phone: findings.filter((f) => f.kind === "phone").length,
      email: findings.filter((f) => f.kind === "email").length,
    },
  };
}

/** 记录一条“已从 OOXML 元数据中丢弃真名”的发现（内容不保留真名）。 */
export function realNameFinding(sourceId: string): PiiFinding {
  return { sourceId, kind: "real_name", masked: PII_MASK };
}

export function mergePiiReports(reports: readonly PiiReport[]): PiiReport {
  let highRiskFindings = 0;
  let lowRiskMasked = 0;
  const findings: PiiFinding[] = [];
  for (const report of reports) {
    highRiskFindings += report.highRiskFindings;
    lowRiskMasked += report.lowRiskMasked;
    findings.push(...report.findings);
  }
  return { highRiskFindings, lowRiskMasked, findings };
}

export function withExtraFindings(report: PiiReport, findings: readonly PiiFinding[]): PiiReport {
  return {
    highRiskFindings: report.highRiskFindings,
    lowRiskMasked: report.lowRiskMasked,
    findings: [...report.findings, ...findings],
  };
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function htmlToPlainText(html: string): string {
  const withoutBlocks = html
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\s*\/\s*p\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeHtmlEntities(withoutBlocks);
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    );
}

/** 去空白后的有效字符数。 */
export function countEffectiveChars(text: string): number {
  return Array.from(text).filter((char) => !/\s/u.test(char)).length;
}

/**
 * 纯外文段判定：CJK 占比 < 5%，且拉丁字母占非空白字符 >= 60% → "en"；
 * 不含 CJK、但也不是拉丁文（如西里尔/希腊文）→ "und"；中文段 → null。
 */
export function classifyParagraphLang(text: string): "en" | "und" | null {
  const compact = Array.from(text).filter(
    (char) =>
      !/\s/u.test(char) &&
      !/[，。！？；：、“”‘’（）《》〈〉【】…—·,.!?;:'"()<>[\]{}/\\|@#$%^&*+=~`_-]/u.test(char),
  );
  if (compact.length === 0) return null;
  const cjk = compact.filter((char) => CJK_CHAR.test(char)).length;
  const latin = compact.filter((char) => LATIN_CHAR.test(char)).length;
  if (cjk / compact.length >= 0.05) return null;
  if (latin / compact.length >= 0.6) return "en";
  const letters = compact.filter((char) => /\p{L}/u.test(char)).length;
  return letters >= 3 ? "und" : null;
}

/** 为 HTML 纯外文段补 `lang` 属性；其他段落原样保留。 */
export function applyParagraphLanguages(html: string): string {
  return html.replace(
    /<p(\s[^>]*)?>([\s\S]*?)<\/p>/gi,
    (full, attrs: string | undefined, inner: string) => {
      if (/\slang\s*=/i.test(attrs ?? "")) return full;
      const lang = classifyParagraphLang(htmlToPlainText(inner));
      if (lang === null) return full;
      return `<p lang="${lang}"${attrs ?? ""}>${inner}</p>`;
    },
  );
}

/** 最小 HTML 消毒：移除脚本/样式/事件属性/javascript: 链接。 */
export function sanitizeHtml(html: string): string {
  return html
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*\/?\s*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"');
}
