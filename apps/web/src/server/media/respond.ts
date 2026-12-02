import { NextResponse } from "next/server";
import { getStorageProvider } from "../storage";
import type { MediaDecision } from "./access";

export const MEDIA_URL_TTL_SECONDS = 120;

export function mediaDenied(decision: Extract<MediaDecision, { allow: false }>): NextResponse {
  return NextResponse.json({ error: decision.reason }, { status: decision.status });
}

/** 01 §4 R4 — 307 to a 120s presigned GET; never cache private media. */
export async function mediaRedirect(
  decision: Extract<MediaDecision, { allow: true }>,
  request: Request,
): Promise<NextResponse> {
  const signed = await getStorageProvider().signGetUrl(
    "media",
    decision.storageKey,
    MEDIA_URL_TTL_SECONDS,
  );
  const location = signed.startsWith("http") ? signed : new URL(signed, request.url).toString();
  return new NextResponse(null, {
    status: 307,
    headers: {
      location,
      "cache-control": "private, no-store, no-cache, must-revalidate, max-age=0",
      pragma: "no-cache",
      vary: "Cookie",
    },
  });
}
