import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runImportWorks } from "../apps/web/scripts/import-bundle.ts";
import { runVerifyMigration } from "../apps/web/scripts/verify-migration.ts";
import { searchPublicGroups } from "../apps/web/src/server/queries/search.ts";
import { LocalStorageProvider } from "../apps/web/src/server/storage/index.ts";
import { createP2Database, P2_NOW } from "./helpers/p2-db.ts";
import type { BundleManifest } from "../tools/legacy-migration/src/types.ts";

const ID = {
  event: "0evtlegacyeditionten00001",
  literaryTrack: "0trklegacyliterary0000001",
  fantasyTrack: "0trklegacyfantasy00000001",
  authorOwner: "0autlegacyowner0000000001",
  authorEditor: "0autlegacyeditor000000001",
  workOne: "0wrklegacyworkone000000001",
  workTwo: "0wrklegacyworktwo000000002",
  workAuthorOne: "0wallegacyworkauthor00001",
  workAuthorTwo: "0wallegacyworkauthor00002",
  submission: "0sbmlegacysubmission000001",
  comment: "0cmtlegacycomment0000000001",
  salonPost: "0slplegacysalonpost00000001",
  media: "0medlegacymedia00000000001",
  systemUser: "legacy_site_archive_user",
} as const;

const MEDIA_BYTES = Buffer.from("89504e470d0a1a0a-powlshaw-legacy-media", "utf8");
const MEDIA_SHA = createHash("sha256").update(MEDIA_BYTES).digest("hex");

function buildManifest(): BundleManifest {
  return {
    version: 1,
    generatedAt: P2_NOW,
    sourceRootHash: "fixture-source-root-hash",
    inventory: [
      {
        sourceId: "10.第十届破晓/第十届破晓新月一轮正赛/正赛作品.docx",
        edition: 10,
        roundCode: "第一轮",
        trackHint: "正赛",
        extension: ".docx",
        byteSize: 1024,
        sha256: "a".repeat(64),
        skipReason: null,
      },
    ],
    events: [
      {
        id: ID.event,
        legacySourceId: "10.第十届破晓",
        slug: "legacy-10",
        title: "第十届破晓",
        category: "powlshaw_main",
        editionNumber: 10,
        roundCode: "第一轮",
        status: "archived",
        sortOrder: 10,
        manifestoMarkdown: "",
        tracks: [
          {
            id: ID.literaryTrack,
            slug: "literary",
            name: "文学组",
            trackVariant: "literary",
            isOutOfCompBucket: false,
            isTeaRoom: false,
            sortOrder: 0,
          },
          {
            id: ID.fantasyTrack,
            slug: "fantasy",
            name: "奇幻组",
            trackVariant: "fantasy",
            isOutOfCompBucket: false,
            isTeaRoom: false,
            sortOrder: 1,
          },
        ],
      },
    ],
    authors: [
      {
        id: ID.authorOwner,
        legacySourceId: "authors/佚名",
        slug: "legacy-a-owner",
        displayName: "佚名",
        isClaimable: false,
        linkVisibility: "strictly_isolated",
      },
      {
        id: ID.authorEditor,
        legacySourceId: "authors/破晓编辑室",
        slug: "legacy-a-editor",
        displayName: "破晓编辑室",
        isClaimable: false,
        linkVisibility: "strictly_isolated",
      },
    ],
    works: [
      {
        id: ID.workOne,
        legacySourceId: "10.第十届破晓/正赛/第一篇.docx",
        eventId: ID.event,
        trackId: ID.literaryTrack,
        slug: "legacy-10-work-one",
        title: "第一篇",
        subtitleHook: "风从海上吹来",
        contentHtmlPath: `html/${ID.workOne}.html`,
        plainText: "第一篇 正文",
        wordCount: 1200,
        layoutPreset: "classic_book",
        structureMode: "single",
        visibility: "published",
        allowRobotsIndex: 0,
        motifTag: "",
        publishedYearMonth: "2020-07",
        mediaSourceIds: [ID.media],
      },
      {
        id: ID.workTwo,
        legacySourceId: "10.第十届破晓/正赛/第二篇.docx",
        eventId: ID.event,
        trackId: ID.fantasyTrack,
        slug: "legacy-10-work-two",
        title: "第二篇",
        subtitleHook: "",
        contentHtmlPath: `html/${ID.workTwo}.html`,
        plainText: "",
        wordCount: 800,
        layoutPreset: "pdf_spread",
        structureMode: "single",
        visibility: "published",
        allowRobotsIndex: 0,
        motifTag: "",
        publishedYearMonth: "2020-08",
        mediaSourceIds: [],
      },
    ],
    workAuthors: [
      {
        id: ID.workAuthorOne,
        workId: ID.workOne,
        authorId: ID.authorOwner,
        sortOrder: 0,
        role: "owner",
        isRevealed: true,
      },
      {
        id: ID.workAuthorTwo,
        workId: ID.workTwo,
        authorId: ID.authorOwner,
        sortOrder: 0,
        role: "owner",
        isRevealed: true,
      },
    ],
    submissions: [
      {
        id: ID.submission,
        eventId: ID.event,
        trackId: ID.literaryTrack,
        workId: ID.workOne,
        initialSubmittedAt: "2020-07-01T00:00:00.000Z",
        advancementStatus: "finalist",
        sortOrder: 0,
      },
    ],
    comments: [
      {
        id: ID.comment,
        legacySourceId: "comments/1",
        workId: ID.workOne,
        displayName: "旧读者",
        contentHtml: "<p>好故事。</p>",
        createdAt: "2020-08-01T00:00:00.000Z",
      },
    ],
    salonPosts: [
      {
        id: ID.salonPost,
        legacySourceId: "articles/9",
        channel: "threads",
        title: "旧站公告",
        bodyMarkdown: "旧站公告正文",
        bodyHtml: `<p>旧站公告正文</p><script>alert("xss")</script>`,
        displayName: "破晓编辑室",
        referencedWorkIdsJson: "[]",
        visibility: "public",
        createdAt: "2020-09-01T00:00:00.000Z",
        publishedAt: "2020-09-01T00:00:00.000Z",
      },
    ],
    redirects: [{ oldPath: "/?p=12", newPath: "/salon/threads/legacy-9", statusCode: 301 }],
    media: [
      {
        id: ID.media,
        legacySourceId: "10.第十届破晓/图.png",
        ownerType: "work",
        ownerId: ID.workOne,
        fileName: "0b3d9f0e-1d3a-4c6b-9f2e-1a2b3c4d5e6f.png",
        storageKey: "cas/work/1/0b3d9f0e-1d3a-4c6b-9f2e-1a2b3c4d5e6f.png",
        mimeType: "image/png",
        byteSize: MEDIA_BYTES.byteLength,
        sha256: MEDIA_SHA,
        scope: "published",
        isBright: false,
        bundlePath: `media/${MEDIA_SHA}.png`,
      },
    ],
    literaryClock: [
      {
        workId: ID.workOne,
        workSlug: "legacy-10-work-one",
        workTitle: "第一篇",
        authorDisplayText: "佚名",
        quoteBefore: "他说",
        matchedTimePhrase: "九点一刻",
        quoteAfter: "才回家",
        time: "09:15",
      },
    ],
    pii: { highRiskFindings: 0, lowRiskMasked: 0, findings: [] },
    skipped: [
      { sourceId: "9.第九届破晓/怪胎.xlsx", reason: "word_frequency_sheet" },
      { sourceId: "10.第十届破晓/~$锁文件.xlsx", reason: "lock_file" },
    ],
  };
}

interface Fixture {
  readonly root: string;
  readonly bundleDir: string;
  readonly storageRoot: string;
  readonly storage: LocalStorageProvider;
}

async function createFixture(manifest: BundleManifest): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "powlshaw-p3-import-"));
  const bundleDir = join(root, "bundle");
  const storageRoot = join(root, "storage");
  await mkdir(join(bundleDir, "html"), { recursive: true });
  await mkdir(join(bundleDir, "media"), { recursive: true });
  await mkdir(storageRoot, { recursive: true });
  await writeFile(join(bundleDir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
  for (const work of manifest.works) {
    const body =
      work.id === ID.workOne
        ? `<p>${work.title} 正文</p><script>alert("xss")</script><img src=x onerror=alert(1)>`
        : `<p>${work.title} 正文</p>`;
    await writeFile(join(bundleDir, work.contentHtmlPath), body, "utf8");
  }
  for (const media of manifest.media) {
    await writeFile(join(bundleDir, media.bundlePath), MEDIA_BYTES);
  }
  return {
    root,
    bundleDir,
    storageRoot,
    storage: new LocalStorageProvider(storageRoot, "test-storage-secret"),
  };
}

const cleanup: string[] = [];
afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("P3 import-bundle --phase=works", () => {
  it("imports every manifest row and is idempotent across two runs", async () => {
    const manifest = buildManifest();
    const fixture = await createFixture(manifest);
    cleanup.push(fixture.root);
    const { client } = await createP2Database();

    const first = await runImportWorks({
      client,
      storage: fixture.storage,
      bundleDir: fixture.bundleDir,
      nowIso: P2_NOW,
    });
    expect(first.inserted["works"]).toBe(2);
    expect(first.inserted["events"]).toBe(1);
    expect(first.inserted["event_tracks"]).toBe(2);
    expect(first.inserted["media_assets"]).toBe(1);
    expect(first.inserted["salon_posts"]).toBe(1);

    const storedWork = await client.execute({
      sql: "SELECT content_html FROM works WHERE id = ?",
      args: [ID.workOne],
    });
    const workHtml = String(storedWork.rows[0]?.content_html ?? "");
    expect(workHtml).toContain("正文");
    expect(workHtml).not.toContain("<script");
    expect(workHtml).not.toContain("onerror");
    const storedSalon = await client.execute({
      sql: "SELECT body_html FROM salon_posts LIMIT 1",
      args: [],
    });
    const salonHtml = String(storedSalon.rows[0]?.body_html ?? "");
    expect(salonHtml).toContain("旧站公告正文");
    expect(salonHtml).not.toContain("<script");
    const indexed = await client.execute({
      sql: "SELECT COUNT(*) AS count FROM search_documents WHERE doc_type = 'work' AND visibility_scope = 'public'",
      args: [],
    });
    expect(Number(indexed.rows[0]?.count ?? 0)).toBe(2);

    const searchResult = await searchPublicGroups(client, null, "第一篇");
    expect(searchResult.works.map((hit) => hit.href)).toContain("/works/legacy-10-work-one");

    await client.execute({
      sql: "UPDATE search_documents SET visibility_scope = 'published' WHERE entity_id = ?",
      args: [ID.workOne],
    });
    const invalidScopeVerify = await runVerifyMigration({
      client,
      storage: fixture.storage,
      bundleDir: fixture.bundleDir,
    });
    expect(invalidScopeVerify.checks.find(({ name }) => name === "search_index_complete")?.ok).toBe(
      false,
    );

    const second = await runImportWorks({
      client,
      storage: fixture.storage,
      bundleDir: fixture.bundleDir,
      nowIso: P2_NOW,
    });
    expect(second.inserted["works"]).toBe(0);
    expect(second.inserted["events"]).toBe(0);
    expect(second.inserted["media_assets"]).toBe(0);
    expect(second.skipped["works"]).toBe(2);
    const repairedScope = await client.execute({
      sql: "SELECT visibility_scope FROM search_documents WHERE entity_id = ?",
      args: [ID.workOne],
    });
    expect(repairedScope.rows[0]?.visibility_scope).toBe("public");

    const verify = await runVerifyMigration({
      client,
      storage: fixture.storage,
      bundleDir: fixture.bundleDir,
    });
    const failed = verify.checks.filter((check) => !check.ok);
    expect(failed).toEqual([]);
    expect(verify.ok).toBe(true);
  });

  it("resolves legacy track slugs in submissions to deterministic track ids", async () => {
    const manifest = buildManifest();
    const slugged: BundleManifest = {
      ...manifest,
      submissions: manifest.submissions.map((row) => ({
        ...row,
        trackId: "literary",
      })),
    };
    const fixture = await createFixture(slugged);
    cleanup.push(fixture.root);
    const { client } = await createP2Database();
    await runImportWorks({
      client,
      storage: fixture.storage,
      bundleDir: fixture.bundleDir,
      nowIso: P2_NOW,
    });

    const rows = await client.execute({
      sql: "SELECT track_id FROM event_submissions WHERE id = ?",
      args: [ID.submission],
    });
    expect(rows.rows[0]?.["track_id"]).toBe(ID.literaryTrack);
  });

  it("refuses to import a frozen phase before writing anything", async () => {
    const manifest = buildManifest();
    const fixture = await createFixture(manifest);
    cleanup.push(fixture.root);
    const { client } = await createP2Database();
    await client.execute({
      sql: `INSERT INTO site_settings (key, value_json, updated_at) VALUES (?, ?, ?)`,
      args: ["migration.frozen_phases", JSON.stringify(["works"]), P2_NOW],
    });

    await expect(
      runImportWorks({
        client,
        storage: fixture.storage,
        bundleDir: fixture.bundleDir,
        nowIso: P2_NOW,
      }),
    ).rejects.toThrow("migration_phase_frozen:works");

    const works = await client.execute("SELECT COUNT(*) AS count FROM works");
    expect(Number(works.rows[0]?.count ?? 0)).toBe(0);
  });

  it("rejects bundle paths that escape the bundle directory", async () => {
    const manifest = buildManifest();
    const escaping = {
      ...manifest,
      works: [{ ...manifest.works[0]!, contentHtmlPath: "../../etc/passwd" }],
    };
    const fixture = await createFixture(manifest);
    cleanup.push(fixture.root);
    await writeFile(join(fixture.bundleDir, "manifest.json"), JSON.stringify(escaping));
    const { client } = await createP2Database();

    await expect(
      runImportWorks({
        client,
        storage: fixture.storage,
        bundleDir: fixture.bundleDir,
        nowIso: P2_NOW,
      }),
    ).rejects.toThrow("bundle_path_escape");
  });

  it("rejects media bytes whose digest does not match the manifest", async () => {
    const manifest = buildManifest();
    const fixture = await createFixture(manifest);
    cleanup.push(fixture.root);
    await writeFile(join(fixture.bundleDir, manifest.media[0]!.bundlePath), "tampered");
    const { client } = await createP2Database();

    await expect(
      runImportWorks({
        client,
        storage: fixture.storage,
        bundleDir: fixture.bundleDir,
        nowIso: P2_NOW,
      }),
    ).rejects.toThrow("bundle_media_digest_mismatch");
  });

  it("verify detects missing rows, leaked word-frequency sheets and PII residue", async () => {
    const manifest = buildManifest();
    const fixture = await createFixture(manifest);
    cleanup.push(fixture.root);
    const { client } = await createP2Database();
    await runImportWorks({
      client,
      storage: fixture.storage,
      bundleDir: fixture.bundleDir,
      nowIso: P2_NOW,
    });

    await client.execute({ sql: "DELETE FROM comments WHERE id = ?", args: [ID.comment] });
    await client.execute({
      sql: `INSERT INTO works (id, slug, title, content_html, visibility, created_at)
            VALUES (?, ?, ?, ?, 'published', ?)`,
      args: [
        "0wrklegacyleak000000000001",
        "legacy-leak",
        "怪胎",
        "<p>联系QQ 123456789 我</p>",
        P2_NOW,
      ],
    });

    // A bundle that turned the skipped word-frequency sheet itself into a work
    // must fail verification even though a real `怪胎.docx` work exists.
    const tampered = {
      ...manifest,
      works: [
        ...manifest.works,
        {
          ...manifest.works[0]!,
          id: "0wrklegacysheetleak00000001",
          slug: "legacy-sheet-leak",
          legacySourceId: "9.第九届破晓/怪胎.xlsx",
        },
      ],
    };
    await writeFile(join(fixture.bundleDir, "manifest.json"), JSON.stringify(tampered));

    const verify = await runVerifyMigration({
      client,
      storage: fixture.storage,
      bundleDir: fixture.bundleDir,
    });
    expect(verify.ok).toBe(false);
    const failedNames = verify.checks.filter((check) => !check.ok).map((check) => check.name);
    expect(failedNames).toContain("manifest_rows_present");
    expect(failedNames).toContain("word_frequency_sheets_skipped");
    expect(failedNames).toContain("high_risk_pii_zero");
  });
});
