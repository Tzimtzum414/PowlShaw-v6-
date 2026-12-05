import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeDisasterBundle } from "../../apps/web/src/server/backup/bundle";
import { generateAgeIdentity } from "../../apps/web/src/server/backup/crypto";
import { resolveV6StaticRedirect } from "../../apps/web/src/server/proxy/v6-redirects";
import { LocalStorageProvider } from "../../apps/web/src/server/storage/local-storage";
import { processUploadJob } from "../../apps/web/src/server/uploads/pipeline";
import { createUploadJob } from "../../apps/web/src/server/uploads/jobs";
import type { StorageProvider } from "../../apps/web/src/server/storage/types";
import { getDatabase, type DatabaseHandle } from "../../packages/db/src/client";
import { createMemoryDatabase, migrate } from "../../packages/db/src/index";
import { POST as commitUpload } from "../../apps/web/src/app/api/desk/uploads/commit/route";
import { POST as presignUpload } from "../../apps/web/src/app/api/desk/uploads/presign/route";

vi.mock(import("../../packages/db/src/client"), async (original) => ({
  ...(await original()),
  getDatabase: vi.fn<() => Promise<DatabaseHandle>>(),
}));

const NOW = "2026-01-01T00:00:00.000Z";
const NOW_DATE = new Date(NOW);
const PDF = new Uint8Array(Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "latin1"));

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

async function tempDir(prefix: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  temporary.push(root);
  return root;
}

function jsonRequest(path: string, body: unknown, token?: string): Request {
  return new Request(new URL(path, "https://powlshaw.test"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { cookie: "ps_session=" + token } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function seedUser(id: string, role: "member" | "curator" | "admin" = "member") {
  await db.client.execute({
    sql: "INSERT INTO users (id, username, password_hash, role, status, created_at) VALUES (?, ?, 'x', ?, 'active', ?)",
    args: [id, id, role, NOW],
  });
}

async function seedSession(userId: string, token: string) {
  const { hashSessionToken } = await import("../../apps/web/src/server/auth/session");
  await db.client.execute({
    sql: "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, '2099-01-01T00:00:00.000Z', ?)",
    args: [token, userId, hashSessionToken(token), NOW],
  });
}

async function seedUploadTargets() {
  await seedUser("u-author");
  await seedUser("u-other");
  await seedUser("u-admin", "admin");
  await db.client.execute({
    sql: "INSERT INTO authors (id, slug, display_name, claimed_by_user_id, created_at) VALUES ('a1','a-1','Author','u-author',?)",
    args: [NOW],
  });
  await db.client.execute({
    sql: "INSERT INTO works (id, slug, title, created_at) VALUES ('w1','w-1','Work',?)",
    args: [NOW],
  });
  await db.client.execute({
    sql: "INSERT INTO work_authors (id, work_id, author_id, role) VALUES ('wa1','w1','a1','owner')",
    args: [],
  });
}

describe("P1-RT1/RT2 V6 static redirect edges", () => {
  it("maps every V6 retired path and keeps the query string", () => {
    expect(resolveV6StaticRedirect("/archive", "?page=2")).toBe("/search?page=2");
    expect(resolveV6StaticRedirect("/archive/print", "")).toBe("/bindery/print");
    expect(resolveV6StaticRedirect("/events/e1/reviews", "")).toBe("/reviews/e1");
    expect(resolveV6StaticRedirect("/lore", "?u=1")).toBe("/lab?u=1");
    expect(resolveV6StaticRedirect("/lore/u1/entry", "")).toBe("/lab");
  });

  it("never treats lookalike lore or lab subroutes as redirect candidates", () => {
    expect(resolveV6StaticRedirect("/lorex", "")).toBeNull();
    expect(resolveV6StaticRedirect("/lab/lore", "")).toBeNull();
    expect(resolveV6StaticRedirect("/lab", "")).toBeNull();
    expect(resolveV6StaticRedirect("/eventse1/reviews", "")).toBeNull();
  });
});

describe("P1-RT6 upload resource authorization matrix", () => {
  (
    [
      ["work_pdf", "w1", "u-author", true],
      ["work_pdf", "w1", "u-other", false],
      ["work_media", "w1", "u-other", false],
      ["reading_book", "rb1", "u-author", true],
      ["reading_book", "rb1", "u-other", false],
      ["reviews_xlsx", "e1", "u-author", false],
      ["reviews_xlsx", "e1", "u-judge", true],
      ["reviews_xlsx", "e1", "u-curator", true],
    ] as const
  ).map(([purpose, target, userId, allowed]) => {
    it(userId + " on " + purpose + " " + target + " => " + allowed, async () => {
      await seedUploadTargets();
      await seedUser("u-judge");
      await seedUser("u-curator", "curator");
      await db.client.execute({
        sql: "INSERT INTO reading_books (id, slug, title, book_author, copyright_basis, uploaded_by_id, created_at) VALUES ('rb1','rb-1','Book','Someone','public_domain','u-author',?)",
        args: [NOW],
      });
      await db.client.execute({
        sql: "INSERT INTO events (id, slug, title, category, created_at) VALUES ('e1','e-1','Event','powlshaw_main',?)",
        args: [NOW],
      });
      await db.client.execute({
        sql: "INSERT INTO event_judges (id, event_id, user_id, judge_persona_alias, created_at) VALUES ('j1','e1','u-judge','judge',?)",
        args: [NOW],
      });
      const token = "tok-" + userId;
      await seedSession(userId, token);
      const response = await presignUpload(
        jsonRequest(
          "/api/desk/uploads/presign",
          {
            purpose,
            targetEntityId: target,
            mimeType:
              purpose === "work_pdf"
                ? "application/pdf"
                : purpose === "reading_book"
                  ? "application/epub+zip"
                  : purpose === "reviews_xlsx"
                    ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    : "image/png",
            byteLength: PDF.byteLength,
          },
          token,
        ),
      );
      if (allowed) {
        expect([200, 201]).toContain(response.status);
      } else {
        expect(response.status).toBe(403);
      }
    });
  });
});

describe("P1-RT7 commit re-checks authorization", () => {
  it("refuses commit once the uploader is no longer the claimed author", async () => {
    await seedUploadTargets();
    const token = "tok-author";
    await seedSession("u-author", token);
    const job = await createUploadJob(db.client, {
      uploaderUserId: "u-author",
      purpose: "work_pdf",
      targetEntityId: "w1",
      expectedMime: "application/pdf",
      declaredBytes: PDF.byteLength,
    });
    // Ownership is lost between presign and commit.
    await db.client.execute("UPDATE authors SET claimed_by_user_id = 'u-other' WHERE id = 'a1'");
    const response = await commitUpload(
      jsonRequest("/api/desk/uploads/commit", { jobId: job.jobId }, token),
    );
    expect(response.status).toBe(403);
    const row = await db.client.execute("SELECT status FROM upload_jobs WHERE id = ?", [job.jobId]);
    expect(row.rows[0]?.["status"]).not.toBe("committed");
  });
});

describe("P1-RT8 terminal leases release staging exactly once", () => {
  it("a committed job leaves no staging object behind", async () => {
    await seedUploadTargets();
    const root = await tempDir("powlshaw-sol-rt-staging-");
    const storage = new LocalStorageProvider(root, "test-secret");
    const job = await createUploadJob(db.client, {
      uploaderUserId: "u-author",
      purpose: "work_pdf",
      targetEntityId: "w1",
      expectedMime: "application/pdf",
      declaredBytes: PDF.byteLength,
    });
    await storage.putObject("staging", job.stagingKey, PDF, { contentType: "application/pdf" });
    await processUploadJob(job.jobId, { client: db.client, storage });
    const status = await db.client.execute("SELECT status FROM upload_jobs WHERE id = ?", [
      job.jobId,
    ]);
    const finalStatus = String(status.rows[0]?.["status"]);
    if (finalStatus === "committed") {
      expect(await storage.headObject("staging", job.stagingKey)).toBeNull();
    }
    expect(["committed", "failed"]).toContain(finalStatus);
  });

  it("a fenced-out worker never deletes the successor's staging object", async () => {
    await seedUploadTargets();
    const root = await tempDir("powlshaw-sol-rt-fence-");
    const storage = new LocalStorageProvider(root, "test-secret");
    const job = await createUploadJob(db.client, {
      uploaderUserId: "u-author",
      purpose: "work_pdf",
      targetEntityId: "w1",
      expectedMime: "application/pdf",
      declaredBytes: PDF.byteLength,
    });
    await storage.putObject("staging", job.stagingKey, PDF, { contentType: "application/pdf" });
    const racing = new Proxy(storage, {
      get(target, prop, receiver) {
        if (prop === "putObject") {
          return async (...args: Parameters<LocalStorageProvider["putObject"]>) => {
            const stored = await target.putObject(...args);
            if (args[0] === "media") {
              await db.client.execute({
                sql: "UPDATE upload_jobs SET attempt_count = attempt_count + 1 WHERE id = ?",
                args: [job.jobId],
              });
            }
            return stored;
          };
        }
        const value = Reflect.get(target, prop, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as StorageProvider;
    const outcome = await processUploadJob(job.jobId, { client: db.client, storage: racing });
    expect(outcome.status).toBe("fenced_out");
    expect(await storage.getObject("staging", job.stagingKey)).toEqual(PDF);
  });
});

describe("P1-RT9 uniq_reviews_submission_vote", () => {
  it("blocks a second pass vote, even under a different display alias, while deleted rows free the slot", async () => {
    await db.client.execute({
      sql: "INSERT INTO events (id, slug, title, category, created_at) VALUES ('e1','e-1','Event','powlshaw_main',?)",
      args: [NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO event_tracks (id, event_id, slug, name) VALUES ('t1','e1','main','Main')",
      args: [],
    });
    await db.client.execute({
      sql: "INSERT INTO works (id, slug, title, created_at) VALUES ('w1','w-1','Work',?)",
      args: [NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO event_submissions (id, event_id, track_id, work_id, initial_submitted_at) VALUES ('s1','e1','t1','w1',?)",
      args: [NOW],
    });
    await seedUser("u-voter");
    const insert = (id: string, alias: string, vote: string | null, deletedAt: string | null) =>
      db.client.execute({
        sql: "INSERT INTO reviews (id, event_id, track_id, submission_id, judge_display_name, reviewer_user_id, body_markdown, body_html, pass_vote, deleted_at, updated_at, created_at) VALUES (?, 'e1', 't1', 's1', ?, 'u-voter', 'md', '<p></p>', ?, ?, ?, ?)",
        args: [id, alias, vote, deletedAt, NOW, NOW],
      });
    await insert("r1", "alias-one", "pass", null);
    await expect(insert("r2", "alias-two", "pass", null)).rejects.toThrow(/UNIQUE/i);
    // A non-vote review from the same account for the same submission is allowed.
    await insert("r3", "alias-three", null, null);
    // Soft-deleting the first vote frees the slot.
    await db.client.execute("UPDATE reviews SET deleted_at = ? WHERE id = 'r1'", [NOW]);
    await insert("r4", "alias-four", "pass", null);
    const votes = await db.client.execute(
      "SELECT id FROM reviews WHERE submission_id = 's1' AND pass_vote IS NOT NULL AND deleted_at IS NULL",
    );
    expect(votes.rows.map((row) => row["id"])).toEqual(["r4"]);
  });
});

describe("P1-RT11 sovereign archive never leaks reviewer_user_id", () => {
  it("strips reviewer_user_id, voter_user_id, password_hash and claimed_by_user_id", async () => {
    const { writeSovereignArchive, sanitizeSovereignDump, dumpDatabase } =
      await import("../../apps/web/src/server/backup/bundle");
    await db.client.execute({
      sql: "INSERT INTO users (id, username, password_hash, role, status, created_at) VALUES ('u1','u1','SECRET-HASH','member','active',?)",
      args: [NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO authors (id, slug, display_name, claimed_by_user_id, created_at) VALUES ('a1','a-1','Author','u1',?)",
      args: [NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES ('s1','u1','TOKEN-HASH','2099-01-01T00:00:00.000Z',?)",
      args: [NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO events (id, slug, title, category, created_at) VALUES ('e1','e-1','Event','powlshaw_main',?)",
      args: [NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO event_tracks (id, event_id, slug, name) VALUES ('t1','e1','main','Main')",
      args: [],
    });
    await db.client.execute({
      sql: "INSERT INTO reviews (id, event_id, track_id, judge_display_name, reviewer_user_id, body_markdown, body_html, updated_at, created_at) VALUES ('r1','e1','t1','Free Alias','u1','md','<p></p>',?,?)",
      args: [NOW, NOW],
    });
    const dump = await dumpDatabase(db.client, NOW_DATE);
    const archive = sanitizeSovereignDump(dump, "20260101");
    const root = await tempDir("powlshaw-sol-sovereign-");
    const { path } = await writeSovereignArchive(archive, root);
    const bytes = await readFile(path, "utf8");
    expect(bytes).not.toContain("reviewer_user_id");
    expect(bytes).not.toContain("SECRET-HASH");
    expect(bytes).not.toContain("TOKEN-HASH");
    expect(bytes).not.toContain("claimed_by_user_id");
    expect(bytes).not.toContain("voter_user_id");
    // The cultural record itself survives: the free alias and body stay.
    expect(bytes).toContain("Free Alias");
  });
});

describe("P1-RT13 real ciphertext empty-target restore", () => {
  it("decrypts with a throwaway age identity into an empty DB and bucket, matching V6 tables and media", async () => {
    await db.client.execute({
      sql: "INSERT INTO users (id, username, password_hash, role, status, created_at) VALUES ('u1','u1','hash','member','active',?)",
      args: [NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO events (id, slug, title, category, created_at) VALUES ('e1','e-1','Event','powlshaw_main',?)",
      args: [NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO event_tracks (id, event_id, slug, name) VALUES ('t1','e1','main','Main')",
      args: [],
    });
    await db.client.execute({
      sql: "INSERT INTO works (id, slug, title, motif_tag, created_at) VALUES ('w1','w-1','Work','dawn',?)",
      args: [NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO event_submissions (id, event_id, track_id, work_id, initial_submitted_at) VALUES ('s1','e1','t1','w1',?)",
      args: [NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO reviews (id, event_id, track_id, submission_id, reviewer_user_id, body_markdown, body_html, pass_vote, updated_at, created_at) VALUES ('r1','e1','t1','s1','u1','md','<p></p>','pass',?,?)",
      args: [NOW, NOW],
    });
    await db.client.execute({
      sql: "INSERT INTO search_documents_fts(rowid, body_seg_tokens, body_bigram_tokens) VALUES (1, 'verification', 'verification')",
      args: [],
    });
    const root = await tempDir("powlshaw-sol-cipher-");
    const mediaDir = join(root, "media");
    await mkdir(join(mediaDir, "works/w1"), { recursive: true });
    const cipherMedia = Buffer.from([9, 8, 7, 6]);
    await writeFile(join(mediaDir, "works/w1/pic.png"), cipherMedia);
    const bundleDir = join(root, "bundle");
    await writeDisasterBundle({ client: db.client, bundleDir, mediaDir, now: NOW_DATE });
    expect(await readFile(join(bundleDir, "database.json"), "utf8")).toContain("pass_vote");

    const { identity, recipient } = generateAgeIdentity();
    const { writeEncryptedArtifact } = await import("../../apps/web/src/server/backup/archive");
    const artifactPath = join(root, "disaster.tar.zst.age");
    await writeEncryptedArtifact({ bundleDir, artifactPath, recipient });
    const sealed = await readFile(artifactPath);
    expect(sealed.includes(cipherMedia)).toBe(false);
    expect(sealed.subarray(0, 21).toString()).toBe("age-encryption.org/v1");

    const report = JSON.parse(
      execFileSync(
        process.execPath,
        [
          "--import",
          "./scripts/ts-run.mjs",
          "apps/web/scripts/restore-verify.ts",
          "--artifact",
          artifactPath,
          "--identity",
          identity,
          "--work-dir",
          join(root, "restore"),
          "--media-dir",
          join(root, "restored-media"),
        ],
        { encoding: "utf8", timeout: 30_000 },
      ),
    ) as {
      ok: boolean;
      tables: Record<string, number>;
      ftsAvailable: boolean;
      mediaVerified: number;
      errors: string[];
      mediaDir: string;
    };
    expect(report.errors).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.tables["works"]).toBe(1);
    expect(report.tables["reviews"]).toBe(1);
    expect(report.mediaVerified).toBe(1);
    expect(new Uint8Array(await readFile(join(report.mediaDir, "works/w1/pic.png")))).toEqual(
      new Uint8Array(cipherMedia),
    );
  });
});
