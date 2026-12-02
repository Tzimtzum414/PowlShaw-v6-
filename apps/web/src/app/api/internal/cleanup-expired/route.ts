import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getDatabase } from "../../../../../../../packages/db/src/client";
import { runCleanupExpired } from "../../../../server/backup/cleanup";
import { getStorageProvider } from "../../../../server/storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

function secureEquals(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function authorized(request: Request): "ok" | "unauthorized" | "unconfigured" {
  const secret = process.env.CLEANUP_SECRET;
  if (!secret) return "unconfigured";
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer (.+)$/.exec(header);
  if (!match || !secureEquals(match[1] ?? "", secret)) return "unauthorized";
  return "ok";
}

export async function POST(request: Request): Promise<NextResponse> {
  const auth = authorized(request);
  if (auth === "unconfigured") {
    return NextResponse.json({ error: "cleanup_not_configured" }, { status: 503 });
  }
  if (auth === "unauthorized") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { client } = await getDatabase();
  const result = await runCleanupExpired({ client, provider: getStorageProvider() });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: "backup_gate_failed", reason: result.gate.reason },
      { status: 409, headers: { "cache-control": "private, no-store" } },
    );
  }
  return NextResponse.json(
    {
      ok: true,
      verifiedAt: result.verifiedAt,
      artifact: result.gate.artifactKey,
      deleted: result.deleted,
      batches: result.batches,
    },
    { status: 200, headers: { "cache-control": "private, no-store" } },
  );
}
