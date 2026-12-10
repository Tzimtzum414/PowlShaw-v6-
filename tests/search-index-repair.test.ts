/**
 * Round-7 regression — `repair-search-index` converges work-document drift.
 *
 * The round-6 real database carried three `doc_type='work'` documents whose
 * `works` row had been deleted and one published work with no document at all,
 * while every `needs_search_reindex` flag stayed 0, so the cron drain could
 * never repair it. This test pins the operator repair path against a synthetic
 * database built from the real migrations: dead documents are deleted with
 * their FTS row, missing published works are rebuilt through the canonical
 * writer, unindexable drafts are left alone, and a second run changes nothing.
 */
import { beforeEach, describe, expect, it } from "vitest";

import type { DatabaseHandle, LibsqlClient } from "../packages/db/src/client";
import { rebuildWorkSearchDocument } from "../apps/web/src/server/search/documents";
import { repairSearchIndex } from "../apps/web/scripts/repair-search-index";
import { P2_NOW, createP2Database, seedWork } from "./helpers/p2-db";

let handle: DatabaseHandle;
let client: LibsqlClient;

beforeEach(async () => {
  handle = await createP2Database();
  client = handle.client;
});

async function countDocuments(entityId: string): Promise<number> {
  const result = await client.execute({
    sql: "SELECT COUNT(*) AS count FROM search_documents WHERE doc_type = 'work' AND entity_id = ?",
    args: [entityId],
  });
  return Number(result.rows[0]?.["count"] ?? 0);
}

async function rowidFor(entityId: string): Promise<number> {
  const result = await client.execute({
    sql: "SELECT rowid FROM search_documents WHERE doc_type = 'work' AND entity_id = ?",
    args: [entityId],
  });
  return Number(result.rows[0]?.["rowid"] ?? 0);
}

async function countFtsRows(rowid: number): Promise<number> {
  const result = await client.execute({
    sql: "SELECT COUNT(*) AS count FROM search_documents_fts WHERE rowid = ?",
    args: [rowid],
  });
  return Number(result.rows[0]?.["count"] ?? 0);
}

async function countOrphanFtsRows(): Promise<number> {
  const result = await client.execute(
    `SELECT COUNT(*) AS count FROM search_documents_fts f
      WHERE NOT EXISTS (SELECT 1 FROM search_documents d WHERE d.rowid = f.rowid)`,
  );
  return Number(result.rows[0]?.["count"] ?? 0);
}

describe("repairSearchIndex", () => {
  it("repairs a dead document and a missing published work, then is idempotent", async () => {
    const indexed = await seedWork(client, { title: "已索引", contentHtml: "<p>正文甲</p>" });
    await rebuildWorkSearchDocument(client, indexed, P2_NOW);
    const indexedRowid = await rowidFor(indexed);

    const members = await seedWork(client, {
      title: "会员可见",
      contentHtml: "<p>正文甲二</p>",
      visibility: "members_only",
    });
    await rebuildWorkSearchDocument(client, members, P2_NOW);

    // A published work whose document outlives the work row: the round-6 shape.
    const dead = await seedWork(client, { title: "已消失", contentHtml: "<p>正文乙</p>" });
    await rebuildWorkSearchDocument(client, dead, P2_NOW);
    const deadDocRowid = await rowidFor(dead);
    await client.execute({ sql: "DELETE FROM works WHERE id = ?", args: [dead] });

    // Published but never projected: the out-of-field third edition shape.
    const missing = await seedWork(client, {
      slug: "legacy-3-996728ab",
      title: "命のシェイプ (生命的形状)",
      contentHtml: "<p>正文丙</p>",
    });

    const draft = await seedWork(client, { visibility: "draft" });
    const pending = await seedWork(client, { visibility: "pending_review" });
    const sealed = await seedWork(client, { visibility: "submitted_sealed" });

    const report = await repairSearchIndex(client, ":memory:", { now: new Date(P2_NOW) });

    expect(report.dryRun).toBe(false);
    expect(report.before.deadWorkDocuments).toBe(1);
    expect(report.before.missingIndexableWorks).toBe(1);
    // indexed + members_only already own a document; the dead work still has one.
    expect(report.before.workDocuments).toBe(3);
    expect(report.before.totalDocuments).toBe(report.before.ftsRows);
    expect(report.drift.dead.map((document) => document.entityId)).toEqual([dead]);
    expect(report.drift.dead[0]?.rowid).toBe(deadDocRowid);
    expect(report.drift.missing.map((work) => work.id)).toEqual([missing]);
    expect(report.repaired).toEqual({
      deletedDeadDocuments: 1,
      rebuiltMissingWorks: 1,
      rebuiltUnpairedDocuments: 0,
    });
    expect(report.after.deadWorkDocuments).toBe(0);
    expect(report.after.missingIndexableWorks).toBe(0);
    expect(report.after.workDocuments).toBe(3);
    expect(report.after.totalDocuments).toBe(report.after.ftsRows);
    expect(report.after.totalDocuments).toBe(3);
    expect(report.ok).toBe(true);

    // The dead document is gone and no FTS row was left behind. The deleted
    // rowid may be reused by the rebuilt work (SQLite picks max(rowid)+1 over
    // the live rows), so the invariant is "no orphan FTS row", not "rowid N
    // disappeared".
    expect(await countDocuments(dead)).toBe(0);
    expect(await countOrphanFtsRows()).toBe(0);
    expect(report.after.totalDocuments).toBe(report.after.ftsRows);

    // The missing work now owns one public document with real FTS tokens.
    const rebuilt = await client.execute({
      sql: `SELECT sd.visibility_scope, sd.is_spoiler_zone, sd.plain_excerpt_text,
                   LENGTH(f.title_seg_tokens) AS title_tokens,
                   LENGTH(f.body_seg_tokens) AS body_tokens
              FROM search_documents sd
              JOIN search_documents_fts f ON f.rowid = sd.rowid
             WHERE sd.doc_type = 'work' AND sd.entity_id = ?`,
      args: [missing],
    });
    const rebuiltRow = rebuilt.rows[0];
    expect(rebuiltRow?.["visibility_scope"]).toBe("public");
    expect(rebuiltRow?.["is_spoiler_zone"]).toBe(0);
    expect(String(rebuiltRow?.["plain_excerpt_text"] ?? "").length).toBeGreaterThan(0);
    expect(Number(rebuiltRow?.["title_tokens"] ?? 0)).toBeGreaterThan(0);
    expect(Number(rebuiltRow?.["body_tokens"] ?? 0)).toBeGreaterThan(0);

    // Untouched neighbours keep their rowid and their FTS row.
    expect(await rowidFor(indexed)).toBe(indexedRowid);
    expect(await countFtsRows(indexedRowid)).toBe(1);

    // Unindexable states stay unindexed: repair never invents a document.
    for (const workId of [draft, pending, sealed]) {
      expect(await countDocuments(workId)).toBe(0);
    }
    const missingIds = report.drift.missing.map((work) => work.id);
    expect(missingIds).not.toContain(draft);
    expect(missingIds).not.toContain(pending);
    expect(missingIds).not.toContain(sealed);

    // A second run makes zero changes and reports identical snapshots.
    const second = await repairSearchIndex(client, ":memory:", { now: new Date(P2_NOW) });
    expect(second.repaired).toEqual({
      deletedDeadDocuments: 0,
      rebuiltMissingWorks: 0,
      rebuiltUnpairedDocuments: 0,
    });
    expect(second.drift.dead).toEqual([]);
    expect(second.drift.missing).toEqual([]);
    expect(second.drift.unpaired).toEqual([]);
    expect(second.before).toEqual(report.after);
    expect(second.after).toEqual(report.after);
    expect(second.ok).toBe(true);
  });

  it("rebuilds a document that lost its FTS row and leaves clean rows alone", async () => {
    const damaged = await seedWork(client, { title: "半写", contentHtml: "<p>半写正文</p>" });
    await rebuildWorkSearchDocument(client, damaged, P2_NOW);
    const damagedRowid = await rowidFor(damaged);
    await client.execute({
      sql: "DELETE FROM search_documents_fts WHERE rowid = ?",
      args: [damagedRowid],
    });

    const healthy = await seedWork(client, { title: "健康", contentHtml: "<p>健康正文</p>" });
    await rebuildWorkSearchDocument(client, healthy, P2_NOW);
    const healthyRowid = await rowidFor(healthy);

    const report = await repairSearchIndex(client, ":memory:", { now: new Date(P2_NOW) });

    expect(report.before.workDocumentsWithoutFtsRow).toBe(1);
    expect(report.drift.unpaired.map((document) => document.rowid)).toEqual([damagedRowid]);
    expect(report.repaired).toEqual({
      deletedDeadDocuments: 0,
      rebuiltMissingWorks: 0,
      rebuiltUnpairedDocuments: 1,
    });
    expect(report.after.workDocumentsWithoutFtsRow).toBe(0);
    expect(await countFtsRows(damagedRowid)).toBe(1);
    expect(await rowidFor(healthy)).toBe(healthyRowid);
    expect(await countFtsRows(healthyRowid)).toBe(1);
    expect(report.after.totalDocuments).toBe(report.after.ftsRows);
    expect(report.ok).toBe(true);
  });
});
