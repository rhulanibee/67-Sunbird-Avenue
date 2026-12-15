import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { SESSION_COOKIE } from "@/lib/constants";
import {
  SESSION_FORWARD_HEADER,
  SESSION_QUERY_PARAM,
  SESSION_TOKEN_HEADER,
  collectSessionTokens,
} from "@/lib/session-header";

function secretKey(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "sunbird-local-dev-secret-change-me-in-production-7f3a9c1e5b2d48a6";
  return new TextEncoder().encode(secret);
}

type SessionRole = "OWNER" | "TENANT";

/** Every candidate token present on the request (cookie, headers, ?__st=). */
function candidateTokens(request: NextRequest): string[] {
  return collectSessionTokens({
    cookie: request.cookies.get(SESSION_COOKIE)?.value,
    authorization: request.headers.get("authorization"),
    customHeader: request.headers.get(SESSION_TOKEN_HEADER),
    forwarded: request.headers.get(SESSION_FORWARD_HEADER),
    query: request.nextUrl.searchParams.get(SESSION_QUERY_PARAM),
  });
}

/**
 * Verify the candidates in order and return the first valid session.
 * A stale cookie must never shadow a valid token from another transport.
 */
async function readSession(tokens: string[]): Promise<{ role: SessionRole; sub: string; token: string } | null> {
  for (const token of tokens) {
    try {
      const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
      if (!payload.sub) continue;
      if (payload.role !== "OWNER" && payload.role !== "TENANT") continue;
      return { role: payload.role, sub: payload.sub, token };
    } catch {
      // try the next candidate
    }
  }
  return null;
}

const homeFor = (role: SessionRole) => (role === "OWNER" ? "/owner/dashboard" : "/tenant/dashboard");

/**
 * Continue to the page/route while forwarding candidate tokens to server
 * components and route handlers via `x-sunbird-session`. When the middleware
 * verified a session, the winning token is forwarded first so downstream code
 * resolves the same user the middleware did.
 */
function nextWithSession(request: NextRequest, tokens: string[], winner?: string | null): NextResponse {
  if (tokens.length === 0) return NextResponse.next();
  const ordered = winner ? [winner, ...tokens.filter((t) => t !== winner)] : tokens;
  const headers = new Headers(request.headers);
  headers.set(SESSION_FORWARD_HEADER, ordered.join(","));
  return NextResponse.next({ request: { headers } });
}

/**
 * Redirect, keeping the session alive for clients that authenticate via the
 * `?__st=` query parameter (their redirected request has no headers/cookie).
 */
function redirectWithSession(request: NextRequest, path: string, session: { token: string } | null): NextResponse {
  const url = new URL(path, request.url);
  if (session && request.nextUrl.searchParams.has(SESSION_QUERY_PARAM)) {
    url.searchParams.set(SESSION_QUERY_PARAM, session.token);
  }
  return NextResponse.redirect(url);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const tokens = candidateTokens(request);

  // API routes enforce their own auth (requireUser); just forward the tokens
  // so the `?__st=` / header fallbacks reach the route handlers.
  if (pathname.startsWith("/api/")) {
    return nextWithSession(request, tokens);
  }

  const session = tokens.length > 0 ? await readSession(tokens) : null;

  // Authenticated users visiting /login or / go straight to their portal.
  if (pathname === "/" || pathname === "/login") {
    if (session) {
      return redirectWithSession(request, homeFor(session.role), session);
    }
    return nextWithSession(request, tokens);
  }

  // Portal pages require a session with the matching role.
  if (pathname.startsWith("/owner")) {
    if (!session) {
      const url = new URL("/login", request.url);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    if (session.role !== "OWNER") {
      return redirectWithSession(request, "/tenant/dashboard", session);
    }
    return nextWithSession(request, tokens, session.token);
  }

  if (pathname.startsWith("/tenant")) {
    if (!session) {
      const url = new URL("/login", request.url);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    if (session.role !== "TENANT") {
      return redirectWithSession(request, "/owner/dashboard", session);
    }
    return nextWithSession(request, tokens, session.token);
  }

  return nextWithSession(request, tokens);
}

export const config = {
  matcher: ["/", "/login", "/owner/:path*", "/tenant/:path*", "/api/:path*"],
};
