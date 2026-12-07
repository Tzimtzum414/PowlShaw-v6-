import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildXlsxFixture, buildZipFixture } from "../tools/legacy-migration/src/fixtures.js";
import { buildBundle } from "../tools/legacy-migration/src/bundle.js";
import { scanSource } from "../tools/legacy-migration/src/scan.js";

function minimalDocx(text: string): Uint8Array {
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>
<w:p><w:r><w:t>这是一段足够长的中文正文，用于测试 bundle 的 html 落盘与文学时钟合成逻辑。</w:t></w:r></w:p>
<w:sectPr/></w:body></w:document>`;
  return buildZipFixture({
    "[Content_Types].xml":
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    "word/document.xml": document,
  });
}

function wordFrequencyWorkbook(): Promise<Uint8Array> {
  return buildXlsxFixture(
    [
      [
        "Noun",
        null,
        "ProperNoun",
        null,
        "Foreign",
        null,
        "Adj",
        null,
        "JJ",
        null,
        "Adv",
        null,
        "Verb",
      ],
      ["山", 5, "泰山", 2, "mountain", 3, "高的", 4, "big", 1, "很", 7, "走", 2],
    ],
    "词频",
  );
}

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

describe("bundle assembly", () => {
  let root = "";
  let outDir = "";
  let clockPath = "";

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "flash-p3-bundle-src-"));
    outDir = await mkdtemp(join(tmpdir(), "flash-p3-bundle-out-"));
    clockPath = join(outDir, "clock.json");
    const files: ReadonlyArray<readonly [string, Uint8Array | string]> = [
      ["1.第一届破晓/张三-《北方》.docx", minimalDocx("北方")],
      ["1.第一届破晓/图片.png", PNG_BYTES],
      ["9.第九届破晓/怪胎.xlsx", await wordFrequencyWorkbook()],
      ["10.第十届破晓/正赛/子时.txt", "子时，钟声响起。这是一段用于文学时钟取句的正文。"],
    ];
    for (const [rel, content] of files) {
      const absolute = join(root, rel);
      await mkdir(join(absolute, ".."), { recursive: true });
      if (typeof content === "string") await writeFile(absolute, content, "utf8");
      else await writeFile(absolute, content);
    }
  });

  afterAll(async () => {
    if (root.length > 0) await rm(root, { recursive: true, force: true });
    if (outDir.length > 0) await rm(outDir, { recursive: true, force: true });
  });

  it("writes manifest.html/media and reconciles skipped sheets", async () => {
    const scanned = await scanSource({ root });
    const result = await buildBundle({ root, outDir, inventory: scanned.entries, clockPath });
    const manifest = result.manifest;

    expect(manifest.version).toBe(1);
    expect(manifest.events).toHaveLength(10);
    expect(manifest.inventory).toHaveLength(4);
    expect(manifest.pii.highRiskFindings).toBe(0);
    expect(manifest.works).toHaveLength(3);
    expect(manifest.media).toHaveLength(1);
    expect(manifest.workAuthors.every((item) => item.isRevealed)).toBe(true);
    expect(manifest.authors.every((author) => !author.isClaimable)).toBe(true);
    expect(manifest.submissions.length).toBeGreaterThanOrEqual(2);
    expect(manifest.literaryClock.length).toBeGreaterThanOrEqual(1);
    expect(manifest.literaryClock[0]?.workId).toMatch(/^[0-7][0-9a-hjkmnp-tv-z]{25}$/u);

    const tenth = manifest.works.find((work) => work.legacySourceId.includes("正赛"));
    expect(tenth?.trackId).toBe("legacy-10-literary");
    const wordFrequency = manifest.inventory.find((entry) => entry.sourceId.endsWith("怪胎.xlsx"));
    expect(wordFrequency?.skipReason).toBe("word_frequency_sheet");
    expect(result.stats.skipCounts["word_frequency_sheet"]).toBe(1);

    const htmlFiles = manifest.works.filter((work) => work.contentHtmlPath.length > 0);
    for (const work of htmlFiles) {
      const info = await stat(join(outDir, work.contentHtmlPath));
      expect(info.size).toBeGreaterThan(0);
    }
    const mediaInfo = await stat(join(outDir, manifest.media[0]?.bundlePath ?? "missing"));
    expect(mediaInfo.size).toBeGreaterThan(0);

    const reread = JSON.parse(await readFile(join(outDir, "manifest.json"), "utf8")) as {
      works: { id: string }[];
      sourceRootHash: string;
    };
    expect(reread.works.map((work) => work.id)).toEqual(manifest.works.map((work) => work.id));
    expect(reread.sourceRootHash).toBe(manifest.sourceRootHash);

    const clockJson = JSON.parse(await readFile(clockPath, "utf8")) as {
      version: number;
      entries: unknown[];
    };
    expect(clockJson.version).toBe(1);
    expect(clockJson.entries.length).toBeGreaterThanOrEqual(1);
  });

  it("is reproducible across builds (ids, generatedAt, source hash)", async () => {
    const scanned = await scanSource({ root });
    const first = await buildBundle({
      root,
      outDir: join(outDir, "second"),
      inventory: scanned.entries,
      clockPath: join(outDir, "clock-second.json"),
      write: false,
    });
    const second = await buildBundle({
      root,
      outDir: join(outDir, "third"),
      inventory: [...scanned.entries].reverse(),
      clockPath: join(outDir, "clock-third.json"),
      write: false,
    });
    expect(first.manifest.works.map((work) => work.id)).toEqual(
      second.manifest.works.map((work) => work.id),
    );
    expect(first.manifest.generatedAt).toBe(second.manifest.generatedAt);
    expect(first.manifest.sourceRootHash).toBe(second.manifest.sourceRootHash);
    expect(first.stats.pii.highRiskFindings).toBe(0);
  });
});
