/**
 * Bundle 组装：清单 → 作品/作者/投稿/媒体/literary-clock → 落盘。
 *
 * 只读源目录；所有写入都发生在 `outDir` 与 `literary-clock.json`（显式允许）。
 * 作品内容按 sha256 去重，重复内容 / 重复压缩包分别记入
 * `duplicate_work` / `duplicate_package`。
 */
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import {
  ANONYMOUS_AUTHOR_NAME,
  buildCatalog,
  buildOfficialAuthor,
  buildOwnerAuthor,
  editionPublishedYearMonth,
  editionSubmittedAt,
  extractWorkTitle,
  guessAuthorName,
  resolveTrackForSource,
} from "./catalog.js";
import { isConversionError } from "./errors.js";
import { convertSource } from "./convert/index.js";
import { archiveExtension, extractArchive, isConvertibleArchiveMember } from "./convert/archive.js";
import { deterministicId, sha256Hex, shortHash8 } from "./ids.js";
import { prepareImage } from "./images.js";
import { mineLiteraryClock, writeLiteraryClock, type ClockWork } from "./literary-clock.js";
import { countPii, escapeHtml, redactPii, type PiiFinding } from "./pii.js";
import { computeSourceRootHash, parseRoundCode, parseTrackHint, sortInventory } from "./scan.js";
import type { SheetReviewEntry } from "./convert/xlsx.js";
import { countWords } from "./text.js";
import type {
  BundleAuthor,
  BundleComment,
  BundleEvent,
  BundleEventTrack,
  BundleManifest,
  BundleMedia,
  BundleReview,
  BundleRedirect,
  BundleSalonPost,
  BundleSubmission,
  BundleWork,
  BundleWorkAuthor,
  InventoryEntry,
  LiteraryClockEntry,
  PiiReport,
  SkipReason,
} from "./types.js";
import { parseWxr, type WxrWorkRef } from "./wxr.js";

const GENERATED_AT_FALLBACK = "2026-12-01T00:00:00.000Z";
const REVIEW_FILE_PATTERN = /评议|评审|评分|打分|评语|审稿|编辑评价/u;

const MIME_TYPES: Readonly<Record<string, string>> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  txt: "text/plain",
};

export interface BuildBundleOptions {
  readonly root: string;
  readonly outDir: string;
  readonly inventory: readonly InventoryEntry[];
  readonly clockPath?: string;
  readonly limit?: number;
  readonly write?: boolean;
}

export interface BundleStats {
  readonly inventory: number;
  readonly events: number;
  readonly authors: number;
  readonly works: number;
  readonly workAuthors: number;
  readonly submissions: number;
  readonly reviews: number;
  readonly comments: number;
  readonly salonPosts: number;
  readonly redirects: number;
  readonly media: number;
  readonly literaryClock: number;
  readonly skipped: number;
  readonly skipCounts: Readonly<Record<string, number>>;
  readonly workClasses: Readonly<Record<string, number>>;
  readonly pii: PiiReport;
  readonly bundleBytes: number;
  readonly limitReached: boolean;
}

export interface BundleBuildResult {
  readonly manifest: BundleManifest;
  readonly stats: BundleStats;
  readonly htmlByWorkId: ReadonlyMap<string, string>;
  readonly mediaBytes: ReadonlyMap<string, Uint8Array>;
}

function generatedAt(): string {
  const raw = process.env.SOURCE_DATE_EPOCH;
  if (raw !== undefined) {
    const seconds = Number.parseInt(raw, 10);
    if (Number.isFinite(seconds) && seconds > 0) {
      return new Date(seconds * 1000).toISOString();
    }
  }
  return GENERATED_AT_FALLBACK;
}

export function isReviewFileName(fileName: string): boolean {
  return REVIEW_FILE_PATTERN.test(fileName);
}

function mimeTypeFor(extension: string): string {
  return MIME_TYPES[extension] ?? "application/octet-stream";
}

function workHtml(title: string, body: string): string {
  return [
    "<!doctype html>",
    '<html lang="zh-CN">',
    "<head>",
    '<meta charset="utf-8" />',
    `<title>${escapeHtml(title)}</title>`,
    "</head>",
    "<body>",
    body,
    "</body>",
    "</html>",
  ].join("\n");
}

function galleryHtml(title: string, media: readonly BundleMedia[], workSlug: string): string {
  const figures = media
    .map((item) => {
      const src = `/api/media/works/${encodeURIComponent(workSlug)}/${encodeURIComponent(item.fileName)}`;
      return `<figure><img src="${src}" alt="${escapeHtml(item.fileName)}" loading="lazy" /><figcaption>${escapeHtml(item.fileName)}</figcaption></figure>`;
    })
    .join("\n");
  return workHtml(title, `<h1>${escapeHtml(title)}</h1>\n${figures}`);
}

async function readOptional(path: string): Promise<string | null> {
  try {
    await access(path);
  } catch {
    return null;
  }
  try {
    return await readFile(path, "utf8");
  } catch {
    return null;
  }
}

interface WorkCandidate {
  readonly sourceId: string;
  readonly fileName: string;
  readonly extension: string;
  readonly buffer: Uint8Array;
  readonly bytesHash: string;
  readonly edition: number | null;
  readonly trackHint: string | null;
  readonly roundCode: string | null;
  readonly synthetic: boolean;
}

export async function buildBundle(options: BuildBundleOptions): Promise<BundleBuildResult> {
  const root = resolve(options.root);
  const outDir = resolve(options.outDir);
  const inventory = sortInventory(options.inventory);
  const catalog = buildCatalog(inventory);
  const events: BundleEvent[] = [...catalog.events];
  const authors: BundleAuthor[] = [];
  const authorIds = new Set<string>();
  const officialAuthors = new Map<number, BundleAuthor>();

  const addAuthor = (author: BundleAuthor): void => {
    if (authorIds.has(author.id)) return;
    authorIds.add(author.id);
    authors.push(author);
  };

  for (let edition = 1; edition <= 10; edition += 1) {
    const official = buildOfficialAuthor(edition);
    officialAuthors.set(edition, official);
    addAuthor(official);
  }

  const works: BundleWork[] = [];
  const workAuthors: BundleWorkAuthor[] = [];
  const submissions: BundleSubmission[] = [];
  const media: BundleMedia[] = [];
  const comments: BundleComment[] = [];
  const salonPosts: BundleSalonPost[] = [];
  const redirects: BundleRedirect[] = [];
  const skipped = new Map<string, SkipReason>();
  const skipCounts: Record<string, number> = {};
  const workClasses: Record<string, number> = {};
  const htmlByWorkId = new Map<string, string>();
  const mediaBytes = new Map<string, Uint8Array>();
  const mediaPaths = new Map<string, BundleMedia>();
  const workTexts: ClockWork[] = [];
  const seenContentHashes = new Set<string>();
  const seenWorkIds = new Set<string>();
  const reviewTitles = new Set<string>();
  const rawReviewSheets: {
    sourceId: string;
    fileName: string;
    edition: number | null;
    trackHint: string | null;
    entries: readonly SheetReviewEntry[];
  }[] = [];
  const piiFindings = new Map<string, PiiFinding>();
  let residualPii = 0;
  let limitReached = false;
  let convertedWorkFiles = 0;
  const budget =
    options.limit !== undefined && options.limit > 0 ? options.limit : Number.POSITIVE_INFINITY;

  const markSkipped = (sourceId: string, reason: SkipReason): void => {
    if (skipped.has(sourceId)) return;
    skipped.set(sourceId, reason);
    skipCounts[reason] = (skipCounts[reason] ?? 0) + 1;
  };

  const addReport = (report: PiiReport): void => {
    for (const finding of report.findings) {
      const key = `${finding.sourceId}:${finding.kind}:${finding.masked}`;
      if (!piiFindings.has(key)) piiFindings.set(key, finding);
    }
    residualPii += report.highRiskFindings;
  };

  for (const entry of inventory) {
    if (entry.skipReason !== null) markSkipped(entry.sourceId, entry.skipReason);
  }

  const registerMedia = (input: {
    sourceId: string;
    ownerId: string;
    fileName: string;
    buffer: Uint8Array;
    bytesHash: string;
    extension: string;
    isBright: boolean;
  }): BundleMedia => {
    const bundlePath = `media/${input.bytesHash}.${input.extension}`;
    const existing = mediaPaths.get(bundlePath);
    if (existing !== undefined) return existing;
    const item: BundleMedia = {
      id: deterministicId("media", input.sourceId),
      legacySourceId: input.sourceId,
      ownerType: "work",
      ownerId: input.ownerId,
      fileName: input.fileName,
      storageKey: `legacy/${input.bytesHash}.${input.extension}`,
      mimeType: mimeTypeFor(input.extension),
      byteSize: input.buffer.byteLength,
      sha256: input.bytesHash,
      scope: "published",
      isBright: input.isBright,
      bundlePath,
    };
    media.push(item);
    mediaPaths.set(bundlePath, item);
    mediaBytes.set(bundlePath, input.buffer);
    return item;
  };

  const handleSheet = (
    sourceId: string,
    sheet: Awaited<ReturnType<typeof convertSource>>,
    meta: { edition: number | null; trackHint: string | null; fileName: string },
  ): void => {
    if (sheet.kind !== "sheet") return;
    addReport(sheet.sheet.report);
    if (sheet.sheet.kind === "word_frequency") {
      markSkipped(sourceId, "word_frequency_sheet");
      return;
    }
    if (sheet.sheet.kind === "rule_sheet") {
      markSkipped(sourceId, "d73_rule_sheet");
      return;
    }
    if (sheet.sheet.kind === "review") {
      for (const title of sheet.sheet.workTitles) reviewTitles.add(title);
      if (sheet.sheet.reviewEntries.length > 0) {
        rawReviewSheets.push({
          sourceId,
          fileName: meta.fileName,
          edition: meta.edition,
          trackHint: meta.trackHint,
          entries: sheet.sheet.reviewEntries,
        });
      }
    }
    markSkipped(sourceId, "converted_source");
  };

  const addSubmission = (
    work: BundleWork,
    edition: number,
    track: BundleEventTrack | null,
    event: BundleEvent | null,
  ): void => {
    if (track === null || event === null) return;
    submissions.push({
      id: deterministicId("submission", `${event.id}:${work.id}`),
      eventId: event.id,
      trackId: track.slug,
      workId: work.id,
      initialSubmittedAt: editionSubmittedAt(edition),
      advancementStatus: "none",
      sortOrder: submissions.length,
    });
  };

  const addWork = (input: {
    sourceId: string;
    fileName: string;
    edition: number | null;
    trackHint: string | null;
    title: string;
    wordCount: number;
    layoutPreset: BundleWork["layoutPreset"];
    html: string;
    text: string;
    authorId: string;
    mediaSourceIds: readonly string[];
  }): BundleWork => {
    const workId = deterministicId("work", input.sourceId);
    const edition = input.edition ?? 0;
    const work: BundleWork = {
      id: workId,
      legacySourceId: input.sourceId,
      eventId: null,
      trackId: null,
      slug: `legacy-${edition}-${shortHash8(input.sourceId)}`,
      title: input.title,
      subtitleHook: "",
      contentHtmlPath: `html/${workId}.html`,
      plainText: input.text,
      wordCount: input.wordCount,
      layoutPreset: input.layoutPreset,
      structureMode: "single",
      visibility: "published",
      allowRobotsIndex: 0,
      motifTag: "",
      publishedYearMonth: input.edition === null ? null : editionPublishedYearMonth(input.edition),
      mediaSourceIds: input.mediaSourceIds,
    };
    const event =
      input.edition === null ? null : (catalog.eventByEdition.get(input.edition) ?? null);
    const track =
      input.edition === null
        ? null
        : resolveTrackForSource(catalog, input.edition, input.sourceId, input.trackHint);
    const resolved: BundleWork = {
      ...work,
      eventId: event?.id ?? null,
      trackId: track?.slug ?? null,
    };
    works.push(resolved);
    seenWorkIds.add(workId);
    htmlByWorkId.set(workId, input.html);
    workAuthors.push({
      id: deterministicId("work_author", `${workId}:${input.authorId}`),
      workId,
      authorId: input.authorId,
      sortOrder: 0,
      role: "owner",
      isRevealed: true,
    });
    if (input.edition !== null) addSubmission(resolved, input.edition, track, event);
    return resolved;
  };

  const processCandidate = async (candidate: WorkCandidate): Promise<boolean> => {
    if (convertedWorkFiles >= budget) {
      limitReached = true;
      return false;
    }
    if (seenContentHashes.has(candidate.bytesHash)) {
      if (!candidate.synthetic) markSkipped(candidate.sourceId, "duplicate_work");
      return false;
    }

    let conversion: Awaited<ReturnType<typeof convertSource>>;
    try {
      conversion = await convertSource({
        sourceId: candidate.sourceId,
        fileName: candidate.fileName,
        extension: candidate.extension,
        buffer: candidate.buffer,
        fallbackTitle: extractWorkTitle(candidate.fileName),
      });
    } catch (error) {
      if (isConversionError(error)) {
        if (!candidate.synthetic) markSkipped(candidate.sourceId, error.reason);
      } else if (!candidate.synthetic) {
        markSkipped(candidate.sourceId, "unsupported_type");
      }
      return false;
    }

    if (conversion.kind === "sheet") {
      if (!candidate.synthetic) {
        handleSheet(candidate.sourceId, conversion, {
          edition: candidate.edition,
          trackHint: candidate.trackHint,
          fileName: candidate.fileName,
        });
      }
      return false;
    }
    if (conversion.kind === "image") return false;

    const document = conversion.document;
    addReport(document.report);

    if (!candidate.synthetic && isReviewFileName(candidate.fileName)) {
      markSkipped(candidate.sourceId, "converted_source");
      return false;
    }

    const text = document.text.trim();
    if (text.length === 0 && document.layoutPreset !== "pdf_spread") {
      if (!candidate.synthetic) markSkipped(candidate.sourceId, "empty_document");
      return false;
    }

    const contentHash = text.length > 0 ? sha256Hex(text) : candidate.bytesHash;
    if (seenContentHashes.has(contentHash)) {
      if (!candidate.synthetic) markSkipped(candidate.sourceId, "duplicate_work");
      return false;
    }
    seenContentHashes.add(candidate.bytesHash);
    seenContentHashes.add(contentHash);
    convertedWorkFiles += 1;

    const titleRedaction = redactPii(
      document.title.trim() || extractWorkTitle(candidate.fileName),
      candidate.sourceId,
    );
    const title = titleRedaction.text.slice(0, 120);
    const authorRaw = guessAuthorName(candidate.fileName) ?? ANONYMOUS_AUTHOR_NAME;
    const authorName = redactPii(authorRaw, candidate.sourceId).text.slice(0, 60);
    const owner = buildOwnerAuthor(candidate.edition ?? 0, candidate.sourceId, authorName);
    addAuthor(owner);

    let mediaSourceIds: readonly string[] = [];
    if (candidate.extension === "pdf") {
      const item = registerMedia({
        sourceId: candidate.sourceId,
        ownerId: deterministicId("work", candidate.sourceId),
        fileName: candidate.fileName,
        buffer: candidate.buffer,
        bytesHash: candidate.bytesHash,
        extension: "pdf",
        isBright: false,
      });
      mediaSourceIds = [item.legacySourceId];
    }

    const html =
      document.layoutPreset === "pdf_spread"
        ? ""
        : workHtml(title.length > 0 ? title : "未命名稿件", document.html);
    const work = addWork({
      sourceId: candidate.sourceId,
      fileName: candidate.fileName,
      edition: candidate.edition,
      trackHint: candidate.trackHint,
      title: title.length > 0 ? title : "未命名稿件",
      wordCount: document.wordCount,
      layoutPreset: document.layoutPreset,
      html,
      text: document.text,
      authorId: owner.id,
      mediaSourceIds,
    });

    if (document.text.trim().length > 0) {
      workTexts.push({
        id: work.id,
        slug: work.slug,
        title: work.title,
        authorDisplayText: authorName,
        text: document.text,
      });
    }
    workClasses[candidate.extension] = (workClasses[candidate.extension] ?? 0) + 1;
    return true;
  };

  // 1) 普通作品文件（非归档、非图片）。
  for (const entry of inventory) {
    if (entry.skipReason !== null) continue;
    const extension = entry.extension;
    if (!["docx", "doc", "rtf", "txt", "pdf", "xlsx"].includes(extension)) continue;
    let buffer: Uint8Array;
    try {
      buffer = await readFile(join(root, entry.sourceId));
    } catch {
      markSkipped(entry.sourceId, "unsupported_type");
      continue;
    }
    const bytesHash = entry.sha256 ?? sha256Hex(buffer);
    await processCandidate({
      sourceId: entry.sourceId,
      fileName: basename(entry.sourceId),
      extension,
      buffer,
      bytesHash,
      edition: entry.edition,
      trackHint: entry.trackHint,
      roundCode: entry.roundCode,
      synthetic: false,
    });
  }

  // 2) 图片：每届一个 long_gallery 档案作品，图片作为 media_assets。
  const imagesByEdition = new Map<number, InventoryEntry[]>();
  for (const entry of inventory) {
    if (entry.skipReason !== null) continue;
    if (entry.extension !== "png" && entry.extension !== "jpg" && entry.extension !== "jpeg")
      continue;
    const edition = entry.edition ?? 0;
    const list = imagesByEdition.get(edition) ?? [];
    list.push(entry);
    imagesByEdition.set(edition, list);
  }
  for (const [edition, images] of [...imagesByEdition.entries()].sort((a, b) => a[0] - b[0])) {
    const first = images[0];
    if (!first) continue;
    const workId = deterministicId("work", first.sourceId);
    const galleryMedia: BundleMedia[] = [];
    for (const image of images) {
      let buffer: Uint8Array;
      try {
        buffer = await readFile(join(root, image.sourceId));
      } catch {
        markSkipped(image.sourceId, "unsupported_type");
        continue;
      }
      const prepared = await prepareImage(buffer, image.extension);
      const item = registerMedia({
        sourceId: image.sourceId,
        ownerId: workId,
        fileName: basename(image.sourceId),
        buffer: prepared.bytes,
        bytesHash: prepared.sha256,
        extension: image.extension,
        isBright: prepared.isBright,
      });
      galleryMedia.push(item);
    }
    if (galleryMedia.length === 0) continue;
    const title = `第${edition}届破晓图像档案`;
    const official = officialAuthors.get(edition) ?? buildOfficialAuthor(edition);
    addAuthor(official);
    addWork({
      sourceId: first.sourceId,
      fileName: basename(first.sourceId),
      edition,
      trackHint: "外场",
      title,
      wordCount: 0,
      layoutPreset: "long_gallery",
      html: galleryHtml(title, galleryMedia, `legacy-${edition}-${shortHash8(first.sourceId)}`),
      text: "",
      authorId: official.id,
      mediaSourceIds: galleryMedia.map((item) => item.legacySourceId),
    });
  }

  // 3) 归档包：先处理最大的（第四届破晓.rar），其余重复成员按内容哈希跳过。
  const archives = inventory
    .filter(
      (entry) =>
        entry.skipReason === null && (entry.extension === "rar" || entry.extension === "zip"),
    )
    .sort((a, b) => b.byteSize - a.byteSize || a.sourceId.localeCompare(b.sourceId, "en"));

  for (const entry of archives) {
    let buffer: Uint8Array;
    try {
      buffer = await readFile(join(root, entry.sourceId));
    } catch {
      markSkipped(entry.sourceId, "unsupported_type");
      continue;
    }
    let extraction;
    try {
      extraction = await extractArchive(buffer, entry.sourceId);
    } catch (error) {
      if (isConversionError(error)) markSkipped(entry.sourceId, error.reason);
      else markSkipped(entry.sourceId, "unsupported_type");
      continue;
    }

    let newContent = false;
    for (const member of extraction.members) {
      if (!isConvertibleArchiveMember(member.path)) continue;
      const extension = archiveExtension(member.path);
      if (extension === "png" || extension === "jpg" || extension === "jpeg") continue;
      const memberSourceId = `${entry.sourceId}::${member.path}`;
      const memberHash = sha256Hex(member.data);
      if (extension === "xlsx") {
        try {
          const sheet = await convertSource({
            sourceId: memberSourceId,
            fileName: basename(member.path),
            extension,
            buffer: member.data,
            fallbackTitle: extractWorkTitle(basename(member.path)),
          });
          if (sheet.kind === "sheet") {
            handleSheet(memberSourceId, sheet, {
              edition: entry.edition,
              trackHint: parseTrackHint(member.path) ?? entry.trackHint,
              fileName: basename(member.path),
            });
          }
        } catch {
          // 归档内表格失败不影响整包。
        }
        continue;
      }
      const processed = await processCandidate({
        sourceId: memberSourceId,
        fileName: basename(member.path),
        extension,
        buffer: member.data,
        bytesHash: memberHash,
        edition: entry.edition,
        trackHint: parseTrackHint(member.path) ?? entry.trackHint,
        roundCode: parseRoundCode(member.path) ?? entry.roundCode,
        synthetic: true,
      });
      if (processed) newContent = true;
    }
    markSkipped(entry.sourceId, newContent ? "converted_source" : "duplicate_package");
  }

  // 4) WXR（源目录当前缺失 → 空数组）。
  const wxrEntry = inventory.find(
    (entry) => entry.extension === "xml" && /网站残骸/u.test(entry.sourceId),
  );
  const wxrPath = wxrEntry ? join(root, wxrEntry.sourceId) : join(root, "网站残骸.xml");
  const wxrXml = await readOptional(wxrPath);
  if (wxrXml !== null) {
    const workRefs: WxrWorkRef[] = works.map((work) => ({
      id: work.id,
      slug: work.slug,
      title: work.title,
    }));
    const parsed = parseWxr(wxrXml, workRefs);
    const commentIds = new Set(comments.map((comment) => comment.id));
    for (const comment of parsed.comments) {
      if (!commentIds.has(comment.id)) {
        commentIds.add(comment.id);
        comments.push(comment);
      }
    }
    const salonIds = new Set(salonPosts.map((post) => post.id));
    for (const post of parsed.salonPosts) {
      if (!salonIds.has(post.id)) {
        salonIds.add(post.id);
        salonPosts.push(post);
      }
    }
    const redirectPaths = new Set(redirects.map((redirect) => redirect.oldPath));
    for (const redirect of parsed.redirects) {
      if (!redirectPaths.has(redirect.oldPath)) {
        redirectPaths.add(redirect.oldPath);
        redirects.push(redirect);
      }
    }
    if (wxrEntry) markSkipped(wxrEntry.sourceId, "converted_source");
  }

  // 4.5) 历史评议：在全部作品/投稿落定后做标题映射，保持 deterministic id。
  const reviews: BundleReview[] = [];
  const workByTitle = new Map<string, BundleWork>();
  const normalizeTitle = (title: string): string =>
    title
      .replace(/[《》〈〉「」『』“”"'’‘\s　·・.,，。!！?？:：;；—\-–_()（）\[\]【】]/gu, "")
      .toLowerCase();
  for (const work of works) {
    const key = normalizeTitle(work.title);
    if (key.length > 0 && !workByTitle.has(key)) workByTitle.set(key, work);
  }
  const findWorkByTitle = (title: string): BundleWork | null => {
    const key = normalizeTitle(title);
    if (key.length === 0) return null;
    const exact = workByTitle.get(key);
    if (exact) return exact;
    if (key.length < 2) return null;
    let best: BundleWork | null = null;
    let bestDelta = Number.POSITIVE_INFINITY;
    for (const work of works) {
      const candidate = normalizeTitle(work.title);
      if (candidate.length === 0) continue;
      if (candidate.includes(key) || key.includes(candidate)) {
        const delta = Math.abs(candidate.length - key.length);
        if (delta < bestDelta) {
          best = work;
          bestDelta = delta;
        }
      }
    }
    return best;
  };
  const submissionByWorkId = new Map(
    submissions.map((submission) => [submission.workId, submission]),
  );
  const anonymousSlots = new Map<string, Map<string, number>>();
  const anonymousJudgeName = (eventId: string, label: string): string => {
    let slots = anonymousSlots.get(eventId);
    if (!slots) {
      slots = new Map();
      anonymousSlots.set(eventId, slots);
    }
    const key = label.length > 0 ? label : "默认评议位";
    let slot = slots.get(key);
    if (slot === undefined) {
      slot = slots.size + 1;
      slots.set(key, slot);
    }
    return `匿名校验员${String(slot).padStart(2, "0")}`;
  };
  for (const raw of rawReviewSheets) {
    if (raw.edition === null) continue;
    const event = catalog.eventByEdition.get(raw.edition) ?? null;
    if (event === null) continue;
    for (const entry of raw.entries) {
      const work = findWorkByTitle(entry.workTitle);
      const sheetHint = /外场/u.test(entry.sheetName) ? "外场" : raw.trackHint;
      const workTrack =
        work?.trackId !== null && work?.trackId !== undefined
          ? (catalog.trackById.get(work.trackId) ?? null)
          : null;
      // Title matching may hit a work from another edition with the same title;
      // never let that drag a review onto a track from the wrong event.
      const track =
        (workTrack !== null && workTrack.slug.startsWith(`legacy-${raw.edition}-`)
          ? workTrack
          : null) ?? resolveTrackForSource(catalog, raw.edition, raw.sourceId, sheetHint);
      if (track === null) continue;
      const judgeDisplayName =
        raw.edition <= 3
          ? anonymousJudgeName(event.id, entry.reviewerLabel)
          : entry.reviewerLabel.length > 0
            ? entry.reviewerLabel
            : "评议人";
      reviews.push({
        id: deterministicId("review", `${raw.sourceId}:${entry.sheetName}:${entry.cellKey}`),
        legacySourceId: `${raw.sourceId}::${entry.sheetName}::${entry.cellKey}`,
        eventId: event.id,
        trackId: track.slug,
        submissionId: work ? (submissionByWorkId.get(work.id)?.id ?? null) : null,
        judgeDisplayName,
        bodyMarkdown: entry.text,
        passVote: null,
        isLongReview: countWords(entry.text) >= 240 ? 1 : 0,
        importDedupHash: sha256Hex(
          `${raw.sourceId}\u0000${entry.sheetName}\u0000${entry.cellKey}\u0000${entry.text}`,
        ),
        reviewerUserId: null,
        publishedDateLabel: `${2016 + raw.edition}-01-01`,
        secondsCount: 0,
      });
    }
  }

  // 5) 文学时钟。
  const literaryClock: LiteraryClockEntry[] = mineLiteraryClock(workTexts);

  // 6) 清扫未处理的源文件（xml/未知扩展），保证清单可对账。
  for (const entry of inventory) {
    if (entry.skipReason !== null || skipped.has(entry.sourceId)) continue;
    if (
      ["docx", "doc", "rtf", "txt", "pdf", "xlsx", "png", "jpg", "jpeg", "rar", "zip"].includes(
        entry.extension,
      )
    ) {
      continue;
    }
    markSkipped(entry.sourceId, "unsupported_type");
  }

  const normalizedInventory: InventoryEntry[] = inventory.map((entry) => ({
    ...entry,
    skipReason: skipped.get(entry.sourceId) ?? entry.skipReason,
  }));

  const allFindings = [...piiFindings.values()];
  const uniqueMasked = allFindings.filter((finding) => finding.kind !== "real_name").length;
  const residualScan = countPii(
    workTexts
      .map((work) => work.text)
      .join("\n")
      .slice(0, 5_000_000),
  );
  const pii: PiiReport = {
    highRiskFindings: residualPii + residualScan.qq + residualScan.phone + residualScan.email,
    lowRiskMasked: uniqueMasked,
    findings: allFindings,
  };

  const manifest: BundleManifest = {
    version: 1,
    generatedAt: generatedAt(),
    sourceRootHash: computeSourceRootHash(inventory),
    inventory: normalizedInventory,
    events,
    authors,
    works,
    workAuthors,
    submissions,
    reviews,
    comments,
    salonPosts,
    redirects,
    media,
    literaryClock,
    pii,
    skipped: [...skipped.entries()].map(([sourceId, reason]) => ({ sourceId, reason })),
  };

  const clockPath =
    options.clockPath ?? resolve(process.cwd(), "apps/web/src/lib/server/literary-clock.json");
  let bundleBytes = 0;
  for (const html of htmlByWorkId.values()) bundleBytes += Buffer.byteLength(html, "utf8");
  for (const bytes of mediaBytes.values()) bundleBytes += bytes.byteLength;
  const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
  bundleBytes += Buffer.byteLength(manifestJson, "utf8");

  if (options.write !== false) {
    const htmlDir = join(outDir, "html");
    const mediaDir = join(outDir, "media");
    await rm(htmlDir, { recursive: true, force: true });
    await rm(mediaDir, { recursive: true, force: true });
    await mkdir(htmlDir, { recursive: true });
    await mkdir(mediaDir, { recursive: true });
    for (const [workId, html] of htmlByWorkId) {
      await writeFile(join(htmlDir, `${workId}.html`), html, "utf8");
    }
    for (const [bundlePath, bytes] of mediaBytes) {
      await writeFile(join(outDir, bundlePath), bytes);
    }
    await writeFile(join(outDir, "manifest.json"), manifestJson, "utf8");
    await writeLiteraryClock(clockPath, literaryClock);
  }

  return {
    manifest,
    stats: {
      inventory: inventory.length,
      events: events.length,
      authors: authors.length,
      works: works.length,
      workAuthors: workAuthors.length,
      submissions: submissions.length,
      reviews: reviews.length,
      comments: comments.length,
      salonPosts: salonPosts.length,
      redirects: redirects.length,
      media: media.length,
      literaryClock: literaryClock.length,
      skipped: skipped.size,
      skipCounts,
      workClasses,
      pii,
      bundleBytes,
      limitReached,
    },
    htmlByWorkId,
    mediaBytes,
  };
}

/** 仅重写 bundle 产物（不重新转换），供测试/重放使用。 */
export async function writeBundleArtifacts(
  result: BundleBuildResult,
  outDir: string,
  clockPath?: string,
): Promise<void> {
  const target = resolve(outDir);
  const htmlDir = join(target, "html");
  const mediaDir = join(target, "media");
  await rm(htmlDir, { recursive: true, force: true });
  await rm(mediaDir, { recursive: true, force: true });
  await mkdir(htmlDir, { recursive: true });
  await mkdir(mediaDir, { recursive: true });
  for (const [workId, html] of result.htmlByWorkId) {
    await writeFile(join(htmlDir, `${workId}.html`), html, "utf8");
  }
  for (const [bundlePath, bytes] of result.mediaBytes) {
    await writeFile(join(target, bundlePath), bytes);
  }
  await writeFile(
    join(target, "manifest.json"),
    `${JSON.stringify(result.manifest, null, 2)}\n`,
    "utf8",
  );
  if (clockPath !== undefined) {
    await writeLiteraryClock(clockPath, result.manifest.literaryClock);
  }
}
