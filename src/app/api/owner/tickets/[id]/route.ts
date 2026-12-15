import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ticketUpdateSchema } from "@/lib/validation";
import { serializeTicket } from "@/lib/queries";
import type { TicketWithRelations } from "@/lib/lease-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const { id } = await params;
    const input = ticketUpdateSchema.parse(await parseJsonBody(request));

    const existing = await prisma.ticket.findUnique({ where: { id } });
    if (!existing) return fail("Ticket not found.", 404);

    // Only overwrite the response note when one is submitted; keep previous notes otherwise.
    const ownerResponse = input.ownerResponse.length > 0 ? input.ownerResponse : existing.ownerResponse;

    const updated = await prisma.ticket.update({
      where: { id },
      data: { status: input.status, ownerResponse },
      include: { tenant: { select: { fullName: true, email: true } }, unit: true },
    });

    return ok({ ticket: serializeTicket(updated as unknown as TicketWithRelations) });
  });
}
