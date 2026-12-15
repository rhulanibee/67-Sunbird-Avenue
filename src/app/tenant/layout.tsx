import { prisma } from "@/lib/prisma";
import { requirePortal } from "@/lib/guards";
import { PortalShell } from "@/components/layout/shell";

export default async function TenantLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePortal("TENANT");
  const openTickets = await prisma.ticket.count({
    where: { tenantId: user.id, status: { in: ["OPEN", "IN_PROGRESS"] } },
  });

  return (
    <PortalShell user={user} badges={{ "/tenant/tickets": openTickets }}>
      {children}
    </PortalShell>
  );
}
