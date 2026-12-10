/**
 * Round-7 follow-up (audit P2-3) — the reveal transaction must not rebuild one
 * review search document per review. A 667-review event used to execute thousands
 * of statements while holding the Turso write lock, so the 300 s `events-tick`
 * cron could time out and roll the whole reveal back, leaving works sealed.
 *
 * This test pins the rewritten helper in `server/events/reveal.ts`:
 *   (a) the full document + FTS projection after reveal is byte-identical to the
 *       former per-row `rebuildReviewSearchDocument` loop (sha256 over every
 *       review document row joined to its FTS row, rowids included);
 *   (b) statement count is bounded and identical for 60 and 210 reviews;
 *   (c) a second tick is a no-op (no sealed work left);
 *   (d) sealed-before (alias title) / public-after (real work title) holds,
 *       while the review body stays searchable in both states.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import type { DatabaseHandle, LibsqlClient } from "../packages/db/src/client";
import {
  releaseEventSealsInTransaction,
  revealEventCreditsInTransaction,
} from "../apps/web/src/server/events/reveal";
import { rebuildReviewSearchDocument } from "../apps/web/src/server/search/documents";
import {
  P2_NOW,
  createP2Database,
  seedAuthor,
  seedEvent,
  seedReview,
  seedSubmission,
  seedTrack,
  seedWork,
  seedWorkAuthor,
} from "./helpers/p2-db";

type Executor = Pick<LibsqlClient, "execute">;

const NOW = P2_NOW;

interface CountingExecutor {
  readonly executor: Executor;
  readonly count: () => number;
}

function countingExecutor(target: Executor): CountingExecutor {
  let count = 0;
  const executor = new Proxy(target, {
    get(object, property, receiver) {
      if (property === "execute") {
        return (...args: unknown[]) => {
          count += 1;
          return (object.execute as unknown as (...inner: unknown[]) => Promise<unknown>)(...args);
        };
      }
      return Reflect.get(object, property, receiver);
    },
  }) as Executor;
  return { executor, count: () => count };
}

interface RevealFixture {
  readonly eventId: string;
  readonly workIds: readonly string[];
  readonly reviewIds: readonly string[];
  readonly deletedReviewId: string;
  readonly outsideReviewId: string;
}

/**
 * Two sealed works in one event: work 0 carries a stage alias (so alias-only
 * documents exist while sealed), work 1 has none (so the reveal must create new
 * rows). Everything is seeded with deterministic ids so two independent
 * databases hold identical rows and their projections are comparable.
 */
async function createFixture(
  client: LibsqlClient,
  key: string,
  perWork: number,
): Promise<RevealFixture> {
  const eventId = `evt-${key}`;
  const trackId = `trk-${key}`;
  const authorId = `author-${key}`;
  await seedEvent(client, { id: eventId, slug: `evt-slug-${key}`, title: "揭面赛" });
  await seedTrack(client, { id: trackId, eventId });
  await seedAuthor(client, { id: authorId, slug: `author-${key}` });

  const workIds: string[] = [];
  const reviewIds: string[] = [];
  for (const index of [0, 1]) {
    const workId = `wrk-${key}-${index}`;
    await seedWork(client, {
      id: workId,
      slug: `wrk-slug-${key}-${index}`,
      title: `封存作品 ${index}`,
      visibility: "submitted_sealed",
      contentHtml: "<p>封存正文</p>",
    });
    if (index === 0) {
      await seedWorkAuthor(client, { workId, authorId, stageAliasCode: `ALIAS-${key}` });
    }
    const submissionId = `sub-${key}-${index}`;
    await seedSubmission(client, { id: submissionId, eventId, trackId, workId });
    for (let offset = 0; offset < perWork; offset += 1) {
      const reviewId = `rev-${key}-${index}-${offset}`;
      await seedReview(client, {
        id: reviewId,
        eventId,
        trackId,
        submissionId,
        judgeDisplayName: `评委${offset}`,
        bodyMarkdown: `评议正文 ${index}-${offset}。`,
        bodyHtml: "<p>评议正文</p>",
      });
      reviewIds.push(reviewId);
    }
    workIds.push(workId);
  }

  // Only work 0 has an alias, so only its reviews own a document while sealed.
  for (const reviewId of reviewIds.slice(0, perWork)) {
    await rebuildReviewSearchDocument(client, reviewId, NOW);
  }

  const deletedReviewId = `rev-${key}-deleted`;
  await seedReview(client, {
    id: deletedReviewId,
    eventId,
    trackId,
    submissionId: `sub-${key}-0`,
    judgeDisplayName: "删除的评委",
    bodyMarkdown: "删除的评议",
    deletedAt: NOW,
  });

  // A published work from another event: its review document must not move.
  const outsideEventId = `evt-out-${key}`;
  const outsideTrackId = `trk-out-${key}`;
  await seedEvent(client, {
    id: outsideEventId,
    slug: `evt-out-slug-${key}`,
    title: "另一届",
  });
  await seedTrack(client, { id: outsideTrackId, eventId: outsideEventId });
  const outsideWorkId = `wrk-out-${key}`;
  await seedWork(client, {
    id: outsideWorkId,
    slug: `wrk-out-slug-${key}`,
    title: "已公开作品",
    visibility: "published",
  });
  await seedSubmission(client, {
    id: `sub-out-${key}`,
    eventId: outsideEventId,
    trackId: outsideTrackId,
    workId: outsideWorkId,
  });
  const outsideReviewId = `rev-out-${key}`;
  await seedReview(client, {
    id: outsideReviewId,
    eventId: outsideEventId,
    trackId: outsideTrackId,
    submissionId: `sub-out-${key}`,
    judgeDisplayName: "外部评委",
    bodyMarkdown: "外部评议正文。",
    bodyHtml: "<p>外部评议正文</p>",
  });
  await rebuildReviewSearchDocument(client, outsideReviewId, NOW);

  return { eventId, workIds, reviewIds, deletedReviewId, outsideReviewId };
}

/**
 * The exact pre-change algorithm: the same sealed-work UPDATE followed by one
 * `rebuildReviewSearchDocument` per review. Used as the byte-identical reference.
 */
async function revealByFormerPerReviewLoop(
  handle: DatabaseHandle,
  fixture: RevealFixture,
): Promise<number> {
  const tx = await handle.client.transaction("write");
  const counter = countingExecutor(tx as unknown as Executor);
  try {
    await counter.executor.execute({
      sql: `UPDATE works
               SET visibility = 'published', version = version + 1, needs_search_reindex = 1,
                   initial_published_at = COALESCE(initial_published_at, ?)
             WHERE visibility = 'submitted_sealed'
               AND id IN (SELECT work_id FROM event_submissions
                           WHERE event_id = ? AND advancement_status <> 'withdrawn')
             RETURNING id, slug`,
      args: [NOW, fixture.eventId],
    });
    const placeholders = fixture.workIds.map(() => "?").join(", ");
    const reviews = await counter.executor.execute({
      sql: `SELECT r.id
              FROM reviews r
              JOIN event_submissions es ON es.id = r.submission_id
             WHERE es.work_id IN (${placeholders}) AND r.deleted_at IS NULL`,
      args: [...fixture.workIds],
    });
    for (const row of reviews.rows) {
      await rebuildReviewSearchDocument(counter.executor, String(row["id"]), NOW);
    }
    await tx.commit();
    return counter.count();
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    throw error;
  }
}

async function revealBySetBasedHelper(handle: DatabaseHandle, eventId: string): Promise<number> {
  const tx = await handle.client.transaction("write");
  const counter = countingExecutor(tx as unknown as Executor);
  try {
    await releaseEventSealsInTransaction(counter.executor, eventId, NOW);
    await tx.commit();
    return counter.count();
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    throw error;
  }
}

interface ReviewProjection {
  readonly digest: string;
  readonly documents: number;
  readonly ftsRows: number;
  readonly orphanFtsRows: number;
}

/** sha256 over every review document joined to its FTS row, rowid included. */
async function reviewProjection(client: LibsqlClient): Promise<ReviewProjection> {
  const rows = await client.execute(
    `SELECT sd.rowid, sd.doc_type, sd.entity_id, sd.related_work_id, sd.visibility_scope,
            sd.is_spoiler_zone, sd.plain_excerpt_text, sd.updated_at,
            f.title_seg_tokens, f.title_bigram_tokens, f.body_seg_tokens, f.body_bigram_tokens
       FROM search_documents sd
       LEFT JOIN search_documents_fts f ON f.rowid = sd.rowid
      WHERE sd.doc_type = 'review'
      ORDER BY sd.rowid`,
  );
  const hash = createHash("sha256");
  for (const row of rows.rows) hash.update(JSON.stringify(row)).update("\n");
  const counts = await client.execute(
    `SELECT (SELECT COUNT(*) FROM search_documents WHERE doc_type = 'review') AS documents,
            (SELECT COUNT(*) FROM search_documents_fts f
               JOIN search_documents sd ON sd.rowid = f.rowid
              WHERE sd.doc_type = 'review') AS fts_rows,
            (SELECT COUNT(*) FROM search_documents_fts f
              WHERE NOT EXISTS (SELECT 1 FROM search_documents d WHERE d.rowid = f.rowid)) AS orphan_fts_rows`,
  );
  const row = counts.rows[0] as Record<string, unknown> | undefined;
  return {
    digest: hash.digest("hex"),
    documents: Number(row?.["documents"] ?? 0),
    ftsRows: Number(row?.["fts_rows"] ?? 0),
    orphanFtsRows: Number(row?.["orphan_fts_rows"] ?? 0),
  };
}

async function readDocument(client: LibsqlClient, reviewId: string) {
  const result = await client.execute({
    sql: `SELECT sd.rowid, sd.plain_excerpt_text, sd.related_work_id,
                 f.title_seg_tokens, f.body_seg_tokens
            FROM search_documents sd
            LEFT JOIN search_documents_fts f ON f.rowid = sd.rowid
           WHERE sd.doc_type = 'review' AND sd.entity_id = ?`,
    args: [reviewId],
  });
  return result.rows[0] ?? null;
}

describe("reveal review-document rebuild", () => {
  it("matches the former per-review output byte-for-byte with a bounded statement count", async () => {
    const perWork = 105;
    const reference = await createP2Database();
    const rewritten = await createP2Database();
    const referenceFixture = await createFixture(reference.client, "ref", perWork);
    const rewrittenFixture = await createFixture(rewritten.client, "ref", perWork);

    // Sealed-before: work 0's documents carry the stage alias as the title while
    // the review body stays searchable (the writer withholds the work identity,
    // not the review text).
    const sealedBefore = await readDocument(rewritten.client, rewrittenFixture.reviewIds[0] ?? "");
    expect(sealedBefore).not.toBeNull();
    expect(sealedBefore?.["plain_excerpt_text"]).toBe("评议正文 0-0。");
    expect(sealedBefore?.["title_seg_tokens"]).toBe("alias ref");
    expect(String(sealedBefore?.["body_seg_tokens"] ?? "").length).toBeGreaterThan(0);

    const before = await reviewProjection(rewritten.client);
    const outsideBefore = await readDocument(rewritten.client, rewrittenFixture.outsideReviewId);
    const referenceStatements = await revealByFormerPerReviewLoop(reference, referenceFixture);
    const rewrittenStatements = await revealBySetBasedHelper(rewritten, rewrittenFixture.eventId);

    const referenceProjection = await reviewProjection(reference.client);
    const rewrittenProjection = await reviewProjection(rewritten.client);
    expect(rewrittenProjection.digest).toBe(referenceProjection.digest);
    expect(rewrittenProjection.documents).toBe(2 * perWork + 1);
    expect(rewrittenProjection.ftsRows).toBe(rewrittenProjection.documents);
    expect(rewrittenProjection.orphanFtsRows).toBe(0);

    // Bounded: one event reveal is a handful of statements, not one block per review.
    expect(rewrittenStatements).toBeLessThanOrEqual(10);
    expect(rewrittenStatements * 20).toBeLessThan(referenceStatements);

    // Public-after: the real work title replaces the alias; the review body stays.
    const revealed = await readDocument(rewritten.client, rewrittenFixture.reviewIds[0] ?? "");
    expect(revealed?.["plain_excerpt_text"]).toBe("评议正文 0-0。");
    expect(String(revealed?.["title_seg_tokens"] ?? "")).not.toBe("alias ref");
    expect(String(revealed?.["title_seg_tokens"] ?? "")).toContain("封存");
    expect(String(revealed?.["body_seg_tokens"] ?? "").length).toBeGreaterThan(0);
    expect(String(revealed?.["rowid"])).toBe(String(sealedBefore?.["rowid"]));

    // A review that was already soft-deleted must not gain a document.
    expect(await readDocument(rewritten.client, rewrittenFixture.deletedReviewId)).toBeNull();

    // No sealed alias title survives the reveal, and an outside work's review
    // document is byte-identical before and after.
    const aliasesLeft = await rewritten.client.execute(
      `SELECT COUNT(*) AS count
         FROM search_documents sd
         JOIN search_documents_fts f ON f.rowid = sd.rowid
        WHERE sd.doc_type = 'review' AND f.title_seg_tokens = 'alias ref'`,
    );
    expect(Number(aliasesLeft.rows[0]?.["count"] ?? -1)).toBe(0);
    const outsideAfter = await readDocument(rewritten.client, rewrittenFixture.outsideReviewId);
    expect(outsideAfter).toEqual(outsideBefore);

    // A second tick finds no sealed work: 1 statement, nothing changes.
    const secondStatements = await revealBySetBasedHelper(rewritten, rewrittenFixture.eventId);
    expect(secondStatements).toBe(1);
    expect((await reviewProjection(rewritten.client)).digest).toBe(rewrittenProjection.digest);
    expect((await reviewProjection(rewritten.client)).documents).toBe(before.documents + perWork);
  });

  it("keeps the statement count independent of the review count", async () => {
    const small = await createP2Database();
    const large = await createP2Database();
    const smallFixture = await createFixture(small.client, "small", 30);
    const largeFixture = await createFixture(large.client, "large", 350);

    const smallStatements = await revealBySetBasedHelper(small, smallFixture.eventId);
    const largeStatements = await revealBySetBasedHelper(large, largeFixture.eventId);

    expect(largeStatements).toBe(smallStatements);
    expect(largeStatements).toBeLessThanOrEqual(10);
    expect((await reviewProjection(large.client)).documents).toBe(701);
    expect((await reviewProjection(small.client)).documents).toBe(61);
  });

  it("also bounds the credits-reveal path that shares the helper", async () => {
    const handle = await createP2Database();
    const fixture = await createFixture(handle.client, "credits", 105);
    // Credits reveal only applies to already-public works; publish them without
    // running the seal release so every review document is rebuilt in one go.
    await handle.client.execute({
      sql: "UPDATE works SET visibility = 'published' WHERE id IN (?, ?)",
      args: [...fixture.workIds],
    });

    const tx = await handle.client.transaction("write");
    const counter = countingExecutor(tx as unknown as Executor);
    try {
      const outcome = await revealEventCreditsInTransaction(counter.executor, fixture.eventId);
      expect(outcome.revealedWorks).toBe(2);
      await tx.commit();
      expect(counter.count()).toBeLessThanOrEqual(12);
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }
  });
});
