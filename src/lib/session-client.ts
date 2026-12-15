/**
 * Client-side session token handling.
 *
 * The app normally authenticates with an HttpOnly session cookie. However,
 * some browsers block third-party cookies inside embedded preview frames
 * (e.g. the Arena preview panel, which renders this app in an iframe on a
 * different site). In that situation the cookie is never stored or sent, so
 * the login API also returns the signed JWT and we keep it here and send it
 * as `Authorization: Bearer <token>` on same-origin requests.
 *
 * Storage: localStorage (persists across iframe reloads), with an in-memory
 * fallback when storage is unavailable or blocked.
 */

const STORAGE_KEY = "sunbird_session_token";

let memoryToken: string | null = null;

export function getSessionToken(): string | null {
  if (memoryToken) return memoryToken;
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      memoryToken = stored;
      return stored;
    }
  } catch {
    /* storage blocked (e.g. sandboxed iframe) — fall back to memory only */
  }
  return null;
}

export function setSessionToken(token: string): void {
  memoryToken = token;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, token);
  } catch {
    /* memory only */
  }
}

export function clearSessionToken(): void {
  memoryToken = null;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** Authorization header for the current session, or an empty object. */
export function authHeaders(): Record<string, string> {
  const token = getSessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

let interceptorInstalled = false;

/**
 * Attach `Authorization: Bearer <token>` to same-origin `fetch` calls when a
 * token is present. This covers our own `apiFetch` calls, Next.js App Router
 * client-side navigations (RSC fetches), and link prefetches — all of which
 * go through the global `fetch`.
 */
export function installAuthFetchInterceptor(): void {
  if (interceptorInstalled || typeof window === "undefined") return;
  interceptorInstalled = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      const token = getSessionToken();
      if (token) {
        const rawUrl =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const target = new URL(rawUrl, window.location.href);
        if (target.origin === window.location.origin) {
          const baseHeaders = init?.headers ?? (input instanceof Request ? input.headers : undefined);
          const headers = new Headers(baseHeaders);
          if (!headers.has("authorization")) {
            headers.set("authorization", `Bearer ${token}`);
            return originalFetch(input, { ...(init ?? {}), headers });
          }
        }
      }
    } catch {
      /* fall through to the plain request */
    }
    return originalFetch(input, init);
  };
}
