import { handleRoute, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getOwnerDashboard } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const data = await getOwnerDashboard();
    return ok(data);
  });
}
