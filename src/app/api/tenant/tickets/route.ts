import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ticketCreateSchema } from "@/lib/validation";
import { getTicketsForTenant, loadActiveLeaseForTenant, serializeTicket } from "@/lib/queries";
import type { TicketWithRelations } from "@/lib/lease-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handleRoute(async () => {
    const user = await requireUser("TENANT");
    const tickets = await getTicketsForTenant(user.id);
    return ok({ tickets });
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireUser("TENANT");
    const body = await parseJsonBody(request);
    const input = ticketCreateSchema.parse(body);

    const lease = await loadActiveLeaseForTenant(user.id);
    if (!lease) {
      return fail("You need an active lease before you can log a repair or complaint. Please contact your property manager.", 400);
    }

    // A tenant can only attach files that were uploaded to /uploads by this app.
    const created = await prisma.ticket.create({
      data: {
        tenantId: user.id,
        unitId: lease.unitId,
        type: input.type,
        category: input.category,
        priority: input.priority,
        title: input.title,
        description: input.description,
        attachmentUrl: input.attachmentUrl ?? null,
        status: "OPEN",
      },
      include: { tenant: { select: { fullName: true, email: true } }, unit: true },
    });

    return ok({ ticket: serializeTicket(created as unknown as TicketWithRelations) }, 201);
  });
}
