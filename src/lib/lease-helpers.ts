import type { LedgerTransaction, Lease, Ticket, Unit, User } from "@prisma/client";

export type LeaseTenant = Pick<User, "id" | "fullName" | "email" | "phone">;

export type LeaseWithRelations = Lease & {
  tenant: LeaseTenant;
  unit: Unit;
  transactions: LedgerTransaction[];
};

export type TicketWithRelations = Ticket & {
  tenant: Pick<User, "fullName" | "email"> | null;
  unit: Unit | null;
};

export type { LedgerTransaction, Lease, Ticket, Unit, User };
