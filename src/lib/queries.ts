import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  analyzeAccount,
  buildStatementLines,
  parseDateValue,
  type LedgerTxLike,
} from "@/lib/ledger";
import { round2 } from "@/lib/format";
import {
  addMonths,
  currentPeriod,
  dateOnly,
  endOfDay,
  formatDate,
  formatMonthYear,
  isoDateOf,
  monthKeyOf,
  nextDueDateFor,
  parseIsoDate,
  parseMonthKey,
  periodDueDate,
  startOfDayInTz,
  tzParts,
} from "@/lib/time";
import type {
  ActivityItemDTO,
  EmailLogDTO,
  LedgerEntryDTO,
  OwnerDashboardResponse,
  OwnerTenantsResponse,
  RemindersPageResponse,
  StatementResponse,
  StatementRowDTO,
  TenantBalanceDTO,
  TenantDashboardResponse,
  TicketDTO,
  TicketStats,
  UnitDTO,
} from "@/lib/types";
import type { Role, AccountStatus } from "@/lib/types";
import type { LeaseWithRelations, TicketWithRelations } from "@/lib/lease-helpers";

/* ───────────────────────────── Serialisers ───────────────────────────── */

export function serializeLedgerTx(tx: {
  id: string;
  leaseId: string;
  date: Date;
  type: string;
  description: string;
  amount: number;
  reference: string;
  createdAt: Date;
}): LedgerEntryDTO {
  return {
    id: tx.id,
    leaseId: tx.leaseId,
    date: tx.date.toISOString(),
    type: tx.type as LedgerEntryDTO["type"],
    description: tx.description,
    amount: round2(tx.amount),
    reference: tx.reference,
    createdAt: tx.createdAt.toISOString(),
  };
}

export function serializeTicket(ticket: TicketWithRelations): TicketDTO {
  return {
    id: ticket.id,
    tenantId: ticket.tenantId,
    unitId: ticket.unitId,
    tenantName: ticket.tenant?.fullName ?? "Unknown tenant",
    tenantEmail: ticket.tenant?.email ?? "",
    propertyName: ticket.unit?.propertyName ?? "",
    unitNumber: ticket.unit?.unitNumber ?? "—",
    type: ticket.type as TicketDTO["type"],
    category: ticket.category as TicketDTO["category"],
    priority: ticket.priority as TicketDTO["priority"],
    title: ticket.title,
    description: ticket.description,
    attachmentUrl: ticket.attachmentUrl ?? null,
    status: ticket.status as TicketDTO["status"],
    ownerResponse: ticket.ownerResponse ?? null,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
  };
}

/* ───────────────────────────── Lease loading ─────────────────────────── */

const leaseInclude = {
  tenant: { select: { id: true, fullName: true, email: true, phone: true } },
  unit: true,
  transactions: { orderBy: [{ date: "asc" }, { createdAt: "asc" }] },
} satisfies Prisma.LeaseInclude;

export async function loadActiveLeases(): Promise<LeaseWithRelations[]> {
  const leases = await prisma.lease.findMany({
    where: { isActive: true },
    include: leaseInclude,
    orderBy: { createdAt: "asc" },
  });
  return leases as unknown as LeaseWithRelations[];
}

export async function loadActiveLeaseForTenant(tenantId: string): Promise<LeaseWithRelations | null> {
  const lease = await prisma.lease.findFirst({
    where: { tenantId, isActive: true },
    include: leaseInclude,
    orderBy: { createdAt: "desc" },
  });
  return (lease as unknown as LeaseWithRelations | null) ?? null;
}

export async function loadLeaseById(leaseId: string): Promise<LeaseWithRelations | null> {
  const lease = await prisma.lease.findUnique({ where: { id: leaseId }, include: leaseInclude });
  return (lease as unknown as LeaseWithRelations | null) ?? null;
}

export async function loadTenantById(tenantId: string): Promise<{ id: string; fullName: string; email: string; phone: string; role: string } | null> {
  return prisma.user.findUnique({
    where: { id: tenantId },
    select: { id: true, fullName: true, email: true, phone: true, role: true },
  });
}

/* ───────────────────────────── Tenant balances ───────────────────────── */

export function buildTenantBalance(lease: LeaseWithRelations, openTickets: number, today: Date = new Date()): TenantBalanceDTO {
  const txs: LedgerTxLike[] = lease.transactions.map((t) => ({
    id: t.id,
    leaseId: t.leaseId,
    date: t.date,
    type: t.type,
    description: t.description,
    amount: t.amount,
    reference: t.reference,
    createdAt: t.createdAt,
  }));
  const analysis = analyzeAccount(txs, lease.billingDay, today);

  return {
    tenantId: lease.tenantId,
    tenantName: lease.tenant.fullName,
    tenantEmail: lease.tenant.email,
    tenantPhone: lease.tenant.phone,
    leaseId: lease.id,
    unitId: lease.unitId,
    propertyName: lease.unit.propertyName,
    unitNumber: lease.unit.unitNumber,
    monthlyRent: round2(lease.monthlyRent),
    billingDay: lease.billingDay,
    leaseStart: lease.startDate.toISOString(),
    leaseEnd: lease.endDate.toISOString(),
    balance: analysis.balance,
    accountStatus: analysis.status,
    isOverdue: analysis.isOverdue,
    periodsBehind: analysis.periodsBehind,
    oldestUnpaidDueDate: analysis.oldestUnpaidDueDate ? analysis.oldestUnpaidDueDate.toISOString() : null,
    daysOverdue: analysis.daysOverdue,
    lastPaymentDate: analysis.lastPaymentDate ? analysis.lastPaymentDate.toISOString() : null,
    lastPaymentAmount: analysis.lastPaymentAmount,
    openTickets,
  };
}

export async function getTenantBalances(today: Date = new Date()): Promise<TenantBalanceDTO[]> {
  const [leases, ticketCounts] = await Promise.all([
    loadActiveLeases(),
    prisma.ticket.groupBy({
      by: ["tenantId"],
      where: { status: { in: ["OPEN", "IN_PROGRESS"] } },
      _count: { _all: true },
    }),
  ]);
  const openByTenant = new Map(ticketCounts.map((c) => [c.tenantId, c._count._all]));
  const now = today;
  return leases
    .map((lease) => buildTenantBalance(lease, openByTenant.get(lease.tenantId) ?? 0, now))
    .sort((a, b) => b.balance - a.balance || a.tenantName.localeCompare(b.tenantName));
}

/* ───────────────────────────── Owner dashboard ───────────────────────── */

function monthBounds(year: number, month: number): { start: Date; end: Date; next: { year: number; month: number } } {
  const start = startOfDayInTz(year, month, 1);
  const next = addMonths(year, month, 1);
  const end = startOfDayInTz(next.year, next.month, 1);
  return { start, end, next };
}

export async function getOwnerDashboard(today: Date = new Date()): Promise<OwnerDashboardResponse> {
  const [leases, units, ticketCounts, recentTx, allOpenTickets] = await Promise.all([
    loadActiveLeases(),
    prisma.unit.findMany({ select: { id: true, status: true } }),
    prisma.ticket.groupBy({
      by: ["tenantId"],
      where: { status: { in: ["OPEN", "IN_PROGRESS"] } },
      _count: { _all: true },
    }),
    prisma.ledgerTransaction.findMany({
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 8,
      include: { lease: { include: { tenant: { select: { fullName: true } }, unit: { select: { unitNumber: true } } } } },
    }),
    prisma.ticket.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const openByTenant = new Map(ticketCounts.map((c) => [c.tenantId, c._count._all]));
  const balances = leases.map((lease) => buildTenantBalance(lease, openByTenant.get(lease.tenantId) ?? 0, today));

  const period = currentPeriod(today);
  const cur = monthBounds(period.year, period.month);
  const prevMonth = addMonths(period.year, period.month, -1);
  const prev = monthBounds(prevMonth.year, prevMonth.month);

  let collectedThisMonth = 0;
  let collectedLastMonth = 0;
  for (const lease of leases) {
    for (const tx of lease.transactions) {
      if (tx.type !== "PAYMENT") continue;
      const t = tx.date.getTime();
      const amount = Math.abs(tx.amount);
      if (t >= cur.start.getTime() && t < cur.end.getTime()) collectedThisMonth += amount;
      if (t >= prev.start.getTime() && t < prev.end.getTime()) collectedLastMonth += amount;
    }
  }

  const owing = balances.filter((b) => b.balance > 0.004).sort((a, b) => b.balance - a.balance);
  const totalArrears = round2(owing.reduce((s, b) => s + b.balance, 0));
  const expectedThisMonth = round2(leases.reduce((s, l) => s + l.monthlyRent, 0));
  const occupiedUnits = units.filter((u) => u.status === "OCCUPIED").length;
  const totalUnits = units.length;

  const statusCounts = new Map(allOpenTickets.map((t) => [t.status, t._count._all]));
  const ticketBreakdown: TicketStats = {
    open: statusCounts.get("OPEN") ?? 0,
    inProgress: statusCounts.get("IN_PROGRESS") ?? 0,
    resolved: statusCounts.get("RESOLVED") ?? 0,
    total: (statusCounts.get("OPEN") ?? 0) + (statusCounts.get("IN_PROGRESS") ?? 0) + (statusCounts.get("RESOLVED") ?? 0),
  };

  const urgentTickets = await prisma.ticket.count({ where: { priority: "URGENT", status: { not: "RESOLVED" } } });

  const recentActivity: ActivityItemDTO[] = recentTx.map((tx) => ({
    id: tx.id,
    date: tx.date.toISOString(),
    type: tx.type as ActivityItemDTO["type"],
    description: tx.description,
    amount: round2(tx.amount),
    reference: tx.reference,
    tenantName: tx.lease?.tenant?.fullName ?? "Unknown",
    unitNumber: tx.lease?.unit?.unitNumber ?? "—",
  }));

  return {
    kpis: {
      totalArrears,
      tenantsOwing: owing.length,
      collectedThisMonth: round2(collectedThisMonth),
      collectedLastMonth: round2(collectedLastMonth),
      expectedThisMonth,
      collectionRate: expectedThisMonth > 0 ? collectedThisMonth / expectedThisMonth : 0,
      occupiedUnits,
      totalUnits,
      occupancyRate: totalUnits > 0 ? occupiedUnits / totalUnits : 0,
      openTickets: ticketBreakdown.open + ticketBreakdown.inProgress,
      urgentTickets,
      overdueTenants: balances.filter((b) => b.isOverdue).length,
      totalTenants: balances.length,
    },
    owing,
    recentActivity,
    ticketBreakdown,
    period: { key: period.key, label: formatMonthYear(dateOnly(period.year, period.month, 1)) },
  };
}

/* ───────────────────────────── Tenant dashboard ──────────────────────── */

export async function getTenantDashboard(tenantId: string, today: Date = new Date()): Promise<TenantDashboardResponse | null> {
  const user = await loadTenantById(tenantId);
  if (!user) return null;

  const [lease, tickets] = await Promise.all([
    loadActiveLeaseForTenant(tenantId),
    prisma.ticket.findMany({
      where: { tenantId },
      include: { tenant: { select: { fullName: true, email: true } }, unit: true },
      orderBy: [{ createdAt: "desc" }],
    }),
  ]);

  const ticketDTOs = (tickets as unknown as TicketWithRelations[]).map(serializeTicket);
  const openTickets = ticketDTOs.filter((t) => t.status === "OPEN" || t.status === "IN_PROGRESS").length;

  if (!lease) {
    return {
      tenant: { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone },
      lease: null,
      unit: null,
      balance: 0,
      accountStatus: "PAID_UP",
      isOverdue: false,
      periodsBehind: 0,
      oldestUnpaidDueDate: null,
      daysOverdue: 0,
      nextDueDate: null,
      nextDueIsCurrentPeriod: false,
      openTickets,
      totalTickets: ticketDTOs.length,
      recentActivity: [],
      tickets: ticketDTOs.slice(0, 3),
      asOf: today.toISOString(),
    };
  }

  const txs: LedgerTxLike[] = lease.transactions.map((t) => ({
    id: t.id,
    leaseId: t.leaseId,
    date: t.date,
    type: t.type,
    description: t.description,
    amount: t.amount,
    reference: t.reference,
    createdAt: t.createdAt,
  }));
  const analysis = analyzeAccount(txs, lease.billingDay, today);
  const nextDue = nextDueDateFor(lease.billingDay, today);
  const current = currentPeriod(today);
  const nextParts = tzParts(nextDue);
  const nextDueIsCurrentPeriod = nextParts.year === current.year && nextParts.month === current.month;

  const recent = [...txs]
    .sort((a, b) => parseDateValue(b.date).getTime() - parseDateValue(a.date).getTime() || parseDateValue(b.createdAt ?? b.date).getTime() - parseDateValue(a.createdAt ?? a.date).getTime())
    .slice(0, 5)
    .map((t) => serializeLedgerTx({ ...t, date: parseDateValue(t.date), createdAt: parseDateValue(t.createdAt ?? t.date) } as Parameters<typeof serializeLedgerTx>[0]));

  return {
    tenant: { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone },
    lease: {
      id: lease.id,
      monthlyRent: round2(lease.monthlyRent),
      billingDay: lease.billingDay,
      startDate: lease.startDate.toISOString(),
      endDate: lease.endDate.toISOString(),
      isActive: lease.isActive,
    },
    unit: {
      id: lease.unit.id,
      propertyName: lease.unit.propertyName,
      unitNumber: lease.unit.unitNumber,
      status: lease.unit.status,
    },
    balance: analysis.balance,
    accountStatus: analysis.status,
    isOverdue: analysis.isOverdue,
    periodsBehind: analysis.periodsBehind,
    oldestUnpaidDueDate: analysis.oldestUnpaidDueDate ? analysis.oldestUnpaidDueDate.toISOString() : null,
    daysOverdue: analysis.daysOverdue,
    nextDueDate: nextDue.toISOString(),
    nextDueIsCurrentPeriod,
    openTickets,
    totalTickets: ticketDTOs.length,
    recentActivity: recent,
    tickets: ticketDTOs.slice(0, 3),
    asOf: today.toISOString(),
  };
}

/* ───────────────────────────── Statement ─────────────────────────────── */

export type StatementPreset = "3m" | "6m" | "ytd" | "12m" | "all" | "custom";

export const STATEMENT_PRESET_LABELS: Record<StatementPreset, string> = {
  "3m": "Last 3 Months",
  "6m": "Last 6 Months",
  ytd: "Year to Date",
  "12m": "Last 12 Months",
  all: "All Time",
  custom: "Custom Range",
};

export function resolveStatementRange(
  preset: string,
  fromParam: string | null,
  toParam: string | null,
  today: Date = new Date(),
): { preset: StatementPreset; from: Date | null; to: Date | null; label: string; fromIso: string; toIso: string } {
  const p: StatementPreset = (["3m", "6m", "ytd", "12m", "all", "custom"] as const).includes(preset as StatementPreset)
    ? (preset as StatementPreset)
    : "3m";
  const t = tzParts(today);

  let from: Date | null = null;
  let to: Date | null = null;
  let label = STATEMENT_PRESET_LABELS[p];

  const monthStart = (year: number, month: number) => startOfDayInTz(year, month, 1);
  const monthEnd = (year: number, month: number) => {
    const next = addMonths(year, month, 1);
    return new Date(monthStart(next.year, next.month).getTime() - 1);
  };

  if (p === "3m" || p === "6m" || p === "12m") {
    const months = p === "3m" ? 3 : p === "6m" ? 6 : 12;
    const start = addMonths(t.year, t.month, -(months - 1));
    from = monthStart(start.year, start.month);
    to = monthEnd(t.year, t.month);
  } else if (p === "ytd") {
    from = monthStart(t.year, 1);
    to = monthEnd(t.year, 12);
    label = `Year to Date ${t.year}`;
  } else if (p === "custom") {
    const parsedFrom = fromParam ? parseIsoDate(fromParam) : null;
    const parsedTo = toParam ? parseIsoDate(toParam) : null;
    let fromStart = parsedFrom
      ? startOfDayInTz(parsedFrom.getUTCFullYear(), parsedFrom.getUTCMonth() + 1, parsedFrom.getUTCDate())
      : null;
    let toStart = parsedTo
      ? startOfDayInTz(parsedTo.getUTCFullYear(), parsedTo.getUTCMonth() + 1, parsedTo.getUTCDate())
      : null;
    if (fromStart && toStart && fromStart.getTime() > toStart.getTime()) {
      const tmp = fromStart;
      fromStart = toStart;
      toStart = tmp;
    }
    from = fromStart;
    to = toStart ? new Date(toStart.getTime() + 86_400_000 - 1) : null;
    label = "Custom Range";
  }

  return {
    preset: p,
    from,
    to,
    label,
    fromIso: from ? isoDateOf(from) : "",
    toIso: to ? isoDateOf(to) : "",
  };
}

export async function getTenantStatement(
  tenantId: string,
  preset: string,
  fromParam: string | null,
  toParam: string | null,
  today: Date = new Date(),
): Promise<StatementResponse | null> {
  const [user, lease] = await Promise.all([loadTenantById(tenantId), loadActiveLeaseForTenant(tenantId)]);
  if (!user) return null;

  const range = resolveStatementRange(preset, fromParam, toParam, today);
  const owner = ownerDetails();

  if (!lease) {
    return {
      tenant: { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone },
      lease: { id: "", monthlyRent: 0, billingDay: 1, startDate: today.toISOString(), endDate: today.toISOString() },
      unit: { propertyName: "", unitNumber: "—" },
      owner,
      currencySymbol: currencySymbolValue(),
      range: { from: range.from?.toISOString() ?? null, to: range.to?.toISOString() ?? null, preset: range.preset, label: range.label },
      openingBalance: 0,
      closingBalance: 0,
      totalCharges: 0,
      totalPayments: 0,
      generatedAt: today.toISOString(),
      rows: [],
    };
  }

  const txs: LedgerTxLike[] = lease.transactions.map((t) => ({
    id: t.id,
    leaseId: t.leaseId,
    date: t.date,
    type: t.type,
    description: t.description,
    amount: t.amount,
    reference: t.reference,
    createdAt: t.createdAt,
  }));

  const fromMs = range.from ? range.from.getTime() : -Infinity;
  const toMs = range.to ? range.to.getTime() : Infinity;

  const before = txs.filter((t) => parseDateValue(t.date).getTime() < fromMs);
  const inRange = txs.filter((t) => {
    const ms = parseDateValue(t.date).getTime();
    return ms >= fromMs && ms <= toMs;
  });

  const openingBalance = before.reduce((s, t) => s + t.amount, 0);
  const lines = buildStatementLines(inRange, openingBalance);

  const rows: StatementRowDTO[] = lines.map((line) => ({
    ...serializeLedgerTx({ ...line.tx, date: parseDateValue(line.tx.date), createdAt: parseDateValue(line.tx.createdAt ?? line.tx.date) } as Parameters<typeof serializeLedgerTx>[0]),
    charges: line.charges,
    payments: line.payments,
    runningBalance: line.runningBalance,
  }));

  const closingBalance = rows.length > 0 ? rows[rows.length - 1]!.runningBalance : round2(openingBalance);
  const totalCharges = round2(rows.reduce((s, r) => s + (r.charges ?? 0), 0));
  const totalPayments = round2(rows.reduce((s, r) => s + (r.payments ?? 0), 0));

  return {
    tenant: { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone },
    lease: {
      id: lease.id,
      monthlyRent: round2(lease.monthlyRent),
      billingDay: lease.billingDay,
      startDate: lease.startDate.toISOString(),
      endDate: lease.endDate.toISOString(),
    },
    unit: { propertyName: lease.unit.propertyName, unitNumber: lease.unit.unitNumber },
    owner,
    currencySymbol: currencySymbolValue(),
    range: { from: range.from?.toISOString() ?? null, to: range.to?.toISOString() ?? null, preset: range.preset, label: range.label },
    openingBalance: round2(openingBalance),
    closingBalance: round2(closingBalance),
    totalCharges,
    totalPayments,
    generatedAt: today.toISOString(),
    rows,
  };
}

function currencySymbolValue(): string {
  return (process.env.CURRENCY_SYMBOL || process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || "R").trim() || "R";
}

export function ownerDetails() {
  return {
    name: (process.env.OWNER_NAME || "Sunbird Property Management").trim(),
    contactName: (process.env.OWNER_CONTACT_NAME || "Property Manager").trim(),
    email: (process.env.OWNER_EMAIL || "owner@example.com").trim(),
    phone: (process.env.OWNER_PHONE || "").trim(),
    address: (process.env.PROPERTY_ADDRESS || "67 Sunbird Avenue, Johannesburg").trim(),
  };
}

/* ───────────────────────────── Tickets ───────────────────────────────── */

const ticketInclude = {
  tenant: { select: { fullName: true, email: true } },
  unit: true,
} as const;

export async function getTicketsForTenant(tenantId: string): Promise<TicketDTO[]> {
  const tickets = await prisma.ticket.findMany({
    where: { tenantId },
    include: ticketInclude,
    orderBy: [{ createdAt: "desc" }],
  });
  return (tickets as unknown as TicketWithRelations[]).map(serializeTicket);
}

export type TicketFilters = {
  type?: string;
  status?: string;
  priority?: string;
  unitId?: string;
  category?: string;
};

export async function getTicketsForOwner(filters: TicketFilters = {}): Promise<{ tickets: TicketDTO[]; units: { id: string; label: string }[] }> {
  const where: Record<string, unknown> = {};
  if (filters.type) where.type = filters.type;
  if (filters.status) where.status = filters.status;
  if (filters.priority) where.priority = filters.priority;
  if (filters.unitId) where.unitId = filters.unitId;
  if (filters.category) where.category = filters.category;

  const [tickets, units] = await Promise.all([
    prisma.ticket.findMany({
      where,
      include: ticketInclude,
      orderBy: [{ createdAt: "desc" }],
    }),
    prisma.unit.findMany({ orderBy: [{ propertyName: "asc" }, { unitNumber: "asc" }], select: { id: true, propertyName: true, unitNumber: true } }),
  ]);

  return {
    tickets: (tickets as unknown as TicketWithRelations[]).map(serializeTicket),
    units: units.map((u) => ({ id: u.id, label: `${u.propertyName} · Unit ${u.unitNumber}` })),
  };
}

export async function getTicketStatsForOwner(): Promise<TicketStats> {
  const grouped = await prisma.ticket.groupBy({ by: ["status"], _count: { _all: true } });
  const map = new Map(grouped.map((g) => [g.status, g._count._all]));
  return {
    open: map.get("OPEN") ?? 0,
    inProgress: map.get("IN_PROGRESS") ?? 0,
    resolved: map.get("RESOLVED") ?? 0,
    total: (map.get("OPEN") ?? 0) + (map.get("IN_PROGRESS") ?? 0) + (map.get("RESOLVED") ?? 0),
  };
}

/* ───────────────────────────── Owner tenants page ────────────────────── */

function defaultBillingDay(today: Date = new Date()): number {
  const t = tzParts(today);
  return Math.min(28, Math.max(1, t.day));
}

export async function getOwnerTenantsOverview(today: Date = new Date()): Promise<OwnerTenantsResponse> {
  const [leases, units, tenantUsers, openTicketRows] = await Promise.all([
    loadActiveLeases(),
    prisma.unit.findMany({ orderBy: [{ propertyName: "asc" }, { unitNumber: "asc" }] }),
    prisma.user.findMany({
      where: { role: "TENANT" },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, email: true, phone: true },
    }),
    prisma.ticket.findMany({
      where: { status: { in: ["OPEN", "IN_PROGRESS"] } },
      select: { unitId: true },
    }),
  ]);

  const openTicketsByUnit = new Map<string, number>();
  for (const row of openTicketRows) openTicketsByUnit.set(row.unitId, (openTicketsByUnit.get(row.unitId) ?? 0) + 1);
  const openTicketsByTenant = new Map<string, number>();
  const ticketTenantRows = await prisma.ticket.groupBy({
    by: ["tenantId"],
    where: { status: { in: ["OPEN", "IN_PROGRESS"] } },
    _count: { _all: true },
  });
  for (const row of ticketTenantRows) openTicketsByTenant.set(row.tenantId, row._count._all);

  const leaseByUnit = new Map(leases.map((l) => [l.unitId, l]));
  const leaseByTenant = new Map(leases.map((l) => [l.tenantId, l]));

  const tenants: TenantBalanceDTO[] = leases
    .map((lease) => buildTenantBalance(lease, openTicketsByTenant.get(lease.tenantId) ?? 0, today))
    .sort((a, b) => a.tenantName.localeCompare(b.tenantName));

  const unitDTOs: UnitDTO[] = units.map((unit) => {
    const lease = leaseByUnit.get(unit.id);
    if (!lease) {
      return {
        id: unit.id,
        propertyName: unit.propertyName,
        unitNumber: unit.unitNumber,
        monthlyRent: round2(unit.monthlyRent),
        status: unit.status === "OCCUPIED" ? "OCCUPIED" : "VACANT",
        activeLeaseId: null,
        tenantId: null,
        tenantName: null,
        tenantEmail: null,
        tenantPhone: null,
        leaseStart: null,
        leaseEnd: null,
        billingDay: null,
        balance: null,
        accountStatus: null,
        openTickets: openTicketsByUnit.get(unit.id) ?? 0,
      };
    }
    const balance = buildTenantBalance(lease, openTicketsByTenant.get(lease.tenantId) ?? 0, today);
    return {
      id: unit.id,
      propertyName: unit.propertyName,
      unitNumber: unit.unitNumber,
      monthlyRent: round2(unit.monthlyRent),
      status: "OCCUPIED",
      activeLeaseId: lease.id,
      tenantId: lease.tenantId,
      tenantName: lease.tenant.fullName,
      tenantEmail: lease.tenant.email,
      tenantPhone: lease.tenant.phone,
      leaseStart: lease.startDate.toISOString(),
      leaseEnd: lease.endDate.toISOString(),
      billingDay: lease.billingDay,
      balance: balance.balance,
      accountStatus: balance.accountStatus,
      openTickets: openTicketsByUnit.get(unit.id) ?? 0,
    };
  });

  const occupiedUnits = units.filter((u) => u.status === "OCCUPIED").length;
  const unassignedTenantUsers = tenantUsers.filter((u) => !leaseByTenant.has(u.id));

  return {
    units: unitDTOs,
    tenants,
    tenantUsers: unassignedTenantUsers,
    stats: {
      totalUnits: units.length,
      occupiedUnits,
      vacantUnits: units.length - occupiedUnits,
      occupancyRate: units.length > 0 ? occupiedUnits / units.length : 0,
      monthlyRoll: round2(leases.reduce((s, l) => s + l.monthlyRent, 0)),
      totalArrears: round2(tenants.filter((t) => t.balance > 0.004).reduce((s, t) => s + t.balance, 0)),
    },
    defaults: { propertyName: units[0]?.propertyName ?? "67 Sunbird Avenue", billingDay: defaultBillingDay(today) },
  };
}

/* ───────────────────────────── Reminders ─────────────────────────────── */

export async function getRemindersPageData(today: Date = new Date()): Promise<RemindersPageResponse> {
  const balances = await getTenantBalances(today);
  const candidates = balances.filter((b) => b.balance > 0.004).sort((a, b) => b.balance - a.balance);

  const logsRaw = await prisma.emailLog.findMany({
    orderBy: { sentAt: "desc" },
    take: 100,
    include: { tenant: { select: { fullName: true, leases: { where: { isActive: true }, include: { unit: { select: { unitNumber: true } } }, take: 1 } } } },
  });

  const logs: EmailLogDTO[] = logsRaw.map((log) => ({
    id: log.id,
    tenantId: log.tenantId,
    tenantName: log.tenant?.fullName ?? null,
    unitNumber: log.tenant?.leases?.[0]?.unit?.unitNumber ?? null,
    recipientEmail: log.recipientEmail,
    subject: log.subject,
    body: log.body,
    status: log.status as EmailLogDTO["status"],
    sentAt: log.sentAt.toISOString(),
  }));

  const { isSmtpConfigured } = await import("@/lib/mailer");
  const { DEFAULT_REMINDER_SUBJECT, DEFAULT_REMINDER_BODY, REMINDER_PLACEHOLDERS } = await import("@/lib/constants");

  return {
    smtpConfigured: isSmtpConfigured(),
    candidates,
    logs,
    defaults: {
      subject: DEFAULT_REMINDER_SUBJECT,
      body: DEFAULT_REMINDER_BODY,
      placeholders: REMINDER_PLACEHOLDERS.map((p) => ({ token: p.token, description: p.description })),
      dueDate: formatDate(today),
      todayIso: isoDateOf(today),
    },
  };
}

/* ───────────────────────────── Misc helpers ──────────────────────────── */

export async function listTenantOptions(): Promise<{ id: string; fullName: string; email: string; hasActiveLease: boolean }[]> {
  const users = await prisma.user.findMany({
    where: { role: "TENANT" },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, email: true, leases: { where: { isActive: true }, select: { id: true }, take: 1 } },
  });
  return users.map((u) => ({ id: u.id, fullName: u.fullName, email: u.email, hasActiveLease: u.leases.length > 0 }));
}

export type { Role, AccountStatus };

/** Exposed for tests/diagnostics: current billing periods available to post. */
export function availableRentPeriods(leaseStart: Date, today: Date = new Date()): { key: string; label: string }[] {
  const startParts = tzParts(leaseStart);
  const end = currentPeriod(today);
  const after = addMonths(end.year, end.month, 2);
  let year = startParts.year;
  let month = startParts.month;
  const out: { key: string; label: string }[] = [];
  let guard = 0;
  while ((year < after.year || (year === after.year && month <= after.month)) && guard < 240) {
    out.push({ key: monthKeyOf(year, month), label: formatMonthYear(dateOnly(year, month, 1)) });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    guard += 1;
  }
  return out;
}

export { periodDueDate, parseMonthKey, endOfDay };
