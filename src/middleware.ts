import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { extractBearerToken } from "@/lib/session-header";

const SESSION_COOKIE = "sunbird_session";

function secretKey(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "sunbird-local-dev-secret-change-me-in-production-7f3a9c1e5b2d48a6";
  return new TextEncoder().encode(secret);
}

type SessionRole = "OWNER" | "TENANT";

async function readSessionRole(request: NextRequest): Promise<{ role: SessionRole; sub: string } | null> {
  // Cookie first (normal tabs); fall back to the Bearer token the client sends
  // when a browser blocks cookies inside an embedded preview frame.
  const token =
    request.cookies.get(SESSION_COOKIE)?.value ??
    extractBearerToken(request.headers.get("authorization"));
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (!payload.sub) return null;
    if (payload.role !== "OWNER" && payload.role !== "TENANT") return null;
    return { role: payload.role, sub: payload.sub };
  } catch {
    return null;
  }
}

const homeFor = (role: SessionRole) => (role === "OWNER" ? "/owner/dashboard" : "/tenant/dashboard");

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await readSessionRole(request);

  // Authenticated users visiting /login or / go straight to their portal.
  if (pathname === "/login" || pathname === "/") {
    if (pathname === "/" && session) {
      return NextResponse.redirect(new URL(homeFor(session.role), request.url));
    }
    if (pathname === "/login" && session) {
      return NextResponse.redirect(new URL(homeFor(session.role), request.url));
    }
    return NextResponse.next();
  }

  // Portal pages require a session with the matching role.
  if (pathname.startsWith("/owner")) {
    if (!session) {
      const url = new URL("/login", request.url);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    if (session.role !== "OWNER") {
      return NextResponse.redirect(new URL("/tenant/dashboard", request.url));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/tenant")) {
    if (!session) {
      const url = new URL("/login", request.url);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    if (session.role !== "TENANT") {
      return NextResponse.redirect(new URL("/owner/dashboard", request.url));
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/owner/:path*", "/tenant/:path*"],
};
