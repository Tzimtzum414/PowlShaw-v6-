"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import { cacheTag, type SalonChannel } from "@powlshaw/contracts";
import { getDatabase } from "@/server/db";
import { getSessionActor, SESSION_COOKIE } from "@/server/auth/session";
import {
  createSalonPost,
  createSalonReply,
  deleteSalonPost,
  deleteSalonReply,
  updateSalonPost,
} from "@/server/salon";

async function requireSessionActor() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value ?? null;
  const handle = await getDatabase();
  const actor = await getSessionActor(handle.client, token);
  return { handle, actor };
}

function invalidateSalonCaches(channel?: SalonChannel, postId?: string): void {
  revalidateTag(cacheTag.salon(), "max");
  if (!channel || channel === "notes") revalidateTag(cacheTag.salon("notes"), "max");
  if (!channel || channel === "threads") revalidateTag(cacheTag.salon("threads"), "max");
  revalidatePath("/salon");
  revalidatePath("/salon/notes");
  revalidatePath("/salon/threads");
  if (postId) {
    revalidatePath(`/salon/threads/${encodeURIComponent(postId)}`);
  }
}

export type SalonActionResult<T = object> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly code: string; readonly retryAfterSeconds?: number | null };

export async function createSalonPostAction(input: {
  readonly channel: SalonChannel;
  readonly title?: string | null;
  readonly bodyMarkdown: string;
  readonly visibility?: "public" | "members_only";
  readonly authorSlug?: string | null;
}): Promise<SalonActionResult<{ readonly postRef: string }>> {
  const { handle, actor } = await requireSessionActor();
  if (!actor) return { ok: false, code: "unauthorized" };

  const result = await createSalonPost(handle.client, {
    actor,
    rawInput: {
      channel: input.channel,
      title: input.title ?? null,
      bodyMarkdown: input.bodyMarkdown,
      visibility: input.visibility ?? "public",
      authorSlug: input.authorSlug ?? null,
    },
  });
  if (!result.ok) {
    return {
      ok: false,
      code: result.code,
      retryAfterSeconds: result.retryAfterSeconds,
    };
  }
  invalidateSalonCaches(input.channel, result.postRef);
  return { ok: true, postRef: result.postRef };
}

export async function updateSalonPostAction(input: {
  readonly postId: string;
  readonly channel: SalonChannel;
  readonly title?: string | null;
  readonly bodyMarkdown: string;
  readonly visibility: "public" | "members_only";
  readonly authorSlug?: string | null;
}): Promise<SalonActionResult<{ readonly postId: string }>> {
  const { handle, actor } = await requireSessionActor();
  if (!actor) return { ok: false, code: "unauthorized" };

  const result = await updateSalonPost(handle.client, {
    actor,
    postId: input.postId,
    rawInput: {
      channel: input.channel,
      title: input.title ?? null,
      bodyMarkdown: input.bodyMarkdown,
      visibility: input.visibility,
      authorSlug: input.authorSlug ?? null,
    },
  });
  if (!result.ok) {
    return {
      ok: false,
      code: result.code,
      retryAfterSeconds: result.retryAfterSeconds,
    };
  }
  invalidateSalonCaches(input.channel, result.postId);
  return { ok: true, postId: result.postId };
}

export async function deleteSalonPostAction(input: {
  readonly postId: string;
  readonly channel?: SalonChannel;
}): Promise<SalonActionResult<{ readonly mode: "soft" | "hard" }>> {
  const { handle, actor } = await requireSessionActor();
  if (!actor) return { ok: false, code: "unauthorized" };

  const result = await deleteSalonPost(handle.client, {
    actor,
    postId: input.postId,
  });
  if (!result.ok) {
    return {
      ok: false,
      code: result.code,
      retryAfterSeconds: result.retryAfterSeconds,
    };
  }
  invalidateSalonCaches(input.channel, input.postId);
  return { ok: true, mode: result.mode };
}

export async function createSalonReplyAction(input: {
  readonly postId: string;
  readonly channel?: SalonChannel;
  readonly contentMarkdown: string;
}): Promise<SalonActionResult<{ readonly replyId: string }>> {
  const { handle, actor } = await requireSessionActor();
  if (!actor) return { ok: false, code: "unauthorized" };

  const result = await createSalonReply(handle.client, {
    actor,
    postId: input.postId,
    rawInput: {
      contentMarkdown: input.contentMarkdown,
    },
  });
  if (!result.ok) {
    return {
      ok: false,
      code: result.code,
      retryAfterSeconds: result.retryAfterSeconds,
    };
  }
  invalidateSalonCaches(input.channel, input.postId);
  return { ok: true, replyId: result.replyId };
}

export async function deleteSalonReplyAction(input: {
  readonly postId: string;
  readonly replyId: string;
  readonly channel?: SalonChannel;
}): Promise<SalonActionResult> {
  const { handle, actor } = await requireSessionActor();
  if (!actor) return { ok: false, code: "unauthorized" };

  const result = await deleteSalonReply(handle.client, {
    actor,
    postId: input.postId,
    replyId: input.replyId,
  });
  if (!result.ok) {
    return {
      ok: false,
      code: result.code,
      retryAfterSeconds: result.retryAfterSeconds,
    };
  }
  invalidateSalonCaches(input.channel, input.postId);
  return { ok: true };
}
