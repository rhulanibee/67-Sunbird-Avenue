import { handleRoute, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getTicketsForOwner, getTicketStatsForOwner } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const url = new URL(request.url);
    const [result, stats] = await Promise.all([
      getTicketsForOwner({
        type: url.searchParams.get("type") || undefined,
        status: url.searchParams.get("status") || undefined,
        priority: url.searchParams.get("priority") || undefined,
        unitId: url.searchParams.get("unitId") || undefined,
        category: url.searchParams.get("category") || undefined,
      }),
      getTicketStatsForOwner(),
    ]);
    return ok({ tickets: result.tickets, units: result.units, stats });
  });
}
