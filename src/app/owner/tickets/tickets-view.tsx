"use client";

import { useCallback, useMemo, useState } from "react";
import {
  CheckCircle2,
  CircleDot,
  Filter,
  Hourglass,
  Inbox,
  Loader2,
  MessageSquareWarning,
  Paperclip,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Wrench,
  X,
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
  Textarea,
} from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { PriorityBadge, TicketStatusBadge, TicketTypeBadge } from "@/components/ui/status";
import { useToast } from "@/components/ui/toast";
import { apiFetch, jsonBody } from "@/lib/client-api";
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TICKET_TYPES,
  labelOf,
} from "@/lib/constants";
import { formatDateTime, formatRelative } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { TicketDTO, TicketStats } from "@/lib/types";

type Filters = { type: string; status: string; priority: string; unitId: string };

const EMPTY_FILTERS: Filters = { type: "", status: "", priority: "", unitId: "" };

const STATUS_META: Record<string, { icon: typeof CircleDot; tone: string; next?: string; nextLabel?: string }> = {
  OPEN: { icon: CircleDot, tone: "blue", next: "IN_PROGRESS", nextLabel: "Start work" },
  IN_PROGRESS: { icon: Hourglass, tone: "amber", next: "RESOLVED", nextLabel: "Mark resolved" },
  RESOLVED: { icon: CheckCircle2, tone: "green", next: "IN_PROGRESS", nextLabel: "Reopen" },
};

export function TicketsManagerView({
  initialTickets,
  units,
  initialStats,
}: {
  initialTickets: TicketDTO[];
  units: { id: string; label: string }[];
  initialStats: TicketStats;
}) {
  const toast = useToast();
  const [tickets, setTickets] = useState(initialTickets);
  const [stats, setStats] = useState(initialStats);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(initialTickets[0]?.id ?? null);
  const [quickBusyId, setQuickBusyId] = useState<string | null>(null);

  const hasFilters = Boolean(filters.type || filters.status || filters.priority || filters.unitId || query.trim());

  const load = useCallback(
    async (nextFilters: Filters, silent = false) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (nextFilters.type) params.set("type", nextFilters.type);
        if (nextFilters.status) params.set("status", nextFilters.status);
        if (nextFilters.priority) params.set("priority", nextFilters.priority);
        if (nextFilters.unitId) params.set("unitId", nextFilters.unitId);
        const res = await apiFetch<{ tickets: TicketDTO[]; stats: TicketStats }>(
          `/api/owner/tickets${params.toString() ? `?${params.toString()}` : ""}`,
        );
        setTickets(res.tickets);
        setStats(res.stats);
        setActiveId((prev) => (prev && res.tickets.some((t) => t.id === prev) ? prev : res.tickets[0]?.id ?? null));
        if (!silent) toast.success("Tickets updated");
      } catch (err) {
        toast.error("Couldn't load tickets", { description: err instanceof Error ? err.message : "Please try again." });
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  function setFilter<K extends keyof Filters>(key: K, value: string) {
    const next = { ...filters, [key]: value };
    setFilters(next);
    void load(next, true);
  }

  function clearFilters() {
    setFilters(EMPTY_FILTERS);
    setQuery("");
    void load(EMPTY_FILTERS, true);
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter((t) =>
      [t.title, t.description, t.tenantName, t.unitNumber, t.propertyName].some((v) => v.toLowerCase().includes(q)),
    );
  }, [tickets, query]);

  const active = useMemo(() => tickets.find((t) => t.id === activeId) ?? null, [tickets, activeId]);

  function applyUpdated(ticket: TicketDTO) {
    setTickets((prev) => prev.map((t) => (t.id === ticket.id ? ticket : t)));
    setStats((prev) => {
      // Recompute stats from the unfiltered picture using the previous status.
      return prev;
    });
  }

  async function quickStatusChange(ticket: TicketDTO, nextStatus: string) {
    if (quickBusyId) return;
    setQuickBusyId(ticket.id);
    try {
      const res = await apiFetch<{ ticket: TicketDTO }>(`/api/owner/tickets/${ticket.id}`, {
        method: "PATCH",
        body: jsonBody({ status: nextStatus, ownerResponse: "" }),
      });
      applyUpdated(res.ticket);
      toast.success(`Ticket marked ${labelOf(nextStatus)}`, { description: res.ticket.title });
      await load(filters, true);
    } catch (err) {
      toast.error("Couldn't update ticket", { description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setQuickBusyId(null);
    }
  }

  const activeIndex = visible.findIndex((t) => t.id === activeId);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">Maintenance &amp; complaints manager</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">Tickets board</h1>
          <p className="mt-1 text-sm text-slate-500">
            Triage every repair request and complaint, move tickets through Open → In Progress → Resolved, and reply to tenants.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void load(filters)} loading={loading}>
          {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          Refresh
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatBlock label="All tickets" value={stats.total} icon={Inbox} tone="neutral" active={!filters.status} onClick={() => setFilter("status", "")} />
        <StatBlock label="Open" value={stats.open} icon={CircleDot} tone="blue" active={filters.status === "OPEN"} onClick={() => setFilter("status", filters.status === "OPEN" ? "" : "OPEN")} />
        <StatBlock label="In progress" value={stats.inProgress} icon={Hourglass} tone="amber" active={filters.status === "IN_PROGRESS"} onClick={() => setFilter("status", filters.status === "IN_PROGRESS" ? "" : "IN_PROGRESS")} />
        <StatBlock label="Resolved" value={stats.resolved} icon={CheckCircle2} tone="green" active={filters.status === "RESOLVED"} onClick={() => setFilter("status", filters.status === "RESOLVED" ? "" : "RESOLVED")} />
      </div>

      {/* Filters */}
      <Card>
        <CardBody className="pt-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="relative min-w-52 flex-1">
              <label htmlFor="ticket-search" className="mb-1.5 block text-[12.5px] font-semibold text-slate-600">
                Search
              </label>
              <Search className="pointer-events-none absolute left-3 top-[2.15rem] h-4 w-4 text-slate-400" aria-hidden />
              <Input
                id="ticket-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Title, tenant, unit…"
                className="h-10 pl-9"
              />
            </div>
            <Field label="Type" htmlFor="filter-type" className="w-40">
              <Select id="filter-type" value={filters.type} onChange={(e) => setFilter("type", e.target.value)}>
                <option value="">All types</option>
                {TICKET_TYPES.map((t) => (
                  <option key={t} value={t}>{labelOf(t)}</option>
                ))}
              </Select>
            </Field>
            <Field label="Status" htmlFor="filter-status" className="w-40">
              <Select id="filter-status" value={filters.status} onChange={(e) => setFilter("status", e.target.value)}>
                <option value="">All statuses</option>
                {TICKET_STATUSES.map((s) => (
                  <option key={s} value={s}>{labelOf(s)}</option>
                ))}
              </Select>
            </Field>
            <Field label="Priority" htmlFor="filter-priority" className="w-40">
              <Select id="filter-priority" value={filters.priority} onChange={(e) => setFilter("priority", e.target.value)}>
                <option value="">All priorities</option>
                {TICKET_PRIORITIES.map((p) => (
                  <option key={p} value={p}>{labelOf(p)}</option>
                ))}
              </Select>
            </Field>
            <Field label="Unit" htmlFor="filter-unit" className="w-52">
              <Select id="filter-unit" value={filters.unitId} onChange={(e) => setFilter("unitId", e.target.value)}>
                <option value="">All units</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>{u.label}</option>
                ))}
              </Select>
            </Field>
            {hasFilters ? (
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="h-10">
                <X className="h-4 w-4" aria-hidden /> Clear
              </Button>
            ) : null}
          </div>
        </CardBody>
      </Card>

      {/* Board + detail */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        {/* List */}
        <Card className="overflow-hidden xl:col-span-2">
          <CardHeader
            title="All tickets"
            description={`${visible.length} of ${tickets.length} shown${hasFilters ? " (filters active)" : ""}.`}
            icon={<SlidersHorizontal className="h-4.5 w-4.5" aria-hidden />}
          />
          <CardBody className="px-0 pb-0 pt-2 sm:px-0">
            {loading && visible.length === 0 ? (
              <div className="flex items-center gap-2 px-5 py-10 text-sm text-slate-500 sm:px-6">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading tickets…
              </div>
            ) : visible.length === 0 ? (
              <EmptyState
                icon={<Filter className="h-5 w-5" />}
                title={tickets.length === 0 ? "No tickets yet" : "No tickets match these filters"}
                description={
                  tickets.length === 0
                    ? "When tenants log repair requests or complaints, they'll land here for triage."
                    : "Try clearing a filter or searching for something else."
                }
                action={
                  hasFilters ? (
                    <Button variant="secondary" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="scroll-thin max-h-[70dvh] divide-y divide-ink/6 overflow-y-auto">
                {visible.map((t) => {
                  const isActive = t.id === activeId;
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => setActiveId(t.id)}
                        className={cn(
                          "w-full px-4 py-3.5 text-left transition sm:px-6",
                          isActive ? "bg-brand-50/70 shadow-[inset_3px_0_0_0_var(--color-brand-600)]" : "hover:bg-slate-50",
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <TicketTypeBadge type={t.type} className="!px-2 !py-0.5 !text-[10px]" />
                          <PriorityBadge priority={t.priority} className="!px-2 !py-0.5 !text-[10px]" />
                          <span className="ml-auto text-[11px] text-slate-400">{formatRelative(t.createdAt)}</span>
                        </div>
                        <p className={cn("mt-1.5 text-[13.5px] font-bold leading-snug", isActive ? "text-brand-900" : "text-ink")}>
                          {t.title}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
                          <span>{t.tenantName}</span>
                          <span className="text-slate-300">·</span>
                          <span>Unit {t.unitNumber}</span>
                          <span className="text-slate-300">·</span>
                          <span>{labelOf(t.category)}</span>
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <TicketStatusBadge status={t.status} className="!px-2 !py-0.5 !text-[10.5px]" />
                          {t.ownerResponse ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700">
                              <MessageSquareWarning className="h-3 w-3" aria-hidden /> Responded
                            </span>
                          ) : null}
                          {t.attachmentUrl ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                              <Paperclip className="h-3 w-3" aria-hidden /> Photo
                            </span>
                          ) : null}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        {/* Detail pane */}
        <div className="xl:col-span-3">
          {active ? (
            <TicketDetail
              key={`${active.id}-${active.status}-${active.updatedAt}`}
              ticket={active}
              position={activeIndex >= 0 ? `${activeIndex + 1} of ${visible.length}` : undefined}
              busy={quickBusyId === active.id}
              onQuickStatus={(next) => void quickStatusChange(active, next)}
              onUpdated={async (ticket) => {
                applyUpdated(ticket);
                await load(filters, true);
              }}
            />
          ) : (
            <Card>
              <EmptyState
                icon={<Wrench className="h-5 w-5" />}
                title="Select a ticket"
                description="Choose a ticket from the list to see its full details, update its status and write a response the tenant will see."
                className="py-16"
              />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── Stat block ───────────────────────────── */

const STAT_TONES: Record<string, { icon: string; bar: string }> = {
  neutral: { icon: "bg-slate-100 text-slate-600", bar: "bg-slate-400" },
  blue: { icon: "bg-sky-50 text-sky-600", bar: "bg-sky-500" },
  amber: { icon: "bg-amber-50 text-amber-600", bar: "bg-amber-500" },
  green: { icon: "bg-emerald-50 text-emerald-600", bar: "bg-emerald-500" },
};

function StatBlock({
  label,
  value,
  icon: Icon,
  tone,
  active,
  onClick,
}: {
  label: string;
  value: number;
  icon: typeof Inbox;
  tone: keyof typeof STAT_TONES;
  active: boolean;
  onClick: () => void;
}) {
  const t = STAT_TONES[tone]!;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "relative flex items-center gap-3 overflow-hidden rounded-2xl bg-white px-4 py-3.5 text-left shadow-card ring-1 transition hover:-translate-y-0.5 hover:shadow-pop",
        active ? "ring-2 ring-brand-600" : "ring-ink/6",
      )}
    >
      <span className={cn("absolute inset-y-0 left-0 w-1", t.bar)} aria-hidden />
      <span className={cn("ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", t.icon)}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span>
        <span className="tnum block font-display text-2xl font-bold leading-none tracking-tight text-ink">{value}</span>
        <span className="mt-1 block text-xs font-medium text-slate-500">{label}</span>
      </span>
    </button>
  );
}

/* ───────────────────────────── Ticket detail ───────────────────────────── */

function TicketDetail({
  ticket,
  position,
  busy,
  onQuickStatus,
  onUpdated,
}: {
  ticket: TicketDTO;
  position?: string;
  busy: boolean;
  onQuickStatus: (nextStatus: string) => void;
  onUpdated: (ticket: TicketDTO) => Promise<void>;
}) {
  const toast = useToast();
  const [status, setStatus] = useState(ticket.status);
  const [response, setResponse] = useState(ticket.ownerResponse ?? "");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [zoom, setZoom] = useState(false);

  const dirty = status !== ticket.status || response.trim() !== (ticket.ownerResponse ?? "").trim();
  const nextMeta = STATUS_META[ticket.status];

  async function save() {
    if (saving) return;
    if (status === ticket.status && response.trim() === (ticket.ownerResponse ?? "").trim()) {
      toast.info("Nothing to save", { description: "Change the status or add a response note first." });
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const res = await apiFetch<{ ticket: TicketDTO }>(`/api/owner/tickets/${ticket.id}`, {
        method: "PATCH",
        body: jsonBody({ status, ownerResponse: response.trim() }),
      });
      toast.success("Ticket updated", {
        description: `Marked ${labelOf(res.ticket.status)}${response.trim() ? " · response visible to tenant" : ""}.`,
      });
      await onUpdated(res.ticket);
    } catch (err) {
      const apiErr = err as Error & { fields?: Record<string, string> };
      if (apiErr.fields) setErrors(apiErr.fields);
      toast.error("Couldn't save changes", { description: apiErr.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="overflow-hidden">
      {/* Head */}
      <div className="border-b border-ink/8 bg-gradient-to-br from-brand-950 to-brand-800 px-5 py-5 text-white sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <TicketTypeBadge type={ticket.type} className="!bg-white/95 !px-2 !py-0.5 !text-[10.5px] !ring-0" />
              <PriorityBadge priority={ticket.priority} className="!px-2 !py-0.5 !text-[10.5px]" />
              <span className="text-[11.5px] font-medium text-brand-200">{labelOf(ticket.category)}</span>
              {position ? <span className="ml-auto text-[11px] text-brand-300">{position}</span> : null}
            </div>
            <h2 className="mt-2 font-display text-xl font-bold leading-snug tracking-tight">{ticket.title}</h2>
            <p className="mt-1 text-[13px] text-brand-100/85">
              {ticket.tenantName} · {ticket.tenantEmail} · Unit {ticket.unitNumber} ({ticket.propertyName})
            </p>
          </div>
          <TicketStatusBadge status={ticket.status} className="!bg-white/95 !ring-0" />
        </div>
      </div>

      <CardBody className="space-y-5 pt-5">
        {/* Meta row */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-500">
          <span>Logged {formatDateTime(ticket.createdAt)}</span>
          <span>Last updated {formatDateTime(ticket.updatedAt)}</span>
          <span>Ticket ID <span className="font-mono text-[11px] text-slate-400">{ticket.id.slice(-8)}</span></span>
        </div>

        {/* Description */}
        <div>
          <p className="mb-1.5 text-[12.5px] font-bold uppercase tracking-[0.08em] text-slate-500">Tenant&apos;s description</p>
          <div className="whitespace-pre-wrap rounded-xl bg-slate-50 px-4 py-3.5 text-[13.5px] leading-relaxed text-slate-700 ring-1 ring-ink/6">
            {ticket.description}
          </div>
        </div>

        {/* Attachment */}
        {ticket.attachmentUrl ? (
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
              <Paperclip className="h-3.5 w-3.5" aria-hidden /> Attached photo
            </p>
            <button
              type="button"
              onClick={() => setZoom(true)}
              className="group block overflow-hidden rounded-xl ring-1 ring-ink/10 transition hover:ring-brand-400"
              title="Click to enlarge"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={ticket.attachmentUrl}
                alt={`Photo attached to ${ticket.title}`}
                className="max-h-64 w-auto object-contain transition group-hover:scale-[1.01]"
              />
            </button>
          </div>
        ) : null}

        <Modal
          open={zoom && Boolean(ticket.attachmentUrl)}
          onClose={() => setZoom(false)}
          title="Attached photo"
          description={`${ticket.title} · ${ticket.tenantName}`}
          size="xl"
          icon={<Paperclip className="h-4.5 w-4.5" aria-hidden />}
        >
          {ticket.attachmentUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={ticket.attachmentUrl}
              alt={`Photo attached to ${ticket.title}`}
              className="mx-auto max-h-[65dvh] w-auto rounded-xl object-contain ring-1 ring-ink/8"
            />
          ) : null}
        </Modal>

        {/* Status + response form */}
        <div className="rounded-xl bg-white p-4 ring-1 ring-ink/8">
          <p className="text-[13px] font-bold text-ink">Update status &amp; respond to tenant</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Responses are shown to the tenant on their dashboard and tickets page.
          </p>

          <div className="mt-3.5 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Ticket status">
            {TICKET_STATUSES.map((s) => {
              const meta = STATUS_META[s]!;
              const Icon = meta.icon;
              const selected = status === s;
              const selectedCls: Record<string, string> = {
                OPEN: "bg-sky-600 text-white shadow-sm",
                IN_PROGRESS: "bg-amber-500 text-white shadow-sm",
                RESOLVED: "bg-emerald-600 text-white shadow-sm",
              };
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setStatus(s)}
                  className={cn(
                    "flex h-10 items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold transition",
                    selected ? selectedCls[s] : "bg-slate-50 text-slate-600 ring-1 ring-ink/10 hover:bg-slate-100",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {labelOf(s)}
                </button>
              );
            })}
          </div>

          <div className="mt-4">
            <Field
              label="Response note"
              htmlFor="owner-response"
              error={errors.ownerResponse}
              hint={`${response.length}/4000`}
            >
              <Textarea
                id="owner-response"
                rows={4}
                value={response}
                maxLength={4000}
                onChange={(e) => setResponse(e.target.value)}
                placeholder="e.g. Plumber booked for Thursday between 09:00 and 11:00. Please make sure someone is home."
              />
            </Field>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {nextMeta?.next ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onQuickStatus(nextMeta.next!)}
                  loading={busy}
                  disabled={saving}
                >
                  {!busy ? <nextMeta.icon className="h-3.5 w-3.5" aria-hidden /> : null}
                  {nextMeta.nextLabel}
                </Button>
              ) : null}
            </div>
            <Button type="button" onClick={() => void save()} loading={saving} disabled={!dirty}>
              {!saving ? <Save className="h-4 w-4" aria-hidden /> : null}
              Save changes
            </Button>
          </div>
          {dirty ? (
            <p className="mt-2 text-[11.5px] font-medium text-amber-600">You have unsaved changes.</p>
          ) : null}
        </div>
      </CardBody>
    </Card>
  );
}
