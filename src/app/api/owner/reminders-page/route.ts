import { handleRoute, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getRemindersPageData } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Full reminder-centre payload: SMTP status, tenants owing, email logs, template defaults. */
export async function GET() {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const data = await getRemindersPageData();
    return ok(data);
  });
}
