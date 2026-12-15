import { handleRoute, ok } from "@/lib/api";
import { clearSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST() {
  return handleRoute(async () => {
    await clearSessionCookie();
    return ok({ success: true });
  });
}
