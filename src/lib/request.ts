/**
 * Request helpers for cookie/session handling.
 *
 * The app is often viewed inside an embedded preview frame on a different
 * site (e.g. https://{port}-{sandboxId}.e2b.app inside the Arena chat UI).
 * Browsers do not send `SameSite=Lax` cookies for those subresource/navigation
 * requests, so on HTTPS we issue the session cookie as
 * `SameSite=None; Secure; Partitioned` (CHIPS). That works both top-level and
 * inside a cross-site frame. Plain-HTTP localhost keeps `SameSite=Lax`.
 */

export function isHttpsRequest(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0]!.trim().toLowerCase() === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export type SessionCookieOptions = {
  httpOnly: true;
  sameSite: "lax" | "none";
  secure: boolean;
  partitioned?: boolean;
  path: string;
  maxAge: number;
};

/** Cookie attributes for the session cookie for a given request. */
export function sessionCookieOptions(request?: Request, maxAge = 60 * 60 * 24 * 7): SessionCookieOptions {
  const https = request ? isHttpsRequest(request) : process.env.NODE_ENV === "production";
  if (https) {
    return {
      httpOnly: true,
      // Required for cross-site (iframe) contexts; Partitioned keeps it scoped
      // to the embedding site (CHIPS) where supported.
      sameSite: "none",
      secure: true,
      partitioned: true,
      path: "/",
      maxAge,
    };
  }
  return { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge };
}
