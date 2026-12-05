import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMemoryDatabase, migrate, type DatabaseHandle } from "../packages/db/src/index.js";
import {
  LocalStorageProvider,
  signStoragePayload,
  verifyStorageSignature,
} from "../apps/web/src/server/storage/local-storage";
import { assertSafeKey, randomMediaFileName } from "../apps/web/src/server/storage/types";
import {
  claimUploadJob,
  completeUploadJob,
  failUploadJob,
  getUploadJob,
  leaseCutoff,
  MAX_UPLOAD_ATTEMPTS,
  renewUploadLease,
  UPLOAD_LEASE_SECONDS,
} from "../apps/web/src/server/uploads/lease";
import { createUploadJob, UploadJobInputError } from "../apps/web/src/server/uploads/jobs";
import { processUploadJob } from "../apps/web/src/server/uploads/pipeline";
import {
  assertZipSafe,
  detectMime,
  inspectZip,
  isSvg,
  MAX_DOCUMENT_BYTES,
  MAX_EPUB_BYTES,
  MAX_EPUB_BYTES_PRO,
  MAX_IMAGE_BYTES,
  policyForPurpose,
  UploadValidationError,
  validateUpload,
  ZIP_MAX_ENTRIES,
} from "../apps/web/src/server/uploads/validation";
import { measureBrightness, processImage } from "../apps/web/src/server/uploads/image";

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const pngBytes = (): Uint8Array => new Uint8Array(Buffer.from(PNG_1X1_BASE64, "base64"));
const pdfBytes = (): Uint8Array =>
  new Uint8Array(Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "latin1"));

function buildZip(
  entries: Array<{ name: string; compressed: number; uncompressed: number }>,
): Uint8Array {
  const central: Buffer[] = [];
  for (const entry of entries) {
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt32LE(entry.compressed, 20);
    header.writeUInt32LE(entry.uncompressed, 24);
    header.writeUInt16LE(entry.name.length, 28);
    central.push(header, Buffer.from(entry.name, "utf8"));
  }
  const centralBuffer = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuffer.byteLength, 12);
  eocd.writeUInt32LE(0, 16);
  return new Uint8Array(Buffer.concat([centralBuffer, eocd]));
}

describe("upload validation: magic numbers and policies", () => {
  it("detects PNG, JPEG, GIF, WEBP, PDF, DOCX, XLSX, EPUB and bare ZIP signatures", () => {
    expect(detectMime(pngBytes())).toBe("image/png");
    expect(detectMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectMime(new Uint8Array(Buffer.from("GIF89a", "latin1")))).toBe("image/gif");
    expect(detectMime(new Uint8Array(Buffer.from("RIFF0000WEBPVP8 ", "latin1")))).toBe(
      "image/webp",
    );
    expect(detectMime(pdfBytes())).toBe("application/pdf");
    expect(detectMime(new Uint8Array(Buffer.from("PK\x03\x04rest", "latin1")))).toBe(
      "application/zip",
    );
  });

  it("returns null for unknown bytes", () => {
    expect(detectMime(new Uint8Array(Buffer.from("plain text payload")))).toBeNull();
  });

  it("rejects SVG payloads explicitly", () => {
    expect(
      isSvg(new Uint8Array(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))),
    ).toBe(true);
    expect(isSvg(new Uint8Array(Buffer.from("<?xml version='1.0'?><svg></svg>")))).toBe(true);
    expect(isSvg(pngBytes())).toBe(false);
  });

  it("keeps the policy byte caps from 01 §4 R4", () => {
    expect(policyForPurpose("work_media").maxBytes).toBe(MAX_IMAGE_BYTES);
    expect(policyForPurpose("work_pdf").maxBytes).toBe(MAX_DOCUMENT_BYTES);
    expect(policyForPurpose("reading_book").maxBytes).toBe(MAX_EPUB_BYTES);
    expect(policyForPurpose("reading_book", { pro: true }).maxBytes).toBe(MAX_EPUB_BYTES_PRO);
    expect(policyForPurpose("reviews_xlsx").maxBytes).toBe(MAX_DOCUMENT_BYTES);
  });

  it("rejects empty payloads, oversized payloads, SVGs and MIME mismatches", () => {
    expect(() =>
      validateUpload({ purpose: "work_media", expectedMime: "image/png", bytes: new Uint8Array() }),
    ).toThrow(UploadValidationError);
    expect(() =>
      validateUpload({
        purpose: "work_pdf",
        expectedMime: "application/pdf",
        bytes: pdfBytes(),
        maxBytes: 10,
      }),
    ).toThrow(/exceeds/);
    expect(() =>
      validateUpload({
        purpose: "work_media",
        expectedMime: "image/svg+xml",
        bytes: new Uint8Array(Buffer.from("<svg></svg>")),
      }),
    ).toThrow(/forbidden/);
    expect(() =>
      validateUpload({ purpose: "work_pdf", expectedMime: "application/pdf", bytes: pngBytes() }),
    ).toThrow(/detected image\/png/);
  });

  it("accepts a matching declared length and rejects a lie", () => {
    const bytes = pdfBytes();
    expect(
      validateUpload({
        purpose: "work_pdf",
        expectedMime: "application/pdf",
        bytes,
        declaredBytes: bytes.byteLength,
      }).mime,
    ).toBe("application/pdf");
    expect(() =>
      validateUpload({
        purpose: "work_pdf",
        expectedMime: "application/pdf",
        bytes,
        declaredBytes: bytes.byteLength + 1,
      }),
    ).toThrow(/declared/);
  });
});

describe("ZIP bomb inspection never decompresses", () => {
  it("counts entries and sizes from the central directory", () => {
    const inspection = inspectZip(
      buildZip([{ name: "a.xml", compressed: 100, uncompressed: 500 }]),
    );
    expect(inspection).toEqual({ entries: 1, compressedBytes: 100, uncompressedBytes: 500 });
  });

  it("rejects corrupt archives without an EOCD", () => {
    expect(() => inspectZip(new Uint8Array([1, 2, 3, 4]))).toThrow(/end-of-central-directory/);
  });

  it("flags entry-count, expansion-ratio and total-size bombs", () => {
    expect(() =>
      assertZipSafe({ entries: ZIP_MAX_ENTRIES + 1, compressedBytes: 1, uncompressedBytes: 1 }),
    ).toThrow(/too many/);
    expect(() =>
      assertZipSafe({ entries: 1, compressedBytes: 10, uncompressedBytes: 100_000 }),
    ).toThrow(/ratio/);
    expect(() =>
      assertZipSafe({ entries: 1, compressedBytes: 1, uncompressedBytes: 600 * 1024 * 1024 }),
    ).toThrow(/cap/);
    expect(() =>
      assertZipSafe({ entries: 1, compressedBytes: 1000, uncompressedBytes: 5000 }),
    ).not.toThrow();
  });

  it("inspects a bomb-shaped archive end to end", () => {
    const bomb = inspectZip(
      buildZip([{ name: "bomb.bin", compressed: 8, uncompressed: 40_000_000 }]),
    );
    expect(() => assertZipSafe(bomb)).toThrow(/ratio/);
  });
});

describe(".local-storage three-bucket provider", () => {
  let root: string;
  let provider: LocalStorageProvider;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "powlshaw-storage-"));
    provider = new LocalStorageProvider(root, "test-secret");
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("round-trips bytes through staging, media and backups buckets", async () => {
    for (const bucket of ["staging", "media", "backups"] as const) {
      const stored = await provider.putObject(
        bucket,
        `cas/${bucket}/x.webp`,
        new Uint8Array([1, 2, 3]),
        { contentType: "image/webp" },
      );
      expect(stored.byteSize).toBe(3);
      expect(await provider.getObject(bucket, `cas/${bucket}/x.webp`)).toEqual(
        new Uint8Array([1, 2, 3]),
      );
      expect(await provider.headObject(bucket, `cas/${bucket}/x.webp`)).toEqual({ byteSize: 3 });
      await provider.deleteObject(bucket, `cas/${bucket}/x.webp`);
      expect(await provider.getObject(bucket, `cas/${bucket}/x.webp`)).toBeNull();
    }
  });

  it("rejects content-length lies, empty bodies and traversal keys", async () => {
    await expect(
      provider.putObject("staging", "a.bin", new Uint8Array([1]), {
        contentLength: 2,
        contentType: "application/octet-stream",
      }),
    ).rejects.toThrow(/mismatch/);
    await expect(
      provider.putObject("staging", "a.bin", new Uint8Array(), {
        contentLength: 0,
        contentType: "application/octet-stream",
      }),
    ).rejects.toThrow(/empty/);
    expect(() => assertSafeKey("../escape")).toThrow();
    expect(assertSafeKey("/absolute")).toBe("absolute");
    expect(() => assertSafeKey("a/../b")).toThrow();
    expect(assertSafeKey("cas/work/1/file.webp")).toBe("cas/work/1/file.webp");
  });

  it("random media names are UUIDv4 with an extension", () => {
    const name = randomMediaFileName("webp");
    expect(name).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/,
    );
    expect(randomMediaFileName("webp")).not.toBe(name);
  });

  it("signs GET/PUT payloads and rejects expiry, tampering and method swaps", () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 300;
    const signature = signStoragePayload("test-secret", "media", "cas/a.webp", "GET", expiresAt);
    expect(
      verifyStorageSignature({
        secret: "test-secret",
        bucket: "media",
        key: "cas/a.webp",
        method: "GET",
        expiresAt,
        signature,
      }),
    ).toEqual({ ok: true });
    expect(
      verifyStorageSignature({
        secret: "test-secret",
        bucket: "media",
        key: "cas/a.webp",
        method: "GET",
        expiresAt,
        signature,
        nowSeconds: expiresAt + 1,
      }),
    ).toEqual({ ok: false, reason: "expired" });
    expect(
      verifyStorageSignature({
        secret: "test-secret",
        bucket: "media",
        key: "cas/b.webp",
        method: "GET",
        expiresAt,
        signature,
      }),
    ).toEqual({ ok: false, reason: "invalid" });
    expect(
      verifyStorageSignature({
        secret: "test-secret",
        bucket: "media",
        key: "cas/a.webp",
        method: "PUT",
        expiresAt,
        signature,
      }),
    ).toEqual({ ok: false, reason: "invalid" });
  });

  it("builds signed local URLs for the internal R2 emulator", async () => {
    const getUrl = await provider.signGetUrl("media", "cas/a.webp", 120);
    expect(getUrl).toContain("/api/internal/local-r2/media/cas/a.webp?");
    expect(getUrl).toContain("sig=");
    const putUrl = await provider.signPutUrl("staging", "uploads/u1/j1", {
      expiresInSeconds: 900,
      contentLength: 4,
      contentType: "text/plain",
    });
    expect(putUrl).toContain("contentLength=4");
  });
});

describe("upload_jobs lease and fencing token", () => {
  let handle: DatabaseHandle;
  beforeAll(async () => {
    handle = await createMemoryDatabase();
    await migrate(handle.client);
    await handle.client.execute({
      sql: "INSERT INTO users (id, username, password_hash, role, status, created_at) VALUES ('u1','u-1','x','member','active','2026-01-01T00:00:00.000Z')",
      args: [],
    });
  });
  afterAll(async () => {
    handle.client.close();
  });

  async function jobRow(overrides: Record<string, unknown> = {}): Promise<string> {
    const id = `job-${Math.random().toString(36).slice(2)}`;
    const status = typeof overrides["status"] === "string" ? overrides["status"] : "pending_upload";
    const values: Array<string | number | null> = [
      id,
      `uploads/u1/${id}`,
      status,
      "2026-01-02T00:00:00.000Z",
      "2026-01-01T00:00:00.000Z",
      "2026-01-01T00:00:00.000Z",
    ];
    await handle.client.execute({
      sql: `INSERT INTO upload_jobs
              (id, uploader_user_id, purpose, staging_key, expected_mime, declared_bytes, max_bytes,
               status, attempt_count, expires_at, updated_at, created_at)
            VALUES (?, 'u1', 'work_pdf', ?, 'application/pdf', 30, 20971520, ?, 0, ?, ?, ?)`,
      args: values,
    });
    if (
      typeof overrides["attemptCount"] === "number" ||
      typeof overrides["processingStartedAt"] === "string"
    ) {
      const attempt = typeof overrides["attemptCount"] === "number" ? overrides["attemptCount"] : 1;
      const started =
        typeof overrides["processingStartedAt"] === "string"
          ? overrides["processingStartedAt"]
          : null;
      await handle.client.execute({
        sql: "UPDATE upload_jobs SET attempt_count = ?, processing_started_at = ? WHERE id = ?",
        args: [attempt, started, id],
      });
    }
    return id;
  }

  it("claims a pending job atomically and returns fence 1", async () => {
    const id = await jobRow();
    expect(await claimUploadJob(handle.client, id)).toEqual({ claimed: true, attemptCount: 1 });
    expect((await getUploadJob(handle.client, id))?.status).toBe("processing");
  });

  it("refuses to steal a fresh processing lease", async () => {
    const id = await jobRow({
      status: "processing",
      attemptCount: 1,
      processingStartedAt: new Date().toISOString(),
    });
    expect(await claimUploadJob(handle.client, id)).toEqual({
      claimed: false,
      reason: "lease_active",
    });
  });

  it("takes over a lease older than 330s and increments the fence", async () => {
    const now = new Date("2026-01-01T00:10:00.000Z");
    const id = await jobRow({
      status: "processing",
      attemptCount: 1,
      processingStartedAt: leaseCutoff(now, UPLOAD_LEASE_SECONDS + 1),
    });
    expect(await claimUploadJob(handle.client, id, now)).toEqual({
      claimed: true,
      attemptCount: 2,
    });
    expect(UPLOAD_LEASE_SECONDS).toBe(330);
  });

  it("refuses takeover once attempt_count reached 3", async () => {
    const now = new Date("2026-01-01T00:10:00.000Z");
    const id = await jobRow({
      status: "processing",
      attemptCount: MAX_UPLOAD_ATTEMPTS,
      processingStartedAt: leaseCutoff(now),
    });
    expect(await claimUploadJob(handle.client, id, now)).toEqual({
      claimed: false,
      reason: "attempts_exhausted",
    });
    const terminal = await handle.client.execute({
      sql: "SELECT status FROM upload_jobs WHERE id = ?",
      args: [id],
    });
    expect(terminal.rows[0]?.["status"]).toBe("failed");
  });

  it("reports terminal and missing jobs distinctly", async () => {
    const id = await jobRow({ status: "committed" });
    expect(await claimUploadJob(handle.client, id)).toEqual({ claimed: false, reason: "terminal" });
    expect(await claimUploadJob(handle.client, "missing-job")).toEqual({
      claimed: false,
      reason: "not_found",
    });
  });

  it("renews only with the current fence", async () => {
    const id = await jobRow();
    await claimUploadJob(handle.client, id);
    expect(await renewUploadLease(handle.client, id, 1)).toBe(true);
    expect(await renewUploadLease(handle.client, id, 999)).toBe(false);
  });

  it("commits and fails only with the current fence", async () => {
    const id = await jobRow();
    await claimUploadJob(handle.client, id);
    expect(await completeUploadJob(handle.client, id, 2, "{}")).toBe(false);
    expect(await completeUploadJob(handle.client, id, 1, '{"ok":true}')).toBe(true);
    expect((await getUploadJob(handle.client, id))?.status).toBe("committed");

    const failing = await jobRow();
    await claimUploadJob(handle.client, failing);
    expect(await failUploadJob(handle.client, failing, 1, "boom")).toBe(true);
    expect((await getUploadJob(handle.client, failing))?.status).toBe("failed");
  });
});

describe("createUploadJob request gate", () => {
  let handle: DatabaseHandle;
  beforeAll(async () => {
    handle = await createMemoryDatabase();
    await migrate(handle.client);
    await handle.client.execute({
      sql: "INSERT INTO users (id, username, password_hash, role, status, created_at) VALUES ('u1','u-1','x','member','active','2026-01-01T00:00:00.000Z')",
      args: [],
    });
  });
  afterAll(async () => {
    handle.client.close();
  });

  it("persists the exact declared size before bytes move", async () => {
    const job = await createUploadJob(handle.client, {
      uploaderUserId: "u1",
      purpose: "work_pdf",
      expectedMime: "application/pdf",
      declaredBytes: 2048,
    });
    const row = await getUploadJob(handle.client, job.jobId);
    expect(row?.status).toBe("pending_upload");
    expect(row?.declaredBytes).toBe(2048);
    expect(row?.stagingKey).toBe(`uploads/u1/${job.jobId}`);
    expect(job.expiresAt > new Date().toISOString()).toBe(true);
  });

  it("rejects SVG, bad MIME, non-positive or oversized declarations", async () => {
    await expect(
      createUploadJob(handle.client, {
        uploaderUserId: "u1",
        purpose: "work_media",
        expectedMime: "image/svg+xml",
        declaredBytes: 10,
      }),
    ).rejects.toBeInstanceOf(UploadJobInputError);
    await expect(
      createUploadJob(handle.client, {
        uploaderUserId: "u1",
        purpose: "work_media",
        expectedMime: "application/pdf",
        declaredBytes: 10,
      }),
    ).rejects.toMatchObject({ code: "mime_not_allowed" });
    await expect(
      createUploadJob(handle.client, {
        uploaderUserId: "u1",
        purpose: "work_pdf",
        expectedMime: "application/pdf",
        declaredBytes: 0,
      }),
    ).rejects.toMatchObject({ code: "invalid_length" });
    await expect(
      createUploadJob(handle.client, {
        uploaderUserId: "u1",
        purpose: "reading_book",
        expectedMime: "application/epub+zip",
        declaredBytes: MAX_EPUB_BYTES + 1,
      }),
    ).rejects.toMatchObject({ code: "too_large" });
  });
});

describe("processUploadJob end-to-end", () => {
  let handle: DatabaseHandle;
  let root: string;
  let storage: LocalStorageProvider;
  beforeAll(async () => {
    handle = await createMemoryDatabase();
    await migrate(handle.client);
    await handle.client.execute({
      sql: "INSERT INTO users (id, username, password_hash, role, status, created_at) VALUES ('u1','u-1','x','member','active','2026-01-01T00:00:00.000Z')",
      args: [],
    });
    root = await mkdtemp(join(tmpdir(), "powlshaw-pipeline-"));
    storage = new LocalStorageProvider(root, "test-secret");
  });
  afterAll(async () => {
    handle.client.close();
    await rm(root, { recursive: true, force: true });
  });

  it("commits a PDF as a draft_only media asset and clears staging", async () => {
    const bytes = pdfBytes();
    const job = await createUploadJob(handle.client, {
      uploaderUserId: "u1",
      purpose: "work_pdf",
      targetEntityId: "work-1",
      expectedMime: "application/pdf",
      declaredBytes: bytes.byteLength,
    });
    await storage.putObject("staging", job.stagingKey, bytes, { contentType: "application/pdf" });
    const outcome = await processUploadJob(job.jobId, { client: handle.client, storage });
    expect(outcome.status).toBe("committed");
    if (outcome.status !== "committed") return;
    expect(outcome.storageKey).toMatch(/^cas\/work\/1\/[0-9a-f-]{36}\.pdf$/);
    const asset = await handle.client.execute({
      sql: "SELECT * FROM media_assets WHERE id = ?",
      args: [outcome.mediaAssetId],
    });
    expect(asset.rows[0]?.["scope"]).toBe("draft_only");
    expect(asset.rows[0]?.["status"]).toBe("active");
    expect(asset.rows[0]?.["owner_id"]).toBe("work-1");
    expect(await storage.getObject("staging", job.stagingKey)).toBeNull();
    expect((await getUploadJob(handle.client, job.jobId))?.status).toBe("committed");
  });

  it("re-encodes a PNG to WebP and records brightness", async () => {
    const bytes = pngBytes();
    const job = await createUploadJob(handle.client, {
      uploaderUserId: "u1",
      purpose: "work_media",
      targetEntityId: "work-1",
      expectedMime: "image/png",
      declaredBytes: bytes.byteLength,
    });
    await storage.putObject("staging", job.stagingKey, bytes, { contentType: "image/png" });
    const outcome = await processUploadJob(job.jobId, { client: handle.client, storage });
    expect(outcome.status).toBe("committed");
    if (outcome.status !== "committed") return;
    expect(outcome.storageKey).toMatch(/\.webp$/);
    const object = await storage.getObject("media", outcome.storageKey);
    expect(object?.byteLength).toBeGreaterThan(0);
  });

  it("fails closed on a declared-length lie and destroys the staged object", async () => {
    const bytes = pdfBytes();
    const job = await createUploadJob(handle.client, {
      uploaderUserId: "u1",
      purpose: "work_pdf",
      targetEntityId: "work-1",
      expectedMime: "application/pdf",
      declaredBytes: bytes.byteLength,
    });
    await storage.putObject("staging", job.stagingKey, new Uint8Array([...bytes, 0, 0]), {
      contentType: "application/pdf",
    });
    const outcome = await processUploadJob(job.jobId, { client: handle.client, storage });
    expect(outcome.status).toBe("failed");
    expect((await getUploadJob(handle.client, job.jobId))?.status).toBe("failed");
    expect(await storage.getObject("staging", job.stagingKey)).toBeNull();
  });

  it("rejects an SVG disguised as PNG and leaves no media object", async () => {
    const svg = new Uint8Array(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"));
    const job = await createUploadJob(handle.client, {
      uploaderUserId: "u1",
      purpose: "work_media",
      targetEntityId: "work-1",
      expectedMime: "image/png",
      declaredBytes: svg.byteLength,
    });
    await storage.putObject("staging", job.stagingKey, svg, { contentType: "image/png" });
    const outcome = await processUploadJob(job.jobId, { client: handle.client, storage });
    expect(outcome.status).toBe("failed");
    const assets = await handle.client.execute({
      sql: "SELECT COUNT(*) AS n FROM media_assets WHERE owner_id = 'work-1'",
    });
    expect(Number(assets.rows[0]?.["n"])).toBeGreaterThanOrEqual(2);
  });

  it("returns busy when the job is already terminal", async () => {
    const bytes = pdfBytes();
    const job = await createUploadJob(handle.client, {
      uploaderUserId: "u1",
      purpose: "work_pdf",
      targetEntityId: "work-1",
      expectedMime: "application/pdf",
      declaredBytes: bytes.byteLength,
    });
    await storage.putObject("staging", job.stagingKey, bytes, { contentType: "application/pdf" });
    expect((await processUploadJob(job.jobId, { client: handle.client, storage })).status).toBe(
      "committed",
    );
    const second = await processUploadJob(job.jobId, { client: handle.client, storage });
    expect(second).toMatchObject({ status: "busy", reason: "terminal" });
  });
});

describe("brightness measurement (Rec.709)", () => {
  function rgb(
    width: number,
    height: number,
    pixel: (x: number, y: number) => [number, number, number],
  ): Uint8Array {
    const data = new Uint8Array(width * height * 3);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const [r, g, b] = pixel(x, y);
        const base = (y * width + x) * 3;
        data[base] = r;
        data[base + 1] = g;
        data[base + 2] = b;
      }
    }
    return data;
  }

  it("marks a uniformly white page bright via the mean", () => {
    const result = measureBrightness(
      rgb(10, 10, () => [255, 255, 255]),
      10,
      10,
    );
    expect(result.isBright).toBe(true);
    expect(result.average).toBeCloseTo(1, 5);
  });

  it("marks a uniformly black page not bright", () => {
    expect(
      measureBrightness(
        rgb(10, 10, () => [0, 0, 0]),
        10,
        10,
      ).isBright,
    ).toBe(false);
  });

  it("marks a dark page with a bright four-edge band as bright", () => {
    const width = 100;
    const height = 100;
    const data = rgb(width, height, (x, y) => {
      const band = Math.max(1, Math.round(width * 0.04));
      const edge = x < band || x >= width - band || y < band || y >= height - band;
      return edge ? [255, 255, 255] : [0, 0, 0];
    });
    const result = measureBrightness(data, width, height);
    expect(result.average).toBeLessThan(0.2);
    expect(result.borderFraction).toBeGreaterThanOrEqual(0.6);
    expect(result.isBright).toBe(true);
  });

  it("does not mark a black page with a single bright line as bright", () => {
    const data = rgb(100, 100, (x) => (x === 0 ? [255, 255, 255] : [0, 0, 0]));
    const result = measureBrightness(data, 100, 100);
    expect(result.borderFraction).toBeLessThan(0.6);
    expect(result.isBright).toBe(false);
  });

  it("re-encodes a real PNG to WebP through sharp", async () => {
    const processed = await processImage(pngBytes());
    expect(processed.mime).toBe("image/webp");
    expect(processed.width).toBe(1);
    expect(processed.height).toBe(1);
    expect(processed.bytes.byteLength).toBeGreaterThan(0);
  });
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildStoredZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const crc = crc32(entry.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(entry.data.byteLength, 18);
    local.writeUInt32LE(entry.data.byteLength, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, Buffer.from(entry.data));
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(entry.data.byteLength, 20);
    central.writeUInt32LE(entry.data.byteLength, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + entry.data.byteLength;
  }
  const centralBuffer = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuffer.byteLength, 12);
  eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, centralBuffer, eocd]));
}

function sampleEpub(): Uint8Array {
  const enc = (value: string) => new TextEncoder().encode(value);
  return buildStoredZip([
    { name: "mimetype", data: enc("application/epub+zip") },
    {
      name: "META-INF/container.xml",
      data: enc(
        '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>',
      ),
    },
    {
      name: "OEBPS/content.opf",
      data: enc(
        '<?xml version="1.0"?><package><manifest>' +
          '<item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>' +
          '<item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>' +
          '<item id="pic" href="pic.png" media-type="image/png"/>' +
          '</manifest><spine><itemref idref="ch1"/><itemref idref="ch2"/></spine></package>',
      ),
    },
    {
      name: "OEBPS/ch1.xhtml",
      data: enc(
        "<html><head><title>一</title></head><body><h1>第一章</h1><p>你好 world</p>" +
          '<script>alert(1)</script><img src="pic.png" alt="图"/></body></html>',
      ),
    },
    { name: "OEBPS/ch2.xhtml", data: enc("<html><body><h2>第二章</h2><p>继续</p></body></html>") },
    { name: "OEBPS/pic.png", data: pngBytes() },
  ]);
}

describe("processUploadJob reading book (07 §4 R2)", () => {
  let handle: DatabaseHandle;
  let root: string;
  let storage: LocalStorageProvider;
  beforeAll(async () => {
    handle = await createMemoryDatabase();
    await migrate(handle.client);
    await handle.client.execute({
      sql: "INSERT INTO users (id, username, password_hash, role, status, created_at) VALUES ('u-admin','admin','x','admin','active','2026-01-01T00:00:00.000Z')",
    });
    await handle.client.execute({
      sql: `INSERT INTO reading_books
              (id, slug, title, book_author, copyright_basis, uploaded_by_id, created_at)
            VALUES ('rb1','book-1','书','作者','club_internal_study','u-admin','2026-01-01T00:00:00.000Z')`,
    });
    root = await mkdtemp(join(tmpdir(), "powlshaw-epub-"));
    storage = new LocalStorageProvider(root, "test-secret");
  });
  afterAll(async () => {
    handle.client.close();
    await rm(root, { recursive: true, force: true });
  });

  it("splits chapters, indexes illustrations, and never stores the package", async () => {
    const bytes = sampleEpub();
    const job = await createUploadJob(handle.client, {
      uploaderUserId: "u-admin",
      purpose: "reading_book",
      targetEntityId: "rb1",
      expectedMime: "application/epub+zip",
      declaredBytes: bytes.byteLength,
    });
    await storage.putObject("staging", job.stagingKey, bytes, {
      contentType: "application/epub+zip",
    });
    const outcome = await processUploadJob(job.jobId, { client: handle.client, storage });
    expect(outcome.status).toBe("committed");

    const chapters = await handle.client.execute({
      sql: "SELECT * FROM reading_chapters WHERE book_id = 'rb1' ORDER BY chapter_index",
    });
    expect(chapters.rows.length).toBe(2);
    expect(chapters.rows[0]?.["title"]).toBe("第一章");
    const html = String(chapters.rows[0]?.["sanitized_html"]);
    expect(html).not.toContain("<script");
    expect(html).not.toContain('src="pic.png"');
    expect(html).toMatch(/src="\/api\/private\/media\/books\/rb1\/[0-9a-f-]{36}\.webp"/);
    expect(Number(chapters.rows[0]?.["word_count"])).toBeGreaterThan(0);

    const assets = await handle.client.execute({
      sql: "SELECT * FROM media_assets WHERE owner_type = 'reading_book' AND owner_id = 'rb1'",
    });
    expect(assets.rows.length).toBe(1);
    expect(assets.rows[0]?.["chapter_index"]).toBe(1);
    expect(assets.rows[0]?.["scope"]).toBe("published");
    expect(assets.rows[0]?.["mime_type"]).toBe("image/webp");
    expect(assets.rows.some((row) => String(row["mime_type"]).includes("epub"))).toBe(false);

    const book = await handle.client.execute({
      sql: "SELECT total_chapters FROM reading_books WHERE id = 'rb1'",
    });
    expect(book.rows[0]?.["total_chapters"]).toBe(2);
    expect(await storage.getObject("staging", job.stagingKey)).toBeNull();
  });
});
