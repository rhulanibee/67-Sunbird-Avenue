import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody, HttpError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { unitUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const { id } = await params;
    const input = unitUpdateSchema.parse(await parseJsonBody(request));

    const unit = await prisma.unit.findUnique({ where: { id } });
    if (!unit) return fail("Unit not found.", 404);

    const clash = await prisma.unit.findFirst({
      where: {
        id: { not: id },
        propertyName: input.propertyName,
        unitNumber: input.unitNumber,
      },
    });
    if (clash) throw new HttpError(`Unit ${input.unitNumber} at ${input.propertyName} already exists.`, 409);

    const updated = await prisma.unit.update({
      where: { id },
      data: {
        propertyName: input.propertyName,
        unitNumber: input.unitNumber,
        monthlyRent: input.monthlyRent,
      },
    });
    return ok({ unit: updated });
  });
}

export async function DELETE(_request: Request, { params }: Ctx) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const { id } = await params;

    const unit = await prisma.unit.findUnique({
      where: { id },
      include: { _count: { select: { leases: true, tickets: true } } },
    });
    if (!unit) return fail("Unit not found.", 404);

    if (unit._count.leases > 0 || unit._count.tickets > 0) {
      return fail(
        "This unit has lease or ticket history and cannot be deleted. Update its details instead to preserve your records.",
        409,
      );
    }

    await prisma.unit.delete({ where: { id } });
    return ok({ success: true });
  });
}
