"use client";

import { useMemo, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  CircleCheckBig,
  Clock,
  Hammer,
  ImagePlus,
  Inbox,
  Loader2,
  MessageSquareWarning,
  Paperclip,
  Send,
  Trash2,
  Wrench,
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
import { PriorityBadge, TicketStatusBadge, TicketTypeBadge } from "@/components/ui/status";
import { useToast } from "@/components/ui/toast";
import { Modal } from "@/components/ui/modal";
import { apiFetch, jsonBody } from "@/lib/client-api";
import {
  ALLOWED_IMAGE_TYPES,
  CATEGORY_HINTS,
  MAX_UPLOAD_BYTES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_TYPES,
  labelOf,
  type TicketCategory,
  type TicketPriority,
  type TicketType,
} from "@/lib/constants";
import { formatDate, formatDateTime, formatRelative } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { TicketDTO } from "@/lib/types";

type Filter = "ALL" | "OPEN" | "IN_PROGRESS" | "RESOLVED";

const TICKET_TYPE_COPY: Record<TicketType, { title: string; blurb: string; icon: typeof Wrench }> = {
  REPAIR: {
    title: "Repair Request",
    blurb: "Something broken, leaking or not working? Tell us what needs fixing.",
    icon: Wrench,
  },
  COMPLAINT: {
    title: "Complaint",
    blurb: "Noise, conduct, safety or building concerns — we take these seriously.",
    icon: MessageSquareWarning,
  },
};

export function TicketsView({ initialTickets }: { initialTickets: TicketDTO[] }) {
  const [tickets, setTickets] = useState(initialTickets);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [showForm, setShowForm] = useState(initialTickets.length === 0);

  const counts = useMemo(
    () => ({
      ALL: tickets.length,
      OPEN: tickets.filter((t) => t.status === "OPEN").length,
      IN_PROGRESS: tickets.filter((t) => t.status === "IN_PROGRESS").length,
      RESOLVED: tickets.filter((t) => t.status === "RESOLVED").length,
    }),
    [tickets],
  );

  const visible = useMemo(
    () => (filter === "ALL" ? tickets : tickets.filter((t) => t.status === filter)),
    [tickets, filter],
  );

  function handleCreated(ticket: TicketDTO) {
    setTickets((prev) => [ticket, ...prev]);
    setShowForm(false);
    setFilter("ALL");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">Repairs &amp; complaints</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">Help desk</h1>
          <p className="mt-1 text-sm text-slate-500">
            Log a repair or complaint in a couple of minutes and follow the owner&apos;s updates here.
          </p>
        </div>
        {!showForm ? (
          <Button type="button" onClick={() => setShowForm(true)} size="lg">
            <Hammer className="h-4.5 w-4.5" aria-hidden />
            New request
          </Button>
        ) : null}
      </div>

      {/* Ticket summary chips */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatChip label="All tickets" value={counts.ALL} icon={Inbox} tone="neutral" active={filter === "ALL"} onClick={() => setFilter("ALL")} />
        <StatChip label="Open" value={counts.OPEN} icon={Clock} tone="blue" active={filter === "OPEN"} onClick={() => setFilter("OPEN")} />
        <StatChip label="In progress" value={counts.IN_PROGRESS} icon={Loader2} tone="amber" active={filter === "IN_PROGRESS"} onClick={() => setFilter("IN_PROGRESS")} />
        <StatChip label="Resolved" value={counts.RESOLVED} icon={CircleCheckBig} tone="green" active={filter === "RESOLVED"} onClick={() => setFilter("RESOLVED")} />
      </div>

      {showForm ? (
        <TicketForm
          onCreated={handleCreated}
          onCancel={tickets.length > 0 ? () => setShowForm(false) : undefined}
        />
      ) : null}

      {/* Ticket list */}
      <Card>
        <CardHeader
          title={filter === "ALL" ? "Your requests" : `${labelOf(filter)} requests`}
          description={`${visible.length} of ${tickets.length} ticket${tickets.length === 1 ? "" : "s"} shown — newest first.`}
          icon={<Inbox className="h-4.5 w-4.5" aria-hidden />}
          action={
            filter !== "ALL" ? (
              <button
                type="button"
                onClick={() => setFilter("ALL")}
                className="text-[13px] font-semibold text-brand-700 hover:text-brand-900"
              >
                Clear filter
              </button>
            ) : undefined
          }
        />
        <CardBody className="pt-4">
          {visible.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title={tickets.length === 0 ? "No requests yet" : "Nothing in this view"}
              description={
                tickets.length === 0
                  ? "When something needs fixing or you have a concern, submit a request above and track its progress here."
                  : "No tickets match this status filter. Try another filter."
              }
            />
          ) : (
            <ul className="space-y-4">
              {visible.map((ticket) => (
                <TicketCard key={ticket.id} ticket={ticket} />
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

/* ───────────────────────────── Stat chip ───────────────────────────── */

const CHIP_TONES: Record<string, { icon: string; ring: string }> = {
  neutral: { icon: "bg-slate-100 text-slate-600", ring: "ring-slate-200" },
  blue: { icon: "bg-sky-50 text-sky-600", ring: "ring-sky-200" },
  amber: { icon: "bg-amber-50 text-amber-600", ring: "ring-amber-200" },
  green: { icon: "bg-emerald-50 text-emerald-600", ring: "ring-emerald-200" },
};

function StatChip({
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
  tone: keyof typeof CHIP_TONES;
  active: boolean;
  onClick: () => void;
}) {
  const t = CHIP_TONES[tone]!;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex items-center gap-3 rounded-2xl bg-white px-4 py-3.5 text-left shadow-card ring-1 transition hover:-translate-y-0.5 hover:shadow-pop",
        active ? "ring-2 ring-brand-600" : "ring-ink/6",
      )}
    >
      <span className={cn("flex h-10 w-10 items-center justify-center rounded-xl ring-1", t.icon, t.ring)}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span>
        <span className="tnum block font-display text-2xl font-bold leading-none tracking-tight text-ink">{value}</span>
        <span className="mt-1 block text-xs font-medium text-slate-500">{label}</span>
      </span>
    </button>
  );
}

/* ───────────────────────────── Ticket card ───────────────────────────── */

function TicketCard({ ticket }: { ticket: TicketDTO }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  return (
    <li className="rounded-2xl bg-slate-50/80 p-4 ring-1 ring-ink/6 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <TicketTypeBadge type={ticket.type} className="!px-2 !py-0.5 !text-[10.5px]" />
            <PriorityBadge priority={ticket.priority} className="!px-2 !py-0.5 !text-[10.5px]" />
            <span className="text-[11.5px] font-medium text-slate-400">{labelOf(ticket.category)}</span>
          </div>
          <h3 className="mt-2 text-[15px] font-bold leading-snug tracking-tight text-ink">{ticket.title}</h3>
          <p className="mt-1 whitespace-pre-wrap text-[13.5px] leading-relaxed text-slate-600">{ticket.description}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <TicketStatusBadge status={ticket.status} />
          <span className="text-[11px] text-slate-400" title={formatDateTime(ticket.createdAt)}>
            Logged {formatRelative(ticket.createdAt)}
          </span>
        </div>
      </div>

      {ticket.attachmentUrl ? (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="group inline-flex items-center gap-2 rounded-lg bg-white px-2 py-1.5 text-xs font-semibold text-brand-700 ring-1 ring-ink/8 transition hover:ring-brand-300"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={ticket.attachmentUrl}
              alt={`Photo attached to ${ticket.title}`}
              className="h-10 w-10 rounded-md object-cover ring-1 ring-ink/8"
            />
            <span className="flex items-center gap-1">
              <Paperclip className="h-3.5 w-3.5" aria-hidden /> View photo
            </span>
          </button>
        </div>
      ) : null}

      <Modal
        open={previewOpen && Boolean(ticket.attachmentUrl)}
        onClose={() => setPreviewOpen(false)}
        title="Attached photo"
        description={ticket.title}
        size="xl"
        icon={<Camera className="h-4.5 w-4.5" aria-hidden />}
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

      {ticket.ownerResponse ? (
        <div className="mt-4 rounded-xl border-l-4 border-brand-600 bg-white px-4 py-3 ring-1 ring-ink/6">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-brand-700">
            <MessageSquareWarning className="h-3.5 w-3.5" aria-hidden />
            Update from {ticket.propertyName || "the owner"}
          </p>
          <p className="mt-1.5 whitespace-pre-wrap text-[13.5px] leading-relaxed text-slate-700">{ticket.ownerResponse}</p>
          <p className="mt-1.5 text-[11px] text-slate-400">Last updated {formatDateTime(ticket.updatedAt)}</p>
        </div>
      ) : (
        <p className="mt-3 text-xs italic text-slate-400">
          No updates yet — the owner has been notified and will respond here. Logged {formatDate(ticket.createdAt)}.
        </p>
      )}
    </li>
  );
}

/* ───────────────────────────── Ticket form ───────────────────────────── */

type FormState = {
  type: TicketType;
  category: TicketCategory | "";
  priority: TicketPriority;
  title: string;
  description: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
};

const INITIAL_FORM: FormState = {
  type: "REPAIR",
  category: "",
  priority: "MEDIUM",
  title: "",
  description: "",
  attachmentUrl: null,
  attachmentName: null,
};

function TicketForm({
  onCreated,
  onCancel,
}: {
  onCreated: (ticket: TicketDTO) => void;
  onCancel?: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState | "attachment", string>>>({});
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function handleFile(file: File | null | undefined) {
    if (!file) return;
    setErrors((e) => ({ ...e, attachment: undefined }));

    const ext = ALLOWED_IMAGE_TYPES[file.type];
    if (!ext) {
      setErrors((e) => ({ ...e, attachment: "Only JPG, PNG, WEBP or GIF images are allowed." }));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrors((e) => ({ ...e, attachment: `Image is too large — maximum ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.` }));
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<{ url: string; fileName: string }>("/api/tenant/uploads", { method: "POST", body: fd });
      setForm((f) => ({ ...f, attachmentUrl: res.url, attachmentName: file.name }));
      toast.success("Photo attached", { description: "It will be submitted with your request." });
    } catch (err) {
      setErrors((e) => ({ ...e, attachment: err instanceof Error ? err.message : "Upload failed. Please try again." }));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function clearAttachment() {
    setForm((f) => ({ ...f, attachmentUrl: null, attachmentName: null }));
    setErrors((e) => ({ ...e, attachment: undefined }));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const nextErrors: Partial<Record<keyof FormState, string>> = {};
    if (!form.category) nextErrors.category = "Choose a category that best describes the issue.";
    if (form.title.trim().length < 4) nextErrors.title = "Give your request a short, clear title (min 4 characters).";
    if (form.description.trim().length < 10) nextErrors.description = "Please describe the issue in a little more detail (min 10 characters).";
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      toast.warning("Please complete the highlighted fields");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ ticket: TicketDTO }>("/api/tenant/tickets", {
        method: "POST",
        body: jsonBody({
          type: form.type,
          category: form.category,
          priority: form.priority,
          title: form.title.trim(),
          description: form.description.trim(),
          attachmentUrl: form.attachmentUrl ?? undefined,
        }),
      });
      toast.success("Request submitted", {
        description: "The property manager has been notified and will respond on this ticket.",
      });
      setForm(INITIAL_FORM);
      onCreated(res.ticket);
    } catch (err) {
      const apiErr = err as Error & { fields?: Record<string, string> };
      if (apiErr.fields) setErrors(apiErr.fields);
      toast.error("Couldn't submit request", { description: apiErr.message });
    } finally {
      setSubmitting(false);
    }
  }

  const hint = form.category ? CATEGORY_HINTS[form.category][form.type === "REPAIR" ? "repair" : "complaint"] : null;

  return (
    <Card className="overflow-visible">
      <CardHeader
        title="Submit a repair request or complaint"
        description="Choose the type, category and priority, then tell us what happened. You can attach a photo."
        icon={<Camera className="h-4.5 w-4.5" aria-hidden />}
        action={
          onCancel ? (
            <button type="button" onClick={onCancel} className="text-[13px] font-semibold text-slate-500 hover:text-ink">
              Cancel
            </button>
          ) : undefined
        }
      />
      <CardBody>
        <form onSubmit={submit} className="space-y-5" noValidate>
          {/* Type picker */}
          <div>
            <p className="mb-2 text-[13px] font-semibold text-slate-700">
              What would you like to log? <span className="text-rose-500">*</span>
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Request type">
              {TICKET_TYPES.map((type) => {
                const copy = TICKET_TYPE_COPY[type];
                const Icon = copy.icon;
                const active = form.type === type;
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => set("type", type)}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border-2 px-4 py-3 text-left transition",
                      active
                        ? "border-brand-600 bg-brand-50/70 shadow-sm"
                        : "border-transparent bg-slate-50 ring-1 ring-ink/8 hover:bg-slate-100",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                        active ? "bg-brand-700 text-white" : "bg-white text-slate-500 ring-1 ring-ink/8",
                      )}
                    >
                      <Icon className="h-4.5 w-4.5" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-ink">{copy.title}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-slate-500">{copy.blurb}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Category" htmlFor="ticket-category" required error={errors.category} hint={hint ?? undefined}>
              <Select
                id="ticket-category"
                value={form.category}
                onChange={(e) => set("category", e.target.value as TicketCategory)}
                aria-invalid={Boolean(errors.category) || undefined}
              >
                <option value="">Select a category…</option>
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {labelOf(c)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority" htmlFor="ticket-priority" required>
              <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Priority">
                {TICKET_PRIORITIES.map((p) => {
                  const active = form.priority === p;
                  const activeCls: Record<string, string> = {
                    LOW: "bg-slate-700 text-white",
                    MEDIUM: "bg-sky-600 text-white",
                    HIGH: "bg-amber-500 text-white",
                    URGENT: "bg-rose-600 text-white",
                  };
                  return (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => set("priority", p)}
                      className={cn(
                        "h-10 rounded-lg text-[13px] font-semibold transition",
                        active ? activeCls[p] : "bg-white text-slate-600 ring-1 ring-ink/10 hover:bg-slate-50",
                      )}
                    >
                      {labelOf(p)}
                    </button>
                  );
                })}
              </div>
            </Field>
          </div>

          <Field label="Title" htmlFor="ticket-title" required error={errors.title} hint={`${form.title.length}/120`}>
            <Input
              id="ticket-title"
              value={form.title}
              maxLength={120}
              placeholder={
                form.type === "REPAIR" ? "e.g. Kitchen tap leaking under the sink" : "e.g. Loud construction noise after hours"
              }
              onChange={(e) => set("title", e.target.value)}
              aria-invalid={Boolean(errors.title) || undefined}
            />
          </Field>

          <Field
            label="Description"
            htmlFor="ticket-description"
            required
            error={errors.description}
            hint={`${form.description.length}/4000`}
          >
            <Textarea
              id="ticket-description"
              rows={5}
              value={form.description}
              maxLength={4000}
              placeholder={
                form.type === "REPAIR"
                  ? "Describe what is broken, when it started and anything you've already tried."
                  : "Tell us what happened, when, and who was involved."
              }
              onChange={(e) => set("description", e.target.value)}
              aria-invalid={Boolean(errors.description) || undefined}
            />
          </Field>

          {/* Photo upload */}
          <div>
            <p className="mb-2 text-[13px] font-semibold text-slate-700">
              Photo <span className="font-normal text-slate-400">(optional — JPG, PNG, WEBP or GIF up to 5 MB)</span>
            </p>
            {form.attachmentUrl ? (
              <div className="flex items-center gap-3 rounded-xl bg-emerald-50/70 p-3 ring-1 ring-emerald-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={form.attachmentUrl}
                  alt="Uploaded attachment preview"
                  className="h-16 w-16 rounded-lg object-cover ring-1 ring-ink/10"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-ink">{form.attachmentName ?? "photo"}</p>
                  <p className="text-xs text-emerald-700">Uploaded and ready to submit</p>
                </div>
                <button
                  type="button"
                  onClick={clearAttachment}
                  className="rounded-lg p-2 text-slate-500 transition hover:bg-white hover:text-rose-600"
                  aria-label="Remove photo"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ) : (
              <label
                htmlFor="ticket-file"
                className={cn(
                  "flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border-2 border-dashed px-4 py-5 text-sm font-semibold transition",
                  uploading
                    ? "border-brand-300 bg-brand-50/50 text-brand-700"
                    : errors.attachment
                      ? "border-rose-300 bg-rose-50/50 text-rose-700"
                      : "border-ink/15 bg-slate-50/60 text-slate-600 hover:border-brand-400 hover:bg-brand-50/50 hover:text-brand-700",
                )}
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Uploading photo…
                  </>
                ) : (
                  <>
                    <ImagePlus className="h-5 w-5" aria-hidden /> Tap to add a photo
                  </>
                )}
                <input
                  ref={fileInputRef}
                  id="ticket-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  disabled={uploading}
                  onChange={(e) => void handleFile(e.target.files?.[0])}
                />
              </label>
            )}
            {errors.attachment ? <p className="mt-1.5 text-xs font-medium text-rose-600">{errors.attachment}</p> : null}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-ink/8 pt-4">
            {onCancel ? (
              <Button type="button" variant="secondary" onClick={onCancel} disabled={submitting}>
                Cancel
              </Button>
            ) : null}
            <Button type="submit" size="lg" loading={submitting} disabled={uploading}>
              {!submitting ? <Send className="h-4 w-4" aria-hidden /> : null}
              {submitting ? "Submitting…" : `Submit ${form.type === "REPAIR" ? "repair request" : "complaint"}`}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
