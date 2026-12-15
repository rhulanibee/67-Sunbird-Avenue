/**
 * Client-side session token handling and transport negotiation.
 *
 * The app normally authenticates with an HttpOnly session cookie. However,
 * browsers inside embedded preview frames can block cookies, strip the
 * `Authorization` header, or both (cross-site iframe + proxy in between).
 * The login API therefore also returns the signed JWT, and we try transports
 * in order of preference:
 *
 *   1. cookie — nothing to do client-side; the browser sends it
 *   2. header — `Authorization: Bearer` + `x-session-token` request headers
 *   3. query  — `?__st=<token>` appended to same-origin request URLs
 *
 * The first transport confirmed by `/api/auth/me` is remembered and applied
 * to every same-origin `fetch` (our API calls, Next.js RSC navigations and
 * link prefetches).
 *
 * Storage: localStorage, with an in-memory fallback when storage is blocked.
 */

import { SESSION_QUERY_PARAM, SESSION_TOKEN_HEADER } from "@/lib/session-header";
import type { SessionUser } from "@/lib/types";

const TOKEN_KEY = "sunbird_session_token";
const TRANSPORT_KEY = "sunbird_session_transport";

export type SessionTransport = "cookie" | "header" | "query";

let memoryToken: string | null = null;
let memoryTransport: SessionTransport | null = null;
let probing = false;

function storageGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage blocked — memory fallback keeps working for this page */
  }
}

function storageRemove(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function getSessionToken(): string | null {
  if (memoryToken) return memoryToken;
  const stored = storageGet(TOKEN_KEY);
  if (stored) memoryToken = stored;
  return memoryToken;
}

export function setSessionToken(token: string): void {
  memoryToken = token;
  storageSet(TOKEN_KEY, token);
}

function parseTransport(value: string | null): SessionTransport | null {
  return value === "cookie" || value === "header" || value === "query" ? value : null;
}

export function getSessionTransport(): SessionTransport | null {
  if (memoryTransport) return memoryTransport;
  memoryTransport = parseTransport(storageGet(TRANSPORT_KEY));
  return memoryTransport;
}

export function setSessionTransport(transport: SessionTransport | null): void {
  memoryTransport = transport;
  if (transport) storageSet(TRANSPORT_KEY, transport);
  else storageRemove(TRANSPORT_KEY);
}

export function clearSessionToken(): void {
  memoryToken = null;
  setSessionTransport(null);
  storageRemove(TOKEN_KEY);
}

/** Headers to attach for the current transport (empty in cookie mode). */
export function authHeaders(): Record<string, string> {
  const token = getSessionToken();
  const transport = getSessionTransport();
  if (!token || !transport || transport === "cookie") return {};
  return { Authorization: `Bearer ${token}`, [SESSION_TOKEN_HEADER]: token };
}

/* ── Transport probing ─────────────────────────────────────────────── */

async function requestMe(token: string, mode: SessionTransport): Promise<SessionUser | null> {
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    let url = "/api/auth/me";
    if (mode === "header") {
      headers.Authorization = `Bearer ${token}`;
      headers[SESSION_TOKEN_HEADER] = token;
    } else if (mode === "query") {
      url = `/api/auth/me?${SESSION_QUERY_PARAM}=${encodeURIComponent(token)}`;
    }
    const res = await fetch(url, { headers, credentials: "same-origin", cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: SessionUser };
    return data.user ?? null;
  } catch {
    return null;
  }
}

/**
 * Find the first transport the server accepts for this token, remember it and
 * return the signed-in user. Returns null when every transport fails.
 *
 * When `expectUserId` is given, a transport only counts if the server resolves
 * that exact user — this stops a leftover cookie from an older session for a
 * different account from shadowing a freshly issued token.
 */
export async function probeSession(
  token: string,
  expectUserId?: string,
): Promise<{ transport: SessionTransport; user: SessionUser } | null> {
  probing = true;
  try {
    for (const mode of ["cookie", "header", "query"] as const) {
      const user = await requestMe(token, mode);
      if (user && (!expectUserId || user.id === expectUserId)) {
        setSessionTransport(mode);
        return { transport: mode, user };
      }
    }
    return null;
  } finally {
    probing = false;
  }
}

/**
 * Adopt a session token delivered via `?__st=` (e.g. the "open the app in its
 * own tab" link) into this tab's storage and strip it from the address bar.
 */
export function captureTokenFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(window.location.href);
    const token = url.searchParams.get(SESSION_QUERY_PARAM);
    if (!token) return null;
    setSessionToken(token);
    url.searchParams.delete(SESSION_QUERY_PARAM);
    const cleaned = url.pathname + (url.search || "") + (url.hash || "");
    window.history.replaceState(window.history.state, "", cleaned);
    return token;
  } catch {
    return null;
  }
}

/**
 * Strip `?__st=` from a fetch response's `url` so Next.js never treats the
 * token-bearing URL as the canonical URL (it would otherwise end up in the
 * browser history).
 */
function cleanResponseUrl(res: Response): Response {
  try {
    if (!res.url || !res.url.includes(SESSION_QUERY_PARAM)) return res;
    const cleaned = new URL(res.url);
    if (!cleaned.searchParams.has(SESSION_QUERY_PARAM)) return res;
    cleaned.searchParams.delete(SESSION_QUERY_PARAM);
    const copy = new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
    Object.defineProperty(copy, "url", { value: cleaned.toString(), configurable: true });
    Object.defineProperty(copy, "redirected", { value: res.redirected, configurable: true });
    return copy;
  } catch {
    return res;
  }
}

/* ── Fetch interceptor ─────────────────────────────────────────────── */

let interceptorInstalled = false;

/**
 * Attach the session to same-origin `fetch` calls when cookies are blocked.
 * This covers our own `apiFetch` calls, Next.js App Router client-side
 * navigations (RSC fetches) and link prefetches — all go through `fetch`.
 */
export function installAuthFetchInterceptor(): void {
  if (interceptorInstalled || typeof window === "undefined") return;
  interceptorInstalled = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      const token = getSessionToken();
      const transport = getSessionTransport();
      if (!probing && token && transport && transport !== "cookie") {
        const isRequest = typeof Request !== "undefined" && input instanceof Request;
        const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const target = new URL(rawUrl, window.location.href);

        if (target.origin === window.location.origin) {
          let appendedQuery = false;
          if (transport === "query" && !target.searchParams.has(SESSION_QUERY_PARAM)) {
            target.searchParams.set(SESSION_QUERY_PARAM, token);
            appendedQuery = true;
          }

          const headers = new Headers(init?.headers ?? (isRequest ? (input as Request).headers : undefined));
          if (!headers.has("authorization")) headers.set("authorization", `Bearer ${token}`);
          if (!headers.has(SESSION_TOKEN_HEADER)) headers.set(SESSION_TOKEN_HEADER, token);

          let result: Promise<Response> | null = null;
          if (isRequest) {
            try {
              result = originalFetch(new Request(input as Request, { headers }));
            } catch {
              result = null; /* rebuild failed (e.g. consumed body) — send as-is */
            }
          } else {
            result = originalFetch(target.toString(), { ...(init ?? {}), headers });
          }
          if (result) {
            return appendedQuery ? result.then(cleanResponseUrl) : result;
          }
        }
      }
    } catch {
      /* fall through to the plain request */
    }
    return originalFetch(input, init);
  };
}
