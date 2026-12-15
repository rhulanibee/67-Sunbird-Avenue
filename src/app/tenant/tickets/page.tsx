import type { Metadata } from "next";
import { requirePortal } from "@/lib/guards";
import { getTicketsForTenant } from "@/lib/queries";
import { TicketsView } from "./tickets-view";

export const metadata: Metadata = { title: "Repairs & Complaints" };
export const dynamic = "force-dynamic";

export default async function TenantTicketsPage() {
  const user = await requirePortal("TENANT");
  const tickets = await getTicketsForTenant(user.id);
  return <TicketsView initialTickets={tickets} />;
}
