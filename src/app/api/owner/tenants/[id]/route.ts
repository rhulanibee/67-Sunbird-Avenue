import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { handleRoute, ok, fail, parseJsonBody, HttpError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { tenantUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const { id } = await params;
    const input = tenantUpdateSchema.parse(await parseJsonBody(request));

    const tenant = await prisma.user.findUnique({ where: { id } });
    if (!tenant || tenant.role !== "TENANT") return fail("Tenant not found.", 404);

    if (input.email !== tenant.email) {
      const clash = await prisma.user.findUnique({ where: { email: input.email } });
      if (clash) throw new HttpError("Another account already uses this email address.", 409);
    }

    const data: { fullName: string; email: string; phone: string; passwordHash?: string } = {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
    };
    if (input.password) data.passwordHash = await bcrypt.hash(input.password, 10);

    const updated = await prisma.user.update({
      where: { id },
      data,
      select: { id: true, fullName: true, email: true, phone: true, role: true },
    });
    return ok({ tenant: updated });
  });
}

export async function DELETE(_request: Request, { params }: Ctx) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const { id } = await params;

    const tenant = await prisma.user.findUnique({
      where: { id },
      include: { _count: { select: { leases: true, tickets: true } } },
    });
    if (!tenant || tenant.role !== "TENANT") return fail("Tenant not found.", 404);

    if (tenant._count.leases > 0) {
      return fail("This tenant has lease or ledger history and cannot be deleted. Update their details instead to preserve your records.", 409);
    }
    if (tenant._count.tickets > 0) {
      return fail("This tenant has maintenance tickets on record and cannot be deleted.", 409);
    }

    await prisma.user.delete({ where: { id } });
    return ok({ success: true });
  });
}
