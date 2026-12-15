import { prisma } from "@/lib/prisma";
import { requirePortal } from "@/lib/guards";
import { PortalShell } from "@/components/layout/shell";

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePortal("OWNER");
  const openTickets = await prisma.ticket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } });

  return (
    <PortalShell user={user} badges={{ "/owner/tickets": openTickets }}>
      {children}
    </PortalShell>
  );
}
