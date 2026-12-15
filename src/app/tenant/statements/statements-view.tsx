"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CalendarRange,
  FileText,
  Loader2,
  Printer,
  ReceiptText,
  RotateCcw,
  Wallet,
} from "lucide-react";
import { Badge, Button, Card, CardBody, EmptyState, Field, Input } from "@/components/ui/primitives";
import { LedgerTypeBadge } from "@/components/ui/status";
import { useToast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/client-api";
import { formatCurrency } from "@/lib/format";
import { formatDate, formatDateLong, formatDateTime, isoDateOf } from "@/lib/time";
import { STATEMENT_PRESETS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { StatementResponse } from "@/lib/types";

export function StatementsView({
  initialData,
  initialFrom,
  initialTo,
}: {
  initialData: StatementResponse;
  initialFrom: string;
  initialTo: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState(initialData);
  const [preset, setPreset] = useState(initialData.range.preset);
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [loading, setLoading] = useState(false);
  const [today] = useState(() => isoDateOf(new Date()));

  const load = useCallback(
    async (nextPreset: string, nextFrom: string, nextTo: string, syncUrl = true) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ preset: nextPreset });
        if (nextPreset === "custom") {
          if (nextFrom) params.set("from", nextFrom);
          if (nextTo) params.set("to", nextTo);
        }
        const fresh = await apiFetch<StatementResponse>(`/api/tenant/statement?${params.toString()}`);
        setData(fresh);
        if (syncUrl) {
          router.replace(`/tenant/statements?${params.toString()}`, { scroll: false });
        }
      } catch (err) {
        toast.error("Couldn't load statement", {
          description: err instanceof Error ? err.message : "Please try again.",
        });
      } finally {
        setLoading(false);
      }
    },
    [router, toast],
  );

  function choosePreset(value: string) {
    setPreset(value);
    if (value !== "custom") {
      setFrom("");
      setTo("");
      void load(value, "", "");
    } else {
      if (!from && !to) {
        const end = isoDateOf(new Date());
        const startD = new Date();
        startD.setMonth(startD.getMonth() - 3);
        const start = isoDateOf(startD);
        setFrom(start);
        setTo(end);
        void load("custom", start, end);
      }
      // Otherwise wait for the user to apply the range.
    }
  }

  function applyCustomRange() {
    if (from && to && from > to) {
      toast.warning("Check the date range", { description: "The start date must be on or before the end date." });
      return;
    }
    void load("custom", from, to);
  }

  function resetRange() {
    setPreset("3m");
    setFrom("");
    setTo("");
    void load("3m", "", "");
  }

  const hasRange = Boolean(data.range.from && data.range.to);
  const rangeText = hasRange
    ? `${formatDate(data.range.from)} — ${formatDate(data.range.to)}`
    : "All transactions to date";
  const isCustom = preset === "custom";

  return (
    <div className="space-y-6">
      {/* Page header — not printed */}
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">Statements &amp; printing</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">Account statement</h1>
          <p className="mt-1 text-sm text-slate-500">
            Every rent charge, payment and adjustment on your lease — with a running balance you can print or save as PDF.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="gold"
            size="lg"
            onClick={() => window.print()}
            className="shadow-md"
          >
            <Printer className="h-4.5 w-4.5" aria-hidden />
            Print Statement
          </Button>
        </div>
      </div>

      {/* Filters — not printed */}
      <Card className="no-print">
        <CardBody className="pt-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 flex-1">
              <p className="mb-2 flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-600">
                <CalendarRange className="h-4 w-4 text-slate-400" aria-hidden />
                Statement period
              </p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Statement date range presets">
                {STATEMENT_PRESETS.map((p) => {
                  const active = preset === p.value;
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => choosePreset(p.value)}
                      disabled={loading}
                      aria-pressed={active}
                      className={cn(
                        "h-9 rounded-lg px-3.5 text-[13px] font-semibold transition disabled:opacity-60",
                        active
                          ? "bg-brand-700 text-white shadow-sm"
                          : "bg-white text-slate-600 ring-1 ring-ink/10 hover:bg-slate-50 hover:text-ink",
                      )}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {isCustom ? (
              <div className="flex flex-wrap items-end gap-2.5">
                <Field label="From" htmlFor="stmt-from" className="w-40">
                  <Input
                    id="stmt-from"
                    type="date"
                    value={from}
                    max={today}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </Field>
                <Field label="To" htmlFor="stmt-to" className="w-40">
                  <Input id="stmt-to" type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
                </Field>
                <Button type="button" onClick={applyCustomRange} loading={loading} className="h-10">
                  Apply
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[13px] text-slate-500">
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Updating statement…
                  </>
                ) : (
                  <>
                    <FileText className="h-4 w-4 text-slate-400" aria-hidden />
                    Showing <span className="font-semibold text-ink">{data.rows.length}</span>{" "}
                    {data.rows.length === 1 ? "entry" : "entries"} · {data.range.label}
                  </>
                )}
              </div>
            )}
          </div>
        </CardBody>
      </Card>

      {/* ─────────────── Printable statement document ─────────────── */}
      <article className="print-area overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-ink/6">
        {/* Formal header (screen + print) */}
        <header className="border-b border-ink/8 bg-gradient-to-br from-brand-950 to-brand-800 px-6 py-6 text-white print:bg-white print:px-0 print:pb-4 print:pt-0 print:text-ink sm:px-8">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-400 text-brand-950 print:h-10 print:w-10">
                  <ReceiptText className="h-5.5 w-5.5" aria-hidden />
                </div>
                <div>
                  <p className="font-display text-lg font-bold leading-tight tracking-tight">{data.owner.name}</p>
                  <p className="text-xs font-medium text-brand-200 print:text-slate-500">{data.owner.address}</p>
                </div>
              </div>
              <div className="mt-4 space-y-0.5 text-xs leading-relaxed text-brand-100/85 print:text-slate-600">
                {data.owner.contactName ? <p>Attention: {data.owner.contactName}</p> : null}
                <p>
                  {data.owner.email}
                  {data.owner.phone ? ` · ${data.owner.phone}` : ""}
                </p>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold-300 print:text-brand-700">
                Tenant Statement of Account
              </p>
              <p className="mt-1 font-display text-xl font-bold tracking-tight print:text-ink">{data.range.label}</p>
              <p className="mt-0.5 text-xs text-brand-200 print:text-slate-600">{rangeText}</p>
              <p className="mt-2 text-[11px] text-brand-300 print:text-slate-500">
                Generated {formatDateLong(data.generatedAt)} · {formatDateTime(data.generatedAt)}
              </p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3 print:mt-5 print:gap-2">
            <div className="rounded-xl bg-white/8 px-4 py-3 ring-1 ring-white/10 print:rounded-lg print:bg-slate-50 print:px-3 print:py-2 print:ring-slate-200">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-brand-300 print:text-slate-500">Statement for</p>
              <p className="mt-1 text-sm font-bold text-white print:text-ink">{data.tenant.fullName}</p>
              <p className="text-xs text-brand-100/80 print:text-slate-600">{data.tenant.email}</p>
              {data.tenant.phone ? <p className="text-xs text-brand-100/80 print:text-slate-600">{data.tenant.phone}</p> : null}
            </div>
            <div className="rounded-xl bg-white/8 px-4 py-3 ring-1 ring-white/10 print:rounded-lg print:bg-slate-50 print:px-3 print:py-2 print:ring-slate-200">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-brand-300 print:text-slate-500">Property &amp; unit</p>
              <p className="mt-1 text-sm font-bold text-white print:text-ink">
                {data.unit.propertyName || "—"}
              </p>
              <p className="text-xs text-brand-100/80 print:text-slate-600">Unit {data.unit.unitNumber}</p>
            </div>
            <div className="rounded-xl bg-white/8 px-4 py-3 ring-1 ring-white/10 print:rounded-lg print:bg-slate-50 print:px-3 print:py-2 print:ring-slate-200">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-brand-300 print:text-slate-500">Lease terms</p>
              <p className="mt-1 text-sm font-bold text-white print:text-ink">{formatCurrency(data.lease.monthlyRent)} / month</p>
              <p className="text-xs text-brand-100/80 print:text-slate-600">
                Billed on day {data.lease.billingDay} · Lease from {formatDate(data.lease.startDate)}
              </p>
            </div>
          </div>
        </header>

        {/* Summary strip */}
        <div className="grid grid-cols-2 gap-px border-b border-ink/8 bg-ink/6 lg:grid-cols-4 print:bg-slate-200">
          <SummaryCell label="Opening balance" value={formatCurrency(data.openingBalance)} sub={data.range.from ? `As at ${formatDate(data.range.from)}` : "Before first entry"} />
          <SummaryCell label="Charges" value={formatCurrency(data.totalCharges)} icon="up" tone="charge" />
          <SummaryCell label="Payments" value={formatCurrency(data.totalPayments)} icon="down" tone="payment" />
          <SummaryCell label="Closing balance" value={formatCurrency(data.closingBalance)} highlight />
        </div>

        {/* Ledger table */}
        <div className="px-4 pb-6 pt-4 sm:px-8 sm:pb-8 print:px-0 print:pb-0 print:pt-3">
          {data.rows.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="No transactions in this period"
              description="There are no charges or payments within the selected date range. Try a wider range such as All Time."
              action={
                <button
                  type="button"
                  onClick={resetRange}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3.5 text-[13px] font-semibold text-ink ring-1 ring-ink/12 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reset to Last 3 Months
                </button>
              }
              className="no-print"
            />
          ) : null}

          <div className={cn("scroll-thin overflow-x-auto", data.rows.length === 0 && "hidden")}>
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b-2 border-brand-800/80 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500 print:text-ink">
                  <th scope="col" className="py-2.5 pr-3 font-bold">Date</th>
                  <th scope="col" className="py-2.5 pr-3 font-bold">Reference</th>
                  <th scope="col" className="py-2.5 pr-3 font-bold">Description</th>
                  <th scope="col" className="py-2.5 pr-3 text-right font-bold">Charges</th>
                  <th scope="col" className="py-2.5 pr-3 text-right font-bold">Payments</th>
                  <th scope="col" className="py-2.5 text-right font-bold">Running Balance</th>
                </tr>
              </thead>
              <tbody>
                {/* Opening balance row */}
                {data.rows.length > 0 ? (
                  <tr className="border-b border-ink/6 bg-slate-50/70 text-[13px] print:bg-slate-50">
                    <td className="py-2.5 pr-3 text-slate-500">{data.range.from ? formatDate(data.range.from) : "—"}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11.5px] text-slate-400">—</td>
                    <td className="py-2.5 pr-3 font-medium italic text-slate-500" colSpan={3}>
                      Balance brought forward
                    </td>
                    <td className="tnum py-2.5 text-right font-semibold text-slate-600">
                      {formatCurrency(data.openingBalance)}
                    </td>
                  </tr>
                ) : null}

                {data.rows.map((row) => (
                  <tr key={row.id} className="border-b border-ink/6 text-[13px] transition hover:bg-brand-50/40 print:hover:bg-transparent">
                    <td className="whitespace-nowrap py-3 pr-3 align-top text-slate-600">{formatDate(row.date)}</td>
                    <td className="py-3 pr-3 align-top">
                      <span className="font-mono text-[11.5px] text-slate-500">{row.reference}</span>
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <p className="font-medium leading-snug text-ink">{row.description}</p>
                      <span className="mt-1 inline-block print:hidden">
                        <LedgerTypeBadge type={row.type} className="!px-2 !py-0.5 !text-[10px]" />
                      </span>
                    </td>
                    <td className="tnum whitespace-nowrap py-3 pr-3 text-right align-top font-semibold text-ink">
                      {row.charges !== null ? formatCurrency(row.charges) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="tnum whitespace-nowrap py-3 pr-3 text-right align-top font-semibold text-emerald-700">
                      {row.payments !== null ? (
                        <span>−{formatCurrency(row.payments)}</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td
                      className={cn(
                        "tnum whitespace-nowrap py-3 text-right align-top font-bold",
                        row.runningBalance > 0.004 ? "text-ink" : "text-emerald-700",
                      )}
                    >
                      {formatCurrency(row.runningBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-brand-800/80 text-[13px] font-bold">
                  <td className="py-3 pr-3" colSpan={3}>
                    <span className="text-xs font-semibold uppercase tracking-[0.1em] text-slate-500">Totals for period</span>
                  </td>
                  <td className="tnum whitespace-nowrap py-3 pr-3 text-right text-ink">{formatCurrency(data.totalCharges)}</td>
                  <td className="tnum whitespace-nowrap py-3 pr-3 text-right text-emerald-700">
                    {data.totalPayments > 0 ? `−${formatCurrency(data.totalPayments)}` : formatCurrency(0)}
                  </td>
                  <td className="tnum whitespace-nowrap py-3 text-right text-ink">{formatCurrency(data.closingBalance)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Final amount due — prominent + formal */}
          <div className="print-keep mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-brand-800/15 bg-brand-50/70 px-5 py-4 print:mt-5 print:rounded-lg print:border print:border-slate-300 print:bg-slate-50 print:px-4 print:py-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-700">Final amount due</p>
              <p className="mt-0.5 text-[13px] text-slate-600">
                {data.closingBalance > 0.004
                  ? `Payable by EFT — please use Unit ${data.unit.unitNumber} as your payment reference.`
                  : data.closingBalance < -0.004
                    ? "Your account is in credit. This will be applied to future rent charges."
                    : "Your account is fully paid up. Thank you!"}
              </p>
              <p className="mt-0.5 text-[11.5px] text-slate-400">
                Statement period: {rangeText} · Prepared on {formatDate(data.generatedAt)}
              </p>
            </div>
            <div className="text-right">
              <p className="tnum font-display text-3xl font-bold tracking-tight text-brand-900 print:text-2xl">
                {formatCurrency(data.closingBalance)}
              </p>
              <Badge
                tone={data.closingBalance > 0.004 ? "amber" : "green"}
                className="mt-1.5 print:hidden"
              >
                {data.closingBalance > 0.004 ? "Balance outstanding" : data.closingBalance < -0.004 ? "In credit" : "Settled"}
              </Badge>
            </div>
          </div>

          {/* Formal footer */}
          <div className="print-only mt-6 border-t border-slate-300 pt-3 text-[9.5pt] leading-relaxed text-slate-600">
            <p>
              <strong>How to pay:</strong> Electronic transfer (EFT) to {data.owner.name}. Use your unit number (Unit{" "}
              {data.unit.unitNumber}) as the payment reference and email proof of payment to {data.owner.email}.
            </p>
            <p className="mt-1.5">
              This statement is issued electronically and reflects all transactions recorded on the tenant&apos;s lease up
              to the generation date shown above. Queries: {data.owner.email}
              {data.owner.phone ? ` · ${data.owner.phone}` : ""}.
            </p>
            <p className="mt-3 text-[8.5pt] text-slate-400">
              {data.owner.name} · {data.owner.address} · Generated {formatDateLong(data.generatedAt)} at {formatDateTime(data.generatedAt)}
            </p>
          </div>
        </div>
      </article>

      {/* Screen-only guidance */}
      <div className="no-print grid grid-cols-1 gap-4 md:grid-cols-3">
        <TipCard
          icon={Printer}
          title="Print or save as PDF"
          text="Click “Print Statement”. In the print dialog choose “Save as PDF” to download a clean, formal copy — sidebars and buttons are hidden automatically."
        />
        <TipCard
          icon={Banknote}
          title="Payments update instantly"
          text="As soon as the owner records a payment, it appears in this ledger and your balance drops immediately."
        />
        <TipCard
          icon={Wallet}
          title="Running balance explained"
          text="Charges increase the balance, payments reduce it. The running balance shows what you owed after every entry."
        />
      </div>
    </div>
  );
}

function SummaryCell({
  label,
  value,
  sub,
  icon,
  tone,
  highlight,
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: "up" | "down";
  tone?: "charge" | "payment";
  highlight?: boolean;
}) {
  return (
    <div className={cn("bg-white px-5 py-4 sm:px-6 print:bg-slate-50 print:px-4 print:py-3", highlight && "bg-brand-50/60 print:bg-slate-100")}>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">
        {icon === "up" ? <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" aria-hidden /> : null}
        {icon === "down" ? <ArrowDownLeft className="h-3.5 w-3.5 text-slate-400" aria-hidden /> : null}
        {label}
      </p>
      <p
        className={cn(
          "tnum mt-1 font-display text-xl font-bold tracking-tight",
          tone === "payment" ? "text-emerald-700" : highlight ? "text-brand-900" : "text-ink",
        )}
      >
        {value}
      </p>
      {sub ? <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p> : null}
    </div>
  );
}

function TipCard({ icon: Icon, title, text }: { icon: typeof Printer; title: string; text: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-ink/6">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <p className="text-[13px] font-bold text-ink">{title}</p>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">{text}</p>
    </div>
  );
}
