import { prisma } from "@/lib/prisma";
import { handleRoute, ok, parseJsonBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { batchRentChargeSchema } from "@/lib/validation";
import {
  isAfterLeaseEnd,
  isBeforeLeaseStart,
  rentChargeDescription,
  rentReference,
} from "@/lib/ledger";
import { dateOnly, formatMonthYear, parseMonthKey, periodDueDate } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Batch-post monthly rent for every active lease for a billing period (YYYY-MM).
 * Skips leases already charged for that period and leases not yet started/ended.
 */
export async function POST(request: Request) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const input = batchRentChargeSchema.parse(await parseJsonBody(request));

    const leases = await prisma.lease.findMany({
      where: { isActive: true },
      include: { unit: true, tenant: { select: { fullName: true } }, transactions: { where: { type: "RENT_CHARGE" } } },
    });

    const reference = rentReference(input.period);
    const posted: { tenantName: string; unitNumber: string; amount: number }[] = [];
    const skipped: { tenantName: string; unitNumber: string; reason: string }[] = [];

    for (const lease of leases) {
      const label = `${lease.tenant.fullName} (Unit ${lease.unit.unitNumber})`;
      if (isBeforeLeaseStart(input.period, lease.startDate)) {
        skipped.push({ tenantName: lease.tenant.fullName, unitNumber: lease.unit.unitNumber, reason: "Lease has not started" });
        continue;
      }
      if (isAfterLeaseEnd(input.period, lease.endDate)) {
        skipped.push({ tenantName: lease.tenant.fullName, unitNumber: lease.unit.unitNumber, reason: "Lease has ended" });
        continue;
      }
      if (lease.transactions.some((t) => t.reference === reference)) {
        skipped.push({ tenantName: lease.tenant.fullName, unitNumber: lease.unit.unitNumber, reason: "Already posted" });
        continue;
      }

      await prisma.ledgerTransaction.create({
        data: {
          leaseId: lease.id,
          date: periodDueDate(input.period, lease.billingDay),
          type: "RENT_CHARGE",
          description: rentChargeDescription(input.period, lease.billingDay, lease.unit.unitNumber),
          amount: lease.monthlyRent,
          reference,
        },
      });
      posted.push({ tenantName: lease.tenant.fullName, unitNumber: lease.unit.unitNumber, amount: lease.monthlyRent });
      void label;
    }

    const period = parseMonthKey(input.period)!;
    return ok({
      posted,
      skipped,
      period: input.period,
      periodLabel: formatMonthYear(dateOnly(period.year, period.month, 1)),
    });
  });
}
