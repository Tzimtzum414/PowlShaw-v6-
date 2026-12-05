import { unzipSync } from "fflate";

/**
 * 07 §4 R2 — the original EPUB package must never become a reader-visible
 * media asset. The pipeline splits it into sanitized chapters plus illustrations
 * carrying a chapter index, so access can be gated per reading progress.
 */

export interface EpubImage {
  /** Resolved archive path (unique per image). */
  href: string;
  /** Original src exactly as written in the chapter HTML. */
  src: string;
  bytes: Uint8Array;
  mimeType: string;
}

export interface EpubChapter {
  index: number;
  title: string;
  html: string;
  images: EpubImage[];
}

const ALLOWED_TAGS = new Set([
  "a",
  "abbr",
  "b",
  "blockquote",
  "br",
  "caption",
  "cite",
  "code",
  "col",
  "colgroup",
  "dd",
  "del",
  "div",
  "dl",
  "dt",
  "em",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "ins",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "q",
  "rp",
  "rt",
  "ruby",
  "s",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
]);

const ALLOWED_ATTRS = new Set([
  "alt",
  "colspan",
  "dir",
  "height",
  "href",
  "lang",
  "rowspan",
  "scope",
  "src",
  "title",
  "width",
]);

const DROP_WITH_CONTENT =
  /<(script|style|iframe|object|embed|form|template|svg|math|head)\b[^>]*>[\s\S]*?<\/\1\s*>/giu;
const DROP_VOID =
  /<(script|style|iframe|object|embed|form|template|svg|math|base|link|meta)\b[^>]*\/?>/giu;

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function escapeAttribute(value: string): string {
  return value.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Removes scripts, styles, embedded frames and inline CSS/event handlers. */
export function sanitizeEpubHtml(input: string): string {
  let html = input.replace(/<!--[\s\S]*?-->/gu, "");
  html = html.replace(DROP_WITH_CONTENT, "").replace(DROP_VOID, "");
  return html.replace(
    /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^<>"'])*?)(\/?)>/gu,
    (_match, closing: string, rawName: string, rawAttrs: string, selfClosing: string) => {
      const name = rawName.toLowerCase();
      if (!ALLOWED_TAGS.has(name)) return "";
      if (closing === "/") return /^(br|hr|img|col)$/u.test(name) ? "" : `</${name}>`;
      const attributes: string[] = [];
      for (const attr of rawAttrs.matchAll(
        /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu,
      )) {
        const attrName = (attr[1] ?? "").toLowerCase();
        const rawValue = decodeEntities(attr[2] ?? attr[3] ?? "");
        if (!ALLOWED_ATTRS.has(attrName)) continue;
        if (
          (attrName === "href" || attrName === "src") &&
          /^\s*(?:javascript|vbscript):/iu.test(rawValue)
        ) {
          continue;
        }
        attributes.push(`${attrName}="${escapeAttribute(rawValue)}"`);
      }
      const body = attributes.length > 0 ? " " + attributes.join(" ") : "";
      return `<${name}${body}${selfClosing ? " /" : ""}>`;
    },
  );
}

function attrValue(tag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "iu").exec(tag);
  if (!match) return null;
  return decodeEntities(match[1] ?? match[2] ?? "");
}

function normalizePath(path: string): string {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, "/").split("/")) {
    if (part.length === 0 || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

function resolveHref(baseDir: string, href: string): string {
  const clean = href.split("#")[0] ?? "";
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    // Keep the raw href when it contains stray percent sequences.
  }
  return normalizePath(baseDir.length > 0 ? `${baseDir}/${decoded}` : decoded);
}

function dirOf(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

function textOf(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/gu, " "))
    .replace(/\s+/gu, " ")
    .trim();
}

function countWords(text: string): number {
  const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/gu) ?? []).length;
  const latin = (text.replace(/[\u3400-\u9fff\uf900-\ufaff]/gu, " ").match(/[A-Za-z0-9]+/gu) ?? [])
    .length;
  return cjk + latin;
}

interface ManifestItem {
  href: string;
  mediaType: string;
}

export function splitEpub(bytes: Uint8Array): EpubChapter[] {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new Error("EPUB is not a readable ZIP archive");
  }
  const container = entries["META-INF/container.xml"];
  if (!container) throw new Error("EPUB is missing META-INF/container.xml");
  const containerXml = new TextDecoder("utf-8").decode(container);
  const rootfile = /<rootfile\b[^>]*>/iu.exec(containerXml)?.[0] ?? "";
  const opfPath = attrValue(rootfile, "full-path");
  if (!opfPath) throw new Error("EPUB container has no rootfile");

  const opfBytes = entries[opfPath];
  if (!opfBytes) throw new Error(`EPUB rootfile not found: ${opfPath}`);
  const opf = new TextDecoder("utf-8").decode(opfBytes);
  const opfDir = dirOf(opfPath);

  const manifest = new Map<string, ManifestItem>();
  for (const item of opf.matchAll(/<item\b[^>]*>/giu)) {
    const id = attrValue(item[0], "id");
    const href = attrValue(item[0], "href");
    if (!id || !href) continue;
    manifest.set(id, {
      href: resolveHref(opfDir, href),
      mediaType: attrValue(item[0], "media-type") ?? "",
    });
  }

  const spine = /<spine\b[^>]*>([\s\S]*?)<\/spine>/iu.exec(opf)?.[1] ?? "";
  const order = [...spine.matchAll(/<itemref\b[^>]*>/giu)]
    .map((match) => attrValue(match[0], "idref"))
    .filter((id): id is string => typeof id === "string" && id.length > 0);
  if (order.length === 0) throw new Error("EPUB spine is empty");

  const chapters: EpubChapter[] = [];
  for (const idref of order) {
    const item = manifest.get(idref);
    if (!item || !/xhtml|html/iu.test(item.mediaType)) continue;
    const chapterBytes = entries[item.href];
    if (!chapterBytes) continue;
    const raw = new TextDecoder("utf-8").decode(chapterBytes);
    const body = /<body\b[^>]*>([\s\S]*?)<\/body>/iu.exec(raw)?.[1] ?? raw;
    const titleMatch =
      /<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/iu.exec(body) ??
      /<title\b[^>]*>([\s\S]*?)<\/title>/iu.exec(raw);
    const title = textOf(titleMatch?.[1] ?? "") || `第${chapters.length + 1}章`;

    const images: EpubImage[] = [];
    const seen = new Set<string>();
    for (const img of body.matchAll(/<img\b[^>]*>/giu)) {
      const src = attrValue(img[0], "src");
      if (!src) continue;
      const resolved = resolveHref(dirOf(item.href), src);
      if (seen.has(resolved)) continue;
      const imageItem = [...manifest.values()].find(
        (candidate) => candidate.href === resolved && candidate.mediaType.startsWith("image/"),
      );
      const imageBytes = entries[resolved];
      if (!imageItem || !imageBytes) continue;
      seen.add(resolved);
      images.push({ href: resolved, src, bytes: imageBytes, mimeType: imageItem.mediaType });
    }

    chapters.push({
      index: chapters.length + 1,
      title,
      html: sanitizeEpubHtml(body),
      images,
    });
  }
  if (chapters.length === 0) throw new Error("EPUB contains no readable spine chapters");
  return chapters;
}

export function epubWordCount(html: string): number {
  return countWords(textOf(html));
}
