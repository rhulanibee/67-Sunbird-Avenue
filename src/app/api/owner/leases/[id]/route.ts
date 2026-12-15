import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { leaseUpdateSchema } from "@/lib/validation";
import { parseIsoDate } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const { id } = await params;
    const input = leaseUpdateSchema.parse(await parseJsonBody(request));

    const lease = await prisma.lease.findUnique({ where: { id } });
    if (!lease) return fail("Lease not found.", 404);

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.lease.update({
        where: { id },
        data: {
          monthlyRent: input.monthlyRent,
          billingDay: input.billingDay,
          startDate: parseIsoDate(input.startDate)!,
          endDate: parseIsoDate(input.endDate)!,
        },
      });
      if (lease.isActive) {
        await tx.unit.update({ where: { id: lease.unitId }, data: { monthlyRent: input.monthlyRent } });
      }
      return result;
    });

    return ok({ lease: { id: updated.id, monthlyRent: updated.monthlyRent, billingDay: updated.billingDay } });
  });
}

/** End (terminate) an active lease and mark the unit vacant. History is preserved. */
export async function DELETE(_request: Request, { params }: Ctx) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const { id } = await params;

    const lease = await prisma.lease.findUnique({ where: { id }, include: { unit: true } });
    if (!lease) return fail("Lease not found.", 404);
    if (!lease.isActive) return fail("This lease is already inactive.", 409);

    await prisma.$transaction(async (tx) => {
      await tx.lease.update({ where: { id }, data: { isActive: false } });
      const otherActive = await tx.lease.count({ where: { unitId: lease.unitId, isActive: true, id: { not: id } } });
      if (otherActive === 0) {
        await tx.unit.update({ where: { id: lease.unitId }, data: { status: "VACANT" } });
      }
    });

    return ok({ success: true });
  });
}
