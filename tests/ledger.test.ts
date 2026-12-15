import { test } from "node:test";
import assert from "node:assert/strict";

import {
  analyzeAccount,
  buildStatementLines,
  chargePeriod,
  isAfterLeaseEnd,
  isBeforeLeaseStart,
  periodsSinceLeaseStart,
  renderTemplate,
  rentChargeDescription,
  rentReference,
  sumAmounts,
  type LedgerTxLike,
} from "../src/lib/ledger";
import {
  addMonths,
  dateOnly,
  formatDate,
  nextDueDateFor,
  periodDueDate,
  startOfDayInTz,
} from "../src/lib/time";
import { formatCurrency as fc, round2 } from "../src/lib/format";

const D = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d, 12, 0, 0));

function tx(partial: Partial<LedgerTxLike> & { date: Date | string; amount: number }): LedgerTxLike {
  return {
    id: partial.id ?? Math.random().toString(36).slice(2),
    leaseId: "lease-1",
    type: partial.type ?? "RENT_CHARGE",
    description: partial.description ?? "tx",
    reference: partial.reference ?? "",
    createdAt: partial.createdAt ?? partial.date,
    date: partial.date,
    amount: partial.amount,
  };
}

test("balance rule: sum of ledger amounts (charges − payments)", () => {
  const txs = [
    tx({ date: D(2026, 10, 1), reference: "RENT-2026-10", amount: 8500 }),
    tx({ date: D(2026, 10, 8), type: "PAYMENT", amount: -4000 }),
    tx({ date: D(2026, 11, 1), reference: "RENT-2026-11", amount: 8500 }),
  ];
  assert.equal(sumAmounts(txs), 13000);
});

test("OVERDUE: unpaid rent charge past billing day", () => {
  const txs = [
    tx({ date: D(2026, 10, 1), reference: "RENT-2026-10", amount: 8500 }),
    tx({ date: D(2026, 11, 1), reference: "RENT-2026-11", amount: 8500 }),
    tx({ date: D(2026, 12, 1), reference: "RENT-2026-12", amount: 8500 }),
    tx({ date: D(2026, 10, 8), type: "PAYMENT", amount: -4000 }),
  ];
  const a = analyzeAccount(txs, 1, new Date("2026-12-15T10:00:00Z"));
  assert.equal(a.balance, 21500);
  assert.equal(a.status, "OVERDUE");
  assert.equal(a.isOverdue, true);
  assert.equal(a.periodsBehind, 3);
  assert.ok(a.daysOverdue >= 70);
  assert.equal(a.lastPaymentAmount, 4000);
});

test("BALANCE_DUE: owing but nothing past due yet", () => {
  // Billing day 25: December charge is due 25 Dec, today is 15 Dec.
  const txs = [
    tx({ date: D(2026, 12, 25), reference: "RENT-2026-12", amount: 7800 }),
    tx({ date: D(2026, 12, 10), type: "PAYMENT", amount: -4500 }),
  ];
  const a = analyzeAccount(txs, 25, new Date("2026-12-15T10:00:00Z"));
  assert.equal(a.balance, 3300);
  assert.equal(a.status, "BALANCE_DUE");
  assert.equal(a.isOverdue, false);
  assert.equal(a.periodsBehind, 0);
  assert.equal(a.daysOverdue, 0);
});

test("PAID_UP: zero (or credit) balance", () => {
  const txs = [
    tx({ date: D(2026, 12, 1), reference: "RENT-2026-12", amount: 10500 }),
    tx({ date: D(2026, 12, 2), type: "PAYMENT", amount: -10500 }),
  ];
  const a = analyzeAccount(txs, 3, new Date("2026-12-15T10:00:00Z"));
  assert.equal(a.balance, 0);
  assert.equal(a.status, "PAID_UP");

  const credit = [...txs, tx({ date: D(2026, 12, 5), type: "ADJUSTMENT", amount: -100 })];
  const b = analyzeAccount(credit, 3, new Date("2026-12-15T10:00:00Z"));
  assert.equal(b.balance, -100);
  assert.equal(b.status, "PAID_UP");
});

test("FIFO allocation: partial payments settle oldest charges first", () => {
  const txs = [
    tx({ date: D(2026, 10, 1), reference: "RENT-2026-10", amount: 8500 }),
    tx({ date: D(2026, 11, 1), reference: "RENT-2026-11", amount: 8500 }),
    tx({ date: D(2026, 12, 1), reference: "RENT-2026-12", amount: 8500 }),
    tx({ date: D(2026, 11, 3), type: "PAYMENT", amount: -8500 }),
  ];
  const a = analyzeAccount(txs, 1, new Date("2026-12-15T10:00:00Z"));
  // October is settled; November + December remain.
  assert.equal(a.periodsBehind, 2);
  assert.equal(a.unpaidCharges.length, 2);
  assert.equal(a.unpaidCharges[0]!.periodKey, "2026-11");
  assert.equal(a.oldestUnpaidDueDate?.getTime(), D(2026, 11, 1).getTime());
});

test("LATE_FEE counts as a charge with its own due date", () => {
  const txs = [
    tx({ date: D(2026, 12, 1), reference: "RENT-2026-12", amount: 8500 }),
    tx({ date: D(2026, 12, 10), type: "PAYMENT", amount: -8500 }),
    tx({ date: D(2026, 12, 12), type: "LATE_FEE", description: "Late fee", amount: 250 }),
  ];
  const a = analyzeAccount(txs, 1, new Date("2026-12-15T10:00:00Z"));
  assert.equal(a.balance, 250);
  // The fee is not a rent charge, so the account is "balance due" until... it is past due (12 Dec < 15 Dec) but not rent.
  // isOverdue only triggers on unpaid RENT_CHARGEs; the fee still shows as an unpaid charge.
  assert.equal(a.unpaidCharges.length, 1);
  assert.equal(a.isOverdue, false);
  assert.equal(a.status, "BALANCE_DUE");
});

test("statement lines: ordering, charges/payments split and running balance", () => {
  const txs = [
    tx({ date: D(2026, 11, 1), reference: "RENT-2026-11", amount: 8500 }),
    tx({ date: D(2026, 10, 1), reference: "RENT-2026-10", amount: 8500, createdAt: D(2026, 10, 1) }),
    tx({ date: D(2026, 10, 8), type: "PAYMENT", amount: -4000 }),
  ];
  const lines = buildStatementLines(txs, 1000);
  assert.equal(lines.length, 3);
  assert.equal(lines[0]!.tx.reference, "RENT-2026-10");
  assert.equal(lines[0]!.runningBalance, 9500);
  assert.equal(lines[0]!.charges, 8500);
  assert.equal(lines[0]!.payments, null);
  assert.equal(lines[1]!.runningBalance, 5500);
  assert.equal(lines[1]!.payments, 4000);
  assert.equal(lines[1]!.charges, null);
  assert.equal(lines[2]!.runningBalance, 14000);
});

test("charge period + rent reference helpers", () => {
  assert.equal(rentReference("2026-12"), "RENT-2026-12");
  assert.equal(chargePeriod({ reference: "RENT-2026-12", date: D(2026, 12, 1) }), "2026-12");
  assert.equal(chargePeriod({ reference: "", date: D(2026, 11, 5) }), "2026-11");
  const desc = rentChargeDescription("2026-12", 1, "1A");
  assert.match(desc, /December 2026/);
  assert.match(desc, /Unit 1A/);
  assert.match(desc, /due 1 Dec 2026/);
});

test("template placeholders render and unknown tokens are untouched", () => {
  const out = renderTemplate(
    "Hi {{tenant_name}}, Unit {{unit_number}} owes {{ amount_owed }} as at {{date}}. {{unknown}}",
    { tenantName: "Thandiwe Mokoena", unitNumber: "1A", amountOwed: 21500, date: D(2026, 12, 15) },
  );
  assert.match(out, /Hi Thandiwe Mokoena, Unit 1A owes R 21,500\.00 as at 15 Dec 2026\. \{\{unknown\}\}/);
});

test("lease period boundaries", () => {
  assert.equal(isBeforeLeaseStart("2026-04", D(2026, 5, 1)), true);
  assert.equal(isBeforeLeaseStart("2026-05", D(2026, 5, 1)), false);
  assert.equal(isAfterLeaseEnd("2028-08", D(2028, 7, 31)), true);
  assert.equal(isAfterLeaseEnd("2028-07", D(2028, 7, 31)), false);

  const periods = periodsSinceLeaseStart(D(2026, 10, 15), D(2026, 12, 15));
  assert.deepEqual(periods.map((p) => p.key), ["2026-10", "2026-11", "2026-12"]);
});

test("period due date clamps billing day and respects month lengths", () => {
  assert.equal(periodDueDate("2026-12", 1).toISOString(), "2026-12-01T12:00:00.000Z");
  assert.equal(periodDueDate("2026-02", 28).toISOString(), "2026-02-28T12:00:00.000Z");
  assert.equal(periodDueDate("2026-12", 99).toISOString(), "2026-12-28T12:00:00.000Z");
});

test("next due date: today or next month when the billing day has passed", () => {
  // Billing day 1, today 15 Dec 2026 → 1 Jan 2027
  const next = nextDueDateFor(1, new Date("2026-12-15T10:00:00Z"));
  assert.equal(next.toISOString().slice(0, 10), "2027-01-01");
  // Billing day 25, today 15 Dec 2026 → 25 Dec 2026
  const same = nextDueDateFor(25, new Date("2026-12-15T10:00:00Z"));
  assert.equal(same.toISOString().slice(0, 10), "2026-12-25");
  // Billing day 15, today 15 Dec 2026 → today still counts as upcoming
  const today = nextDueDateFor(15, new Date("2026-12-15T00:05:00Z"));
  assert.equal(today.toISOString().slice(0, 10), "2026-12-15");
});

test("month arithmetic + date-only values", () => {
  assert.deepEqual(addMonths(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(addMonths(2026, 1, -1), { year: 2025, month: 12 });
  assert.deepEqual(addMonths(2026, 3, -5), { year: 2025, month: 10 });
  assert.equal(dateOnly(2026, 12, 15).toISOString(), "2026-12-15T12:00:00.000Z");
  assert.equal(formatDate(dateOnly(2026, 12, 15)), "15 Dec 2026");
});

test("currency formatting with configurable symbol", () => {
  assert.equal(fc(8500), "R 8,500.00");
  assert.equal(fc(-1500.5), "-R 1,500.50");
  assert.equal(fc(250, { sign: true }), "+R 250.00");
  assert.equal(fc(0, { sign: true }), "R 0.00");
  assert.equal(round2(0.1 + 0.2), 0.3);
});

test("startOfDayInTz produces local midnight in Africa/Johannesburg (UTC+2)", () => {
  const midnight = startOfDayInTz(2026, 12, 15);
  assert.equal(midnight.toISOString(), "2026-12-14T22:00:00.000Z");
});
