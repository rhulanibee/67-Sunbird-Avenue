import { handleRoute, ok, fail } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getTenantStatement, loadTenantById } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Owner view of a tenant's full ledger statement (all time). */
export async function GET(_request: Request, { params }: Ctx) {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const { id } = await params;
    const tenant = await loadTenantById(id);
    if (!tenant || tenant.role !== "TENANT") return fail("Tenant not found.", 404);

    const statement = await getTenantStatement(id, "all", null, null);
    if (!statement) return fail("Tenant not found.", 404);
    return ok({
      tenant: statement.tenant,
      lease: statement.lease,
      unit: statement.unit,
      openingBalance: statement.openingBalance,
      closingBalance: statement.closingBalance,
      totalCharges: statement.totalCharges,
      totalPayments: statement.totalPayments,
      rows: statement.rows,
    });
  });
}
