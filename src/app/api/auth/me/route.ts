import { handleRoute, ok, fail } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import type { MeResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handleRoute(async () => {
    const user = await getSessionUser();
    if (!user) return fail("Not signed in.", 401);
    const payload: MeResponse = { user };
    return ok(payload);
  });
}
