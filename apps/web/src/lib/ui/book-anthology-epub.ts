import { strToU8, zipSync, type Zippable } from "fflate";
import { BINDERY_IMAGE_FETCH_CONCURRENCY, type AnthologyBundleDto } from "@powlshaw/contracts";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function htmlToXhtmlBody(html: string): string {
  return html
    .replace(/<br\s*>/gi, "<br/>")
    .replace(/<hr\s*>/gi, "<hr/>")
    .replace(/<img([^>]*?)(?<!\/)>/gi, "<img$1/>");
}

function mimeToExt(mime: string): string {
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("gif")) return "gif";
  return "jpg";
}

interface EmbeddedImage {
  readonly id: string;
  readonly href: string;
  readonly mime: string;
  readonly data: Uint8Array;
}

/**
 * Concurrency-capped image fetcher (`BINDERY_IMAGE_FETCH_CONCURRENCY = 3`, `D75`):
 * Fetches same-origin or CORS-enabled work images strictly 3 at a time so 50-work anthologies
 * never spike mobile Safari WebKit memory (Jetsam).
 */
async function fetchImagesBounded(urls: readonly string[]): Promise<Map<string, EmbeddedImage>> {
  const unique = [...new Set(urls)].slice(0, 60);
  const results = new Map<string, EmbeddedImage>();
  let cursor = 0;

  const worker = async () => {
    while (cursor < unique.length) {
      const idx = cursor;
      cursor += 1;
      const url = unique[idx];
      if (!url) continue;
      try {
        const res = await fetch(url, { mode: "cors", credentials: "same-origin" });
        if (!res.ok) continue;
        const mime = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
        if (!mime.startsWith("image/")) continue;
        const buf = new Uint8Array(await res.arrayBuffer());
        const ext = mimeToExt(mime);
        const id = `img-${idx + 1}`;
        results.set(url, { id, href: `images/${id}.${ext}`, mime, data: buf });
      } catch {
        // Gracefully skip unreachable external images without aborting EPUB export
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(BINDERY_IMAGE_FETCH_CONCURRENCY, unique.length) }, () =>
      worker(),
    ),
  );
  return results;
}

/**
 * Pure client-side EPUB 3.0 packager (`09 §3 R2`, `D21`, `D50`, `D75`).
 * Writes uncompressed `mimetype` first per OCF 3.0 specification and embeds all works + sidenotes.
 */
export async function buildAnthologyEpubBlob(
  bundle: AnthologyBundleDto,
  anthologyTitle = "破晓合订本",
): Promise<Blob> {
  const bookId = `urn:uuid:powlshaw-${Date.now().toString(36)}`;
  const modifiedIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  // Collect image URLs across works for bounded fetch
  const imageUrls: string[] = [];
  const imgSrcRegex = /<img[^>]+src="([^"]+)"/gi;
  for (const work of bundle.works) {
    let m: RegExpExecArray | null = imgSrcRegex.exec(work.normalizedHorizontalHtml);
    while (m !== null) {
      const src = m[1];
      if (src && (src.startsWith("/") || src.startsWith("http://") || src.startsWith("https://"))) {
        imageUrls.push(src);
      }
      m = imgSrcRegex.exec(work.normalizedHorizontalHtml);
    }
  }
  const embeddedImages = await fetchImagesBounded(imageUrls);

  const cssText = [
    "body { font-family: 'Noto Serif SC', 'Source Han Serif SC', Georgia, serif; line-height: 1.85; margin: 1.5em; color: #1b1a18; }",
    "h1, h2 { font-weight: normal; line-height: 1.3; }",
    ".byline { color: #53504a; font-size: 0.9em; margin-bottom: 1.8em; }",
    "p { text-indent: 2em; margin: 0 0 0.6em 0; }",
    ".sidenotes { border-top: 1px solid #ccc; margin-top: 2em; padding-top: 1em; font-size: 0.85em; color: #53504a; }",
    "img { max-width: 100%; height: auto; display: block; margin: 1em auto; }",
  ].join("\n");

  const manifestItems: string[] = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="styles.css" media-type="text/css"/>',
  ];
  const spineItems: string[] = [];
  const navLis: string[] = [];

  const files: Zippable = {
    // OCF 3.0 requires `mimetype` stored uncompressed (`level: 0`)
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
    ),
    "OEBPS/styles.css": strToU8(cssText),
  };

  for (const img of embeddedImages.values()) {
    manifestItems.push(
      `<item id="${img.id}" href="${img.href}" media-type="${escapeXml(img.mime)}"/>`,
    );
    files[`OEBPS/${img.href}`] = img.data;
  }

  bundle.works.forEach((work, idx) => {
    const fileHref = `work-${idx + 1}.xhtml`;
    const itemId = `work-${idx + 1}`;
    manifestItems.push(
      `<item id="${itemId}" href="${fileHref}" media-type="application/xhtml+xml"/>`,
    );
    spineItems.push(`<itemref idref="${itemId}"/>`);
    navLis.push(
      `<li><a href="${fileHref}">${escapeXml(work.title)} — ${escapeXml(work.bylineText)}</a></li>`,
    );

    let body = htmlToXhtmlBody(work.normalizedHorizontalHtml);
    for (const [origUrl, img] of embeddedImages.entries()) {
      body = body.split(`src="${origUrl}"`).join(`src="${img.href}"`);
    }

    const sidenotesXml =
      work.sidenotes.length > 0
        ? `<aside class="sidenotes"><h2>原注</h2><ol>${work.sidenotes
            .map((s) => `<li>${htmlToXhtmlBody(s.contentHtml)}</li>`)
            .join("")}</ol></aside>`
        : "";

    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN" lang="zh-CN">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(work.title)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <article>
    <h1>${escapeXml(work.title)}</h1>
    <p class="byline">${escapeXml(work.bylineText)}${work.publishedYearMonth ? ` · ${escapeXml(work.publishedYearMonth)}` : ""}</p>
    <div class="prose">${body}</div>
    ${sidenotesXml}
  </article>
</body>
</html>`;
    files[`OEBPS/${fileHref}`] = strToU8(xhtml);
  });

  files["OEBPS/nav.xhtml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN" lang="zh-CN">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(anthologyTitle)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>${escapeXml(anthologyTitle)}</h1>
    <ol>
      ${navLis.join("\n      ")}
    </ol>
  </nav>
</body>
</html>`,
  );

  files["OEBPS/content.opf"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="zh-CN">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${escapeXml(bookId)}</dc:identifier>
    <dc:title>${escapeXml(anthologyTitle)}</dc:title>
    <dc:language>zh-CN</dc:language>
    <dc:creator>破晓写作组 · PowlShaw</dc:creator>
    <meta property="dcterms:modified">${modifiedIso}</meta>
  </metadata>
  <manifest>
    ${manifestItems.join("\n    ")}
  </manifest>
  <spine>
    ${spineItems.join("\n    ")}
  </spine>
</package>`,
  );

  const zipped = zipSync(files, { level: 6 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  return new Blob([copy], { type: "application/epub+zip" });
}
