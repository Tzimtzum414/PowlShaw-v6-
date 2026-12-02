import { NextResponse } from "next/server";
import { checkHealthFromSingleton, type HealthReport } from "../../../server/health";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function healthResponse(report: HealthReport): NextResponse {
  return NextResponse.json(report, { status: report.status === "ok" ? 200 : 503 });
}

export async function GET(): Promise<NextResponse> {
  try {
    const report = await checkHealthFromSingleton();
    return healthResponse(report);
  } catch (error) {
    return NextResponse.json(
      {
        status: "degraded",
        checks: { database: "failed", foreignKeys: "failed", segmenter: "failed" },
        checkedAt: new Date().toISOString(),
        error: error instanceof Error ? error.message : "unknown error",
      },
      { status: 503 },
    );
  }
}
