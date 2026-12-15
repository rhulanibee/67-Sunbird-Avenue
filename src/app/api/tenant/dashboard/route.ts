import { handleRoute, ok, fail } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getTenantDashboard } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handleRoute(async () => {
    const user = await requireUser("TENANT");
    const data = await getTenantDashboard(user.id);
    if (!data) return fail("Account not found.", 404);
    return ok(data);
  });
}
