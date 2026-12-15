import type { Metadata } from "next";
import { requirePortal } from "@/lib/guards";
import { getTicketStatsForOwner, getTicketsForOwner } from "@/lib/queries";
import { TicketsManagerView } from "./tickets-view";

export const metadata: Metadata = { title: "Maintenance & Complaints" };
export const dynamic = "force-dynamic";

export default async function OwnerTicketsPage() {
  await requirePortal("OWNER");
  const [{ tickets, units }, stats] = await Promise.all([getTicketsForOwner(), getTicketStatsForOwner()]);
  return <TicketsManagerView initialTickets={tickets} units={units} initialStats={stats} />;
}
