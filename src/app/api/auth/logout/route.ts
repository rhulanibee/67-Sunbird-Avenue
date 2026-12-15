import { handleRoute, ok } from "@/lib/api";
import { clearSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleRoute(async () => {
    await clearSessionCookie(request);
    return ok({ success: true });
  });
}
