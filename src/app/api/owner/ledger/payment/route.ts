import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { paymentSchema } from "@/lib/validation";
import { parseIsoDate, tzParts } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Record a rent payment received (stored as a negative ledger amount). */
export async function POST(request: Request) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const input = paymentSchema.parse(await parseJsonBody(request));

    const lease = await prisma.lease.findUnique({
      where: { id: input.leaseId },
      include: { unit: true, tenant: { select: { fullName: true } } },
    });
    if (!lease) return fail("Lease not found.", 404);
    if (!lease.isActive) return fail("Payments can only be recorded against an active lease.", 400);

    const paymentDate = parseIsoDate(input.date)!;
    const p = tzParts(paymentDate);
    const stamp = `${p.year}${String(p.month).padStart(2, "0")}${String(p.day).padStart(2, "0")}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;
    const reference = input.reference
      ? `PAY-${stamp} · ${input.reference.slice(0, 60)}`
      : `PAY-${stamp}`;

    const description = input.note ? `${input.method} — ${input.note}` : `${input.method} — rent payment`;

    const tx = await prisma.ledgerTransaction.create({
      data: {
        leaseId: lease.id,
        date: paymentDate,
        type: "PAYMENT",
        description,
        amount: -Math.abs(input.amount),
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
        },
        tenantName: lease.tenant.fullName,
        unitNumber: lease.unit.unitNumber,
        newBalance: Math.round(((balanceAgg._sum.amount ?? 0) + Number.EPSILON) * 100) / 100,
      },
      201,
    );
  });
}
