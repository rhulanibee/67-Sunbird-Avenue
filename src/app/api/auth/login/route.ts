import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody } from "@/lib/api";
import { loginSchema } from "@/lib/validation";
import { createSessionToken, homeFor, setSessionCookie } from "@/lib/auth";
import type { LoginResponse } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const body = await parseJsonBody(request);
    const input = loginSchema.parse(body);

    const user = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, email: true, fullName: true, role: true, passwordHash: true },
    });

    // Constant-ish response regardless of whether the account exists.
    const hash = user?.passwordHash ?? "$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin";
    const valid = await bcrypt.compare(input.password, hash).catch(() => false);

    if (!user || !valid) {
      return fail("Incorrect email or password. Please try again.", 401);
    }
    if (user.role !== "OWNER" && user.role !== "TENANT") {
      return fail("This account has no portal access.", 403);
    }

    const sessionUser = { id: user.id, email: user.email, fullName: user.fullName, role: user.role as "OWNER" | "TENANT" };
    const token = await createSessionToken(sessionUser);
    await setSessionCookie(token, request);

    const payload: LoginResponse = { user: sessionUser, redirectTo: homeFor(sessionUser.role), token };
    return ok(payload);
  });
}
