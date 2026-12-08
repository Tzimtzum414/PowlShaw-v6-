/**
 * 文学时钟语料：从已转换作品正文中抽取中文时间短语，保留前后 30 字。
 *
 * 时间映射：
 * - 十二时辰取“时辰中点”（子 00:00、丑 02:00……亥 22:00），`X刻/半` 再偏移；
 * - `凌晨三点` / `正午` / `黄昏` / `午夜` / `HH:MM` / `X点一刻|半|三刻` 直接解析；
 * - 无法解析时用 `(index*37)%24` 的确定性小时兜底，保证跨进程可重放。
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { LiteraryClockEntry } from "./types.js";

export interface ClockWork {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly authorDisplayText: string | null;
  readonly text: string;
}

const SHICHEN: Readonly<Record<string, number>> = {
  子: 0,
  丑: 2,
  寅: 4,
  卯: 6,
  辰: 8,
  巳: 10,
  午: 12,
  未: 14,
  申: 16,
  酉: 18,
  戌: 20,
  亥: 22,
};

const CHINESE_DIGITS: Readonly<Record<string, number>> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

const NUMERAL = "(?:[零〇一二两三四五六七八九十]{1,3}|\\d{1,2})";

function parseChineseNumber(raw: string): number | null {
  if (/^\d+$/u.test(raw)) {
    const value = Number.parseInt(raw, 10);
    return Number.isFinite(value) ? value : null;
  }
  if (raw === "十") return 10;
  if (raw.startsWith("十")) {
    const rest = raw.slice(1);
    const unit = rest.length === 0 ? 1 : (CHINESE_DIGITS[rest] ?? null);
    return unit === null ? null : 10 + unit;
  }
  if (raw.endsWith("十")) {
    const tens = CHINESE_DIGITS[raw.slice(0, -1)] ?? null;
    return tens === null ? null : tens * 10;
  }
  if (raw.includes("十")) {
    const [tensRaw, onesRaw] = raw.split("十");
    const tens = tensRaw === undefined || tensRaw.length === 0 ? 1 : CHINESE_DIGITS[tensRaw];
    const ones = onesRaw === undefined || onesRaw.length === 0 ? 0 : CHINESE_DIGITS[onesRaw];
    if (tens === undefined || ones === undefined) return null;
    return tens * 10 + ones;
  }
  const single = CHINESE_DIGITS[raw];
  return single ?? null;
}

function formatTime(hour: number, minute: number): string {
  const normalizedHour = ((hour % 24) + 24) % 24;
  const normalizedMinute = Math.max(0, Math.min(59, minute));
  return `${String(normalizedHour).padStart(2, "0")}:${String(normalizedMinute).padStart(2, "0")}`;
}

function fallbackTime(index: number): string {
  // 与任务契约一致：未知时刻按 (index * 37) % 24:00 的整点确定性铺开。
  return formatTime((index * 37) % 24, 0);
}

interface TimeMatch {
  readonly start: number;
  readonly end: number;
  readonly phrase: string;
  readonly time: string;
}

function adjustHour(hour: number, prefix: string): number {
  if (["下午", "傍晚", "晚上", "夜里"].includes(prefix) && hour < 12) return hour + 12;
  return hour;
}

function parseHourPhrase(phrase: string): string | null {
  const prefix = /^(凌晨|清晨|早晨|上午|中午|下午|傍晚|晚上|夜里)/u.exec(phrase)?.[1] ?? "";
  const core = prefix.length > 0 ? phrase.slice(prefix.length) : phrase;
  const match = new RegExp(
    `^(${NUMERAL})\\s*[点时](?:\\s*(${NUMERAL})\\s*分|\\s*(一刻|半|三刻))?`,
    "u",
  ).exec(core.trim());
  if (!match) return null;
  const hourRaw = match[1];
  if (hourRaw === undefined) return null;
  const hour = parseChineseNumber(hourRaw);
  if (hour === null || hour > 23) return null;
  let minute = 0;
  const minuteRaw = match[2];
  const quarterRaw = match[3];
  if (minuteRaw !== undefined) {
    const parsed = parseChineseNumber(minuteRaw);
    if (parsed === null || parsed > 59) return null;
    minute = parsed;
  } else if (quarterRaw === "一刻") minute = 15;
  else if (quarterRaw === "半") minute = 30;
  else if (quarterRaw === "三刻") minute = 45;
  return formatTime(adjustHour(hour, prefix), minute);
}

function collectMatches(text: string): TimeMatch[] {
  const matches: TimeMatch[] = [];
  const push = (match: RegExpExecArray, time: string): void => {
    const phrase = match[0].trim();
    if (phrase.length === 0) return;
    const offset = match.index + match[0].indexOf(phrase);
    matches.push({ start: offset, end: offset + phrase.length, phrase, time });
  };

  const fixedPattern = /(正午|黄昏|午夜)/gu;
  for (const match of text.matchAll(fixedPattern)) {
    const time = match[1] === "正午" ? "12:00" : match[1] === "黄昏" ? "18:00" : "00:00";
    push(match as RegExpExecArray, time);
  }

  const shichenPattern = /([子丑寅卯辰巳午未申酉戌亥])时(?:\s*(一刻|半|三刻))?/gu;
  for (const match of text.matchAll(shichenPattern)) {
    const base = SHICHEN[match[1] ?? ""];
    if (base === undefined) continue;
    const suffix = match[2];
    const offset = suffix === "一刻" ? 15 : suffix === "半" ? 30 : suffix === "三刻" ? 45 : 0;
    push(match as RegExpExecArray, formatTime(base, offset));
  }

  const clockPattern = /(?<!\d)([01]?\d|2[0-3])[:：]([0-5]\d)(?!\d)/gu;
  for (const match of text.matchAll(clockPattern)) {
    const hour = Number.parseInt(match[1] ?? "", 10);
    const minute = Number.parseInt(match[2] ?? "", 10);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) continue;
    push(match as RegExpExecArray, formatTime(hour, minute));
  }

  const hourPhrasePattern = new RegExp(
    `(?:凌晨|清晨|早晨|上午|中午|下午|傍晚|晚上|夜里)?\\s*${NUMERAL}\\s*[点时](?:\\s*${NUMERAL}\\s*分|\\s*(?:一刻|半|三刻))?`,
    "gu",
  );
  for (const match of text.matchAll(hourPhrasePattern)) {
    const time = parseHourPhrase(match[0]);
    if (time !== null) push(match as RegExpExecArray, time);
  }

  matches.sort((a, b) => a.start - b.start || a.end - b.end);
  return matches;
}

const SENTENCE_BREAK_BEFORE = /[。！？!?\n]/gu;
const SENTENCE_BREAK_AFTER = /[。！？!?…」』\n]/u;

function context(text: string, match: TimeMatch): { before: string; after: string } {
  const rawBefore = text.slice(Math.max(0, match.start - 56), match.start);
  let beforeClip = rawBefore;
  let lastBreak = -1;
  for (const m of rawBefore.matchAll(SENTENCE_BREAK_BEFORE)) {
    if (m.index !== undefined) lastBreak = m.index + m[0].length;
  }
  if (lastBreak >= 0 && rawBefore.length - lastBreak <= 38) {
    beforeClip = rawBefore.slice(lastBreak);
  } else {
    const chars = Array.from(rawBefore);
    beforeClip = chars.slice(Math.max(0, chars.length - 30)).join("");
    const clauseBreak = beforeClip.search(/[，,、；;：:]/u);
    if (clauseBreak >= 0 && beforeClip.length - clauseBreak - 1 >= 6) {
      beforeClip = beforeClip.slice(clauseBreak + 1);
    }
  }
  const before = beforeClip
    .replace(/\s+/gu, " ")
    .replace(/^[，,、；;：:。！？!?…—\s]+/u, "")
    .trim();

  const rawAfter = text.slice(match.end, match.end + 56);
  const afterChars = Array.from(rawAfter);
  let afterClip = afterChars.slice(0, 32).join("");
  const endIdx = rawAfter.search(SENTENCE_BREAK_AFTER);
  if (endIdx >= 0 && endIdx <= 48) {
    let end = endIdx + 1;
    if (rawAfter[endIdx] === "…" && rawAfter[end] === "…") end += 1;
    if (rawAfter[end] === "」" || rawAfter[end] === "』" || rawAfter[end] === "”") end += 1;
    afterClip = rawAfter.slice(0, end);
  }
  const after = afterClip.replace(/\s+/gu, " ").trim();
  return { before, after };
}

function splitSentences(text: string): string[] {
  return text
    .split(/[。！？!?]+/u)
    .map((sentence) => sentence.replace(/\s+/gu, " ").trim())
    .filter((sentence) => sentence.length >= 8 && sentence.length <= 80);
}

export interface MineClockOptions {
  readonly minEntries?: number;
  readonly maxEntries?: number;
  readonly perWorkLimit?: number;
}

export function mineLiteraryClock(
  works: readonly ClockWork[],
  options: MineClockOptions = {},
): LiteraryClockEntry[] {
  const minEntries = options.minEntries ?? 40;
  const maxEntries = options.maxEntries ?? 800;
  const perWorkLimit = options.perWorkLimit ?? 120;
  const entries: LiteraryClockEntry[] = [];
  const seen = new Set<string>();
  const usedWorks = new Set<string>();

  for (const work of works) {
    const text = work.text.replace(/\r\n?/gu, "\n");
    if (text.trim().length === 0) continue;
    let count = 0;
    for (const match of collectMatches(text)) {
      if (count >= perWorkLimit || entries.length >= maxEntries) break;
      const { before, after } = context(text, match);
      const key = `${work.id}:${match.time}:${match.phrase}:${before.slice(-8)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({
        workId: work.id,
        workSlug: work.slug,
        workTitle: work.title,
        authorDisplayText: work.authorDisplayText,
        quoteBefore: before,
        matchedTimePhrase: match.phrase,
        quoteAfter: after,
        time: match.time,
      });
      usedWorks.add(work.id);
      count += 1;
    }
  }

  if (entries.length < minEntries) {
    let syntheticIndex = 0;
    for (const work of works) {
      if (entries.length >= minEntries) break;
      if (usedWorks.has(work.id)) continue;
      for (const sentence of splitSentences(work.text)) {
        if (entries.length >= minEntries) break;
        const time = fallbackTime(syntheticIndex);
        syntheticIndex += 1;
        const key = `${work.id}:synthetic:${sentence.slice(0, 20)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push({
          workId: work.id,
          workSlug: work.slug,
          workTitle: work.title,
          authorDisplayText: work.authorDisplayText,
          quoteBefore: sentence.slice(0, 30),
          matchedTimePhrase: "（时刻佚失）",
          quoteAfter: "",
          time,
        });
      }
    }
  }

  return entries.slice(0, maxEntries);
}

export function clockEntryKey(entry: LiteraryClockEntry): string {
  return `${entry.workId}:${entry.time}:${entry.matchedTimePhrase}:${entry.quoteBefore.slice(-8)}`;
}

export async function writeLiteraryClock(
  filePath: string,
  entries: readonly LiteraryClockEntry[],
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify({ version: 1, entries }, null, 2)}\n`, "utf8");
}
