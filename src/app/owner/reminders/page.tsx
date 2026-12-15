import type { Metadata } from "next";
import { requirePortal } from "@/lib/guards";
import { getRemindersPageData } from "@/lib/queries";
import { RemindersView } from "./reminders-view";

export const metadata: Metadata = { title: "Overdue Rent Email Centre" };
export const dynamic = "force-dynamic";

export default async function OwnerRemindersPage() {
  await requirePortal("OWNER");
  const data = await getRemindersPageData();
  return <RemindersView initialData={data} />;
}
