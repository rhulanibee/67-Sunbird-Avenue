import type { Metadata } from "next";
import { requirePortal } from "@/lib/guards";
import { getTenantStatement } from "@/lib/queries";
import { StatementsView } from "./statements-view";

export const metadata: Metadata = { title: "Statements" };
export const dynamic = "force-dynamic";

export default async function TenantStatementsPage({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; from?: string; to?: string }>;
}) {
  const user = await requirePortal("TENANT");
  const sp = await searchParams;
  const preset = sp.preset ?? "3m";
  const data = await getTenantStatement(user.id, preset, sp.from ?? null, sp.to ?? null);

  if (!data) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 shadow-card ring-1 ring-ink/6">
        We couldn&apos;t load your statement. Please contact your property manager.
      </div>
    );
  }

  return <StatementsView initialData={data} initialFrom={sp.from ?? ""} initialTo={sp.to ?? ""} />;
}
