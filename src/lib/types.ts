/**
 * Shared domain types used across server and client code.
 * These are deliberately plain serialisable shapes so API JSON and
 * server-component props share one contract.
 */

import type { TicketCategory, TicketPriority, TicketStatus, TicketType, LedgerType } from "@/lib/constants";

export type Role = "OWNER" | "TENANT";

export type AccountStatus = "PAID_UP" | "BALANCE_DUE" | "OVERDUE";

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
};

/* ── Auth ────────────────────────────────────────────────────────────── */

export type LoginResponse = {
  user: SessionUser;
  redirectTo: string;
  /** Signed session JWT — used as a Bearer token when cookies are blocked (embedded preview frames). */
  token?: string;
};

export type MeResponse = {
  user: SessionUser;
};

/* ── Ledger ──────────────────────────────────────────────────────────── */

export type LedgerEntryType = LedgerType;

export type AccountStatusInfo = {
  code: AccountStatus;
  label: string;
  /** True when a payment is overdue (balance > 0 and past the due date + grace). */
  isOverdue: boolean;
  /** Number of full rent periods currently unpaid (0 for Paid Up / Balance Due only). */
  periodsBehind: number;
  /** Oldest unpaid due date, if overdue. */
  oldestUnpaidDueDate: string | null;
  /** Days past the oldest due date (0 when not overdue). */
  daysOverdue: number;
};

export type LedgerEntryDTO = {
  id: string;
  leaseId: string;
  date: string; // ISO
  type: LedgerEntryType;
  description: string;
  amount: number;
  reference: string;
  createdAt: string;
};

export type StatementRowDTO = LedgerEntryDTO & {
  charges: number | null;
  payments: number | null;
  runningBalance: number;
};

export type StatementResponse = {
  tenant: { id: string; fullName: string; email: string; phone: string };
  lease: { id: string; monthlyRent: number; billingDay: number; startDate: string; endDate: string };
  unit: { propertyName: string; unitNumber: string };
  owner: { name: string; contactName: string; email: string; phone: string; address: string };
  currencySymbol: string;
  range: { from: string | null; to: string | null; preset: string; label: string };
  openingBalance: number;
  closingBalance: number;
  totalCharges: number;
  totalPayments: number;
  generatedAt: string;
  rows: StatementRowDTO[];
};

/* ── Tickets ─────────────────────────────────────────────────────────── */

export type TicketDTO = {
  id: string;
  tenantId: string;
  unitId: string;
  tenantName: string;
  tenantEmail: string;
  propertyName: string;
  unitNumber: string;
  type: TicketType;
  category: TicketCategory;
  priority: TicketPriority;
  title: string;
  description: string;
  attachmentUrl: string | null;
  status: TicketStatus;
  ownerResponse: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TicketStats = {
  open: number;
  inProgress: number;
  resolved: number;
  total: number;
};

/* ── Owner dashboard ─────────────────────────────────────────────────── */

export type TenantBalanceDTO = {
  tenantId: string;
  tenantName: string;
  tenantEmail: string;
  tenantPhone: string;
  leaseId: string;
  unitId: string;
  propertyName: string;
  unitNumber: string;
  monthlyRent: number;
  billingDay: number;
  leaseStart: string;
  leaseEnd: string;
  balance: number;
  accountStatus: AccountStatus;
  isOverdue: boolean;
  periodsBehind: number;
  oldestUnpaidDueDate: string | null;
  daysOverdue: number;
  lastPaymentDate: string | null;
  lastPaymentAmount: number | null;
  openTickets: number;
};

export type ActivityItemDTO = {
  id: string;
  date: string;
  type: LedgerEntryType;
  description: string;
  amount: number;
  reference: string;
  tenantName: string;
  unitNumber: string;
};

export type OwnerDashboardResponse = {
  kpis: {
    totalArrears: number;
    tenantsOwing: number;
    collectedThisMonth: number;
    collectedLastMonth: number;
    expectedThisMonth: number;
    collectionRate: number;
    occupiedUnits: number;
    totalUnits: number;
    occupancyRate: number;
    openTickets: number;
    urgentTickets: number;
    overdueTenants: number;
    totalTenants: number;
  };
  owing: TenantBalanceDTO[];
  recentActivity: ActivityItemDTO[];
  ticketBreakdown: TicketStats;
  period: { key: string; label: string };
};

/* ── Tenant dashboard ────────────────────────────────────────────────── */

export type TenantDashboardResponse = {
  tenant: { id: string; fullName: string; email: string; phone: string };
  lease: {
    id: string;
    monthlyRent: number;
    billingDay: number;
    startDate: string;
    endDate: string;
    isActive: boolean;
  } | null;
  unit: { id: string; propertyName: string; unitNumber: string; status: string } | null;
  balance: number;
  accountStatus: AccountStatus;
  isOverdue: boolean;
  periodsBehind: number;
  oldestUnpaidDueDate: string | null;
  daysOverdue: number;
  nextDueDate: string | null;
  nextDueIsCurrentPeriod: boolean;
  openTickets: number;
  totalTickets: number;
  recentActivity: LedgerEntryDTO[];
  tickets: TicketDTO[];
  asOf: string;
};

/* ── Owner tenants / units ───────────────────────────────────────────── */

export type UnitDTO = {
  id: string;
  propertyName: string;
  unitNumber: string;
  monthlyRent: number;
  status: "VACANT" | "OCCUPIED";
  activeLeaseId: string | null;
  tenantId: string | null;
  tenantName: string | null;
  tenantEmail: string | null;
  tenantPhone: string | null;
  leaseStart: string | null;
  leaseEnd: string | null;
  billingDay: number | null;
  balance: number | null;
  accountStatus: AccountStatus | null;
  openTickets: number;
};

export type OwnerTenantsResponse = {
  units: UnitDTO[];
  tenants: TenantBalanceDTO[];
  tenantUsers: { id: string; fullName: string; email: string; phone: string }[];
  stats: {
    totalUnits: number;
    occupiedUnits: number;
    vacantUnits: number;
    occupancyRate: number;
    monthlyRoll: number;
    totalArrears: number;
  };
  defaults: { propertyName: string; billingDay: number };
};

/* ── Reminders ───────────────────────────────────────────────────────── */

export type ReminderCandidateDTO = TenantBalanceDTO & {
  subjectPreview: string;
  bodyPreview: string;
};

export type EmailLogDTO = {
  id: string;
  tenantId: string | null;
  tenantName: string | null;
  unitNumber: string | null;
  recipientEmail: string;
  subject: string;
  body: string;
  status: "SENT" | "FAILED" | "SIMULATED";
  sentAt: string;
};

export type RemindersPageResponse = {
  smtpConfigured: boolean;
  candidates: TenantBalanceDTO[];
  logs: EmailLogDTO[];
  defaults: {
    subject: string;
    body: string;
    placeholders: { token: string; description: string }[];
    dueDate: string;
    todayIso: string;
  };
};

export type SendReminderResult = {
  tenantId: string;
  tenantName: string;
  email: string;
  status: "SENT" | "FAILED" | "SIMULATED";
  error?: string;
};

export type SendRemindersResponse = {
  results: SendReminderResult[];
  summary: { sent: number; simulated: number; failed: number };
  smtpConfigured: boolean;
  message: string;
};
