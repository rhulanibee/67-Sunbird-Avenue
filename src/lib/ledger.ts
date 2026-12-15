/**
 * Ledger engine (pure functions — safe on server and client).
 *
 * Balance rule: a tenant's Current Rent Owed is the sum of all
 * LedgerTransaction.amount entries on their active lease
 * (charges positive, payments negative).
 *
 * RENT_CHARGE entries carry a period in their reference (`RENT-YYYY-MM`);
 * the due date for a period is the lease's billing day in that month.
 */
import {
  addDays,
  clampBillingDay,
  currentPeriod,
  dateOnly,
  daysBetween,
  daysInMonth,
  formatDate,
  formatMonthYear,
  isoDateOf,
  parseMonthKey,
  periodDueDate,
  startOfDay,
  tzParts,
} from "@/lib/time";
import { formatCurrency, round2 } from "@/lib/format";
import type { AccountStatus, AccountStatusInfo } from "@/lib/types";

export type LedgerTxLike = {
  id: string;
  leaseId: string;
  date: Date | string;
  type: string;
  description: string;
  amount: number;
  reference: string;
  createdAt?: Date | string;
};

export const ZERO_EPSILON = 0.004;

export function sumAmounts(txs: { amount: number }[]): number {
  return round2(txs.reduce((total, tx) => total + tx.amount, 0));
}

/** Reference for a monthly rent charge, e.g. "RENT-2026-12". */
export function rentReference(periodKey: string): string {
  return `RENT-${periodKey}`;
}

export function isRentCharge(tx: { type: string }): boolean {
  return tx.type === "RENT_CHARGE";
}

/** Extract the rental period ("YYYY-MM") covered by a rent charge, if known. */
export function chargePeriod(tx: Pick<LedgerTxLike, "reference" | "date">): string | null {
  const match = /^RENT-(\d{4}-\d{2})/.exec(tx.reference || "");
  if (match && parseMonthKey(match[1]!)) return match[1]!;
  const date = typeof tx.date === "string" ? new Date(tx.date) : tx.date;
  if (Number.isNaN(date.getTime())) return null;
  const p = tzParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}`;
}

/** Due date for a charge: billing day of its period (rent) or its own date (fees/adjustments). */
export function chargeDueDate(tx: Pick<LedgerTxLike, "type" | "reference" | "date">, billingDay: number): Date {
  if (tx.type === "RENT_CHARGE") {
    const period = chargePeriod(tx);
    if (period) return periodDueDate(period, billingDay);
  }
  const date = typeof tx.date === "string" ? new Date(tx.date) : tx.date;
  return dateOnly(tzParts(date).year, tzParts(date).month, tzParts(date).day);
}

/** "December 2026" for period key "2026-12". */
export function periodLabel(periodKey: string): string {
  const parsed = parseMonthKey(periodKey);
  if (!parsed) return periodKey;
  return formatMonthYear(dateOnly(parsed.year, parsed.month, 1));
}

/** "Monthly rent — December 2026 (Unit 1A, due 1 Dec 2026)" */
export function rentChargeDescription(periodKey: string, billingDay: number, unitNumber?: string | null): string {
  const due = periodDueDate(periodKey, billingDay);
  const unitPart = unitNumber ? `Unit ${unitNumber}, ` : "";
  return `Monthly rent — ${periodLabel(periodKey)} (${unitPart}due ${formatDate(due)})`;
}

export type UnpaidCharge = {
  tx: LedgerTxLike;
  dueDate: Date;
  remaining: number;
  isRent: boolean;
  periodKey: string | null;
};

export type AccountAnalysis = {
  balance: number;
  status: AccountStatus;
  isOverdue: boolean;
  periodsBehind: number;
  oldestUnpaidDueDate: Date | null;
  daysOverdue: number;
  unpaidCharges: UnpaidCharge[];
  lastPaymentDate: Date | null;
  lastPaymentAmount: number | null;
  /** Period keys ("YYYY-MM") that already have a RENT_CHARGE posted. */
  chargedPeriods: string[];
  totalCharged: number;
  totalPaid: number;
};

/**
 * Full account analysis with FIFO allocation of payments against charges.
 *
 * Status rules:
 *  - PAID_UP      → balance ≤ 0
 *  - OVERDUE      → balance > 0 and at least one unpaid rent charge is past its due date
 *  - BALANCE_DUE  → balance > 0 but nothing is past due yet (e.g. upcoming billing day)
 */
export function analyzeAccount(
  txs: LedgerTxLike[],
  billingDay: number,
  today: Date = new Date(),
): AccountAnalysis {
  const balance = sumAmounts(txs);
  const todayStart = startOfDay(today);
  const day = clampBillingDay(billingDay);

  const charges: UnpaidCharge[] = txs
    .filter((tx) => tx.amount > 0)
    .map((tx) => ({
      tx,
      dueDate: chargeDueDate(tx, day),
      remaining: round2(tx.amount),
      isRent: isRentCharge(tx),
      periodKey: isRentCharge(tx) ? chargePeriod(tx) : null,
    }))
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime() || toTime(a.tx.date) - toTime(b.tx.date));

  // Payment pool: all credits (payments are negative; negative adjustments too).
  let creditPool = round2(txs.filter((tx) => tx.amount < 0).reduce((sum, tx) => sum - tx.amount, 0));

  const unpaid: UnpaidCharge[] = [];
  for (const charge of charges) {
    if (creditPool <= ZERO_EPSILON) {
      unpaid.push(charge);
      continue;
    }
    if (creditPool + ZERO_EPSILON >= charge.remaining) {
      creditPool = round2(creditPool - charge.remaining);
      charge.remaining = 0;
    } else {
      charge.remaining = round2(charge.remaining - creditPool);
      creditPool = 0;
      unpaid.push(charge);
    }
  }

  // Only charges that are past their due date contribute to "behind" metrics.
  const overdueRent = unpaid.filter((c) => c.isRent && c.dueDate.getTime() < todayStart.getTime());
  const isOverdue = balance > ZERO_EPSILON && overdueRent.length > 0;

  const oldestDue = overdueRent.length > 0 ? overdueRent[0]!.dueDate : null;
  const daysOverdue = oldestDue ? Math.max(0, daysBetween(todayStart, oldestDue)) : 0;

  const payments = txs.filter((tx) => tx.type === "PAYMENT");
  const sortedPayments = [...payments].sort((a, b) => toTime(b.date) - toTime(a.date));
  const lastPayment = sortedPayments[0];

  const status: AccountStatus =
    balance <= ZERO_EPSILON ? "PAID_UP" : isOverdue ? "OVERDUE" : "BALANCE_DUE";

  const chargedPeriods = Array.from(
    new Set(
      txs
        .filter(isRentCharge)
        .map((tx) => chargePeriod(tx))
        .filter((p): p is string => Boolean(p)),
    ),
  ).sort();

  return {
    balance,
    status,
    isOverdue,
    periodsBehind: overdueRent.length,
    oldestUnpaidDueDate: oldestDue,
    daysOverdue,
    unpaidCharges: unpaid,
    lastPaymentDate: lastPayment ? toDateValue(lastPayment.date) : null,
    lastPaymentAmount: lastPayment ? round2(Math.abs(lastPayment.amount)) : null,
    chargedPeriods,
    totalCharged: round2(txs.filter((tx) => tx.amount > 0).reduce((s, tx) => s + tx.amount, 0)),
    totalPaid: round2(payments.reduce((s, tx) => s + Math.abs(tx.amount), 0)),
  };
}

/** Serialisable status info for API payloads. */
export function toStatusInfo(analysis: AccountAnalysis): AccountStatusInfo {
  return {
    code: analysis.status,
    label: analysis.status === "PAID_UP" ? "Paid Up" : analysis.status === "OVERDUE" ? "Overdue" : "Balance Due",
    isOverdue: analysis.isOverdue,
    periodsBehind: analysis.periodsBehind,
    oldestUnpaidDueDate: analysis.oldestUnpaidDueDate ? analysis.oldestUnpaidDueDate.toISOString() : null,
    daysOverdue: analysis.daysOverdue,
  };
}

export function parseDateValue(value: Date | string): Date {
  return typeof value === "string" ? new Date(value) : value;
}

export function toDateValue(value: Date | string): Date {
  return parseDateValue(value);
}

function toTime(value: Date | string): number {
  return (typeof value === "string" ? new Date(value) : value).getTime();
}

/* ── Statement helpers ───────────────────────────────────────────────── */

export type StatementLine = {
  tx: LedgerTxLike;
  charges: number | null;
  payments: number | null;
  runningBalance: number;
};

/**
 * Order transactions chronologically and compute running balance.
 * `openingBalance` is the net of everything before the range.
 */
export function buildStatementLines(txs: LedgerTxLike[], openingBalance = 0): StatementLine[] {
  const sorted = [...txs].sort(
    (a, b) =>
      toTime(a.date) - toTime(b.date) ||
      toTime(a.createdAt ?? a.date) - toTime(b.createdAt ?? b.date) ||
      a.id.localeCompare(b.id),
  );
  let running = round2(openingBalance);
  return sorted.map((tx) => {
    running = round2(running + tx.amount);
    return {
      tx,
      charges: tx.amount > 0 ? round2(tx.amount) : null,
      payments: tx.amount < 0 ? round2(Math.abs(tx.amount)) : null,
      runningBalance: running,
    };
  });
}

/* ── Reminder templates ──────────────────────────────────────────────── */

export function renderTemplate(
  template: string,
  vars: { tenantName: string; unitNumber: string; amountOwed: number; date?: Date },
): string {
  const map: Record<string, string> = {
    "{{tenant_name}}": vars.tenantName,
    "{{unit_number}}": vars.unitNumber,
    "{{amount_owed}}": formatCurrency(vars.amountOwed),
    "{{date}}": formatDate(vars.date ?? new Date()),
  };
  return template.replace(/\{\{\s*(tenant_name|unit_number|amount_owed|date)\s*\}\}/g, (_, key: string) => map[`{{${key}}}`] ?? "");
}

/* ── Billing period helpers ──────────────────────────────────────────── */

export function isBeforeLeaseStart(periodKey: string, leaseStart: Date | string): boolean {
  const lease = tzParts(leaseStart);
  const startKey = `${lease.year}-${String(lease.month).padStart(2, "0")}`;
  return periodKey < startKey;
}

export function isAfterLeaseEnd(periodKey: string, leaseEnd: Date | string): boolean {
  const lease = tzParts(leaseEnd);
  const endKey = `${lease.year}-${String(lease.month).padStart(2, "0")}`;
  return periodKey > endKey;
}

/** Billing periods from the lease start month through the current month (inclusive). */
export function periodsSinceLeaseStart(leaseStart: Date | string, until: Date = new Date()): { key: string; year: number; month: number }[] {
  const start = tzParts(leaseStart);
  const end = currentPeriod(until);
  const out: { key: string; year: number; month: number }[] = [];
  let year = start.year;
  let month = start.month;
  let guard = 0;
  while ((year < end.year || (year === end.year && month <= end.month)) && guard < 600) {
    out.push({ key: `${year}-${String(month).padStart(2, "0")}`, year, month });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    guard += 1;
  }
  return out;
}

export function dueDatePlusGrace(periodKey: string, billingDay: number, graceDays: number): Date {
  return addDays(periodDueDate(periodKey, billingDay), graceDays);
}

export function lastDayOfMonthDate(periodKey: string): Date {
  const parsed = parseMonthKey(periodKey) ?? (() => {
    const now = currentPeriod();
    return { year: now.year, month: now.month };
  })();
  return dateOnly(parsed.year, parsed.month, daysInMonth(parsed.year, parsed.month));
}

export { isoDateOf };
