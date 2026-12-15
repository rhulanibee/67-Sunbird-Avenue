import type { Metadata } from "next";
import { requirePortal } from "@/lib/guards";
import { getOwnerDashboard } from "@/lib/queries";
import { OwnerDashboardView } from "./dashboard-view";

export const metadata: Metadata = { title: "Owner Dashboard" };
export const dynamic = "force-dynamic";

export default async function OwnerDashboardPage() {
  await requirePortal("OWNER");
  const data = await getOwnerDashboard();
  return <OwnerDashboardView initialData={data} />;
}
