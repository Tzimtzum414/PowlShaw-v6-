import { redirect } from "next/navigation";
import { getDatabase } from "@/server/db";
import { getOptionalServerActor } from "../../desk/_data";

export const instant = false;

export default async function MyAuthorRedirectPage() {
  const actor = await getOptionalServerActor();
  if (!actor) {
    redirect("/login?next=/authors/me");
  }
  const handle = await getDatabase();
  const res = await handle.client.execute({
    sql: `SELECT slug FROM authors
           WHERE claimed_by_user_id = ?
           ORDER BY CASE WHEN link_visibility = 'public_grouped' THEN 0 ELSE 1 END ASC,
                    created_at ASC
           LIMIT 1`,
    args: [actor.id],
  });
  const slug = res.rows[0]?.["slug"];
  if (typeof slug === "string" && slug.length > 0) {
    redirect(`/authors/${encodeURIComponent(slug)}`);
  }
  redirect("/desk");
}
