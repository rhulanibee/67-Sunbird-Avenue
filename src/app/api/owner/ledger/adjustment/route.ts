import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { adjustmentSchema } from "@/lib/validation";
import { parseIsoDate } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Post a LATE_FEE, ADJUSTMENT (charge or credit) or manual RENT_CHARGE. */
export async function POST(request: Request) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const input = adjustmentSchema.parse(await parseJsonBody(request));

    const lease = await prisma.lease.findUnique({
      where: { id: input.leaseId },
      include: { unit: true, tenant: { select: { fullName: true } } },
    });
    if (!lease) return fail("Lease not found.", 404);

    const isCredit = input.type === "ADJUSTMENT" && input.direction === "CREDIT";
    const signedAmount = isCredit ? -Math.abs(input.amount) : Math.abs(input.amount);
    const date = parseIsoDate(input.date)!;
    const prefix = input.type === "LATE_FEE" ? "FEE" : input.type === "ADJUSTMENT" ? (isCredit ? "CRD" : "ADJ") : "RENT";
    const reference = input.reference ? `${prefix}-${input.reference}` : `${prefix}-${Date.now().toString(36).toUpperCase()}`;

    const tx = await prisma.ledgerTransaction.create({
      data: {
        leaseId: lease.id,
        date,
        type: input.type,
        description: input.description,
        amount: signedAmount,
        reference,
      },
    });

    const balanceAgg = await prisma.ledgerTransaction.aggregate({
      where: { leaseId: lease.id },
      _sum: { amount: true },
    });

    return ok(
      {
        transaction: {
          id: tx.id,
          reference: tx.reference,
          amount: tx.amount,
          date: tx.date.toISOString(),
          description: tx.description,
          type: tx.type,
        },
        tenantName: lease.tenant.fullName,
        unitNumber: lease.unit.unitNumber,
        newBalance: Math.round(((balanceAgg._sum.amount ?? 0) + Number.EPSILON) * 100) / 100,
      },
      201,
    );
  });
}
