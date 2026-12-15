"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Home,
  Printer,
  ReceiptText,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Wallet,
  Wrench,
} from "lucide-react";
import { AccountStatusBadge, LedgerTypeBadge, TicketStatusBadge } from "@/components/ui/status";
import { Badge, Button, Card, CardBody, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/client-api";
import { formatCurrency, firstName } from "@/lib/format";
import { formatDate, formatDateTime, formatDayMonth, formatMonthYear, formatRelative } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { TenantDashboardResponse } from "@/lib/types";

export function TenantDashboardView({ initialData }: { initialData: TenantDashboardResponse }) {
  const [data, setData] = useState(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();

  const status = data.accountStatus;
  const isPaidUp = status === "PAID_UP";

  const dueLabel = useMemo(() => {
    if (!data.nextDueDate) return "—";
    return data.nextDueIsCurrentPeriod ? "This month" : formatMonthYear(data.nextDueDate);
  }, [data.nextDueDate, data.nextDueIsCurrentPeriod]);

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const fresh = await apiFetch<TenantDashboardResponse>("/api/tenant/dashboard");
      setData(fresh);
      toast.success("Dashboard updated", { description: "Your latest balance and tickets are shown." });
    } catch (err) {
      toast.error("Couldn't refresh", { description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Greeting row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">
            {data.unit ? `${data.unit.propertyName} · Unit ${data.unit.unitNumber}` : "Tenant account"}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">
            Good day, {firstName(data.tenant.fullName)}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Account overview as at {formatDate(data.asOf)} ·{" "}
            {data.lease ? `${formatCurrency(data.lease.monthlyRent)} per month, billed on day ${data.lease.billingDay}` : "No active lease"}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={refresh} loading={refreshing}>
          {!refreshing ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          Refresh
        </Button>
      </div>

      {/* Hero status banner */}
      <section
        className={cn(
          "relative overflow-hidden rounded-2xl p-5 text-white shadow-card sm:p-6",
          isPaidUp
            ? "bg-gradient-to-br from-brand-700 via-brand-800 to-brand-950"
            : status === "OVERDUE"
              ? "bg-gradient-to-br from-rose-600 via-rose-700 to-brand-950"
              : "bg-gradient-to-br from-amber-500 via-amber-600 to-brand-900",
        )}
      >
        <div className="bg-dot-grid absolute inset-0 opacity-60" aria-hidden />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/70">Current rent owed</p>
              <AccountStatusBadge status={status} size="sm" className="!bg-white/95 !ring-0" />
            </div>
            <p className="mt-2 font-display text-4xl font-bold tracking-tight sm:text-[2.75rem]">
              {formatCurrency(data.balance)}
            </p>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/85">
              {isPaidUp
                ? "You're all caught up — thank you! Your next rent charge will appear on your statement on the next billing day."
                : status === "OVERDUE"
                  ? `Your account is ${data.daysOverdue} day${data.daysOverdue === 1 ? "" : "s"} overdue` +
                    (data.periodsBehind > 1 ? ` and ${data.periodsBehind} rent periods are outstanding.` : ".") +
                    " Please settle the balance or contact the property manager to make a plan."
                  : data.nextDueDate
                    ? `Payment is due by ${formatDate(data.nextDueDate)}.`
                    : "A payment is due on your account."}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            <Link
              href="/tenant/statements"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-brand-900 shadow-sm transition hover:bg-brand-50"
            >
              <Printer className="h-4 w-4" aria-hidden />
              View &amp; Print Statement
            </Link>
            <Link
              href="/tenant/tickets"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-white/12 px-4 text-sm font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/20"
            >
              <Wrench className="h-4 w-4" aria-hidden />
              Request Repair / Log Complaint
            </Link>
          </div>
        </div>
      </section>

      {/* Summary cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Account summary">
        <SummaryCard
          icon={Wallet}
          label="Total Rent Owed"
          value={formatCurrency(data.balance)}
          sub={isPaidUp ? "Nothing outstanding" : status === "OVERDUE" ? `${data.periodsBehind} period${data.periodsBehind === 1 ? "" : "s"} behind` : "Not yet overdue"}
          tone={isPaidUp ? "green" : status === "OVERDUE" ? "red" : "amber"}
          href="/tenant/statements"
        />
        <SummaryCard
          icon={ReceiptText}
          label="Monthly Rent"
          value={data.lease ? formatCurrency(data.lease.monthlyRent) : "—"}
          sub={data.lease ? `Billed on the ${ordinal(data.lease.billingDay)} of each month` : "No active lease"}
          tone="brand"
        />
        <SummaryCard
          icon={CalendarClock}
          label="Next Due Date"
          value={data.nextDueDate ? formatDate(data.nextDueDate) : "—"}
          sub={data.nextDueDate ? `${dueLabel} · ${formatDayMonth(data.nextDueDate)}` : "Nothing scheduled"}
          tone="gold"
        />
        <SummaryCard
          icon={Wrench}
          label="Open Tickets"
          value={String(data.openTickets)}
          sub={data.totalTickets > 0 ? `${data.totalTickets} total submitted` : "None submitted yet"}
          tone={data.openTickets > 0 ? "blue" : "neutral"}
          href="/tenant/tickets"
        />
      </section>

      {/* Overdue callout */}
      {status === "OVERDUE" && data.oldestUnpaidDueDate ? (
        <div className="flex flex-wrap items-start gap-3 rounded-xl bg-rose-50 px-4 py-3.5 ring-1 ring-rose-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-rose-800">
              Overdue since {formatDate(data.oldestUnpaidDueDate)} — {formatCurrency(data.balance)} outstanding
            </p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-rose-700/90">
              Rent is billed on day {data.lease?.billingDay ?? 1} each month. Pay by EFT using your unit number as reference,
              then send proof of payment to the property manager so your statement updates promptly.
            </p>
          </div>
          <Link
            href="/tenant/statements"
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-rose-800 underline-offset-4 hover:underline"
          >
            View statement <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Recent activity */}
        <Card className="xl:col-span-2">
          <div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-6">
            <div>
              <h2 className="text-base font-bold tracking-tight text-ink">Recent account activity</h2>
              <p className="mt-0.5 text-[13px] text-slate-500">The latest charges and payments on your lease.</p>
            </div>
            <Link
              href="/tenant/statements"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:text-brand-900"
            >
              Full statement <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
          <CardBody className="pt-3">
            {data.recentActivity.length === 0 ? (
              <EmptyState
                icon={<ReceiptText className="h-5 w-5" />}
                title="No activity yet"
                description="Rent charges and payments will appear here as soon as they are posted to your lease."
              />
            ) : (
              <ul className="divide-y divide-ink/6">
                {data.recentActivity.map((tx) => {
                  const isPayment = tx.amount < 0;
                  return (
                    <li key={tx.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1">
                      <span
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                          isPayment ? "bg-emerald-50 text-emerald-600" : "bg-brand-50 text-brand-700",
                        )}
                      >
                        {isPayment ? <TrendingDown className="h-4.5 w-4.5" aria-hidden /> : <TrendingUp className="h-4.5 w-4.5" aria-hidden />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">{tx.description}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          <span>{formatDate(tx.date)}</span>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono text-[11px]">{tx.reference}</span>
                          <LedgerTypeBadge type={tx.type} className="ml-1 !px-2 !py-0.5 !text-[10.5px]" />
                        </p>
                      </div>
                      <p
                        className={cn(
                          "tnum shrink-0 text-sm font-bold",
                          isPayment ? "text-emerald-600" : "text-ink",
                        )}
                      >
                        {formatCurrency(tx.amount, { sign: true })}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        {/* Lease & unit info + tickets */}
        <div className="space-y-6">
          <Card>
            <div className="px-5 pt-5 sm:px-6">
              <h2 className="text-base font-bold tracking-tight text-ink">Your home</h2>
              <p className="mt-0.5 text-[13px] text-slate-500">Lease and unit details.</p>
            </div>
            <CardBody className="pt-4">
              {data.lease && data.unit ? (
                <dl className="space-y-3 text-sm">
                  <InfoRow icon={Home} label="Unit" value={`${data.unit.propertyName} · Unit ${data.unit.unitNumber}`} />
                  <InfoRow icon={ReceiptText} label="Monthly rent" value={formatCurrency(data.lease.monthlyRent)} />
                  <InfoRow icon={CalendarClock} label="Billing day" value={`Day ${data.lease.billingDay} of each month`} />
                  <InfoRow
                    icon={Clock}
                    label="Lease period"
                    value={`${formatDate(data.lease.startDate)} — ${formatDate(data.lease.endDate)}`}
                  />
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-medium text-slate-500">Lease status</span>
                    <Badge tone={data.lease.isActive ? "green" : "neutral"}>
                      {data.lease.isActive ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Active
                        </>
                      ) : (
                        "Inactive"
                      )}
                    </Badge>
                  </div>
                </dl>
              ) : (
                <EmptyState
                  icon={<Home className="h-5 w-5" />}
                  title="No active lease"
                  description="Once your property manager assigns your unit, your rent schedule will appear here."
                />
              )}
            </CardBody>
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-6">
              <div>
                <h2 className="text-base font-bold tracking-tight text-ink">Latest tickets</h2>
                <p className="mt-0.5 text-[13px] text-slate-500">Repairs and complaints you&apos;ve logged.</p>
              </div>
              <Link
                href="/tenant/tickets"
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:text-brand-900"
              >
                View all <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            <CardBody className="pt-3">
              {data.tickets.length === 0 ? (
                <EmptyState
                  icon={<Wrench className="h-5 w-5" />}
                  title="No tickets yet"
                  description="Spotted something that needs fixing? Log a repair or complaint and we'll keep you posted."
                  action={
                    <Link
                      href="/tenant/tickets"
                      className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-700 px-3.5 text-[13px] font-semibold text-white hover:bg-brand-800"
                    >
                      <Wrench className="h-4 w-4" aria-hidden /> Log a request
                    </Link>
                  }
                />
              ) : (
                <ul className="space-y-3">
                  {data.tickets.map((t) => (
                    <li key={t.id} className="rounded-xl bg-slate-50 px-3.5 py-3 ring-1 ring-ink/5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-semibold leading-snug text-ink">{t.title}</p>
                        <TicketStatusBadge status={t.status} className="shrink-0 !px-2 !py-0.5 !text-[10.5px]" />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {t.type === "REPAIR" ? "Repair" : "Complaint"} · updated {formatRelative(t.updatedAt)}
                      </p>
                      {t.ownerResponse ? (
                        <p className="mt-2 rounded-lg bg-white px-2.5 py-2 text-xs leading-relaxed text-slate-600 ring-1 ring-ink/6">
                          <span className="font-semibold text-brand-700">Owner:</span> {t.ownerResponse}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <p className="text-center text-xs text-slate-400">
        Statement position as at {formatDateTime(data.asOf)} · Figures update in real time as payments are recorded.
      </p>
    </div>
  );
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!);
}

const TONE_ICON: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-600 ring-emerald-100",
  red: "bg-rose-50 text-rose-600 ring-rose-100",
  amber: "bg-amber-50 text-amber-600 ring-amber-100",
  brand: "bg-brand-50 text-brand-700 ring-brand-100",
  gold: "bg-gold-50 text-gold-700 ring-gold-200",
  blue: "bg-sky-50 text-sky-600 ring-sky-100",
  neutral: "bg-slate-100 text-slate-500 ring-slate-200",
};

function SummaryCard({
  icon: Icon,
  label,
  value,
  sub,
  tone,
  href,
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  sub?: string;
  tone: keyof typeof TONE_ICON;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">{label}</p>
        <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl ring-1", TONE_ICON[tone])}>
          <Icon className="h-4.5 w-4.5" aria-hidden />
        </span>
      </div>
      <p className="tnum mt-2 font-display text-2xl font-bold tracking-tight text-ink">{value}</p>
      {sub ? <p className="mt-1 text-xs leading-snug text-slate-500">{sub}</p> : null}
    </>
  );
  return href ? (
    <Link
      href={href}
      className="group rounded-2xl bg-white p-5 shadow-card ring-1 ring-ink/6 transition hover:-translate-y-0.5 hover:shadow-pop hover:ring-brand-300"
    >
      {body}
    </Link>
  ) : (
    <div className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-ink/6">{body}</div>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Home;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
        <Icon className="h-3.5 w-3.5 text-slate-400" aria-hidden />
        {label}
      </dt>
      <dd className="text-right text-[13px] font-semibold text-ink">{value}</dd>
    </div>
  );
}
