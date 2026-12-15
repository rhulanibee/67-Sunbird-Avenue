/**
 * Shared helpers for reading the session token from a request.
 *
 * The session is a signed JWT that can travel via several transports:
 *   1. `sunbird_session` HttpOnly cookie (normal browsers / own tab)
 *   2. `Authorization: Bearer <token>` header (client-side fallback)
 *   3. `x-session-token` custom header (proxies sometimes strip Authorization)
 *   4. `?__st=<token>` query parameter (last resort — some preview proxies strip
 *      both cookies and authorization headers on cross-site iframes)
 *
 * Middleware also forwards every candidate it saw via `x-sunbird-session` so
 * that server components / route handlers can verify them without re-reading
 * the original URL.
 *
 * Pure and dependency-free so it can be used from the Edge middleware, Node
 * server code and unit tests.
 */

export const SESSION_QUERY_PARAM = "__st";
export const SESSION_TOKEN_HEADER = "x-session-token";
export const SESSION_FORWARD_HEADER = "x-sunbird-session";

export function extractBearerToken(headerValue: string | null | undefined): string | null {
  if (!headerValue) return null;
  const match = /^\s*Bearer\s+(\S+)\s*$/i.exec(headerValue);
  return match && match[1] ? match[1] : null;
}

export type SessionTokenSources = {
  cookie?: string | null;
  authorization?: string | null;
  customHeader?: string | null;
  /** Comma-separated list forwarded by the middleware. */
  forwarded?: string | null;
  query?: string | null;
};

/**
 * Collect all candidate session tokens from the transports present on a
 * request, preserving priority order and removing duplicates/empties.
 *
 * Explicit credentials (an Authorization header or `?__st=` query token the
 * client attached deliberately) come first, then tokens forwarded by the
 * middleware (winner first), and finally the ambient cookie. That way a
 * freshly issued token is never shadowed by an older cookie still present in
 * the browser.
 */
export function collectSessionTokens(sources: SessionTokenSources): string[] {
  const tokens: string[] = [];
  const add = (value: string | null | undefined) => {
    if (!value) return;
    const token = value.trim();
    if (!token || token.includes(",")) return;
    if (!tokens.includes(token)) tokens.push(token);
  };

  add(extractBearerToken(sources.authorization));
  add(sources.customHeader);
  add(sources.query);
  if (sources.forwarded) {
    for (const part of sources.forwarded.split(",")) add(part);
  }
  add(sources.cookie);

  return tokens;
}
