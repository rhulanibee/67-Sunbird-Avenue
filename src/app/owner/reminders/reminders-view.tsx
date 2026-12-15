"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  History,
  Info,
  Mail,
  MailCheck,
  RefreshCw,
  Send,
  ServerCrash,
  Square,
  SquareCheck,
  UserRound,
  Wallet,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Textarea,
} from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { AccountStatusBadge, EmailStatusBadge } from "@/components/ui/status";
import { useToast } from "@/components/ui/toast";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { formatCurrency } from "@/lib/format";
import { formatDate, formatDateTime, formatRelative } from "@/lib/time";
import { cn } from "@/lib/utils";
import { renderTemplate } from "@/lib/ledger";
import type {
  EmailLogDTO,
  RemindersPageResponse,
  SendRemindersResponse,
} from "@/lib/types";

export function RemindersView({ initialData }: { initialData: RemindersPageResponse }) {
  const toast = useToast();
  const [data, setData] = useState(initialData);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [subject, setSubject] = useState(initialData.defaults.subject);
  const [body, setBody] = useState(initialData.defaults.body);
  const [templateEdited, setTemplateEdited] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sendingBulk, setSendingBulk] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [previewTenantId, setPreviewTenantId] = useState<string>(initialData.candidates[0]?.tenantId ?? "");
  const [viewingLog, setViewingLog] = useState<EmailLogDTO | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const candidates = data.candidates;
  const previewTenant = candidates.find((c) => c.tenantId === previewTenantId) ?? candidates[0];
  const allSelected = candidates.length > 0 && candidates.every((c) => selected.has(c.tenantId));

  const preview = useMemo(() => {
    if (!previewTenant) return null;
    const vars = {
      tenantName: previewTenant.tenantName,
      unitNumber: previewTenant.unitNumber,
      amountOwed: previewTenant.balance,
      date: new Date(`${data.defaults.todayIso}T12:00:00Z`),
    };
    return { subject: renderTemplate(subject, vars), body: renderTemplate(body, vars) };
  }, [previewTenant, subject, body, data.defaults.todayIso]);

  const selectedTotal = useMemo(
    () => candidates.filter((c) => selected.has(c.tenantId)).reduce((s, c) => s + c.balance, 0),
    [candidates, selected],
  );

  async function refresh(silent = false) {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const fresh = await apiFetch<RemindersPageResponse>("/api/owner/reminders-page");
      setData(fresh);
      setSelected((prev) => new Set([...prev].filter((id) => fresh.candidates.some((c) => c.tenantId === id))));
      if (!templateEdited) {
        setSubject(fresh.defaults.subject);
        setBody(fresh.defaults.body);
      }
      if (!silent) toast.success("Refreshed", { description: "Tenants owing and email history are up to date." });
    } catch (err) {
      toast.error("Couldn't refresh", { description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setRefreshing(false);
    }
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(candidates.map((c) => c.tenantId)));
  }

  function insertPlaceholder(token: string) {
    setTemplateEdited(true);
    const el = bodyRef.current;
    if (!el) {
      setBody((b) => `${b}${token}`);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = `${body.slice(0, start)}${token}${body.slice(end)}`;
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function validateTemplate(): boolean {
    if (subject.trim().length < 3) {
      toast.warning("Subject is too short", { description: "Add a subject line before sending." });
      return false;
    }
    if (body.trim().length < 10) {
      toast.warning("Message is too short", { description: "Write a message before sending." });
      return false;
    }
    return true;
  }

  function handleSendResponse(res: SendRemindersResponse, single?: { name: string }) {
    const { sent, simulated, failed } = res.summary;
    const results = res.results;
    if (single) {
      const r = results[0];
      if (!r) return;
      if (r.status === "SENT") toast.success(`Reminder sent to ${single.name}`, { description: r.email });
      else if (r.status === "SIMULATED")
        toast.info("Email simulated — SMTP not configured", {
          description: `Logged to history for ${single.name}. Add SMTP credentials in .env to send real email.`,
        });
      else toast.error(`Couldn't email ${single.name}`, { description: r.error ?? "Check your SMTP settings." });
      return;
    }
    if (simulated > 0) {
      toast.info(`Simulated ${simulated} reminder${simulated === 1 ? "" : "s"} — SMTP not configured`, {
        description: "All reminders were recorded in the sent history. Configure SMTP in .env to deliver real emails.",
      });
    } else if (failed > 0 && sent === 0) {
      toast.error("Reminders failed", { description: "Check your SMTP settings and try again." });
    } else {
      toast.success(`Sent ${sent} reminder${sent === 1 ? "" : "s"}`, {
        description: failed > 0 ? `${failed} failed to deliver.` : "The mail server accepted all messages.",
      });
    }
  }

  async function sendOne(tenantId: string, tenantName: string) {
    if (!validateTemplate() || sendingId || sendingBulk) return;
    setSendingId(tenantId);
    try {
      const res = await apiFetch<SendRemindersResponse>("/api/owner/reminders", {
        method: "POST",
        body: jsonBody({ tenantIds: [tenantId], subject, body }),
      });
      handleSendResponse(res, { name: tenantName });
      await refresh(true);
    } catch (err) {
      const apiErr = err as Error & { payload?: { results?: SendRemindersResponse["results"] } };
      const first = apiErr.payload?.results?.[0];
      if (first?.status === "SIMULATED") {
        toast.info("Email simulated — SMTP not configured", {
          description: `Logged to history for ${tenantName}. Add SMTP credentials in .env to send real email.`,
        });
        await refresh(true);
      } else {
        toast.error("Couldn't send reminder", { description: apiErr.message });
      }
    } finally {
      setSendingId(null);
    }
  }

  async function sendBulk() {
    if (!validateTemplate() || sendingBulk || sendingId) return;
    const ids = Array.from(selected);
    if (ids.length === 0) {
      toast.warning("Select at least one tenant", { description: "Tick the tenants you want to remind." });
      return;
    }
    setSendingBulk(true);
    try {
      const res = await apiFetch<SendRemindersResponse>("/api/owner/reminders", {
        method: "POST",
        body: jsonBody({ tenantIds: ids, subject, body }),
      });
      handleSendResponse(res);
      setSelected(new Set());
      await refresh(true);
    } catch (err) {
      const apiErr = err as Error & { payload?: { results?: SendRemindersResponse["results"] } };
      const results = apiErr.payload?.results ?? [];
      if (results.length > 0 && results.every((r) => r.status === "SIMULATED")) {
        toast.info("Emails simulated — SMTP not configured", {
          description: "All reminders were recorded in history. Configure SMTP in .env to deliver real emails.",
        });
        setSelected(new Set());
        await refresh(true);
      } else {
        toast.error("Bulk send failed", { description: apiErr.message });
      }
    } finally {
      setSendingBulk(false);
    }
  }

  const smtp = data.smtpConfigured;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">Overdue rent email centre</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">Rent reminders</h1>
          <p className="mt-1 text-sm text-slate-500">
            Email tenants who owe rent — individually or in bulk — with a message template that fills in their details automatically.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => refresh()} loading={refreshing}>
          {!refreshing ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          Refresh
        </Button>
      </div>

      {/* SMTP status banner */}
      <div
        className={cn(
          "flex flex-wrap items-start gap-3 rounded-xl px-4 py-3.5 ring-1",
          smtp ? "bg-emerald-50 ring-emerald-200" : "bg-gold-50 ring-gold-200",
        )}
      >
        {smtp ? (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
        ) : (
          <ServerCrash className="mt-0.5 h-5 w-5 shrink-0 text-gold-700" aria-hidden />
        )}
        <div className="min-w-0 flex-1 text-sm">
          <p className={cn("font-semibold", smtp ? "text-emerald-800" : "text-gold-900")}>
            {smtp ? "SMTP is connected — emails will be delivered for real" : "Simulation mode — SMTP is not configured"}
          </p>
          <p className={cn("mt-0.5 text-[13px] leading-relaxed", smtp ? "text-emerald-700/90" : "text-gold-800/90")}>
            {smtp
              ? "Every reminder is sent through your mail server and logged below with status Sent."
              : "Reminders are logged to the sent history with status Simulated so nothing breaks during testing. Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM to .env to send real emails."}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        {/* Tenants owing */}
        <Card className="overflow-hidden xl:col-span-3">
          <CardHeader
            title="Tenants owing rent"
            description={
              candidates.length === 0
                ? "Nobody owes rent right now — you're all caught up."
                : `${candidates.length} tenant${candidates.length === 1 ? "" : "s"} owe a combined ${formatCurrency(candidates.reduce((s, c) => s + c.balance, 0))}.`
            }
            icon={<Wallet className="h-4.5 w-4.5" aria-hidden />}
            action={
              candidates.length > 0 ? (
                <button
                  type="button"
                  onClick={toggleAll}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-700 hover:text-brand-900"
                >
                  {allSelected ? <SquareCheck className="h-4 w-4" aria-hidden /> : <Square className="h-4 w-4" aria-hidden />}
                  {allSelected ? "Clear selection" : "Select all"}
                </button>
              ) : undefined
            }
          />
          <CardBody className="px-0 pb-0 pt-2 sm:px-0">
            {candidates.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="h-5 w-5 text-emerald-500" />}
                title="No outstanding balances"
                description="Every active lease is paid up. Overdue tenants will appear here automatically when a balance falls due."
                className="py-12"
              />
            ) : (
              <ul className="divide-y divide-ink/6">
                {candidates.map((t) => {
                  const checked = selected.has(t.tenantId);
                  const isPreview = previewTenant?.tenantId === t.tenantId;
                  return (
                    <li
                      key={t.tenantId}
                      className={cn(
                        "flex flex-wrap items-center gap-3 px-4 py-3.5 transition sm:px-6",
                        checked ? "bg-brand-50/50" : "hover:bg-slate-50/70",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggle(t.tenantId)}
                        aria-pressed={checked}
                        aria-label={`${checked ? "Deselect" : "Select"} ${t.tenantName}`}
                        className={cn(
                          "flex h-6 w-6 shrink-0 items-center justify-center rounded-md ring-1 transition",
                          checked ? "bg-brand-700 text-white ring-brand-700" : "bg-white text-transparent ring-ink/20 hover:ring-brand-400",
                        )}
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden />
                      </button>

                      <button
                        type="button"
                        onClick={() => setPreviewTenantId(t.tenantId)}
                        className="min-w-0 flex-1 text-left"
                        title="Preview the email for this tenant"
                      >
                        <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
                          {t.tenantName}
                          <AccountStatusBadge status={t.accountStatus} size="sm" />
                          {isPreview ? <Badge tone="brand" className="!px-2 !py-0.5 !text-[10px]">Previewing</Badge> : null}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Unit {t.unitNumber} · {t.tenantEmail}
                          {t.isOverdue && t.daysOverdue > 0 ? (
                            <span className="font-medium text-rose-600"> · {t.daysOverdue} days overdue</span>
                          ) : null}
                        </p>
                      </button>

                      <div className="text-right">
                        <p className="tnum font-display text-base font-bold text-rose-700">{formatCurrency(t.balance)}</p>
                        <p className="text-[11px] text-slate-400">
                          {t.lastPaymentDate ? `Last paid ${formatDate(t.lastPaymentDate)}` : "No payments yet"}
                        </p>
                      </div>

                      <Button
                        variant="gold"
                        size="sm"
                        onClick={() => void sendOne(t.tenantId, t.tenantName)}
                        loading={sendingId === t.tenantId}
                        disabled={sendingBulk || (sendingId !== null && sendingId !== t.tenantId)}
                      >
                        {sendingId !== t.tenantId ? <Send className="h-3.5 w-3.5" aria-hidden /> : null}
                        Send
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            {candidates.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/8 bg-slate-50/80 px-4 py-3.5 sm:px-6">
                <div className="text-[13px] text-slate-600">
                  {selected.size > 0 ? (
                    <>
                      <span className="font-bold text-ink">{selected.size}</span> selected ·{" "}
                      <span className="tnum font-semibold text-rose-700">{formatCurrency(selectedTotal)}</span> owed
                    </>
                  ) : (
                    "Tick tenants above to send a bulk reminder."
                  )}
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void sendBulk()}
                  loading={sendingBulk}
                  disabled={selected.size === 0 || sendingId !== null}
                >
                  {!sendingBulk ? <MailCheck className="h-4 w-4" aria-hidden /> : null}
                  Send Bulk Reminders to Selected{selected.size > 0 ? ` (${selected.size})` : ""}
                </Button>
              </div>
            ) : null}
          </CardBody>
        </Card>

        {/* Template editor */}
        <Card className="xl:col-span-2">
          <CardHeader
            title="Email template"
            description="Edit the subject and message. Placeholders are replaced per tenant."
            icon={<Mail className="h-4.5 w-4.5" aria-hidden />}
          />
          <CardBody className="space-y-4 pt-4">
            <Field label="Subject" htmlFor="rem-subject" required>
              <Input
                id="rem-subject"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setTemplateEdited(true);
                }}
                maxLength={180}
                placeholder="Rent payment reminder — Unit {{unit_number}}"
              />
            </Field>

            <Field
              label="Message"
              htmlFor="rem-body"
              required
              hint={`${body.length}/8000`}
            >
              <Textarea
                ref={bodyRef}
                id="rem-body"
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  setTemplateEdited(true);
                }}
                rows={12}
                maxLength={8000}
                className="font-[inherit] text-[13px] leading-relaxed"
              />
            </Field>

            <div>
              <p className="mb-1.5 text-[12.5px] font-semibold text-slate-600">Insert a placeholder</p>
              <div className="flex flex-wrap gap-1.5">
                {data.defaults.placeholders.map((p) => (
                  <button
                    key={p.token}
                    type="button"
                    onClick={() => insertPlaceholder(p.token)}
                    title={`${p.description} — click to insert into the message`}
                    className="rounded-md bg-brand-50 px-2 py-1 font-mono text-[11.5px] font-semibold text-brand-800 ring-1 ring-brand-200 transition hover:bg-brand-100"
                  >
                    {p.token}
                  </button>
                ))}
              </div>
              <p className="mt-2 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                Placeholders work in both the subject and the message. Click a tenant on the left to preview their filled-in email.
              </p>
            </div>

            {preview && previewTenant ? (
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-ink/6">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500">
                  <Eye className="h-3.5 w-3.5" aria-hidden /> Preview for {previewTenant.tenantName} · Unit {previewTenant.unitNumber}
                </p>
                <p className="mt-2 text-[13px] font-bold text-ink">{preview.subject || <span className="italic text-slate-400">(no subject)</span>}</p>
                <div className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg bg-white px-3 py-2.5 text-[12.5px] leading-relaxed text-slate-600 ring-1 ring-ink/6">
                  {preview.body || "(empty message)"}
                </div>
              </div>
            ) : null}

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setSubject(data.defaults.subject);
                setBody(data.defaults.body);
                setTemplateEdited(false);
                toast.info("Template reset to default");
              }}
            >
              Reset to default template
            </Button>
          </CardBody>
        </Card>
      </div>

      {/* Sent email history */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Sent email history"
          description={`${data.logs.length} email${data.logs.length === 1 ? "" : "s"} logged — newest first. Click a row to read the message.`}
          icon={<History className="h-4.5 w-4.5" aria-hidden />}
          action={
            <Badge tone={smtp ? "green" : "gold"}>
              {smtp ? "Live SMTP" : "Simulation mode"}
            </Badge>
          }
        />
        <CardBody className="px-0 pb-0 pt-2 sm:px-0">
          {data.logs.length === 0 ? (
            <EmptyState
              icon={<Mail className="h-5 w-5" />}
              title="No emails sent yet"
              description="Reminders you send — real or simulated — are logged here with their status, recipient and timestamp."
            />
          ) : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-ink/8 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-5 py-3 font-bold sm:px-6">Sent</th>
                    <th className="px-3 py-3 font-bold">Recipient</th>
                    <th className="px-3 py-3 font-bold">Subject</th>
                    <th className="px-3 py-3 font-bold">Status</th>
                    <th className="px-5 py-3 text-right font-bold sm:px-6">Message</th>
                  </tr>
                </thead>
                <tbody>
                  {data.logs.map((log) => (
                    <tr key={log.id} className="border-b border-ink/6 transition last:border-b-0 hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-5 py-3.5 sm:px-6">
                        <p className="font-medium text-ink">{formatDate(log.sentAt)}</p>
                        <p className="text-xs text-slate-400">{formatRelative(log.sentAt)} · {formatDateTime(log.sentAt).split(", ")[1]}</p>
                      </td>
                      <td className="px-3 py-3.5">
                        <p className="font-medium text-ink">{log.tenantName ?? log.recipientEmail}</p>
                        <p className="text-xs text-slate-500">
                          {log.recipientEmail}
                          {log.unitNumber ? ` · Unit ${log.unitNumber}` : ""}
                        </p>
                      </td>
                      <td className="max-w-[280px] px-3 py-3.5">
                        <p className="truncate font-medium text-slate-700" title={log.subject}>{log.subject}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5">
                        <EmailStatusBadge status={log.status} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right sm:px-6">
                        <Button variant="ghost" size="xs" onClick={() => setViewingLog(log)}>
                          <Eye className="h-3.5 w-3.5" aria-hidden /> View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Email preview modal */}
      <Modal
        open={Boolean(viewingLog)}
        onClose={() => setViewingLog(null)}
        title={viewingLog?.subject ?? "Email"}
        description={
          viewingLog
            ? `To ${viewingLog.tenantName ?? viewingLog.recipientEmail} <${viewingLog.recipientEmail}> · ${formatDateTime(viewingLog.sentAt)}`
            : undefined
        }
        icon={<Mail className="h-4.5 w-4.5" aria-hidden />}
        size="lg"
        footer={
          <Button type="button" variant="secondary" onClick={() => setViewingLog(null)}>
            Close
          </Button>
        }
      >
        {viewingLog ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <EmailStatusBadge status={viewingLog.status} />
              {viewingLog.status === "SIMULATED" ? (
                <span className="inline-flex items-center gap-1 text-[12px] text-slate-500">
                  <AlertTriangle className="h-3.5 w-3.5 text-gold-600" aria-hidden /> Not delivered — SMTP was not configured
                </span>
              ) : null}
              {viewingLog.status === "FAILED" ? (
                <span className="inline-flex items-center gap-1 text-[12px] text-rose-600">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Delivery failed — check SMTP settings
                </span>
              ) : null}
            </div>
            <div className="whitespace-pre-wrap rounded-xl bg-slate-50 px-4 py-4 text-[13.5px] leading-relaxed text-slate-700 ring-1 ring-ink/6">
              {viewingLog.body}
            </div>
          </div>
        ) : null}
      </Modal>

      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
        <Clock className="h-3.5 w-3.5" aria-hidden /> Emails are logged the moment they are sent{!smtp ? " (simulated while SMTP is unconfigured)" : ""}.
        <UserRound className="h-3.5 w-3.5" aria-hidden />
      </p>
    </div>
  );
}
