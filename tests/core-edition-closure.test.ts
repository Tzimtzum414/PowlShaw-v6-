/**
 * Round-8: the edition closure is not "every event that reuses `edition_number`".
 * A volume holds the competitive main round plus the rounds that are read as part
 * of it — the archived friendship (友谊赛) round and the off-site (外场) round.
 * Winter/summer specials, crisis contracts and exchange-writing activities share
 * the number but are independent volumes, so neither the volume works nor the
 * review projection may leak them in.
 */
import { describe, expect, it } from "vitest";

import {
  isEditionCompanionEvent,
  loadEditionEventIds,
} from "../apps/web/src/server/events/queries.js";
import { getReviewEventView } from "../apps/web/src/server/reviews/queries.js";
import { createP2Database, isoAt, seedEvent, seedReview, seedTrack } from "./helpers/p2-db.js";

describe("isEditionCompanionEvent", () => {
  it("accepts the main round and its companions only", () => {
    expect(
      isEditionCompanionEvent({ slug: "legacy-5", title: "第五届破晓", category: "powlshaw_main" }),
    ).toBe(true);
    expect(
      isEditionCompanionEvent({
        slug: "legacy-5-friendship",
        title: "第5届友谊赛",
        category: "special_event",
      }),
    ).toBe(true);
    expect(
      isEditionCompanionEvent({
        slug: "legacy-5-side",
        title: "第5届友谊赛 · 外场",
        category: "special_event",
      }),
    ).toBe(true);
    expect(
      isEditionCompanionEvent({
        slug: "legacy-5-winter",
        title: "第5届破晓 · 冬季活动",
        category: "special_event",
      }),
    ).toBe(false);
    expect(
      isEditionCompanionEvent({
        slug: "legacy-5-crisis",
        title: "第5届危机合约",
        category: "special_event",
      }),
    ).toBe(false);
  });
});

async function seedEdition(
  client: Awaited<ReturnType<typeof createP2Database>>["client"],
): Promise<{ mainId: string; friendshipId: string; winterId: string }> {
  const seed = async (
    id: string,
    slug: string,
    title: string,
    category: "powlshaw_main" | "special_event",
    index: number,
  ): Promise<string> => {
    const eventId = await seedEvent(client, { id, slug, title, category });
    await client.execute({
      sql: "UPDATE events SET edition_number = ? WHERE id = ?",
      args: [5, eventId],
    });
    const trackId = await seedTrack(client, {
      id: `track-${id}`,
      eventId,
      slug: "fiction",
      name: "虚构",
      trackVariant: "fantasy",
      sortOrder: 0,
    });
    // A submission-less (tea-room) review is enough to observe which events the
    // projection actually reads.
    await seedReview(client, {
      id: `review-${id}`,
      eventId,
      trackId,
      judgeDisplayName: `评者-${id}`,
      bodyMarkdown: `对 ${title} 的评议。`,
      bodyHtml: `<p>对 ${title} 的评议。</p>`,
      createdAt: isoAt(index * 1000),
    });
    return eventId;
  };

  const mainId = await seed("e-main-5", "legacy-5", "第五届破晓", "powlshaw_main", 1);
  const friendshipId = await seed(
    "e-friendship-5",
    "legacy-5-friendship",
    "第5届友谊赛",
    "special_event",
    2,
  );
  const winterId = await seed(
    "e-winter-5",
    "legacy-5-winter-2021",
    "第5届破晓 · 2021年冬季活动",
    "special_event",
    3,
  );
  return { mainId, friendshipId, winterId };
}

describe("edition closure", () => {
  it("loads the main round plus the friendship round and drops the winter special", async () => {
    const { client } = await createP2Database();
    const { mainId, friendshipId, winterId } = await seedEdition(client);

    const ids = await loadEditionEventIds(client, {
      id: mainId,
      slug: "legacy-5",
      edition_number: 5,
    });

    expect(ids.sort()).toEqual([friendshipId, mainId].sort());
    expect(ids).not.toContain(winterId);
  });

  it("falls back to the event itself for a non-main slug", async () => {
    const { client } = await createP2Database();
    const { friendshipId } = await seedEdition(client);

    const ids = await loadEditionEventIds(client, {
      id: friendshipId,
      slug: "legacy-5-friendship",
      edition_number: 5,
    });

    expect(ids).toEqual([friendshipId]);
  });

  it("keeps winter special reviews out of the main round's review view", async () => {
    const { client } = await createP2Database();
    const { mainId, friendshipId, winterId } = await seedEdition(client);
    const view = await getReviewEventView(client, {
      eventSlug: "legacy-5",
      trackSlug: "fiction",
      now: new Date(isoAt(10_000)),
    });
    expect(view).not.toBeNull();
    if (view === null) return;

    const refs = view.teaRoomReviews.map((entry) => entry.reviewRef).sort();
    expect(refs).toEqual([`review-${friendshipId}`, `review-${mainId}`].sort());
    expect(refs).not.toContain(`review-${winterId}`);
    // The winter track is a separate volume: it must not become its own tab either.
    expect(view.tracks.map((track) => track.slug)).toEqual(["fiction"]);
  });
});
