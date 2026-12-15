import type { Metadata } from "next";
import { requirePortal } from "@/lib/guards";
import { getTenantDashboard } from "@/lib/queries";
import { TenantDashboardView } from "./dashboard-view";

export const metadata: Metadata = { title: "Tenant Dashboard" };
export const dynamic = "force-dynamic";

export default async function TenantDashboardPage() {
  const user = await requirePortal("TENANT");
  const data = await getTenantDashboard(user.id);
  if (!data) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 shadow-card ring-1 ring-ink/6">
        We couldn&apos;t load your account. Please contact your property manager.
      </div>
    );
  }
  return <TenantDashboardView initialData={data} />;
}
