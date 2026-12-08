import { getWorksFeedCached, rssResponse } from "../../../../server/seo/feed.ts";

/** `/feed.xml` rewrite target. Public, cacheable for 10 minutes at the edge. */
export async function GET(): Promise<Response> {
  return rssResponse(await getWorksFeedCached());
}
