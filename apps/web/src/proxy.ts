import { NextResponse, type NextRequest } from "next/server";
import { getDatabase } from "../../../packages/db/src/client";
import { evaluateGate, type ProxyActor, type ProxyDecision } from "./server/proxy/gate";
import {
  isRetiredLabSubpath,
  isRetiredLoreMediaPath,
  resolveV6StaticRedirect,
} from "./server/proxy/v6-redirects";
import {
  INTERNAL_REWRITE_HEADER,
  INTERNAL_USER_HEADER,
  applyNoindex,
  applyPrivateNoStore,
  clearedSessionCookies,
  readRequestCookie,
  signInternalRewrite,
  signInternalUser,
  stripInternalHeaders,
  verifyInternalRewrite,
} from "./server/proxy/internal-signature";

export const SESSION_COOKIE_NAME = "ps_session";

function internalSecret(): string | null {
  const configured = process.env.INTERNAL_REWRITE_SECRET;
  if (configured && configured.length > 0) return configured;
  if (process.env.NODE_ENV !== "production") return "powlshaw-dev-internal-rewrite-secret";
  return null;
}

function plain(status: number, headers?: Record<string, string>): NextResponse {
  return new NextResponse(null, headers ? { status, headers } : { status });
}

function applyDecisionHeaders(response: NextResponse, decision: ProxyDecision): void {
  if (decision.privateNoStore) applyPrivateNoStore(response.headers);
  if ("noindex" in decision && decision.noindex) applyNoindex(response.headers);
  if (decision.clearCookies) {
    const secure = process.env.NODE_ENV === "production";
    for (const { name, ...options } of clearedSessionCookies(secure)) {
      response.cookies.set(name, "", options);
    }
  }
  response.headers.set("x-ps-gate", "1");
}

function signUserHeader(secret: string, actor: ProxyActor, nowSeconds: number): string {
  return signInternalUser(secret, {
    userId: actor.id,
    role: actor.role,
    status: actor.status,
    sessionId: actor.sessionId,
    ts: nowSeconds,
  });
}

function nextWithHeaders(
  request: NextRequest,
  decision: Extract<ProxyDecision, { kind: "pass" }>,
  secret: string | null,
): NextResponse {
  const headers = new Headers(request.headers);
  stripInternalHeaders(headers);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (decision.actor && secret) {
    headers.set(INTERNAL_USER_HEADER, signUserHeader(secret, decision.actor, nowSeconds));
  }
  const response = NextResponse.next({ request: { headers } });
  applyDecisionHeaders(response, decision);
  return response;
}

function rewriteWithSignature(
  request: NextRequest,
  targetPath: string,
  status: 403 | 200,
  decision: ProxyDecision,
  secret: string | null,
): NextResponse {
  const headers = new Headers(request.headers);
  stripInternalHeaders(headers);
  if (secret) {
    const nowSeconds = Math.floor(Date.now() / 1000);
    headers.set(INTERNAL_REWRITE_HEADER, signInternalRewrite({ secret, targetPath, nowSeconds }));
  }
  const response = NextResponse.rewrite(new URL(targetPath, request.url), {
    status,
    request: { headers },
  });
  applyDecisionHeaders(response, decision);
  return response;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const staticRedirect = resolveV6StaticRedirect(pathname, search);
  if (staticRedirect) {
    const response = NextResponse.redirect(new URL(staticRedirect, request.url), 308);
    response.headers.set("x-ps-gate", "1");
    return response;
  }
  if (isRetiredLabSubpath(pathname) || isRetiredLoreMediaPath(pathname)) {
    return plain(404, { "x-ps-gate": "1", "cache-control": "private, no-store" });
  }
  // D73: the lore teaser never existed in V6 and must stay unreachable without touching the DB.
  if (pathname === "/_lore-teaser" || pathname.startsWith("/_lore-teaser/")) {
    return plain(404, { "x-ps-gate": "1", "cache-control": "private, no-store" });
  }
  const secret = internalSecret();
  const incomingRewrite = request.headers.get(INTERNAL_REWRITE_HEADER);
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (pathname === "/_forbidden") {
    const valid =
      secret !== null &&
      incomingRewrite !== null &&
      verifyInternalRewrite({
        secret,
        value: incomingRewrite,
        expectedTargetPath: pathname,
        nowSeconds,
      });
    if (!valid) return plain(404, { "x-ps-gate": "1", "cache-control": "private, no-store" });
    const headers = new Headers(request.headers);
    stripInternalHeaders(headers);
    const response = NextResponse.next({ request: { headers } });
    applyPrivateNoStore(response.headers);
    response.headers.set("x-ps-gate", "1");
    return response;
  }

  if (!secret && pathname !== "/api/health") {
    return plain(503, { "x-ps-gate": "1", "cache-control": "private, no-store" });
  }

  const sessionToken = readRequestCookie(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  let decision: ProxyDecision;
  try {
    decision = await evaluateGate({
      client: (await getDatabase()).client,
      pathname,
      search,
      sessionToken,
      nowSeconds,
    });
  } catch {
    decision = {
      kind: "deny",
      status: 503,
      privateNoStore: true,
      noindex: false,
      clearCookies: false,
      reason: "gate_failure",
    };
  }

  switch (decision.kind) {
    case "pass":
      return nextWithHeaders(request, decision, secret);
    case "redirect": {
      const response = NextResponse.redirect(new URL(decision.location, request.url), 307);
      applyDecisionHeaders(response, decision);
      return response;
    }
    case "rewrite":
      return rewriteWithSignature(request, decision.targetPath, decision.status, decision, secret);
    case "deny": {
      const response = plain(decision.status, { "x-ps-gate": "1" });
      applyDecisionHeaders(response, decision);
      return response;
    }
  }
}

export default proxy;

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|_vercel|fonts|etchings|textures|brand|favicon.ico|robots.txt|sitemap.xml).*)",
  ],
};
