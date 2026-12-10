"use server";

import { cookies } from "next/headers";
import { getDatabase } from "@/server/db";
import { getSessionActor, SESSION_COOKIE } from "@/server/auth/session";
import {
  listClaimableAuthors,
  listClaimableWorks,
  listOwnPenNames,
  type ClaimableAuthor,
  type ClaimableWork,
  type OwnPenName,
} from "@/server/auth/claims";

async function currentActor() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value ?? null;
  const handle = await getDatabase();
  const actor = await getSessionActor(handle.client, token);
  return actor === null ? null : { actor, client: handle.client };
}

export async function searchClaimableAuthorsAction(
  query: string,
): Promise<
  | { readonly ok: true; readonly authors: readonly ClaimableAuthor[] }
  | { readonly ok: false; readonly error: string }
> {
  const session = await currentActor();
  if (session === null) {
    return { ok: false, error: "unauthorized" };
  }
  const authors = await listClaimableAuthors(session.client, query);
  return { ok: true, authors };
}

export async function searchClaimableWorksAction(
  query: string,
): Promise<
  | { readonly ok: true; readonly works: readonly ClaimableWork[] }
  | { readonly ok: false; readonly error: string }
> {
  const session = await currentActor();
  if (session === null) {
    return { ok: false, error: "unauthorized" };
  }
  const works = await listClaimableWorks(session.client, query);
  return { ok: true, works };
}

export async function listOwnPenNamesAction(): Promise<
  | { readonly ok: true; readonly penNames: readonly OwnPenName[] }
  | { readonly ok: false; readonly error: string }
> {
  const session = await currentActor();
  if (session === null) {
    return { ok: false, error: "unauthorized" };
  }
  const penNames = await listOwnPenNames(session.client, session.actor.id);
  return { ok: true, penNames };
}
