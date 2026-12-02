import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  assertSafeKey,
  type BucketName,
  type PresignOptions,
  type PutOptions,
  type StorageProvider,
  type StoredObject,
} from "./types";

export const DEFAULT_LOCAL_STORAGE_ROOT = resolve(
  process.env["POWLSHAW_LOCAL_STORAGE_DIR"] ?? resolve(process.cwd(), ".local-storage"),
);

export function storageSigningSecret(): string {
  return process.env["STORAGE_SIGNING_SECRET"] ?? "powlshaw-local-storage-secret";
}

export function signStoragePayload(
  secret: string,
  bucket: string,
  key: string,
  method: "GET" | "PUT",
  expiresAt: number,
): string {
  return createHmac("sha256", secret)
    .update(`${bucket}:${key}:${method}:${expiresAt}`)
    .digest("hex");
}

export function verifyStorageSignature(input: {
  secret: string;
  bucket: string;
  key: string;
  method: "GET" | "PUT";
  expiresAt: number;
  signature: string;
  nowSeconds?: number;
}): { ok: true } | { ok: false; reason: "expired" | "invalid" } {
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(input.expiresAt) || input.expiresAt < now)
    return { ok: false, reason: "expired" };
  const expected = Buffer.from(
    signStoragePayload(input.secret, input.bucket, input.key, input.method, input.expiresAt),
    "hex",
  );
  let provided: Buffer;
  try {
    provided = Buffer.from(input.signature, "hex");
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true };
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Local stand-in for the three R2 buckets (01 §3.2 dual mode). */
export class LocalStorageProvider implements StorageProvider {
  readonly mode = "local" as const;
  readonly root: string;
  readonly secret: string;

  constructor(root = DEFAULT_LOCAL_STORAGE_ROOT, secret = storageSigningSecret()) {
    this.root = resolve(root);
    this.secret = secret;
  }

  private pathFor(bucket: BucketName, key: string): string {
    return join(this.root, bucket, assertSafeKey(key));
  }

  async putObject(
    bucket: BucketName,
    key: string,
    body: Uint8Array,
    options: PutOptions,
  ): Promise<StoredObject> {
    if (options.contentLength !== undefined && options.contentLength !== body.byteLength) {
      throw new Error(
        `content-length mismatch: declared ${options.contentLength}, received ${body.byteLength}`,
      );
    }
    if (body.byteLength === 0) throw new Error("empty uploads are rejected");
    const path = this.pathFor(bucket, key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
    return { bucket, key: assertSafeKey(key), byteSize: body.byteLength, sha256: sha256Hex(body) };
  }

  async getObject(bucket: BucketName, key: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await readFile(this.pathFor(bucket, key)));
    } catch {
      return null;
    }
  }

  async headObject(bucket: BucketName, key: string): Promise<{ byteSize: number } | null> {
    try {
      const info = await stat(this.pathFor(bucket, key));
      return { byteSize: info.size };
    } catch {
      return null;
    }
  }

  async deleteObject(bucket: BucketName, key: string): Promise<void> {
    await rm(this.pathFor(bucket, key), { force: true });
  }

  private buildUrl(
    bucket: BucketName,
    key: string,
    method: "GET" | "PUT",
    expiresInSeconds: number,
  ): string {
    const expiresAt = Math.floor(Date.now() / 1000) + Math.max(1, Math.min(expiresInSeconds, 3600));
    const safeKey = assertSafeKey(key);
    const signature = signStoragePayload(this.secret, bucket, safeKey, method, expiresAt);
    const encoded = safeKey
      .split("/")
      .map((part) => encodeURIComponent(part))
      .join("/");
    const query = new URLSearchParams({ expires: String(expiresAt), sig: signature });
    return `/api/internal/local-r2/${bucket}/${encoded}?${query.toString()}`;
  }

  async signGetUrl(bucket: BucketName, key: string, expiresInSeconds: number): Promise<string> {
    return this.buildUrl(bucket, key, "GET", expiresInSeconds);
  }

  async signPutUrl(bucket: BucketName, key: string, options: PresignOptions): Promise<string> {
    const base = this.buildUrl(bucket, key, "PUT", options.expiresInSeconds);
    if (options.contentLength === undefined) return base;
    const separator = base.includes("?") ? "&" : "?";
    return `${base}${separator}contentLength=${options.contentLength}`;
  }
}
