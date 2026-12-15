import { handleRoute, ok, fail } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getTenantStatement } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const user = await requireUser("TENANT");
    const url = new URL(request.url);
    const preset = url.searchParams.get("preset") ?? "3m";
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");

    const data = await getTenantStatement(user.id, preset, from, to);
    if (!data) return fail("Account not found.", 404);
    return ok(data);
  });
}
