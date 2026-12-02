export const BUCKETS = ["staging", "media", "backups"] as const;
export type BucketName = (typeof BUCKETS)[number];

export function isBucketName(value: string): value is BucketName {
  return (BUCKETS as readonly string[]).includes(value);
}

export interface PutOptions {
  contentType: string;
  /** Exact byte length declared by the client; storage rejects mismatches. */
  contentLength?: number;
}

export interface StoredObject {
  bucket: BucketName;
  key: string;
  byteSize: number;
  sha256: string;
}

export interface PresignOptions {
  expiresInSeconds: number;
  contentLength?: number;
  contentType?: string;
}

export interface StorageProvider {
  readonly mode: "local" | "r2";
  putObject(
    bucket: BucketName,
    key: string,
    body: Uint8Array,
    options: PutOptions,
  ): Promise<StoredObject>;
  getObject(bucket: BucketName, key: string): Promise<Uint8Array | null>;
  headObject(bucket: BucketName, key: string): Promise<{ byteSize: number } | null>;
  deleteObject(bucket: BucketName, key: string): Promise<void>;
  signGetUrl(bucket: BucketName, key: string, expiresInSeconds: number): Promise<string>;
  signPutUrl(bucket: BucketName, key: string, options: PresignOptions): Promise<string>;
}

/** 01 §4 R4 — exactly these file names: pure random UUIDv4 + extension. */
export function randomMediaFileName(extension: string): string {
  const normalized = extension.replace(/^\./, "").toLowerCase();
  if (!/^[a-z0-9]{1,8}$/u.test(normalized)) {
    throw new Error(`invalid media extension: ${extension}`);
  }
  return `${crypto.randomUUID()}.${normalized}`;
}

export function assertSafeKey(key: string): string {
  const normalized = key.replace(/\\/g, "/").replace(/^\/+/, "");
  if (
    normalized.length === 0 ||
    normalized.split("/").some((part) => part === ".." || part === ".")
  ) {
    throw new Error(`unsafe storage key: ${key}`);
  }
  return normalized;
}
