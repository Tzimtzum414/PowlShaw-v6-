import type { Metadata } from "next";
import { ClaimsFormClient } from "@/components/desk/ClaimsFormClient";
import { SITE_COPY } from "@/config/site-copy";
import { listOwnClaims } from "@/server/auth/claims";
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
  const claims = await listOwnClaims(handle.client, actor.id);
  return <ClaimsFormClient initialClaims={claims} />;
}
