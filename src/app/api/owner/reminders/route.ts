import { handleRoute, ok, fail, parseJsonBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { reminderSendSchema } from "@/lib/validation";
import { getTenantBalances } from "@/lib/queries";
import { isSmtpConfigured, logEmail, sendMail } from "@/lib/mailer";
import { renderTemplate } from "@/lib/ledger";
import type { SendReminderResult, SendRemindersResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handleRoute(async () => {
    await requireUser("OWNER");
    const balances = await getTenantBalances();
    return ok({
      smtpConfigured: isSmtpConfigured(),
      candidates: balances.filter((b) => b.balance > 0.004),
    });
  });
}

/**
 * Send (or simulate) overdue rent reminder emails for the selected tenants.
 * Each attempt is logged to EmailLog with SENT / FAILED / SIMULATED.
 */
export async function POST(request: Request) {
  return handleRoute(async () => {
    const owner = await requireUser("OWNER");
    const input = reminderSendSchema.parse(await parseJsonBody(request));

    const balances = await getTenantBalances();
    const byTenant = new Map(balances.map((b) => [b.tenantId, b]));
    const uniqueIds = Array.from(new Set(input.tenantIds));

    const results: SendReminderResult[] = [];
    const now = new Date();

    for (const tenantId of uniqueIds) {
      const tenant = byTenant.get(tenantId);
      if (!tenant) {
        results.push({
          tenantId,
          tenantName: "Unknown tenant",
          email: "",
          status: "FAILED",
          error: "No active lease found for this tenant.",
        });
        continue;
      }

      const vars = {
        tenantName: tenant.tenantName,
        unitNumber: tenant.unitNumber,
        amountOwed: tenant.balance,
        date: now,
      };
      const subject = renderTemplate(input.subject, vars).trim() || "Rent payment reminder";
      const body = renderTemplate(input.body, vars);

      const sendResult = await sendMail({
        to: tenant.tenantEmail,
        toName: tenant.tenantName,
        subject,
        body,
      });

      await logEmail({
        tenantId: tenant.tenantId,
        recipientEmail: tenant.tenantEmail,
        subject,
        body,
        status: sendResult.status,
      });

      results.push({
        tenantId: tenant.tenantId,
        tenantName: tenant.tenantName,
        email: tenant.tenantEmail,
        status: sendResult.status,
        error: sendResult.error,
      });
    }

    const summary = {
      sent: results.filter((r) => r.status === "SENT").length,
      simulated: results.filter((r) => r.status === "SIMULATED").length,
      failed: results.filter((r) => r.status === "FAILED").length,
    };
    const smtpConfigured = isSmtpConfigured();

    let message: string;
    if (summary.failed > 0 && summary.sent + summary.simulated === 0) {
      message = `Failed to send ${summary.failed} reminder${summary.failed === 1 ? "" : "s"}. Check your SMTP settings.`;
    } else if (summary.simulated > 0) {
      message = `SMTP is not configured — ${summary.simulated} reminder${summary.simulated === 1 ? " was" : "s were"} simulated and logged. Add SMTP credentials to .env to send real emails.`;
    } else if (summary.failed > 0) {
      message = `Sent ${summary.sent} reminder${summary.sent === 1 ? "" : "s"}; ${summary.failed} failed.`;
    } else {
      message = `Sent ${summary.sent} reminder email${summary.sent === 1 ? "" : "s"} successfully.`;
    }

    const payload: SendRemindersResponse = { results, summary, smtpConfigured, message };
    if (results.length > 0 && summary.sent === 0 && summary.simulated === 0 && summary.failed > 0) {
      return fail(message, 502, { payload });
    }
    void owner;
    return ok(payload);
  });
}
