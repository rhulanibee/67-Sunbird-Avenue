"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Hammer,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import { AccountStatusBadge, LedgerTypeBadge } from "@/components/ui/status";
import { Badge, Button, Card, CardBody, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { formatCurrency, formatPercent } from "@/lib/format";
import { formatDate, formatRelative } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { OwnerDashboardResponse, SendRemindersResponse } from "@/lib/types";

export function OwnerDashboardView({ initialData }: { initialData: OwnerDashboardResponse }) {
  const toast = useToast();
  const [data, setData] = useState(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sendingAll, setSendingAll] = useState(false);
  const [lastSent, setLastSent] = useState<Record<string, string>>({});

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const fresh = await apiFetch<OwnerDashboardResponse>("/api/owner/dashboard");
      setData(fresh);
      toast.success("Dashboard refreshed", { description: "Figures are up to date." });
    } catch (err) {
      toast.error("Couldn't refresh", { description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setRefreshing(false);
    }
  }

  async function sendReminder(tenantId: string, tenantName: string) {
    if (sendingId) return;
    setSendingId(tenantId);
    try {
      const res = await apiFetch<SendRemindersResponse>("/api/owner/reminders", {
        method: "POST",
        body: jsonBody({
          tenantIds: [tenantId],
          subject: "Rent payment reminder — Unit {{unit_number}}",
          body: `Hi {{tenant_name}},\n\nHope you are well. Our records show an outstanding balance of {{amount_owed}} on your account for Unit {{unit_number}} as at {{date}}.\n\nPlease arrange payment at your earliest convenience. If you have already paid, kindly reply with your proof of payment so we can update your account.\n\nKind regards,\nSunbird Property Management\n67 Sunbird Avenue, Johannesburg`,
        }),
      });
      const result = res.results[0];
      if (!result) return;
      if (result.status === "SENT") {
        toast.success(`Reminder sent to ${tenantName}`, { description: result.email });
      } else if (result.status === "SIMULATED") {
        toast.info("Reminder simulated (SMTP not configured)", {
          description: `Logged to email history for ${tenantName} — connect SMTP in .env to send real emails.`,
        });
      } else {
        toast.error(`Couldn't email ${tenantName}`, { description: result.error ?? "Check your SMTP settings." });
      }
      setLastSent((prev) => ({ ...prev, [tenantId]: new Date().toISOString() }));
    } catch (err) {
      const apiErr = err as Error & { payload?: SendRemindersResponse };
      const first = apiErr.payload?.results?.[0];
      if (first?.status === "SIMULATED") {
        toast.info("Reminder simulated (SMTP not configured)", {
          description: "Logged to email history — connect SMTP in .env to send real emails.",
        });
        setLastSent((prev) => ({ ...prev, [tenantId]: new Date().toISOString() }));
      } else {
        toast.error("Couldn't send reminder", { description: apiErr.message });
      }
    } finally {
      setSendingId(null);
    }
  }

  async function sendAllReminders() {
    if (sendingAll || data.owing.length === 0) return;
    setSendingAll(true);
    try {
      const res = await apiFetch<SendRemindersResponse>("/api/owner/reminders", {
        method: "POST",
        body: jsonBody({
          tenantIds: data.owing.map((o) => o.tenantId),
          subject: "Rent payment reminder — Unit {{unit_number}}",
          body: `Hi {{tenant_name}},\n\nHope you are well. Our records show an outstanding balance of {{amount_owed}} on your account for Unit {{unit_number}} as at {{date}}.\n\nPlease arrange payment at your earliest convenience. If you have already paid, kindly reply with your proof of payment so we can update your account.\n\nKind regards,\nSunbird Property Management\n67 Sunbird Avenue, Johannesburg`,
        }),
      });
      const { sent, simulated, failed } = res.summary;
      if (simulated > 0) {
        toast.info(`Simulated ${simulated} reminder${simulated === 1 ? "" : "s"} (SMTP not configured)`, {
          description: "All reminders were logged to the email history. Connect SMTP in .env to send real emails.",
        });
      } else if (failed > 0 && sent === 0) {
        toast.error("Reminders failed to send", { description: "Please check your SMTP settings and try again." });
      } else {
        toast.success(`Sent ${sent} reminder${sent === 1 ? "" : "s"}`, {
          description: failed > 0 ? `${failed} could not be delivered.` : "Delivery confirmed by the mail server.",
        });
      }
      const stamp = new Date().toISOString();
      setLastSent((prev) => {
        const next = { ...prev };
        for (const r of res.results) next[r.tenantId] = stamp;
        return next;
      });
    } catch (err) {
      toast.error("Couldn't send reminders", { description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setSendingAll(false);
    }
  }

  const { kpis } = data;
  const collectionDelta = kpis.collectedThisMonth - kpis.collectedLastMonth;
  const maxActivity = Math.max(1, ...data.recentActivity.map((a) => Math.abs(a.amount)));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">Executive oversight · {data.period.label}</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">Portfolio at a glance</h1>
          <p className="mt-1 text-sm text-slate-500">
            Arrears, collections, occupancy and maintenance across {kpis.totalUnits} unit{kpis.totalUnits === 1 ? "" : "s"} and{" "}
            {kpis.totalTenants} active tenant{kpis.totalTenants === 1 ? "" : "s"}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void refresh()} loading={refreshing}>
            {!refreshing ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
            Refresh
          </Button>
          <Link
            href="/owner/reminders"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-700 px-3.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-brand-800"
          >
            <Mail className="h-4 w-4" aria-hidden /> Rent reminder centre
          </Link>
        </div>
      </div>

      {/* KPI cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Key performance indicators">
        <KpiCard
          label="Total Rent Arrears"
          value={formatCurrency(kpis.totalArrears)}
          icon={Wallet}
          tone={kpis.totalArrears > 0 ? "red" : "green"}
          footer={
            kpis.tenantsOwing > 0 ? (
              <>
                <span className="font-semibold text-rose-700">{kpis.tenantsOwing} tenant{kpis.tenantsOwing === 1 ? "" : "s"} owing</span>
                {kpis.overdueTenants > 0 ? <span> · {kpis.overdueTenants} overdue</span> : null}
              </>
            ) : (
              <span className="font-semibold text-emerald-700">All tenants are paid up</span>
            )
          }
        />
        <KpiCard
          label="Rent Collected — This Month"
          value={formatCurrency(kpis.collectedThisMonth)}
          icon={TrendingUp}
          tone="green"
          footer={
            <>
              <span className={cn("inline-flex items-center gap-0.5 font-semibold", collectionDelta >= 0 ? "text-emerald-700" : "text-rose-600")}>
                {collectionDelta >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> : <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
                {formatCurrency(Math.abs(collectionDelta))}
              </span>{" "}
              vs last month ({formatCurrency(kpis.collectedLastMonth)}) · {formatPercent(kpis.collectionRate)} of roll
            </>
          }
        />
        <KpiCard
          label="Occupancy Rate"
          value={formatPercent(kpis.occupancyRate)}
          icon={Building2}
          tone={kpis.occupancyRate >= 0.99 ? "brand" : kpis.occupancyRate >= 0.75 ? "gold" : "amber"}
          footer={
            <>
              <span className="font-semibold text-ink">{kpis.occupiedUnits}</span> of {kpis.totalUnits} units occupied
              {kpis.totalUnits - kpis.occupiedUnits > 0 ? ` · ${kpis.totalUnits - kpis.occupiedUnits} vacant` : " · fully let"}
            </>
          }
        />
        <KpiCard
          label="Open Repairs & Complaints"
          value={String(kpis.openTickets)}
          icon={Wrench}
          tone={kpis.openTickets > 0 ? "blue" : "green"}
          footer={
            kpis.openTickets === 0 ? (
              <span className="font-semibold text-emerald-700">Nothing outstanding</span>
            ) : (
              <>
                {kpis.urgentTickets > 0 ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden /> {kpis.urgentTickets} urgent
                  </span>
                ) : (
                  <span className="font-semibold text-sky-700">No urgent tickets</span>
                )}
                {" · "}
                {data.ticketBreakdown.open} open · {data.ticketBreakdown.inProgress} in progress
              </>
            )
          }
        />
      </section>

      {/* Action required — tenants owing rent */}
      <Card id="action-required" className="overflow-hidden ring-rose-200/70">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/6 bg-gradient-to-r from-rose-50 to-amber-50/60 px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 ring-1 ring-rose-200">
              <AlertOctagon className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h2 className="flex flex-wrap items-center gap-2 text-base font-bold tracking-tight text-ink">
                Action required — tenants owing rent
                {data.owing.length > 0 ? (
                  <Badge tone="red" className="!py-0.5">{data.owing.length} tenant{data.owing.length === 1 ? "" : "s"}</Badge>
                ) : null}
              </h2>
              <p className="mt-0.5 text-[13px] text-slate-600">
                {data.owing.length > 0
                  ? `${formatCurrency(kpis.totalArrears)} outstanding. Send a reminder email or record a payment from Tenants & Billing.`
                  : "Every tenant is fully paid up — nothing needs action."}
              </p>
            </div>
          </div>
          {data.owing.length > 1 ? (
            <Button variant="danger-soft" size="sm" onClick={sendAllReminders} loading={sendingAll}>
              {!sendingAll ? <MailCheck className="h-4 w-4" aria-hidden /> : null}
              Remind all {data.owing.length}
            </Button>
          ) : null}
        </div>

        {data.owing.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-5 w-5 text-emerald-500" />}
            title="No tenants owing rent"
            description="Great news — all active leases are settled. New charges will appear here if a balance becomes due."
            className="py-10"
          />
        ) : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-ink/8 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
                  <th scope="col" className="px-5 py-3 font-bold sm:px-6">Tenant</th>
                  <th scope="col" className="px-3 py-3 font-bold">Unit</th>
                  <th scope="col" className="px-3 py-3 font-bold">Status</th>
                  <th scope="col" className="px-3 py-3 text-right font-bold">Amount Owed</th>
                  <th scope="col" className="px-3 py-3 font-bold">Last Payment</th>
                  <th scope="col" className="px-5 py-3 text-right font-bold sm:px-6">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.owing.map((t) => (
                  <tr key={t.tenantId} className="border-b border-ink/6 transition hover:bg-rose-50/30 last:border-b-0">
                    <td className="px-5 py-3.5 sm:px-6">
                      <p className="font-semibold text-ink">{t.tenantName}</p>
                      <p className="text-xs text-slate-500">{t.tenantEmail}</p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5">
                      <p className="font-medium text-ink">Unit {t.unitNumber}</p>
                      <p className="text-xs text-slate-500">{t.propertyName}</p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5">
                      <AccountStatusBadge status={t.accountStatus} size="sm" />
                      {t.isOverdue && t.daysOverdue > 0 ? (
                        <p className="mt-1 text-[11px] font-medium text-rose-600">
                          {t.daysOverdue} day{t.daysOverdue === 1 ? "" : "s"} overdue
                          {t.periodsBehind > 1 ? ` · ${t.periodsBehind} periods` : ""}
                        </p>
                      ) : (
                        <p className="mt-1 text-[11px] text-slate-400">Due {formatDate(t.oldestUnpaidDueDate)}</p>
                      )}
                    </td>
                    <td className="tnum whitespace-nowrap px-3 py-3.5 text-right font-display text-base font-bold text-rose-700">
                      {formatCurrency(t.balance)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5">
                      {t.lastPaymentDate ? (
                        <>
                          <p className="font-medium text-ink">{formatDate(t.lastPaymentDate)}</p>
                          <p className="text-xs text-slate-500">{formatCurrency(t.lastPaymentAmount ?? 0)}</p>
                        </>
                      ) : (
                        <span className="text-xs italic text-slate-400">No payments yet</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right sm:px-6">
                      <div className="inline-flex items-center gap-2">
                        {lastSent[t.tenantId] ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {formatRelative(lastSent[t.tenantId])}
                          </span>
                        ) : null}
                        <Button
                          variant="gold"
                          size="sm"
                          onClick={() => sendReminder(t.tenantId, t.tenantName)}
                          loading={sendingId === t.tenantId}
                          disabled={sendingId !== null && sendingId !== t.tenantId}
                        >
                          {sendingId !== t.tenantId ? <Mail className="h-3.5 w-3.5" aria-hidden /> : null}
                          Send Reminder Email
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Recent ledger activity */}
        <Card className="xl:col-span-2">
          <div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-6">
            <div>
              <h2 className="text-base font-bold tracking-tight text-ink">Recent ledger activity</h2>
              <p className="mt-0.5 text-[13px] text-slate-500">The latest charges and payments across all leases.</p>
            </div>
            <Link href="/owner/tenants" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:text-brand-900">
              Billing centre <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
          <CardBody className="pt-3">
            {data.recentActivity.length === 0 ? (
              <EmptyState
                icon={<Hammer className="h-5 w-5" />}
                title="No ledger activity yet"
                description="Post monthly rent or record a payment from Tenants & Billing to see entries here."
              />
            ) : (
              <ul className="space-y-1">
                {data.recentActivity.map((item) => {
                  const isPayment = item.amount < 0;
                  return (
                    <li key={item.id} className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-slate-50">
                      <div className="relative h-10 w-10 shrink-0">
                        <span
                          className={cn(
                            "absolute inset-0 flex items-center justify-center rounded-xl",
                            isPayment ? "bg-emerald-50 text-emerald-600" : "bg-brand-50 text-brand-700",
                          )}
                        >
                          {isPayment ? <ArrowDownRight className="h-4.5 w-4.5" aria-hidden /> : <ArrowUpRight className="h-4.5 w-4.5" aria-hidden />}
                        </span>
                        <span
                          className={cn(
                            "absolute bottom-0 left-0 h-1 rounded-full",
                            isPayment ? "bg-emerald-400" : "bg-brand-400",
                          )}
                          style={{ width: `${Math.max(12, (Math.abs(item.amount) / maxActivity) * 100)}%` }}
                          aria-hidden
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">
                          {item.tenantName} <span className="font-normal text-slate-400">· Unit {item.unitNumber}</span>
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          <span>{formatDate(item.date)}</span>
                          <span className="text-slate-300">·</span>
                          <span className="truncate">{item.description}</span>
                          <LedgerTypeBadge type={item.type} className="!px-2 !py-0.5 !text-[10px]" />
                        </p>
                      </div>
                      <p className={cn("tnum shrink-0 text-sm font-bold", isPayment ? "text-emerald-600" : "text-ink")}>
                        {formatCurrency(item.amount, { sign: true })}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        {/* Side column */}
        <div className="space-y-6">
          <Card>
            <div className="px-5 pt-5 sm:px-6">
              <h2 className="text-base font-bold tracking-tight text-ink">Portfolio health</h2>
              <p className="mt-0.5 text-[13px] text-slate-500">Rent roll and collections for {data.period.label}.</p>
            </div>
            <CardBody className="pt-4">
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-medium text-slate-600">Expected rent roll</span>
                    <span className="tnum font-bold text-ink">{formatCurrency(kpis.expectedThisMonth)}</span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        kpis.collectionRate >= 0.9 ? "bg-emerald-500" : kpis.collectionRate >= 0.6 ? "bg-gold-400" : "bg-rose-500",
                      )}
                      style={{ width: `${Math.min(100, Math.max(2, kpis.collectionRate * 100))}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    Collected <span className="font-semibold text-ink">{formatCurrency(kpis.collectedThisMonth)}</span> ({formatPercent(kpis.collectionRate)} of roll)
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <MiniStat label="Occupied" value={`${kpis.occupiedUnits}/${kpis.totalUnits}`} icon={Building2} />
                  <MiniStat label="Tenants" value={String(kpis.totalTenants)} icon={Users} />
                  <MiniStat label="Open tickets" value={String(kpis.openTickets)} icon={Wrench} />
                  <MiniStat label="Overdue tenants" value={String(kpis.overdueTenants)} icon={AlertTriangle} tone={kpis.overdueTenants > 0 ? "red" : "green"} />
                </div>
              </div>
            </CardBody>
          </Card>

          <Card>
            <div className="px-5 pt-5 sm:px-6">
              <h2 className="text-base font-bold tracking-tight text-ink">Quick actions</h2>
              <p className="mt-0.5 text-[13px] text-slate-500">Jump straight to the task you need.</p>
            </div>
            <CardBody className="pt-4">
              <div className="grid grid-cols-1 gap-2">
                <QuickLink href="/owner/tenants" icon={Users} title="Record a payment" text="Log rent received against a tenant's ledger" />
                <QuickLink href="/owner/reminders" icon={Mail} title="Send overdue reminders" text="Bulk email tenants who owe rent" />
                <QuickLink href="/owner/tickets" icon={Wrench} title="Manage maintenance" text={`${kpis.openTickets} open ticket${kpis.openTickets === 1 ? "" : "s"} awaiting attention`} />
              </div>
            </CardBody>
          </Card>
        </div>
      </div>

      <p className="text-center text-xs text-slate-400">
        Last refreshed {formatRelative(new Date())} · Balances recalculate automatically from the ledger.
      </p>
      <span className="sr-only" aria-live="polite">
        {data.owing.length} tenant{data.owing.length === 1 ? "" : "s"} owe {formatCurrency(kpis.totalArrears)}
      </span>
    </div>
  );
}

const KPI_TONES: Record<string, { wrap: string; icon: string; bar: string }> = {
  red: { wrap: "from-rose-50/80", icon: "bg-rose-100 text-rose-600 ring-rose-200", bar: "bg-rose-500" },
  green: { wrap: "from-emerald-50/80", icon: "bg-emerald-100 text-emerald-600 ring-emerald-200", bar: "bg-emerald-500" },
  brand: { wrap: "from-brand-50/80", icon: "bg-brand-100 text-brand-700 ring-brand-200", bar: "bg-brand-600" },
  gold: { wrap: "from-gold-50", icon: "bg-gold-100 text-gold-700 ring-gold-200", bar: "bg-gold-400" },
  blue: { wrap: "from-sky-50/80", icon: "bg-sky-100 text-sky-600 ring-sky-200", bar: "bg-sky-500" },
  amber: { wrap: "from-amber-50/80", icon: "bg-amber-100 text-amber-700 ring-amber-200", bar: "bg-amber-500" },
};

function KpiCard({
  label,
  value,
  icon: Icon,
  tone,
  footer,
}: {
  label: string;
  value: string;
  icon: typeof Wallet;
  tone: keyof typeof KPI_TONES;
  footer: React.ReactNode;
}) {
  const t = KPI_TONES[tone]!;
  return (
    <div className={cn("relative overflow-hidden rounded-2xl bg-gradient-to-br to-white p-5 shadow-card ring-1 ring-ink/6", t.wrap)}>
      <span className={cn("absolute inset-x-0 top-0 h-1", t.bar)} aria-hidden />
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">{label}</p>
        <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl ring-1", t.icon)}>
          <Icon className="h-4.5 w-4.5" aria-hidden />
        </span>
      </div>
      <p className="tnum mt-2 font-display text-[1.7rem] font-bold leading-tight tracking-tight text-ink">{value}</p>
      <p className="mt-1.5 text-xs leading-snug text-slate-500">{footer}</p>
    </div>
  );
}

function MiniStat({
  label,
  value,
  icon: Icon,
  tone = "neutral",
}: {
  label: string;
  value: string;
  icon: typeof Wallet;
  tone?: "neutral" | "red" | "green";
}) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-ink/5">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
        <Icon className={cn("h-3.5 w-3.5", tone === "red" ? "text-rose-500" : tone === "green" ? "text-emerald-500" : "text-slate-400")} aria-hidden />
        {label}
      </div>
      <p className={cn("tnum mt-0.5 font-display text-lg font-bold leading-none", tone === "red" ? "text-rose-700" : "text-ink")}>{value}</p>
    </div>
  );
}

function QuickLink({
  href,
  icon: Icon,
  title,
  text,
}: {
  href: string;
  icon: typeof Users;
  title: string;
  text: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-3 ring-1 ring-ink/5 transition hover:bg-brand-50 hover:ring-brand-200"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 ring-1 ring-ink/8 transition group-hover:bg-brand-700 group-hover:text-white">
        <Icon className="h-4.5 w-4.5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-ink">{title}</span>
        <span className="block truncate text-xs text-slate-500">{text}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" aria-hidden />
    </Link>
  );
}
