import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody, HttpError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { tenantCreateSchema } from "@/lib/validation";
import { getOwnerTenantsOverview } from "@/lib/queries";
import { addMonths, clampBillingDay, dateOnly, parseIsoDate, tzParts, addDays } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const data = await getOwnerTenantsOverview();
    return ok(data);
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const input = tenantCreateSchema.parse(await parseJsonBody(request));

    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw new HttpError("A user with this email address already exists.", 409);

    const passwordHash = await bcrypt.hash(input.password, 10);
    const today = new Date();
    const todayParts = tzParts(today);

    // Optional immediate lease assignment.
    let leasePlan: {
      unitId: string;
      monthlyRent: number;
      startDate: Date;
      endDate: Date;
      billingDay: number;
    } | null = null;

    if (input.unitId) {
      const unit = await prisma.unit.findUnique({ where: { id: input.unitId } });
      if (!unit) return fail("The selected unit no longer exists.", 404);
      const occupied = await prisma.lease.findFirst({ where: { unitId: unit.id, isActive: true } });
      if (occupied) return fail(`Unit ${unit.unitNumber} is already occupied.`, 409);

      const startDate = (input.leaseStart && parseIsoDate(input.leaseStart)) || dateOnly(todayParts.year, todayParts.month, todayParts.day);
      const endDate =
        (input.endDate && parseIsoDate(input.endDate)) ||
        (() => {
          const s = tzParts(startDate);
          const e = addMonths(s.year, s.month, 12);
          return dateOnly(e.year, e.month, Math.min(s.day, 28));
        })();
      if (endDate.getTime() <= startDate.getTime()) {
        return fail("Lease end date must be after the start date.", 422);
      }

      leasePlan = {
        unitId: unit.id,
        monthlyRent: input.monthlyRent ?? unit.monthlyRent,
        startDate,
        endDate,
        billingDay: clampBillingDay(input.billingDay ?? todayParts.day),
      };
    }

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          passwordHash,
          role: "TENANT",
        },
      });
      if (leasePlan) {
        await tx.lease.create({
          data: {
            tenantId: user.id,
            unitId: leasePlan.unitId,
            startDate: leasePlan.startDate,
            endDate: leasePlan.endDate,
            monthlyRent: leasePlan.monthlyRent,
            billingDay: leasePlan.billingDay,
            isActive: true,
          },
        });
        await tx.unit.update({
          where: { id: leasePlan.unitId },
          data: { status: "OCCUPIED", monthlyRent: leasePlan.monthlyRent },
        });
      }
      return user;
    });

    return ok(
      {
        tenant: { id: created.id, fullName: created.fullName, email: created.email, phone: created.phone, role: created.role },
        leaseCreated: Boolean(leasePlan),
      },
      201,
    );
  });
}

void addDays;
