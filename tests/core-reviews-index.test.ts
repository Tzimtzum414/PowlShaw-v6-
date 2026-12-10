/**
 * Round-7 follow-up: the `/reviews` catalogue must group by the product model,
 * not by the raw `events.category` alone. The archived friendship events live
 * as a track inside their edition's main volume; their standalone pages stay
 * reachable, but they are not catalogue rows. The row also carries the numeric
 * edition so the UI can decide whether a badge would duplicate the title.
 */
import { describe, expect, it } from "vitest";

import { getReviewsIndexView } from "../apps/web/src/server/reviews/queries.js";
import {
  createP2Database,
  isoAt,
  seedAuthor,
  seedEvent,
  seedReview,
  seedSubmission,
  seedTrack,
  seedWork,
  seedWorkAuthor,
} from "./helpers/p2-db.js";

interface EventSeed {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly category: "powlshaw_main" | "special_event";
  readonly editionNumber: number;
}

async function seedReviewedEvent(
  db: Awaited<ReturnType<typeof createP2Database>>["client"],
  event: EventSeed,
  authorId: string,
  index: number,
): Promise<void> {
  const eventId = await seedEvent(db, {
    id: event.id,
    slug: event.slug,
    title: event.title,
    category: event.category,
  });
  await db.execute({
    sql: "UPDATE events SET edition_number = ? WHERE id = ?",
    args: [event.editionNumber, eventId],
  });
  const trackId = await seedTrack(db, {
    id: `track-${event.id}`,
    eventId,
    slug: `track-${event.id}`,
    name: "正赛",
    sortOrder: 1,
  });
  const workId = await seedWork(db, {
    id: `work-${event.id}`,
    slug: `work-${event.id}`,
    title: `作品-${event.id}`,
    visibility: "published",
    initialPublishedAt: isoAt(index * 1000),
  });
  await seedWorkAuthor(db, { workId, authorId, isRevealed: 1 });
  const submissionId = await seedSubmission(db, {
    id: `submission-${event.id}`,
    eventId,
    trackId,
    workId,
    sortOrder: 1,
  });
  await seedReview(db, {
    id: `review-${event.id}`,
    eventId,
    trackId,
    submissionId,
    judgeDisplayName: `评者-${event.id}`,
    bodyMarkdown: `对 ${event.title} 的评议。`,
    bodyHtml: `<p>对 ${event.title} 的评议。</p>`,
    createdAt: isoAt(index * 1000 + 500),
  });
}

describe("getReviewsIndexView catalogue grouping", () => {
  it("excludes archived friendship events and exposes the numeric edition", async () => {
    const { client: db } = await createP2Database();
    const authorId = await seedAuthor(db, {
      id: "author-index",
      slug: "index-author",
      displayName: "索引作者",
    });
    await seedReviewedEvent(
      db,
      {
        id: "event-main",
        slug: "legacy-1",
        title: "第1届破晓",
        category: "powlshaw_main",
        editionNumber: 1,
      },
      authorId,
      1,
    );
    await seedReviewedEvent(
      db,
      {
        id: "event-summer",
        slug: "legacy-2-writing-group-summer",
        title: "2019夏活",
        category: "special_event",
        editionNumber: 2,
      },
      authorId,
      2,
    );
    await seedReviewedEvent(
      db,
      {
        id: "event-friendship",
        slug: "legacy-5-friendship",
        title: "第5届友谊赛",
        category: "special_event",
        editionNumber: 5,
      },
      authorId,
      3,
    );

    const view = await getReviewsIndexView(db);
    expect(view.mainEvents.map((item) => item.eventSlug)).toEqual(["legacy-1"]);
    expect(view.specialEvents.map((item) => item.eventSlug)).toEqual([
      "legacy-2-writing-group-summer",
    ]);
    expect(view.mainEvents[0]?.editionNumber).toBe(1);
    expect(view.specialEvents[0]?.editionNumber).toBe(2);
    expect(view.specialEvents[0]?.displayCode).toBe("第贰届");
  });
});
