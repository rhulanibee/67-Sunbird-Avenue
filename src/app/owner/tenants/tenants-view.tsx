"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Banknote,
  Building2,
  CalendarClock,
  ChevronDown,
  FileText,
  Hammer,
  Home,
  Info,
  KeyRound,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Select,
} from "@/components/ui/primitives";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { AccountStatusBadge, UnitStatusBadge } from "@/components/ui/status";
import { useToast } from "@/components/ui/toast";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { formatCurrency, formatPercent } from "@/lib/format";
import { PAYMENT_METHODS, labelOf } from "@/lib/constants";
import { dateOnly, formatDate, formatMonthYear, isoDateOf, tzParts } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { OwnerTenantsResponse, TenantBalanceDTO, UnitDTO } from "@/lib/types";

type Tab = "tenants" | "units" | "ledger";

type StatementRow = {
  id: string;
  date: string;
  type: string;
  description: string;
  amount: number;
  reference: string;
  runningBalance: number;
  charges: number | null;
  payments: number | null;
};

type StatementPayload = {
  rows: StatementRow[];
  openingBalance: number;
  closingBalance: number;
};

export function TenantsView({ initialData }: { initialData: OwnerTenantsResponse }) {
  const toast = useToast();
  const [data, setData] = useState(initialData);
  const [tab, setTab] = useState<Tab>("tenants");
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");

  // Modals
  const [unitModal, setUnitModal] = useState<{ open: boolean; unit: UnitDTO | null }>({ open: false, unit: null });
  const [tenantModal, setTenantModal] = useState<{ open: boolean; tenant: TenantBalanceDTO | null }>({ open: false, tenant: null });
  const [leaseModal, setLeaseModal] = useState<{ open: boolean; tenant: TenantBalanceDTO | null }>({ open: false, tenant: null });
  const [leaseEditModal, setLeaseEditModal] = useState<{ open: boolean; leaseId: string | null; label: string; tenantId: string | null; monthlyRent: number; billingDay: number; startDate: string; endDate: string } | null>(null);
  const [paymentModal, setPaymentModal] = useState<{ open: boolean; tenant: TenantBalanceDTO | null }>({ open: false, tenant: null });
  const [adjustModal, setAdjustModal] = useState<{ open: boolean; tenant: TenantBalanceDTO | null }>({ open: false, tenant: null });
  const [statementModal, setStatementModal] = useState<{ open: boolean; tenant: TenantBalanceDTO | null }>({ open: false, tenant: null });
  const [confirm, setConfirm] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    tone?: "danger" | "primary";
    action: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Per-tenant action state
  const [postingTenant, setPostingTenant] = useState<string | null>(null);
  const [postingBatch, setPostingBatch] = useState(false);

  async function refresh(silent = false) {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const fresh = await apiFetch<OwnerTenantsResponse>("/api/owner/tenants");
      setData(fresh);
      if (!silent) toast.success("Updated", { description: "Portfolio data reloaded." });
    } catch (err) {
      toast.error("Couldn't refresh", { description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setRefreshing(false);
    }
  }

  const filteredTenants = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.tenants;
    return data.tenants.filter((t) =>
      [t.tenantName, t.tenantEmail, t.unitNumber, t.propertyName].some((v) => v.toLowerCase().includes(q)),
    );
  }, [data.tenants, query]);

  const filteredUnits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.units;
    return data.units.filter((u) =>
      [u.propertyName, u.unitNumber, u.tenantName ?? "", u.tenantEmail ?? ""].some((v) => v.toLowerCase().includes(q)),
    );
  }, [data.units, query]);

  /* ── Ledger actions ── */

  async function postRentForTenant(t: TenantBalanceDTO) {
    if (postingTenant) return;
    setPostingTenant(t.tenantId);
    try {
      const now = tzParts();
      const period = `${now.year}-${String(now.month).padStart(2, "0")}`;
      const res = await apiFetch<{ tenantName: string; unitNumber: string }>("/api/owner/ledger/rent", {
        method: "POST",
        body: jsonBody({ leaseId: t.leaseId, period }),
      });
      toast.success(`Rent posted for ${res.tenantName}`, {
        description: `${formatCurrency(t.monthlyRent)} charged to Unit ${res.unitNumber} for the current month.`,
      });
      await refresh(true);
    } catch (err) {
      toast.error("Couldn't post rent", { description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setPostingTenant(null);
    }
  }

  async function postRentBatch() {
    if (postingBatch) return;
    setPostingBatch(true);
    try {
      const now = tzParts();
      const period = `${now.year}-${String(now.month).padStart(2, "0")}`;
      const res = await apiFetch<{
        posted: { tenantName: string; unitNumber: string; amount: number }[];
        skipped: { tenantName: string; unitNumber: string; reason: string }[];
        periodLabel: string;
      }>("/api/owner/ledger/rent/batch", { method: "POST", body: jsonBody({ period }) });
      if (res.posted.length === 0) {
        toast.info("Nothing new to post", {
          description:
            res.skipped.length > 0
              ? `Every active lease already has rent for ${res.periodLabel}, or the lease doesn't cover this period.`
              : "There are no active leases to charge.",
        });
      } else {
        toast.success(`Rent posted for ${res.posted.length} lease${res.posted.length === 1 ? "" : "s"}`, {
          description:
            `${res.periodLabel} · ${formatCurrency(res.posted.reduce((s, p) => s + p.amount, 0))} charged` +
            (res.skipped.length > 0 ? ` · ${res.skipped.length} skipped` : ""),
        });
      }
      await refresh(true);
    } catch (err) {
      toast.error("Batch post failed", { description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setPostingBatch(false);
    }
  }

  async function endLease(t: TenantBalanceDTO) {
    setConfirm({
      open: true,
      title: `End lease for ${t.tenantName}?`,
      description: `Unit ${t.unitNumber} will be marked vacant and ${t.tenantName} will lose access to billing. Ledger history is preserved.`,
      confirmLabel: "End lease",
      tone: "danger",
      action: async () => {
        await apiFetch(`/api/owner/leases/${t.leaseId}`, { method: "DELETE" });
        toast.success("Lease ended", { description: `Unit ${t.unitNumber} is now vacant.` });
        await refresh(true);
      },
    });
  }

  async function deleteUnit(unit: UnitDTO) {
    setConfirm({
      open: true,
      title: `Delete Unit ${unit.unitNumber}?`,
      description: `${unit.propertyName} · Unit ${unit.unitNumber} will be permanently removed. This is only possible if it has no lease or ticket history.`,
      confirmLabel: "Delete unit",
      tone: "danger",
      action: async () => {
        await apiFetch(`/api/owner/units/${unit.id}`, { method: "DELETE" });
        toast.success("Unit deleted", { description: `${unit.propertyName} · Unit ${unit.unitNumber} removed.` });
        await refresh(true);
      },
    });
  }

  async function deleteTenant(t: TenantBalanceDTO) {
    setConfirm({
      open: true,
      title: `Remove ${t.tenantName}?`,
      description: "The tenant account will be deleted. Tenants with lease or ticket history cannot be removed.",
      confirmLabel: "Delete tenant",
      tone: "danger",
      action: async () => {
        await apiFetch(`/api/owner/tenants/${t.tenantId}`, { method: "DELETE" });
        toast.success("Tenant removed", { description: `${t.tenantName} no longer has portal access.` });
        await refresh(true);
      },
    });
  }

  async function runConfirm() {
    if (!confirm || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await confirm.action();
      setConfirm(null);
    } catch (err) {
      toast.error("Action failed", { description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setConfirmBusy(false);
    }
  }

  const tabs: { id: Tab; label: string; icon: typeof Users; count: number }[] = [
    { id: "tenants", label: "Tenants & Leases", icon: Users, count: data.tenants.length },
    { id: "units", label: "Units", icon: Building2, count: data.units.length },
    { id: "ledger", label: "Ledger Actions", icon: ReceiptText, count: data.tenants.length },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">Tenants, units &amp; billing</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">Billing centre</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage units and tenants, assign leases, post monthly rent and record payments — balances update instantly.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => refresh()} loading={refreshing}>
            {!refreshing ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
            Refresh
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setUnitModal({ open: true, unit: null })}>
            <Plus className="h-4 w-4" aria-hidden /> New unit
          </Button>
          <Button size="sm" onClick={() => setTenantModal({ open: true, tenant: null })}>
            <UserPlus className="h-4 w-4" aria-hidden /> Add tenant
          </Button>
        </div>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StripStat icon={Building2} label="Units" value={String(data.stats.totalUnits)} sub={`${data.stats.occupiedUnits} occupied · ${data.stats.vacantUnits} vacant`} />
        <StripStat icon={Home} label="Occupancy" value={formatPercent(data.stats.occupancyRate)} sub={`${data.stats.occupiedUnits}/${data.stats.totalUnits} units let`} tone="brand" />
        <StripStat icon={Wallet} label="Monthly rent roll" value={formatCurrency(data.stats.monthlyRoll)} sub="Expected per month" tone="green" />
        <StripStat icon={ShieldAlert} label="Total arrears" value={formatCurrency(data.stats.totalArrears)} sub={`${data.tenants.filter((t) => t.balance > 0.004).length} tenant(s) owing`} tone={data.stats.totalArrears > 0 ? "red" : "green"} />
        <StripStat icon={Users} label="Active tenants" value={String(data.tenants.length)} sub={`${data.tenantUsers.length} unassigned`} />
      </div>

      {/* Tabs + search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-white p-1 shadow-card ring-1 ring-ink/6" role="tablist" aria-label="Billing sections">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-semibold transition",
                  active ? "bg-brand-700 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-ink",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {t.label}
                <span className={cn("rounded-full px-1.5 py-0.5 text-[10.5px] font-bold leading-none", active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500")}>
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>
        {tab !== "ledger" ? (
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tab === "tenants" ? "Search tenants or units…" : "Search units or tenants…"}
              className="h-9 pl-9 text-[13px]"
              aria-label="Search"
            />
          </div>
        ) : null}
      </div>

      {/* ─────────────── Tab: Tenants & Leases ─────────────── */}
      {tab === "tenants" ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Tenants & leases"
            description={`${filteredTenants.length} active lease${filteredTenants.length === 1 ? "" : "s"} — balances are computed live from the ledger.`}
            icon={<Users className="h-4.5 w-4.5" aria-hidden />}
          />
          <CardBody className="px-0 pb-0 pt-2 sm:px-0">
            {filteredTenants.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title={data.tenants.length === 0 ? "No active tenants yet" : "No matches"}
                description={
                  data.tenants.length === 0
                    ? "Add a tenant and assign them to a unit to start billing rent."
                    : "No tenants match your search. Try a different name or unit number."
                }
                action={
                  data.tenants.length === 0 ? (
                    <Button onClick={() => setTenantModal({ open: true, tenant: null })}>
                      <UserPlus className="h-4 w-4" aria-hidden /> Add your first tenant
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[1080px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-ink/8 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
                      <th className="px-5 py-3 font-bold sm:px-6">Tenant</th>
                      <th className="px-3 py-3 font-bold">Unit</th>
                      <th className="px-3 py-3 text-right font-bold">Monthly Rent</th>
                      <th className="px-3 py-3 text-right font-bold">Balance Owed</th>
                      <th className="px-3 py-3 font-bold">Status</th>
                      <th className="px-3 py-3 font-bold">Lease</th>
                      <th className="px-5 py-3 text-right font-bold sm:px-6">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTenants.map((t) => (
                      <tr key={t.tenantId} className="border-b border-ink/6 align-middle transition last:border-b-0 hover:bg-slate-50/60">
                        <td className="px-5 py-3.5 sm:px-6">
                          <p className="font-semibold text-ink">{t.tenantName}</p>
                          <p className="text-xs text-slate-500">{t.tenantEmail}</p>
                          {t.tenantPhone ? <p className="text-xs text-slate-400">{t.tenantPhone}</p> : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5">
                          <p className="font-medium text-ink">Unit {t.unitNumber}</p>
                          <p className="text-xs text-slate-500">{t.propertyName}</p>
                        </td>
                        <td className="tnum whitespace-nowrap px-3 py-3.5 text-right font-semibold text-ink">
                          {formatCurrency(t.monthlyRent)}
                          <p className="text-[11px] font-normal text-slate-400">Billed day {t.billingDay}</p>
                        </td>
                        <td className={cn("tnum whitespace-nowrap px-3 py-3.5 text-right font-display text-base font-bold", t.balance > 0.004 ? "text-rose-700" : "text-emerald-700")}>
                          {formatCurrency(t.balance)}
                          {t.isOverdue && t.daysOverdue > 0 ? (
                            <p className="text-[11px] font-medium text-rose-500">{t.daysOverdue}d overdue · {t.periodsBehind} period{t.periodsBehind === 1 ? "" : "s"}</p>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5">
                          <AccountStatusBadge status={t.accountStatus} size="sm" />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-xs text-slate-500">
                          <p>{formatDate(t.leaseStart)} →</p>
                          <p>{formatDate(t.leaseEnd)}</p>
                        </td>
                        <td className="px-5 py-3.5 sm:px-6">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <ActionButton icon={Banknote} label="Record payment" tone="green" onClick={() => setPaymentModal({ open: true, tenant: t })} />
                            <ActionButton icon={ReceiptText} label="Post rent" tone="brand" loading={postingTenant === t.tenantId} onClick={() => void postRentForTenant(t)} />
                            <MoreMenu
                              items={[
                                { icon: FileText, label: "View statement", onClick: () => setStatementModal({ open: true, tenant: t }) },
                                { icon: Pencil, label: "Edit tenant", onClick: () => setTenantModal({ open: true, tenant: t }) },
                                {
                                  icon: CalendarClock,
                                  label: "Edit lease / rent",
                                  onClick: () =>
                                    setLeaseEditModal({
                                      open: true,
                                      leaseId: t.leaseId,
                                      label: `${t.tenantName} · Unit ${t.unitNumber}`,
                                      tenantId: t.tenantId,
                                      monthlyRent: t.monthlyRent,
                                      billingDay: t.billingDay,
                                      startDate: isoDateOf(t.leaseStart),
                                      endDate: isoDateOf(t.leaseEnd),
                                    }),
                                },
                                { icon: Hammer, label: "Post fee / adjustment", onClick: () => setAdjustModal({ open: true, tenant: t }) },
                                { icon: Trash2, label: "End lease", tone: "danger", onClick: () => void endLease(t) },
                                { icon: Trash2, label: "Delete tenant account", tone: "danger", onClick: () => void deleteTenant(t) },
                              ]}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      ) : null}

      {/* ─────────────── Tab: Units ─────────────── */}
      {tab === "units" ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Units & occupancy"
            description={`${data.units.length} unit${data.units.length === 1 ? "" : "s"} across ${new Set(data.units.map((u) => u.propertyName)).size || 0} propert${new Set(data.units.map((u) => u.propertyName)).size === 1 ? "y" : "ies"}.`}
            icon={<Building2 className="h-4.5 w-4.5" aria-hidden />}
            action={
              <Button variant="secondary" size="sm" onClick={() => setUnitModal({ open: true, unit: null })}>
                <Plus className="h-4 w-4" aria-hidden /> Add unit
              </Button>
            }
          />
          <CardBody className="px-0 pb-0 pt-2 sm:px-0">
            {filteredUnits.length === 0 ? (
              <EmptyState
                icon={<Building2 className="h-5 w-5" />}
                title={data.units.length === 0 ? "No units yet" : "No matches"}
                description={
                  data.units.length === 0
                    ? "Create your first unit to start assigning tenants and billing rent."
                    : "No units match your search."
                }
                action={
                  data.units.length === 0 ? (
                    <Button onClick={() => setUnitModal({ open: true, unit: null })}>
                      <Plus className="h-4 w-4" aria-hidden /> Add your first unit
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-ink/8 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
                      <th className="px-5 py-3 font-bold sm:px-6">Unit</th>
                      <th className="px-3 py-3 font-bold">Status</th>
                      <th className="px-3 py-3 font-bold">Tenant / Lease</th>
                      <th className="px-3 py-3 text-right font-bold">Monthly Rent</th>
                      <th className="px-3 py-3 text-right font-bold">Balance</th>
                      <th className="px-5 py-3 text-right font-bold sm:px-6">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUnits.map((u) => (
                      <tr key={u.id} className="border-b border-ink/6 align-middle transition last:border-b-0 hover:bg-slate-50/60">
                        <td className="px-5 py-3.5 sm:px-6">
                          <p className="font-semibold text-ink">Unit {u.unitNumber}</p>
                          <p className="text-xs text-slate-500">{u.propertyName}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5">
                          <UnitStatusBadge status={u.status} />
                          {u.openTickets > 0 ? (
                            <p className="mt-1 text-[11px] font-medium text-amber-600">{u.openTickets} open ticket{u.openTickets === 1 ? "" : "s"}</p>
                          ) : null}
                        </td>
                        <td className="px-3 py-3.5">
                          {u.tenantName ? (
                            <>
                              <p className="font-medium text-ink">{u.tenantName}</p>
                              <p className="text-xs text-slate-500">
                                {u.leaseStart ? formatDate(u.leaseStart) : "—"} → {u.leaseEnd ? formatDate(u.leaseEnd) : "—"}
                                {u.billingDay ? ` · day ${u.billingDay}` : ""}
                              </p>
                            </>
                          ) : (
                            <span className="text-xs italic text-slate-400">Vacant — ready to let</span>
                          )}
                        </td>
                        <td className="tnum whitespace-nowrap px-3 py-3.5 text-right font-semibold text-ink">{formatCurrency(u.monthlyRent)}</td>
                        <td className="tnum whitespace-nowrap px-3 py-3.5 text-right font-semibold">
                          {u.balance === null ? (
                            <span className="text-slate-300">—</span>
                          ) : (
                            <span className={u.balance > 0.004 ? "text-rose-700" : "text-emerald-700"}>{formatCurrency(u.balance)}</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 sm:px-6">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <ActionButton icon={Pencil} label="Edit" tone="neutral" onClick={() => setUnitModal({ open: true, unit: u })} />
                            {u.status === "VACANT" ? (
                              <ActionButton icon={KeyRound} label="Assign tenant" tone="brand" onClick={() => setLeaseModal({ open: true, tenant: null })} />
                            ) : null}
                            <ActionButton icon={Trash2} label="Delete" tone="danger" onClick={() => void deleteUnit(u)} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      ) : null}

      {/* ─────────────── Tab: Ledger Actions ─────────────── */}
      {tab === "ledger" ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader
              title="Ledger quick actions"
              description="Post monthly rent, record payments and add fees or adjustments per tenant."
              icon={<ReceiptText className="h-4.5 w-4.5" aria-hidden />}
            />
            <CardBody className="pt-4">
              {data.tenants.length === 0 ? (
                <EmptyState
                  icon={<ReceiptText className="h-5 w-5" />}
                  title="No active leases"
                  description="Add a tenant and assign them to a unit to start posting rent charges and payments."
                />
              ) : (
                <ul className="space-y-3">
                  {data.tenants.map((t) => (
                    <li key={t.tenantId} className="rounded-xl bg-slate-50/80 p-4 ring-1 ring-ink/6">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
                            {t.tenantName}
                            <span className="font-normal text-slate-400">· Unit {t.unitNumber}</span>
                            <AccountStatusBadge status={t.accountStatus} size="sm" />
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Rent {formatCurrency(t.monthlyRent)}/month · Balance{" "}
                            <span className={cn("font-bold", t.balance > 0.004 ? "text-rose-700" : "text-emerald-700")}>{formatCurrency(t.balance)}</span>
                            {t.lastPaymentDate ? ` · Last payment ${formatDate(t.lastPaymentDate)}` : " · No payments recorded"}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ActionButton icon={ReceiptText} label="Post rent" tone="brand" loading={postingTenant === t.tenantId} onClick={() => void postRentForTenant(t)} />
                          <ActionButton icon={Banknote} label="Record payment" tone="green" onClick={() => setPaymentModal({ open: true, tenant: t })} />
                          <ActionButton icon={Hammer} label="Fee / adjustment" tone="neutral" onClick={() => setAdjustModal({ open: true, tenant: t })} />
                          <ActionButton icon={FileText} label="Statement" tone="neutral" onClick={() => setStatementModal({ open: true, tenant: t })} />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader
                title="Batch post monthly rent"
                description="Charge every active lease for the current billing month in one click. Already-posted leases are skipped automatically."
                icon={<CalendarClock className="h-4.5 w-4.5" aria-hidden />}
              />
              <CardBody className="pt-4">
                <div className="rounded-xl bg-brand-50/70 px-4 py-3.5 ring-1 ring-brand-100">
                  <p className="text-[13px] font-semibold text-brand-900">Current billing period</p>
                  <p className="tnum mt-0.5 font-display text-2xl font-bold tracking-tight text-brand-900">{currentMonthLabel()}</p>
                  <p className="mt-1 text-xs leading-relaxed text-brand-800/80">
                    Expected roll: <span className="font-semibold">{formatCurrency(data.stats.monthlyRoll)}</span> across {data.tenants.length} active lease{data.tenants.length === 1 ? "" : "s"}.
                  </p>
                </div>
                <Button className="mt-4 w-full" size="lg" onClick={() => void postRentBatch()} loading={postingBatch} disabled={data.tenants.length === 0}>
                  {!postingBatch ? <ReceiptText className="h-4 w-4" aria-hidden /> : null}
                  Post Rent for All Active Leases
                </Button>
                <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-slate-400">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  Posting is idempotent per lease and month — safe to click again, nothing is double-charged.
                </p>
              </CardBody>
            </Card>

            {data.tenantUsers.length > 0 ? (
              <Card>
                <CardHeader
                  title="Tenants without a lease"
                  description="Portal accounts that aren't assigned to a unit yet."
                  icon={<Users className="h-4.5 w-4.5" aria-hidden />}
                />
                <CardBody className="pt-3">
                  <ul className="space-y-2">
                    {data.tenantUsers.map((u) => (
                      <li key={u.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-ink/5">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-ink">{u.fullName}</p>
                          <p className="truncate text-xs text-slate-500">{u.email}</p>
                        </div>
                        <Button size="xs" variant="outline" onClick={() => setLeaseModal({ open: true, tenant: null })}>
                          Assign unit
                        </Button>
                      </li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* ─────────────── Modals ─────────────── */}
      <UnitModal
        open={unitModal.open}
        unit={unitModal.unit}
        defaultProperty={data.defaults.propertyName}
        onClose={() => setUnitModal({ open: false, unit: null })}
        onSaved={async (msg) => {
          toast.success(msg);
          setUnitModal({ open: false, unit: null });
          await refresh(true);
        }}
      />

      <TenantModal
        open={tenantModal.open}
        tenant={tenantModal.tenant}
        vacantUnits={data.units.filter((u) => u.status === "VACANT")}
        defaultBillingDay={data.defaults.billingDay}
        onClose={() => setTenantModal({ open: false, tenant: null })}
        onSaved={async (msg) => {
          toast.success(msg);
          setTenantModal({ open: false, tenant: null });
          await refresh(true);
        }}
      />

      <LeaseModal
        open={leaseModal.open}
        tenant={leaseModal.tenant}
        tenants={data.tenants}
        tenantUsers={data.tenantUsers}
        vacantUnits={data.units.filter((u) => u.status === "VACANT")}
        defaultBillingDay={data.defaults.billingDay}
        onClose={() => setLeaseModal({ open: false, tenant: null })}
        onSaved={async (msg) => {
          toast.success(msg);
          setLeaseModal({ open: false, tenant: null });
          await refresh(true);
        }}
      />

      {leaseEditModal ? (
        <LeaseEditModal
          state={leaseEditModal}
          onClose={() => setLeaseEditModal(null)}
          onSaved={async (msg) => {
            toast.success(msg);
            setLeaseEditModal(null);
            await refresh(true);
          }}
        />
      ) : null}

      <PaymentModal
        open={paymentModal.open}
        tenant={paymentModal.tenant}
        onClose={() => setPaymentModal({ open: false, tenant: null })}
        onSaved={async (msg, desc) => {
          toast.success(msg, { description: desc });
          setPaymentModal({ open: false, tenant: null });
          await refresh(true);
        }}
      />

      <AdjustmentModal
        open={adjustModal.open}
        tenant={adjustModal.tenant}
        onClose={() => setAdjustModal({ open: false, tenant: null })}
        onSaved={async (msg) => {
          toast.success(msg);
          setAdjustModal({ open: false, tenant: null });
          await refresh(true);
        }}
      />

      <StatementModal
        open={statementModal.open}
        tenant={statementModal.tenant}
        onClose={() => setStatementModal({ open: false, tenant: null })}
      />

      <ConfirmDialog
        open={Boolean(confirm?.open)}
        onClose={() => (confirmBusy ? undefined : setConfirm(null))}
        onConfirm={() => void runConfirm()}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        confirmLabel={confirm?.confirmLabel ?? "Confirm"}
        tone={confirm?.tone ?? "danger"}
        loading={confirmBusy}
      />

      <p className="text-center text-xs text-slate-400">
        Balances are derived from ledger entries (charges − payments) and update the moment a transaction is posted.
      </p>
    </div>
  );
}

/* ───────────────────────────── Small UI pieces ───────────────────────────── */

/** Current billing month label in the app timezone (stable between server and client). */
function currentMonthLabel(): string {
  const now = tzParts();
  return formatMonthYear(dateOnly(now.year, now.month, 1));
}

function StripStat({
  icon: Icon,
  label,
  value,
  sub,
  tone = "neutral",
}: {
  icon: typeof Users;
  label: string;
  value: string;
  sub: string;
  tone?: "neutral" | "brand" | "green" | "red";
}) {
  const tones: Record<string, string> = {
    neutral: "bg-slate-100 text-slate-600 ring-slate-200",
    brand: "bg-brand-50 text-brand-700 ring-brand-200",
    green: "bg-emerald-50 text-emerald-600 ring-emerald-200",
    red: "bg-rose-50 text-rose-600 ring-rose-200",
  };
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3.5 shadow-card ring-1 ring-ink/6">
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1", tones[tone])}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">{label}</p>
        <p className="tnum truncate font-display text-lg font-bold leading-tight tracking-tight text-ink">{value}</p>
        <p className="truncate text-[11px] text-slate-500">{sub}</p>
      </div>
    </div>
  );
}

function ActionButton({
  icon: Icon,
  label,
  tone,
  loading,
  onClick,
}: {
  icon: typeof Users;
  label: string;
  tone: "brand" | "green" | "neutral" | "danger";
  loading?: boolean;
  onClick: () => void;
}) {
  const tones: Record<string, string> = {
    brand: "bg-white text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50",
    green: "bg-white text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50",
    neutral: "bg-white text-slate-600 ring-1 ring-ink/10 hover:bg-slate-50",
    danger: "bg-white text-rose-600 ring-1 ring-rose-200 hover:bg-rose-50",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      title={label}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold transition disabled:opacity-60",
        tones[tone],
      )}
    >
      {loading ? (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden />
      ) : (
        <Icon className="h-3.5 w-3.5" aria-hidden />
      )}
      <span className="hidden xl:inline">{label}</span>
      <span className="xl:hidden">{label.split(" ")[0]}</span>
    </button>
  );
}

function MoreMenu({
  items,
}: {
  items: { icon: typeof Users; label: string; onClick: () => void; tone?: "danger" }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className="inline-flex h-8 items-center gap-1 rounded-lg bg-white px-2.5 text-[12.5px] font-semibold text-slate-600 ring-1 ring-ink/10 transition hover:bg-slate-50"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        More <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-1 w-52 animate-scale-in overflow-hidden rounded-xl bg-white py-1.5 shadow-pop ring-1 ring-ink/10"
        >
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] font-medium transition",
                  item.tone === "danger" ? "text-rose-600 hover:bg-rose-50" : "text-slate-700 hover:bg-slate-50",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* ───────────────────────────── Unit modal ───────────────────────────── */

function UnitModal({
  open,
  unit,
  defaultProperty,
  onClose,
  onSaved,
}: {
  open: boolean;
  unit: UnitDTO | null;
  defaultProperty: string;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [propertyName, setPropertyName] = useState(unit?.propertyName ?? defaultProperty);
  const [unitNumber, setUnitNumber] = useState(unit?.unitNumber ?? "");
  const [monthlyRent, setMonthlyRent] = useState(unit ? String(unit.monthlyRent) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);

  // Re-sync when the modal target changes.
  const targetKey = unit?.id ?? (open ? "new" : "closed");
  if (targetKey !== lastId) {
    setLastId(targetKey);
    setPropertyName(unit?.propertyName ?? defaultProperty);
    setUnitNumber(unit?.unitNumber ?? "");
    setMonthlyRent(unit ? String(unit.monthlyRent) : "");
    setErrors({});
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const next: Record<string, string> = {};
    if (propertyName.trim().length < 2) next.propertyName = "Property name is required";
    if (!unitNumber.trim()) next.unitNumber = "Unit number is required";
    const rent = Number(monthlyRent);
    if (!monthlyRent || Number.isNaN(rent) || rent <= 0) next.monthlyRent = "Enter a valid monthly rent";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const body = jsonBody({ propertyName: propertyName.trim(), unitNumber: unitNumber.trim(), monthlyRent: rent });
      if (unit) {
        await apiFetch(`/api/owner/units/${unit.id}`, { method: "PATCH", body });
        await onSaved(`Unit ${unitNumber.trim()} updated`);
      } else {
        await apiFetch("/api/owner/units", { method: "POST", body });
        await onSaved(`Unit ${unitNumber.trim()} added at ${propertyName.trim()}`);
      }
    } catch (err) {
      const apiErr = err as Error & { fields?: Record<string, string> };
      if (apiErr.fields) setErrors(apiErr.fields);
      else setErrors({ _form: apiErr.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={unit ? `Edit Unit ${unit.unitNumber}` : "Add a new unit"}
      description={unit ? "Update the unit's details and rent." : "Units can be assigned to tenants once created."}
      icon={<Building2 className="h-4.5 w-4.5" aria-hidden />}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="unit-form" loading={saving}>
            {unit ? "Save changes" : "Create unit"}
          </Button>
        </>
      }
    >
      <form id="unit-form" onSubmit={submit} className="space-y-4" noValidate>
        {errors._form ? (
          <div className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-[13px] font-medium text-rose-700 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {errors._form}
          </div>
        ) : null}
        <Field label="Property / building name" htmlFor="unit-property" required error={errors.propertyName}>
          <Input id="unit-property" value={propertyName} onChange={(e) => setPropertyName(e.target.value)} placeholder="e.g. 67 Sunbird Avenue" />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Unit number" htmlFor="unit-number" required error={errors.unitNumber}>
            <Input id="unit-number" value={unitNumber} onChange={(e) => setUnitNumber(e.target.value)} placeholder="e.g. 4B" />
          </Field>
          <Field label="Monthly rent" htmlFor="unit-rent" required error={errors.monthlyRent}>
            <Input id="unit-rent" type="number" min="0" step="0.01" inputMode="decimal" value={monthlyRent} onChange={(e) => setMonthlyRent(e.target.value)} placeholder="8500" />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ───────────────────────────── Tenant modal ───────────────────────────── */

function TenantModal({
  open,
  tenant,
  vacantUnits,
  defaultBillingDay,
  onClose,
  onSaved,
}: {
  open: boolean;
  tenant: TenantBalanceDTO | null;
  vacantUnits: UnitDTO[];
  defaultBillingDay: number;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const today = isoDateOf(new Date());
  const oneYear = isoDateOf(new Date(new Date().setFullYear(new Date().getFullYear() + 1)));
  const [fullName, setFullName] = useState(tenant?.tenantName ?? "");
  const [email, setEmail] = useState(tenant?.tenantEmail ?? "");
  const [phone, setPhone] = useState(tenant?.tenantPhone ?? "");
  const [password, setPassword] = useState("");
  const [unitId, setUnitId] = useState("");
  const [leaseStart, setLeaseStart] = useState(today);
  const [endDate, setEndDate] = useState(oneYear);
  const [billingDay, setBillingDay] = useState(String(defaultBillingDay));
  const [monthlyRent, setMonthlyRent] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);

  const targetKey = tenant?.tenantId ?? (open ? "new" : "closed");
  if (targetKey !== lastId) {
    setLastId(targetKey);
    setFullName(tenant?.tenantName ?? "");
    setEmail(tenant?.tenantEmail ?? "");
    setPhone(tenant?.tenantPhone ?? "");
    setPassword("");
    setUnitId("");
    setLeaseStart(today);
    setEndDate(oneYear);
    setBillingDay(String(defaultBillingDay));
    setMonthlyRent("");
    setErrors({});
  }

  function onUnitChange(id: string) {
    setUnitId(id);
    const unit = vacantUnits.find((u) => u.id === id);
    if (unit && !monthlyRent) setMonthlyRent(String(unit.monthlyRent));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const next: Record<string, string> = {};
    if (fullName.trim().length < 2) next.fullName = "Full name is required";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = "Enter a valid email address";
    if (!tenant && password.length < 8) next.password = "Temporary password must be at least 8 characters";
    if (tenant && password.length > 0 && password.length < 8) next.password = "New password must be at least 8 characters";
    if (!tenant && unitId && endDate <= leaseStart) next.endDate = "Lease end must be after the start date";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      if (tenant) {
        await apiFetch(`/api/owner/tenants/${tenant.tenantId}`, {
          method: "PATCH",
          body: jsonBody({ fullName: fullName.trim(), email: email.trim(), phone: phone.trim(), password: password || undefined }),
        });
        await onSaved(`${fullName.trim()} updated`);
      } else {
        const res = await apiFetch<{ leaseCreated: boolean }>("/api/owner/tenants", {
          method: "POST",
          body: jsonBody({
            fullName: fullName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            password,
            unitId: unitId || undefined,
            leaseStart: unitId ? leaseStart : undefined,
            endDate: unitId ? endDate : undefined,
            billingDay: unitId ? Number(billingDay) : undefined,
            monthlyRent: unitId && monthlyRent ? monthlyRent : unitId ? "" : undefined,
          }),
        });
        await onSaved(
          res.leaseCreated
            ? `${fullName.trim()} added and lease assigned`
            : `${fullName.trim()} added — assign a unit to start billing`,
        );
      }
    } catch (err) {
      const apiErr = err as Error & { fields?: Record<string, string> };
      if (apiErr.fields) setErrors(apiErr.fields);
      else setErrors({ _form: apiErr.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={tenant ? `Edit ${tenant.tenantName}` : "Add a tenant"}
      description={
        tenant
          ? "Update contact details or reset the tenant's portal password."
          : "Create a portal login and (optionally) assign the tenant to a vacant unit right away."
      }
      icon={<UserPlus className="h-4.5 w-4.5" aria-hidden />}
      size="lg"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="tenant-form" loading={saving}>
            {tenant ? "Save changes" : "Create tenant"}
          </Button>
        </>
      }
    >
      <form id="tenant-form" onSubmit={submit} className="space-y-5" noValidate>
        {errors._form ? (
          <div className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-[13px] font-medium text-rose-700 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {errors._form}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="tenant-name" required error={errors.fullName} className="sm:col-span-2">
            <Input id="tenant-name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Thandiwe Mokoena" />
          </Field>
          <Field label="Email address" htmlFor="tenant-email" required error={errors.email}>
            <Input id="tenant-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tenant@example.com" />
          </Field>
          <Field label="Phone" htmlFor="tenant-phone" error={errors.phone} hint="optional">
            <Input id="tenant-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+27 82 555 0100" />
          </Field>
          <Field
            label={tenant ? "Reset portal password" : "Temporary password"}
            htmlFor="tenant-password"
            required={!tenant}
            error={errors.password}
            hint={tenant ? "leave blank to keep current" : "min 8 characters"}
            className="sm:col-span-2"
          >
            <Input
              id="tenant-password"
              type="text"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tenant ? "••••••••" : "e.g. Welcome2026!"}
            />
          </Field>
        </div>

        {!tenant ? (
          <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-ink/6">
            <p className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
              <KeyRound className="h-4 w-4 text-brand-700" aria-hidden /> Assign a unit &amp; lease
              <span className="font-normal text-slate-400">(optional)</span>
            </p>
            <div className="mt-3 space-y-4">
              <Field label="Vacant unit" htmlFor="tenant-unit" hint={vacantUnits.length === 0 ? "no vacant units" : undefined}>
                <Select id="tenant-unit" value={unitId} onChange={(e) => onUnitChange(e.target.value)} disabled={vacantUnits.length === 0}>
                  <option value="">{vacantUnits.length === 0 ? "No vacant units — create one first" : "Don't assign yet"}</option>
                  {vacantUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.propertyName} · Unit {u.unitNumber} ({formatCurrency(u.monthlyRent)})
                    </option>
                  ))}
                </Select>
              </Field>
              {unitId ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Field label="Lease start" htmlFor="tenant-start" error={errors.leaseStart}>
                    <Input id="tenant-start" type="date" value={leaseStart} onChange={(e) => setLeaseStart(e.target.value)} />
                  </Field>
                  <Field label="Lease end" htmlFor="tenant-end" error={errors.endDate}>
                    <Input id="tenant-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                  </Field>
                  <Field label="Billing day" htmlFor="tenant-billing" error={errors.billingDay} hint="1–28">
                    <Input id="tenant-billing" type="number" min={1} max={28} value={billingDay} onChange={(e) => setBillingDay(e.target.value)} />
                  </Field>
                  <Field label="Rent / month" htmlFor="tenant-rent" error={errors.monthlyRent}>
                    <Input id="tenant-rent" type="number" min="0" step="0.01" value={monthlyRent} onChange={(e) => setMonthlyRent(e.target.value)} placeholder="8500" />
                  </Field>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </form>
    </Modal>
  );
}

/* ───────────────────────────── Lease assign modal ───────────────────────────── */

function LeaseModal({
  open,
  tenant,
  tenants,
  tenantUsers,
  vacantUnits,
  defaultBillingDay,
  onClose,
  onSaved,
}: {
  open: boolean;
  tenant: TenantBalanceDTO | null;
  tenants: TenantBalanceDTO[];
  tenantUsers: { id: string; fullName: string; email: string; phone: string }[];
  vacantUnits: UnitDTO[];
  defaultBillingDay: number;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const today = isoDateOf(new Date());
  const oneYear = isoDateOf(new Date(new Date().setFullYear(new Date().getFullYear() + 1)));
  const [tenantId, setTenantId] = useState(tenant?.tenantId ?? "");
  const [unitId, setUnitId] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(oneYear);
  const [monthlyRent, setMonthlyRent] = useState("");
  const [billingDay, setBillingDay] = useState(String(defaultBillingDay));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);

  const targetKey = `${tenant?.tenantId ?? "none"}-${open ? "open" : "closed"}`;
  if (targetKey !== lastId) {
    setLastId(targetKey);
    setTenantId(tenant?.tenantId ?? "");
    setUnitId("");
    setStartDate(today);
    setEndDate(oneYear);
    setMonthlyRent("");
    setBillingDay(String(defaultBillingDay));
    setErrors({});
  }

  function onUnitChange(id: string) {
    setUnitId(id);
    const unit = vacantUnits.find((u) => u.id === id);
    if (unit && !monthlyRent) setMonthlyRent(String(unit.monthlyRent));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const next: Record<string, string> = {};
    if (!tenantId) next.tenantId = "Select a tenant";
    if (!unitId) next.unitId = "Select a vacant unit";
    const rent = Number(monthlyRent);
    if (!monthlyRent || Number.isNaN(rent) || rent <= 0) next.monthlyRent = "Enter a valid monthly rent";
    if (endDate <= startDate) next.endDate = "Lease end must be after the start date";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const res = await apiFetch<{ lease: { id: string } }>("/api/owner/leases", {
        method: "POST",
        body: jsonBody({
          tenantId,
          unitId,
          startDate,
          endDate,
          monthlyRent: rent,
          billingDay: Number(billingDay),
        }),
      });
      void res;
      const who =
        tenantUsers.find((u) => u.id === tenantId)?.fullName ??
        tenants.find((t) => t.tenantId === tenantId)?.tenantName;
      await onSaved(`Lease assigned${who ? ` to ${who}` : ""}`);
    } catch (err) {
      const apiErr = err as Error & { fields?: Record<string, string> };
      if (apiErr.fields) setErrors(apiErr.fields);
      else setErrors({ _form: apiErr.message });
    } finally {
      setSaving(false);
    }
  }

  const allTenants = [...tenants.map((t) => ({ id: t.tenantId, label: `${t.tenantName} (currently in Unit ${t.unitNumber})`, disabled: true })), ...tenantUsers.map((u) => ({ id: u.id, label: `${u.fullName} — ${u.email}`, disabled: false }))];

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title="Assign a tenant to a unit"
      description="Creates an active lease and marks the unit as occupied."
      icon={<KeyRound className="h-4.5 w-4.5" aria-hidden />}
      size="lg"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="lease-form" loading={saving}>
            Create lease
          </Button>
        </>
      }
    >
      <form id="lease-form" onSubmit={submit} className="space-y-4" noValidate>
        {errors._form ? (
          <div className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-[13px] font-medium text-rose-700 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {errors._form}
          </div>
        ) : null}
        <Field label="Tenant" htmlFor="lease-tenant" required error={errors.tenantId} hint="tenants without an active lease">
          <Select id="lease-tenant" value={tenantId} onChange={(e) => setTenantId(e.target.value)} disabled={Boolean(tenant)}>
            <option value="">Select a tenant…</option>
            {allTenants.map((t) => (
              <option key={t.id} value={t.id} disabled={t.disabled}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Vacant unit" htmlFor="lease-unit" required error={errors.unitId}>
          <Select id="lease-unit" value={unitId} onChange={(e) => onUnitChange(e.target.value)} disabled={vacantUnits.length === 0}>
            <option value="">{vacantUnits.length === 0 ? "No vacant units available" : "Select a unit…"}</option>
            {vacantUnits.map((u) => (
              <option key={u.id} value={u.id}>
                {u.propertyName} · Unit {u.unitNumber} ({formatCurrency(u.monthlyRent)})
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label="Lease start" htmlFor="lease-start" required error={errors.startDate}>
            <Input id="lease-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="Lease end" htmlFor="lease-end" required error={errors.endDate}>
            <Input id="lease-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
          <Field label="Billing day" htmlFor="lease-billing" required error={errors.billingDay} hint="1–28">
            <Input id="lease-billing" type="number" min={1} max={28} value={billingDay} onChange={(e) => setBillingDay(e.target.value)} />
          </Field>
          <Field label="Rent / month" htmlFor="lease-rent" required error={errors.monthlyRent}>
            <Input id="lease-rent" type="number" min="0" step="0.01" value={monthlyRent} onChange={(e) => setMonthlyRent(e.target.value)} placeholder="8500" />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ───────────────────────────── Lease edit modal ───────────────────────────── */

function LeaseEditModal({
  state,
  onClose,
  onSaved,
}: {
  state: { leaseId: string | null; label: string; monthlyRent: number; billingDay: number; startDate: string; endDate: string };
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [monthlyRent, setMonthlyRent] = useState(String(state.monthlyRent));
  const [billingDay, setBillingDay] = useState(String(state.billingDay));
  const [startDate, setStartDate] = useState(state.startDate);
  const [endDate, setEndDate] = useState(state.endDate);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !state.leaseId) return;
    const next: Record<string, string> = {};
    const rent = Number(monthlyRent);
    if (!monthlyRent || Number.isNaN(rent) || rent <= 0) next.monthlyRent = "Enter a valid monthly rent";
    const day = Number(billingDay);
    if (!Number.isInteger(day) || day < 1 || day > 28) next.billingDay = "Billing day must be between 1 and 28";
    if (endDate <= startDate) next.endDate = "Lease end must be after the start date";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await apiFetch(`/api/owner/leases/${state.leaseId}`, {
        method: "PATCH",
        body: jsonBody({ monthlyRent: rent, billingDay: day, startDate, endDate }),
      });
      await onSaved(`Lease updated for ${state.label}`);
    } catch (err) {
      const apiErr = err as Error & { fields?: Record<string, string> };
      if (apiErr.fields) setErrors(apiErr.fields);
      else setErrors({ _form: apiErr.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      title="Edit lease & monthly rent"
      description={state.label}
      icon={<CalendarClock className="h-4.5 w-4.5" aria-hidden />}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="lease-edit-form" loading={saving}>
            Save changes
          </Button>
        </>
      }
    >
      <form id="lease-edit-form" onSubmit={submit} className="space-y-4" noValidate>
        {errors._form ? (
          <div className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-[13px] font-medium text-rose-700 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {errors._form}
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Monthly rent" htmlFor="le-rent" required error={errors.monthlyRent}>
            <Input id="le-rent" type="number" min="0" step="0.01" value={monthlyRent} onChange={(e) => setMonthlyRent(e.target.value)} />
          </Field>
          <Field label="Billing day" htmlFor="le-billing" required error={errors.billingDay} hint="1–28">
            <Input id="le-billing" type="number" min={1} max={28} value={billingDay} onChange={(e) => setBillingDay(e.target.value)} />
          </Field>
          <Field label="Lease start" htmlFor="le-start" required error={errors.startDate}>
            <Input id="le-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="Lease end" htmlFor="le-end" required error={errors.endDate}>
            <Input id="le-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        </div>
        <p className="flex items-start gap-1.5 text-xs leading-relaxed text-slate-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
          Changing the monthly rent updates the unit&apos;s listed rent and applies to future rent charges. Existing ledger entries are not altered.
        </p>
      </form>
    </Modal>
  );
}

/* ───────────────────────────── Payment modal ───────────────────────────── */

function PaymentModal({
  open,
  tenant,
  onClose,
  onSaved,
}: {
  open: boolean;
  tenant: TenantBalanceDTO | null;
  onClose: () => void;
  onSaved: (message: string, description?: string) => Promise<void>;
}) {
  const today = isoDateOf(new Date());
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [lastKey, setLastKey] = useState<string | null>(null);

  const key = `${tenant?.tenantId ?? "none"}-${open ? "open" : "closed"}`;
  if (key !== lastKey) {
    setLastKey(key);
    setAmount(tenant && tenant.balance > 0.004 ? String(tenant.balance) : tenant ? String(tenant.monthlyRent) : "");
    setDate(today);
    setMethod(PAYMENT_METHODS[0]);
    setReference("");
    setNote("");
    setErrors({});
  }

  if (!tenant) return null;

  const numericAmount = Number(amount);
  const projected = !Number.isNaN(numericAmount) && amount !== "" ? Math.round((tenant.balance - numericAmount) * 100) / 100 : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !tenant) return;
    const next: Record<string, string> = {};
    if (!amount || Number.isNaN(numericAmount) || numericAmount <= 0) next.amount = "Enter a payment amount greater than zero";
    if (!date) next.date = "Payment date is required";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const res = await apiFetch<{ newBalance: number; tenantName: string; unitNumber: string }>("/api/owner/ledger/payment", {
        method: "POST",
        body: jsonBody({
          leaseId: tenant.leaseId,
          amount: numericAmount,
          date,
          method,
          reference: reference.trim(),
          note: note.trim(),
        }),
      });
      await onSaved(
        `Payment of ${formatCurrency(numericAmount)} recorded`,
        `${res.tenantName} · new balance ${formatCurrency(res.newBalance)}`,
      );
    } catch (err) {
      const apiErr = err as Error & { fields?: Record<string, string> };
      if (apiErr.fields) setErrors(apiErr.fields);
      else setErrors({ _form: apiErr.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title="Record a payment"
      description={`${tenant.tenantName} · Unit ${tenant.unitNumber}`}
      icon={<Banknote className="h-4.5 w-4.5" aria-hidden />}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="payment-form" loading={saving}>
            Record payment
          </Button>
        </>
      }
    >
      <form id="payment-form" onSubmit={submit} className="space-y-4" noValidate>
        {errors._form ? (
          <div className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-[13px] font-medium text-rose-700 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {errors._form}
          </div>
        ) : null}

        <div className="rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-ink/6">
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-slate-500">Current balance owed</span>
            <span className={cn("tnum font-bold", tenant.balance > 0.004 ? "text-rose-700" : "text-emerald-700")}>{formatCurrency(tenant.balance)}</span>
          </div>
          {projected !== null ? (
            <div className="mt-1.5 flex items-center justify-between border-t border-ink/6 pt-1.5 text-[13px]">
              <span className="text-slate-500">Balance after this payment</span>
              <span className={cn("tnum font-bold", projected > 0.004 ? "text-amber-700" : "text-emerald-700")}>{formatCurrency(projected)}</span>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Amount received" htmlFor="pay-amount" required error={errors.amount}>
            <Input id="pay-amount" type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="8500.00" data-autofocus />
          </Field>
          <Field label="Payment date" htmlFor="pay-date" required error={errors.date}>
            <Input id="pay-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Payment method" htmlFor="pay-method" required>
            <Select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Reference" htmlFor="pay-ref" error={errors.reference} hint="optional">
            <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. EFT ref 8842" />
          </Field>
        </div>
        <Field label="Note" htmlFor="pay-note" error={errors.note} hint="optional — appears on the statement">
          <Input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Part payment for November" />
        </Field>
      </form>
    </Modal>
  );
}

/* ───────────────────────────── Adjustment modal ───────────────────────────── */

function AdjustmentModal({
  open,
  tenant,
  onClose,
  onSaved,
}: {
  open: boolean;
  tenant: TenantBalanceDTO | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const today = isoDateOf(new Date());
  const [type, setType] = useState<"LATE_FEE" | "ADJUSTMENT" | "RENT_CHARGE">("LATE_FEE");
  const [direction, setDirection] = useState<"CHARGE" | "CREDIT">("CHARGE");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [lastKey, setLastKey] = useState<string | null>(null);

  const key = `${tenant?.tenantId ?? "none"}-${open ? "open" : "closed"}`;
  if (key !== lastKey) {
    setLastKey(key);
    setType("LATE_FEE");
    setDirection("CHARGE");
    setAmount("");
    setDate(today);
    setDescription("");
    setReference("");
    setErrors({});
  }

  if (!tenant) return null;

  const isCredit = type === "ADJUSTMENT" && direction === "CREDIT";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !tenant) return;
    const next: Record<string, string> = {};
    const amt = Number(amount);
    if (!amount || Number.isNaN(amt) || amt <= 0) next.amount = "Enter an amount greater than zero";
    if (description.trim().length < 3) next.description = "Add a short description";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await apiFetch<{ newBalance: number }>("/api/owner/ledger/adjustment", {
        method: "POST",
        body: jsonBody({
          leaseId: tenant.leaseId,
          type,
          direction,
          amount: amt,
          date,
          description: description.trim(),
          reference: reference.trim(),
        }),
      });
      await onSaved(
        `${isCredit ? "Credit" : labelOf(type)} of ${formatCurrency(amt)} posted for ${tenant.tenantName}`,
      );
    } catch (err) {
      const apiErr = err as Error & { fields?: Record<string, string> };
      if (apiErr.fields) setErrors(apiErr.fields);
      else setErrors({ _form: apiErr.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title="Post a fee or adjustment"
      description={`${tenant.tenantName} · Unit ${tenant.unitNumber}`}
      icon={<Hammer className="h-4.5 w-4.5" aria-hidden />}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="adjust-form" loading={saving}>
            Post {isCredit ? "credit" : labelOf(type)}
          </Button>
        </>
      }
    >
      <form id="adjust-form" onSubmit={submit} className="space-y-4" noValidate>
        {errors._form ? (
          <div className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-[13px] font-medium text-rose-700 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {errors._form}
          </div>
        ) : null}

        <div>
          <p className="mb-2 text-[13px] font-semibold text-slate-700">Transaction type</p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Transaction type">
            {(["LATE_FEE", "ADJUSTMENT", "RENT_CHARGE"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={type === t}
                onClick={() => setType(t)}
                className={cn(
                  "h-10 rounded-lg text-[13px] font-semibold transition",
                  type === t ? "bg-brand-700 text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-ink/10 hover:bg-slate-50",
                )}
              >
                {t === "LATE_FEE" ? "Late fee" : t === "ADJUSTMENT" ? "Adjustment" : "Rent charge"}
              </button>
            ))}
          </div>
        </div>

        {type === "ADJUSTMENT" ? (
          <div>
            <p className="mb-2 text-[13px] font-semibold text-slate-700">Direction</p>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Adjustment direction">
              {(["CHARGE", "CREDIT"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={direction === d}
                  onClick={() => setDirection(d)}
                  className={cn(
                    "h-10 rounded-lg text-[13px] font-semibold transition",
                    direction === d
                      ? d === "CREDIT"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "bg-rose-600 text-white shadow-sm"
                      : "bg-white text-slate-600 ring-1 ring-ink/10 hover:bg-slate-50",
                  )}
                >
                  {d === "CHARGE" ? "Debit (increases balance)" : "Credit (reduces balance)"}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-4">
          <Field label="Amount" htmlFor="adj-amount" required error={errors.amount}>
            <Input id="adj-amount" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="250.00" data-autofocus />
          </Field>
          <Field label="Date" htmlFor="adj-date" required error={errors.date}>
            <Input id="adj-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Description" htmlFor="adj-desc" required error={errors.description} hint="appears on the tenant's statement">
          <Input
            id="adj-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={type === "LATE_FEE" ? "e.g. Late payment fee — November" : type === "ADJUSTMENT" ? "e.g. Goodwill credit for water outage" : "e.g. Additional parking bay"}
          />
        </Field>
        <Field label="Reference" htmlFor="adj-ref" error={errors.reference} hint="optional">
          <Input id="adj-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. 2026-11" />
        </Field>
      </form>
    </Modal>
  );
}

/* ───────────────────────────── Statement modal ───────────────────────────── */

function StatementModal({
  open,
  tenant,
  onClose,
}: {
  open: boolean;
  tenant: TenantBalanceDTO | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<StatementRow[]>([]);
  const [opening, setOpening] = useState(0);
  const [closing, setClosing] = useState(0);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const tenantId = tenant?.tenantId ?? null;

  useEffect(() => {
    if (!open || !tenantId || loadedFor === tenantId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setRows([]);
    apiFetch<StatementPayload>(`/api/owner/tenants/${tenantId}/statement`)
      .then((res) => {
        if (cancelled) return;
        setRows(res.rows);
        setOpening(res.openingBalance);
        setClosing(res.closingBalance);
        setLoadedFor(tenantId);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load statement");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tenantId, loadedFor]);

  const isLoaded = tenantId !== null && loadedFor === tenantId;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tenant ? `${tenant.tenantName} — statement` : "Statement"}
      description={tenant ? `Unit ${tenant.unitNumber} · ${tenant.propertyName} · all transactions` : undefined}
      icon={<FileText className="h-4.5 w-4.5" aria-hidden />}
      size="xl"
      footer={
        <Button type="button" variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading || (!isLoaded && !error) ? (
        <div className="flex items-center gap-2 py-10 text-sm text-slate-500">
          <RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> Loading statement…
        </div>
      ) : error ? (
        <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 ring-1 ring-rose-200">{error}</div>
      ) : (
        <div>
          <div className="mb-4 grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-ink/6">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Opening</p>
              <p className="tnum mt-1 font-display text-lg font-bold text-ink">{formatCurrency(opening)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-ink/6">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Current balance</p>
              <p className={cn("tnum mt-1 font-display text-lg font-bold", closing > 0.004 ? "text-rose-700" : "text-emerald-700")}>{formatCurrency(closing)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-ink/6">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Entries</p>
              <p className="tnum mt-1 font-display text-lg font-bold text-ink">{rows.length}</p>
            </div>
          </div>
          <div className="scroll-thin max-h-[50dvh] overflow-auto rounded-xl ring-1 ring-ink/8">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead className="sticky top-0 bg-slate-50">
                <tr className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Description</th>
                  <th className="px-3 py-2.5 text-right">Charges</th>
                  <th className="px-3 py-2.5 text-right">Payments</th>
                  <th className="px-3 py-2.5 text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                      No transactions recorded on this lease yet.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="border-t border-ink/6">
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{formatDate(r.date)}</td>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-ink">{r.description}</p>
                        <p className="font-mono text-[11px] text-slate-400">{r.reference}</p>
                      </td>
                      <td className="tnum whitespace-nowrap px-3 py-2.5 text-right font-semibold text-ink">{r.charges !== null ? formatCurrency(r.charges) : "—"}</td>
                      <td className="tnum whitespace-nowrap px-3 py-2.5 text-right font-semibold text-emerald-700">{r.payments !== null ? `−${formatCurrency(r.payments)}` : "—"}</td>
                      <td className={cn("tnum whitespace-nowrap px-3 py-2.5 text-right font-bold", r.runningBalance > 0.004 ? "text-ink" : "text-emerald-700")}>{formatCurrency(r.runningBalance)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}
