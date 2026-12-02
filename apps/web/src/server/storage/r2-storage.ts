import { createHash } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  assertSafeKey,
  type BucketName,
  type PresignOptions,
  type PutOptions,
  type StorageProvider,
  type StoredObject,
} from "./types";

export interface R2Config {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  buckets: Record<BucketName, string>;
  region?: string;
}

export function r2ConfigFromEnv(env: NodeJS.ProcessEnv = process.env): R2Config | null {
  const endpoint = env["R2_ENDPOINT"];
  const accessKeyId = env["R2_ACCESS_KEY_ID"];
  const secretAccessKey = env["R2_SECRET_ACCESS_KEY"];
  const staging = env["R2_BUCKET_STAGING"];
  const media = env["R2_BUCKET_MEDIA"];
  const backups = env["R2_BUCKET_BACKUPS"];
  if (!endpoint || !accessKeyId || !secretAccessKey || !staging || !media || !backups) return null;
  return {
    endpoint,
    accessKeyId,
    secretAccessKey,
    buckets: { staging, media, backups },
    ...(env["R2_REGION"] ? { region: env["R2_REGION"] } : {}),
  };
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Production cloud mode: Cloudflare R2 through the S3 API. */
export class R2StorageProvider implements StorageProvider {
  readonly mode = "r2" as const;
  private readonly client: S3Client;
  private readonly config: R2Config;

  constructor(config: R2Config) {
    this.config = config;
    this.client = new S3Client({
      region: config.region ?? "auto",
      endpoint: config.endpoint,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    });
  }

  private bucketName(bucket: BucketName): string {
    return this.config.buckets[bucket];
  }

  async putObject(
    bucket: BucketName,
    key: string,
    body: Uint8Array,
    options: PutOptions,
  ): Promise<StoredObject> {
    const safeKey = assertSafeKey(key);
    if (options.contentLength !== undefined && options.contentLength !== body.byteLength) {
      throw new Error(
        `content-length mismatch: declared ${options.contentLength}, received ${body.byteLength}`,
      );
    }
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucketName(bucket),
        Key: safeKey,
        Body: body,
        ContentType: options.contentType,
        ContentLength: body.byteLength,
      }),
    );
    return { bucket, key: safeKey, byteSize: body.byteLength, sha256: sha256Hex(body) };
  }

  async getObject(bucket: BucketName, key: string): Promise<Uint8Array | null> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucketName(bucket), Key: assertSafeKey(key) }),
      );
      if (!result.Body) return null;
      return await result.Body.transformToByteArray();
    } catch {
      return null;
    }
  }

  async headObject(bucket: BucketName, key: string): Promise<{ byteSize: number } | null> {
    try {
      const result = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucketName(bucket), Key: assertSafeKey(key) }),
      );
      return { byteSize: Number(result.ContentLength ?? 0) };
    } catch {
      return null;
    }
  }

  async deleteObject(bucket: BucketName, key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucketName(bucket), Key: assertSafeKey(key) }),
    );
  }

  async signGetUrl(bucket: BucketName, key: string, expiresInSeconds: number): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucketName(bucket), Key: assertSafeKey(key) }),
      { expiresIn: Math.min(expiresInSeconds, 3600) },
    );
  }

  async signPutUrl(bucket: BucketName, key: string, options: PresignOptions): Promise<string> {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucketName(bucket),
        Key: assertSafeKey(key),
        ...(options.contentType ? { ContentType: options.contentType } : {}),
        ...(options.contentLength !== undefined ? { ContentLength: options.contentLength } : {}),
      }),
      { expiresIn: Math.min(options.expiresInSeconds, 3600) },
    );
  }
}
