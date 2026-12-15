import { prisma } from "@/lib/prisma";
import { handleRoute, ok, parseJsonBody, HttpError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { unitCreateSchema } from "@/lib/validation";
import { getOwnerTenantsOverview } from "@/lib/queries";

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
    const input = unitCreateSchema.parse(await parseJsonBody(request));

    const existing = await prisma.unit.findUnique({
      where: { propertyName_unitNumber: { propertyName: input.propertyName, unitNumber: input.unitNumber } },
    });
    if (existing) {
      throw new HttpError(`Unit ${input.unitNumber} at ${input.propertyName} already exists.`, 409);
    }

    const unit = await prisma.unit.create({
      data: {
        propertyName: input.propertyName,
        unitNumber: input.unitNumber,
        monthlyRent: input.monthlyRent,
        status: "VACANT",
      },
    });

    return ok({ unit }, 201);
  });
}
