import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody, HttpError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { leaseCreateSchema } from "@/lib/validation";
import { parseIsoDate } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const input = leaseCreateSchema.parse(await parseJsonBody(request));

    const [tenant, unit] = await Promise.all([
      prisma.user.findUnique({ where: { id: input.tenantId } }),
      prisma.unit.findUnique({ where: { id: input.unitId } }),
    ]);
    if (!tenant || tenant.role !== "TENANT") return fail("Tenant not found.", 404);
    if (!unit) return fail("Unit not found.", 404);

    const tenantLease = await prisma.lease.findFirst({ where: { tenantId: tenant.id, isActive: true } });
    if (tenantLease) throw new HttpError(`${tenant.fullName} already has an active lease. End it before assigning a new unit.`, 409);

    const unitLease = await prisma.lease.findFirst({ where: { unitId: unit.id, isActive: true } });
    if (unitLease) throw new HttpError(`Unit ${unit.unitNumber} is already occupied by an active lease.`, 409);

    const startDate = parseIsoDate(input.startDate)!;
    const endDate = parseIsoDate(input.endDate)!;

    const lease = await prisma.$transaction(async (tx) => {
      const created = await tx.lease.create({
        data: {
          tenantId: tenant.id,
          unitId: unit.id,
          startDate,
          endDate,
          monthlyRent: input.monthlyRent,
          billingDay: input.billingDay,
          isActive: true,
        },
      });
      await tx.unit.update({
        where: { id: unit.id },
        data: { status: "OCCUPIED", monthlyRent: input.monthlyRent },
      });
      return created;
    });

    return ok({ lease: { id: lease.id, tenantId: lease.tenantId, unitId: lease.unitId } }, 201);
  });
}
