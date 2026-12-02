import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { getDatabase } from "../../../../../../../packages/db/src/client";
import { drainPendingTags } from "../../../../server/cache/pending-tags";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function secureEquals(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function authorized(request: Request): "ok" | "unauthorized" | "unconfigured" {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return "unconfigured";
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer (.+)$/.exec(header);
  if (!match || !secureEquals(match[1] ?? "", secret)) return "unauthorized";
  return "ok";
}

export async function POST(request: Request): Promise<NextResponse> {
  const auth = authorized(request);
  if (auth === "unconfigured") {
    return NextResponse.json({ error: "revalidate_not_configured" }, { status: 503 });
  }
  if (auth === "unauthorized") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { client } = await getDatabase();
  const result = await drainPendingTags(client, (tag) => {
    revalidateTag(tag, { expire: 0 });
  });
  return NextResponse.json(
    {
      revalidated: result.revalidated,
      remaining: result.remaining,
      conflicts: result.conflicts,
    },
    { status: 200, headers: { "cache-control": "private, no-store" } },
  );
}
