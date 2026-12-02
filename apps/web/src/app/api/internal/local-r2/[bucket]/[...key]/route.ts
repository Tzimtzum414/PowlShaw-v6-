import { NextResponse } from "next/server";
import {
  LocalStorageProvider,
  DEFAULT_LOCAL_STORAGE_ROOT,
  storageSigningSecret,
  verifyStorageSignature,
} from "../../../../../../server/storage/local-storage";
import { isBucketName } from "../../../../../../server/storage/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_LOCAL_PUT_BYTES = 50 * 1024 * 1024;

const CONTENT_TYPES: Record<string, string> = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  pdf: "application/pdf",
  epub: "application/epub+zip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  json: "application/json",
};

function contentTypeFor(key: string): string {
  const extension = key.split(".").pop()?.toLowerCase() ?? "";
  return CONTENT_TYPES[extension] ?? "application/octet-stream";
}

interface RouteContext {
  params: Promise<{ bucket: string; key: string[] }>;
}

/** Local R2 emulation: signed PUT with an exact byte count, signed GET. */
export async function PUT(request: Request, context: RouteContext): Promise<Response> {
  const { bucket, key } = await context.params;
  const storageKey = key.map((part) => decodeURIComponent(part)).join("/");
  if (!isBucketName(bucket)) return NextResponse.json({ error: "unknown_bucket" }, { status: 404 });

  const url = new URL(request.url);
  const expires = Number(url.searchParams.get("expires"));
  const signature = url.searchParams.get("sig") ?? "";
  const verified = verifyStorageSignature({
    secret: storageSigningSecret(),
    bucket,
    key: storageKey,
    method: "PUT",
    expiresAt: expires,
    signature,
  });
  if (!verified.ok) return NextResponse.json({ error: verified.reason }, { status: 403 });

  const body = new Uint8Array(await request.arrayBuffer());
  if (body.byteLength === 0) return NextResponse.json({ error: "empty_body" }, { status: 400 });
  if (body.byteLength > MAX_LOCAL_PUT_BYTES) {
    return NextResponse.json({ error: "too_large" }, { status: 413 });
  }
  const headerLength = request.headers.get("content-length");
  if (headerLength !== null && Number(headerLength) !== body.byteLength) {
    return NextResponse.json({ error: "length_mismatch" }, { status: 400 });
  }
  const declared = url.searchParams.get("contentLength");
  if (declared !== null && Number(declared) !== body.byteLength) {
    return NextResponse.json({ error: "length_mismatch" }, { status: 400 });
  }

  const provider = new LocalStorageProvider(DEFAULT_LOCAL_STORAGE_ROOT);
  const stored = await provider.putObject(bucket, storageKey, body, {
    contentType: request.headers.get("content-type") ?? contentTypeFor(storageKey),
    contentLength: body.byteLength,
  });
  return NextResponse.json(
    { key: stored.key, byteSize: stored.byteSize, sha256: stored.sha256 },
    { status: 201 },
  );
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const { bucket, key } = await context.params;
  const storageKey = key.map((part) => decodeURIComponent(part)).join("/");
  if (!isBucketName(bucket)) return NextResponse.json({ error: "unknown_bucket" }, { status: 404 });

  const url = new URL(request.url);
  const expires = Number(url.searchParams.get("expires"));
  const signature = url.searchParams.get("sig") ?? "";
  const verified = verifyStorageSignature({
    secret: storageSigningSecret(),
    bucket,
    key: storageKey,
    method: "GET",
    expiresAt: expires,
    signature,
  });
  if (!verified.ok) return NextResponse.json({ error: verified.reason }, { status: 403 });

  const provider = new LocalStorageProvider(DEFAULT_LOCAL_STORAGE_ROOT);
  const bytes = await provider.getObject(bucket, storageKey);
  if (!bytes) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const payload = new Uint8Array(bytes.byteLength);
  payload.set(bytes);
  return new Response(payload.buffer, {
    status: 200,
    headers: {
      "content-type": contentTypeFor(storageKey),
      "content-length": String(bytes.byteLength),
      "cache-control": "private, no-store",
    },
  });
}
