import { getSalonFeedCached, rssResponse } from "../../../../server/seo/feed.ts";

/** `/salon/feed.xml` rewrite target. */
export async function GET(): Promise<Response> {
  return rssResponse(await getSalonFeedCached());
}
