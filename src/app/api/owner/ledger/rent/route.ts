import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody, HttpError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { rentChargeSchema } from "@/lib/validation";
import { isAfterLeaseEnd, isBeforeLeaseStart, rentChargeDescription, rentReference } from "@/lib/ledger";
import { formatMonthYear, parseMonthKey, periodDueDate, dateOnly } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Post a monthly rent charge to a single lease for a billing period (YYYY-MM).
 * Idempotent per lease + period (enforced by the RENT-YYYY-MM reference).
 */
export async function POST(request: Request) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const input = rentChargeSchema.parse(await parseJsonBody(request));

    const lease = await prisma.lease.findUnique({
      where: { id: input.leaseId },
      include: { unit: true, tenant: { select: { fullName: true } } },
    });
    if (!lease) return fail("Lease not found.", 404);
    if (!lease.isActive) return fail("Rent can only be posted to an active lease.", 400);

    const period = parseMonthKey(input.period)!;
    if (isBeforeLeaseStart(input.period, lease.startDate)) {
      return fail("That billing period is before the lease start date.", 400);
    }
    if (isAfterLeaseEnd(input.period, lease.endDate)) {
      return fail("That billing period is after the lease end date.", 400);
    }

    const reference = rentReference(input.period);
    const existing = await prisma.ledgerTransaction.findFirst({ where: { leaseId: lease.id, reference } });
    if (existing) {
      throw new HttpError(
        `Rent for ${formatMonthYear(dateOnly(period.year, period.month, 1))} has already been posted for ${lease.tenant.fullName} (${lease.unit.propertyName} · Unit ${lease.unit.unitNumber}).`,
        409,
      );
    }

    const amount = input.amount ?? lease.monthlyRent;
    const tx = await prisma.ledgerTransaction.create({
      data: {
        leaseId: lease.id,
        date: periodDueDate(input.period, lease.billingDay),
        type: "RENT_CHARGE",
        description: rentChargeDescription(input.period, lease.billingDay, lease.unit.unitNumber),
        amount,
        reference,
      },
    });

    return ok(
      {
        transaction: { id: tx.id, reference: tx.reference, amount: tx.amount, date: tx.date.toISOString(), description: tx.description },
        tenantName: lease.tenant.fullName,
        unitNumber: lease.unit.unitNumber,
      },
      201,
    );
  });
}
