import "server-only";
import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/constants";
import { sessionCookieOptions, type SessionCookieOptions } from "@/lib/request";
import {
  SESSION_FORWARD_HEADER,
  SESSION_QUERY_PARAM,
  SESSION_TOKEN_HEADER,
  collectSessionTokens,
} from "@/lib/session-header";
import type { Role, SessionUser } from "@/lib/types";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

function secretKey(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "sunbird-local-dev-secret-change-me-in-production-7f3a9c1e5b2d48a6";
  return new TextEncoder().encode(secret);
}

export type SessionPayload = {
  sub: string;
  email: string;
  role: Role;
  name: string;
};

export async function createSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({ email: user.email, role: user.role, name: user.fullName })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (!payload.sub || typeof payload.email !== "string" || typeof payload.role !== "string") return null;
    if (payload.role !== "OWNER" && payload.role !== "TENANT") return null;
    return {
      sub: payload.sub,
      email: payload.email,
      role: payload.role,
      name: typeof payload.name === "string" ? payload.name : "",
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string, request?: Request): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions(request, SESSION_TTL_SECONDS));
}

export async function clearSessionCookie(request?: Request): Promise<void> {
  const store = await cookies();
  const opts: SessionCookieOptions = sessionCookieOptions(request, 0);
  store.set(SESSION_COOKIE, "", { ...opts, maxAge: 0, expires: new Date(0) });
}

/** Verify one token and load the matching user (DB-checked). */
async function userFromToken(token: string): Promise<SessionUser | null> {
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, email: true, fullName: true, role: true },
  });
  if (!user) return null;
  if (user.role !== "OWNER" && user.role !== "TENANT") return null;

  return { id: user.id, email: user.email, fullName: user.fullName, role: user.role as Role };
}

async function userFromTokens(tokens: string[]): Promise<SessionUser | null> {
  for (const token of tokens) {
    const user = await userFromToken(token);
    if (user) return user;
  }
  return null;
}

/**
 * Resolve the signed-in user from the session cookie or any of the fallback
 * transports, verified against the database so deleted users or role changes
 * take effect immediately.
 *
 * The token may arrive via the cookie (normal browsers), an Authorization or
 * `x-session-token` header, the `?__st=` query parameter forwarded by the
 * middleware, or the `x-sunbird-session` header the middleware adds. Every
 * candidate is tried and the first one that verifies wins — a stale cookie
 * must never shadow a valid token from another transport.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const [store, requestHeaders] = await Promise.all([cookies(), headers()]);

  const candidates = collectSessionTokens({
    cookie: store.get(SESSION_COOKIE)?.value,
    authorization: requestHeaders.get("authorization"),
    customHeader: requestHeaders.get(SESSION_TOKEN_HEADER),
    forwarded: requestHeaders.get(SESSION_FORWARD_HEADER),
  });

  return userFromTokens(candidates);
}

/**
 * Route-handler variant: also reads a `?__st=` token straight from the request
 * URL, as a belt-and-braces fallback if middleware forwarding is unavailable.
 */
export async function getSessionUserFromRequest(request: Request): Promise<SessionUser | null> {
  const user = await getSessionUser();
  if (user) return user;

  try {
    const token = new URL(request.url).searchParams.get(SESSION_QUERY_PARAM);
    return token ? await userFromToken(token) : null;
  } catch {
    return null;
  }
}

export function homeFor(role: Role): string {
  return role === "OWNER" ? "/owner/dashboard" : "/tenant/dashboard";
}

/** Server-side guard for API routes / server components. Throws AuthError. */
export async function requireUser(role?: Role): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new AuthError("You need to sign in to continue.", 401);
  if (role && user.role !== role) {
    throw new AuthError(role === "OWNER" ? "Owner access is required for this action." : "Tenant access is required for this action.", 403);
  }
  return user;
}
