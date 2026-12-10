import type { Metadata } from "next";
import { ClaimsFormClient } from "@/components/desk/ClaimsFormClient";
import { SITE_COPY } from "@/config/site-copy";
import { listOwnClaims, listOwnPenNames } from "@/server/auth/claims";
import { getDatabase } from "@/server/db";
import { requireDeskActor } from "../_data";

export const instant = false;

export const metadata: Metadata = {
  title: SITE_COPY.desk.claims.title,
  robots: { index: false, follow: false },
};

export default async function DeskClaimsPage() {
  const actor = await requireDeskActor("/desk/claims");
  const handle = await getDatabase();
  const [claims, ownPenNames] = await Promise.all([
    listOwnClaims(handle.client, actor.id),
    listOwnPenNames(handle.client, actor.id),
  ]);

  const workIds = [...new Set(claims.flatMap((claim) => claim.targetWorkIds))];
  const workTitleById: Record<string, string> = {};
  if (workIds.length > 0) {
    const placeholders = workIds.map(() => "?").join(", ");
    const titles = await handle.client.execute({
      sql: `SELECT id, title FROM works WHERE id IN (${placeholders})`,
      args: workIds,
    });
    for (const row of titles.rows) {
      const id = typeof row["id"] === "string" ? row["id"] : "";
      const title = typeof row["title"] === "string" ? row["title"] : "";
      if (id && title) workTitleById[id] = title;
    }
  }

  return (
    <ClaimsFormClient
      actor={{ role: actor.role, username: actor.username }}
      initialClaims={claims}
      initialOwnPenNames={ownPenNames}
      initialWorkTitlesById={workTitleById}
    />
  );
}
