/**
 * P5.4 — private, bearer-authenticated inbox RSS. The XML itself contains no
 * account IDs, and withdrawn/member-only/held targets are filtered in SQL before
 * they can reach a feed reader. Unknown or expired tokens resolve to null.
 */
import { createHash } from "node:crypto";

import type { LibsqlClient } from "../db/index.ts";
import { resolveSiteOrigin } from "../seo/sitemap.ts";
import { WITHDRAWN_BUBBLE_PLACEHOLDER } from "../reading/drawer.ts";

type Reader = Pick<LibsqlClient, "execute">;

interface RssIdentity {
  readonly userId: string;
  readonly authorId: string | null;
  readonly authorSlug: string | null;
  readonly displayName: string;
}

export function hashInboxRssToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function text(value: unknown): string {
  return typeof value === "string" ? value : String(value ?? "");
}

function xmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function safeLink(origin: string, targetUrl: string): string {
  if (/^https?:\/\//i.test(targetUrl)) return targetUrl;
  if (targetUrl.startsWith("/") && !targetUrl.startsWith("//")) return `${origin}${targetUrl}`;
  return `${origin}/inbox`;
}

export async function renderInboxRss(client: Reader, token: string): Promise<string | null> {
  const tokenHash = hashInboxRssToken(token);
  const userRows = await client.execute({
    sql: "SELECT id FROM users WHERE inbox_rss_token_hash = ? LIMIT 1",
    args: [tokenHash],
  });
  const accountUserId = userRows.rows[0]?.["id"];
  let identity: RssIdentity | null =
    typeof accountUserId === "string"
      ? { userId: accountUserId, authorId: null, authorSlug: null, displayName: "破晓通知信箱" }
      : null;

  if (!identity) {
    const authorRows = await client.execute({
      sql: `SELECT id, slug, display_name, claimed_by_user_id
            FROM authors
           WHERE inbox_rss_token_hash = ? AND claimed_by_user_id IS NOT NULL
           LIMIT 1`,
      args: [tokenHash],
    });
    const row = authorRows.rows[0];
    if (!row) return null;
    identity = {
      userId: text(row["claimed_by_user_id"]),
      authorId: text(row["id"]),
      authorSlug: text(row["slug"]),
      displayName: text(row["display_name"]),
    };
  }

  const result = await client.execute({
    sql: `SELECT n.id, n.actor_display, n.target_url, n.excerpt, n.created_at
          FROM notifications n
         WHERE n.recipient_user_id = ?
           AND (? IS NULL OR n.recipient_author_id = ?)
           AND (
             (n.target_type = 'work' AND EXISTS (
                SELECT 1 FROM works w WHERE w.id = n.target_id AND w.visibility = 'published'
             ))
             OR (n.target_type = 'review' AND EXISTS (
                SELECT 1 FROM reviews r
                JOIN event_submissions s ON s.id = r.submission_id
                JOIN works w ON w.id = s.work_id
               WHERE r.id = n.target_id AND r.deleted_at IS NULL AND w.visibility = 'published'
                 AND NOT EXISTS (
                   SELECT 1 FROM work_authors wa WHERE wa.work_id = w.id AND wa.is_revealed = 0
                 )
             ))
             OR (n.target_type = 'bubble' AND EXISTS (
                SELECT 1 FROM margin_bubbles b
               WHERE b.id = n.target_id AND b.visibility = 'co_reading_shared'
                 AND b.note_text <> ?
                 AND (
                   (b.target_type IN ('work', 'work_chapter') AND EXISTS (
                     SELECT 1 FROM works w
                      WHERE w.id = CASE WHEN b.target_type = 'work' THEN b.target_id
                                        ELSE (SELECT c.work_id FROM work_chapters c WHERE c.id = b.target_id) END
                        AND w.visibility = 'published'
                   ))
                   OR (b.target_type = 'book_chapter' AND EXISTS (
                     SELECT 1 FROM reading_chapters c
                     JOIN reading_books rb ON rb.id = c.book_id
                      WHERE c.id = b.target_id AND rb.status <> 'taken_down'
                   ))
                 )
             ))
             OR (n.target_type = 'askbox' AND EXISTS (
                SELECT 1 FROM askbox_items i
               WHERE i.id = n.target_id AND i.status = 'answered_public'
                 AND NOT EXISTS (
                   SELECT 1 FROM askbox_mutes mute
                    WHERE mute.author_id = i.target_author_id AND mute.muted_user_id = i.sender_user_id
                 )
                 AND (i.target_work_id IS NULL OR EXISTS (
                   SELECT 1 FROM works w WHERE w.id = i.target_work_id AND w.visibility = 'published'
                 ))
             ))
             OR (n.target_type = 'comment' AND EXISTS (
                SELECT 1 FROM comments c
                 WHERE c.id = n.target_id AND c.deleted_at IS NULL
             ))
             OR (n.target_type = 'salon_post' AND EXISTS (
                SELECT 1 FROM salon_posts p
                 WHERE p.id = n.target_id AND p.deleted_at IS NULL
             ))
             OR n.target_type IN ('claim', 'event')
           )
         ORDER BY n.created_at DESC, n.id DESC
         LIMIT 100`,
    args: [identity.userId, identity.authorId, identity.authorId, WITHDRAWN_BUBBLE_PLACEHOLDER],
  });

  const origin = resolveSiteOrigin().replace(/\/$/, "");
  const items = result.rows.map((row) => {
    const link = xmlEscape(safeLink(origin, text(row["target_url"])));
    const created = new Date(text(row["created_at"]));
    const pubDate = Number.isNaN(created.getTime())
      ? new Date(0).toUTCString()
      : created.toUTCString();
    return `    <item>
      <title>${xmlEscape(text(row["actor_display"]) || identity.displayName)}</title>
      <link>${link}</link>
      <guid isPermaLink="false">${xmlEscape(text(row["id"]))}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${xmlEscape(text(row["excerpt"]))}</description>
    </item>`;
  });
  const channelTitle =
    identity.authorSlug === null ? "破晓 · 通知信箱" : `${identity.displayName} · 通知信箱`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${xmlEscape(channelTitle)}</title>
    <link>${xmlEscape(origin)}/inbox</link>
    <description>${xmlEscape("来自破晓的私信、气泡、评议与信箱通知")}</description>
${items.join("\n")}
  </channel>
</rss>`;
}
