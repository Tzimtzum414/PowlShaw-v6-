import { NextResponse } from "next/server";

/**
 * First-byte 404 document for proxy `deny` decisions.
 *
 * A bare `new NextResponse(null, { status: 404 })` renders as a blank white
 * page in the browser, because the response has no body at all. Unknown public
 * slugs are decided in the proxy (Cache Components would otherwise commit a
 * `200` shell first), so the proxy has to ship a readable document itself.
 *
 * The document is script-free like the 403 gate: no inline handler, no external
 * script, and CSP is a frozen, stricter policy than the site shell so the
 * response cannot grow executable content.
 */

export const NOT_FOUND_TITLE = "从陡壁悬崖上探出身躯";

/** Stricter than the site policy: no script-src at all, no default fallback. */
export const NOT_FOUND_CSP =
  "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; style-src 'unsafe-inline'";

export function notFoundHtml(): string {
  return [
    "<!doctype html>",
    '<html lang="zh-CN">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow, noarchive">',
    "<title>404 · 破晓</title>",
    "<style>",
    "html,body{margin:0;min-height:100%;}",
    "body{background:#f5f1e8;color:#2a2724;",
    'font-family:"Noto Serif SC","Songti SC",Georgia,serif;',
    "display:grid;place-items:center;padding:3rem 1.5rem;box-sizing:border-box;}",
    "main{max-width:34rem;text-align:center;}",
    ".brand{font-size:.75rem;letter-spacing:.28em;text-transform:uppercase;color:#6b645b;margin:0 0 2.5rem;}",
    ".code{font-size:.8rem;letter-spacing:.32em;color:#7c2f28;margin:0 0 1rem;}",
    "h1{font-size:clamp(1.6rem,4vw,2.4rem);font-weight:500;line-height:1.4;margin:0 0 1rem;}",
    ".hint{font-size:.95rem;line-height:1.9;color:#544e46;margin:0 0 2.25rem;}",
    "a{color:#7c2f28;text-decoration:none;border-bottom:1px solid currentColor;padding-bottom:.15rem;}",
    "a:focus-visible{outline:2px solid #7c2f28;outline-offset:4px;}",
    ".links{display:flex;gap:1.5rem;justify-content:center;flex-wrap:wrap;margin:0;}",
    "</style>",
    "</head>",
    "<body>",
    "<main>",
    '<p class="brand">破晓 · POWLSHAW</p>',
    '<p class="code">404</p>',
    "<h1>" + NOT_FOUND_TITLE + "</h1>",
    '<p class="hint">这一页不在馆藏中，或许它从未落笔，或许已经移入别卷。</p>',
    '<p class="links"><a href="/home">返回首页</a><a href="/wander">进入空房间</a></p>',
    "</main>",
    "</body>",
    "</html>",
  ].join("");
}

/**
 * Bare 404 document. The proxy layers the gate headers (`x-ps-gate`,
 * `private, no-store`, `noindex`) on top via `applyDecisionHeaders`.
 */
export function createNotFoundResponse(): NextResponse {
  return new NextResponse(notFoundHtml(), {
    status: 404,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": NOT_FOUND_CSP,
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
    },
  });
}
