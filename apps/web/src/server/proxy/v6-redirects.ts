/** V6 URL map: permanent redirects resolved before cookie/DB work. */
export const V6_STATIC_REDIRECTS: Readonly<Record<string, string>> = {
  "/archive": "/search",
  "/archive/print": "/bindery/print",
  "/lore": "/lab",
};

const EVENT_REVIEWS_PATH = /^\/events\/([^/]+)\/reviews\/?$/;

/** Maps a retired pathname to its V6 target, preserving the query string. */
export function resolveV6StaticRedirect(pathname: string, search: string): string | null {
  let target: string | undefined;
  if (pathname === "/lore" || pathname.startsWith("/lore/")) {
    target = V6_STATIC_REDIRECTS["/lore"];
  } else {
    target = V6_STATIC_REDIRECTS[pathname];
  }
  if (!target) {
    const match = EVENT_REVIEWS_PATH.exec(pathname);
    if (match?.[1]) target = `/reviews/${match[1]}`;
  }
  if (!target) return null;
  if (search.length === 0) return target;
  return `${target}${search.startsWith("?") ? search : `?${search}`}`;
}

/** D73: /lab is a static catalogue hall; every /lab/* subroute must 404. */
export function isRetiredLabSubpath(pathname: string): boolean {
  return pathname.startsWith("/lab/");
}
