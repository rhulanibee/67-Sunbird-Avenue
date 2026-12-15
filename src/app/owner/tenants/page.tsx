import type { Metadata } from "next";
import { requirePortal } from "@/lib/guards";
import { getOwnerTenantsOverview } from "@/lib/queries";
import { TenantsView } from "./tenants-view";

export const metadata: Metadata = { title: "Tenants, Units & Billing" };
export const dynamic = "force-dynamic";

export default async function OwnerTenantsPage() {
  await requirePortal("OWNER");
  const data = await getOwnerTenantsOverview();
  return <TenantsView initialData={data} />;
}
