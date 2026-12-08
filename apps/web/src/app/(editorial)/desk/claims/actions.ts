"use server";

import { cookies } from "next/headers";
import { getDatabase } from "@/server/db";
import { getSessionActor, SESSION_COOKIE } from "@/server/auth/session";
import { listClaimableAuthors, type ClaimableAuthor } from "@/server/auth/claims";

export async function searchClaimableAuthorsAction(
  query: string,
): Promise<
  | { readonly ok: true; readonly authors: readonly ClaimableAuthor[] }
  | { readonly ok: false; readonly error: string }
> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value ?? null;
  const handle = await getDatabase();
  const actor = await getSessionActor(handle.client, token);
  if (!actor) {
    return { ok: false, error: "unauthorized" };
  }
  const authors = await listClaimableAuthors(handle.client, query);
  return { ok: true, authors };
}
