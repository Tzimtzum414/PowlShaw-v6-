import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildMatchQuery,
  buildSegmentedColumns,
} from "../../apps/web/src/lib/server/search-segmenter";
import { proxy } from "../../apps/web/src/proxy";
import { hashSessionToken } from "../../apps/web/src/server/auth/session";
import { writeDisasterBundle } from "../../apps/web/src/server/backup/bundle";
import { runCleanupExpired } from "../../apps/web/src/server/backup/cleanup";
import {
  safeNextPath,
  signInternalRewrite,
  verifyInternalRewrite,
} from "../../apps/web/src/server/proxy/internal-signature";
import { LocalStorageProvider } from "../../apps/web/src/server/storage/local-storage";
import {
  claimUploadJob,
  completeUploadJob,
  renewUploadLease,
} from "../../apps/web/src/server/uploads/lease";
import { getDatabase, type DatabaseHandle } from "../../packages/db/src/client";
import { createMemoryDatabase, migrate } from "../../packages/db/src/index";

vi.mock(import("../../packages/db/src/client"), async (original) => ({
  ...(await original()),
  getDatabase: vi.fn<() => Promise<DatabaseHandle>>(),
}));

const fixture = JSON.parse(
  readFileSync(new URL("../fixtures/sol-redteam-p1.json", import.meta.url), "utf8"),
) as Record<"now" | "expired" | "dateKey" | "oneSentence" | "splitSentences" | "media", string>;
const now = new Date(fixture.now);
const timestamp = now.getTime() / 1_000;

function request(path: string, headers?: HeadersInit): Parameters<typeof proxy>[0] {
  const url = new URL(path, "https://powlshaw.test");
  return Object.assign(new Request(url, headers ? { headers } : undefined), {
    nextUrl: url,
  }) as Parameters<typeof proxy>[0];
}

async function tempDir(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "powlshaw-sol-p1-"));
  temporary.push(root);
  return root;
}

const temporary: string[] = [];
let db: DatabaseHandle;

beforeEach(async () => {
  db = await createMemoryDatabase();
  await migrate(db.client);
  vi.mocked(getDatabase).mockResolvedValue(db);
});

afterEach(async () => {
  db.client.close();
  vi.resetAllMocks();
  await Promise.all(temporary.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function seedSession(token: string): Promise<void> {
  await db.client.execute({
    sql: "INSERT INTO users (id, username, password_hash, role, status, created_at) VALUES ('member', 'member', 'fixture', 'member', 'active', ?)",
    args: [fixture.expired],
  });
  await db.client.execute({
    sql: "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES ('expired', 'member', ?, ?, ?)",
    args: [hashSessionToken(token), fixture.expired, fixture.expired],
  });
}

async function seedUpload(): Promise<void> {
  await db.client.execute({
    sql: `INSERT INTO upload_jobs
      (id, purpose, staging_key, expected_mime, declared_bytes, max_bytes, expires_at, updated_at, created_at)
      VALUES ('job', 'work_cover', 'pending/job', 'image/png', 2, 8, ?, ?, ?)`,
    args: [fixture.now, fixture.now, fixture.now],
  });
}

async function indexBodies(): Promise<void> {
  for (const [index, text] of [fixture.oneSentence, fixture.splitSentences].entries()) {
    const { segTokens, bigramTokens } = buildSegmentedColumns(text);
    await db.client.execute({
      sql: "INSERT INTO search_documents_fts(rowid, body_seg_tokens, body_bigram_tokens) VALUES (?, ?, ?)",
      args: [index + 1, segTokens, bigramTokens],
    });
  }
}

describe("P1 defensive proxy contracts", () => {
  it.each([5, 6])("enforces the rewrite-signature clock window at %is", (elapsed) => {
    const secret = randomUUID();
    const targetPath = "/_forbidden";
    const value = signInternalRewrite({ secret, targetPath, nowSeconds: timestamp });
    expect(
      verifyInternalRewrite({
        secret,
        value,
        expectedTargetPath: targetPath,
        nowSeconds: timestamp + elapsed,
      }),
    ).toBe(elapsed === 5);
  });

  it.each(["/_forbidden", "/_lore-teaser"])(
    "serves no internal page to an unsigned request: %s",
    async (path) => {
      expect((await proxy(request(path))).status).toBe(404);
      expect(getDatabase).not.toHaveBeenCalled();
    },
  );

  it("keeps normal login destinations same-origin and defaults to home", () => {
    expect(safeNextPath("/desk?tab=works")).toBe("/desk?tab=works");
    expect(safeNextPath(null)).toBe("/home");
  });

  it("expires both cookies on the actual proxy response for an expired session", async () => {
    const token = randomUUID();
    await seedSession(token);
    const response = await proxy(
      request("/desk", { cookie: `ps_session=${token}; ps_logged_in=1` }),
    );
    expect(response.cookies.get("ps_session")).toMatchObject({
      value: "",
      maxAge: 0,
      path: "/",
      httpOnly: true,
    });
    expect(response.cookies.get("ps_logged_in")).toMatchObject({ value: "", maxAge: 0, path: "/" });
  });

  it("returns a private uncacheable 503 when the DB is unavailable", async () => {
    vi.mocked(getDatabase).mockRejectedValueOnce(new Error("fixture database unavailable"));
    const response = await proxy(request("/desk"));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("location")).toBeNull();
  });
});

describe("P1 FTS statement semantics", () => {
  it("matches a contiguous phrase but not the same characters split across sentences", async () => {
    await indexBodies();
    const found = await db.client.execute({
      sql: "SELECT rowid FROM search_documents_fts WHERE body_bigram_tokens MATCH ?",
      args: ['"帕尔 尔克 克蒙"'],
    });
    expect(found.rows.map((row) => Number(row["rowid"]))).toEqual([1]);
  });

  it("preserves the exact sentinel as one unicode61 vocabulary term", async () => {
    await indexBodies();
    await db.client.execute(
      "CREATE VIRTUAL TABLE search_vocab USING fts5vocab(search_documents_fts, 'row')",
    );
    const result = await db.client.execute(
      "SELECT term FROM search_vocab WHERE term IN ('_s_', 's')",
    );
    expect(result.rows.map((row) => row["term"])).toEqual(["_s_"]);
  });

  it.each(["%", "_"])("does not turn the literal %s into all-document matches", async (char) => {
    await indexBodies();
    const found = await db.client.execute({
      sql: "SELECT rowid FROM search_documents_fts WHERE search_documents_fts MATCH ?",
      args: [buildMatchQuery(char)],
    });
    expect(found.rows).toEqual([]);
  });
});

describe("P1 upload ownership and retention safety", () => {
  it("honors the 330s lease and lets only the current worker persist a result", async () => {
    await seedUpload();
    expect(await claimUploadJob(db.client, "job", now)).toEqual({ claimed: true, attemptCount: 1 });
    const boundary = new Date(now.getTime() + 330_000);
    const takeover = new Date(boundary.getTime() + 1);
    expect(await claimUploadJob(db.client, "job", boundary)).toEqual({
      claimed: false,
      reason: "lease_active",
    });
    expect(await claimUploadJob(db.client, "job", takeover)).toEqual({
      claimed: true,
      attemptCount: 2,
    });
    expect(await renewUploadLease(db.client, "job", 1, takeover)).toBe(false);
    expect(await completeUploadJob(db.client, "job", 1, '{"worker":1}', takeover)).toBe(false);
    expect(await completeUploadJob(db.client, "job", 2, '{"worker":2}', takeover)).toBe(true);
    const result = await db.client.execute("SELECT result_json FROM upload_jobs WHERE id = 'job'");
    expect(result.rows[0]?.["result_json"]).toBe('{"worker":2}');
  });

  it("distinguishes an expired final attempt from an active lease", async () => {
    await seedUpload();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const claimTime = new Date(now.getTime() + attempt * 331_000);
      expect(await claimUploadJob(db.client, "job", claimTime)).toEqual({
        claimed: true,
        attemptCount: attempt + 1,
      });
    }
    expect(await claimUploadJob(db.client, "job", new Date(now.getTime() + 3 * 331_000))).toEqual({
      claimed: false,
      reason: "attempts_exhausted",
    });
  });

  it.each(["missing", "empty"])(
    "keeps expired rows when the daily manifest is %s",
    async (state) => {
      await seedSession(randomUUID());
      const root = await tempDir();
      const provider = new LocalStorageProvider(root);
      if (state === "empty") {
        await mkdir(join(root, "backups"), { recursive: true });
        await writeFile(join(root, "backups", `manifest-${fixture.dateKey}.json`), "");
      }
      const result = await runCleanupExpired({
        client: db.client,
        provider,
        now,
        dateKey: fixture.dateKey,
      });
      expect(result).toMatchObject({ ok: false, batches: 0, deleted: {}, verifiedAt: null });
      expect(result.gate.reason).toBe("manifest_missing");
      expect(
        (await db.client.execute("SELECT id FROM sessions")).rows.map((row) => row["id"]),
      ).toEqual(["expired"]);
    },
  );

  it("verifies 50 table counts, FKs, FTS and media for an empty-target restore", async () => {
    await seedSession(randomUUID());
    const root = await tempDir();
    const sourceMedia = join(root, "source-media");
    const bundleDir = join(root, "bundle");
    const targetMedia = join(root, "restored-media");
    await mkdir(sourceMedia);
    await writeFile(join(sourceMedia, "sample.txt"), fixture.media);
    const { manifest } = await writeDisasterBundle({
      client: db.client,
      mediaDir: sourceMedia,
      bundleDir,
      now,
    });
    // The CLI exits before teardown, releasing libSQL's Windows WAL handles.
    const report = JSON.parse(
      execFileSync(
        process.execPath,
        [
          "--import",
          "./scripts/ts-run.mjs",
          "apps/web/scripts/restore-verify.ts",
          "--bundle-dir",
          bundleDir,
          "--work-dir",
          root,
          "--media-dir",
          targetMedia,
        ],
        { encoding: "utf8", timeout: 10_000 },
      ),
    ) as { tables: Record<string, number> };
    expect(report).toMatchObject({
      ok: true,
      expectedTables: 50,
      fkViolations: 0,
      ftsAvailable: true,
      mediaVerified: 1,
      mediaFailed: [],
      errors: [],
    });
    expect(report.tables).toEqual(
      Object.fromEntries(manifest.tables.map(({ name, rows }) => [name, rows])),
    );
    expect(await readFile(join(targetMedia, "sample.txt"), "utf8")).toBe(fixture.media);
  });
});
