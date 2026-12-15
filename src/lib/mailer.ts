import "server-only";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";

export type MailStatus = "SENT" | "FAILED" | "SIMULATED";

export type MailMessage = {
  to: string;
  toName?: string;
  subject: string;
  body: string;
};

export type SendMailResult = {
  status: MailStatus;
  error?: string;
  messageId?: string;
};

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
};

export function getSmtpConfig(): SmtpConfig | null {
  const host = (process.env.SMTP_HOST ?? "").trim();
  const user = (process.env.SMTP_USER ?? "").trim();
  const pass = (process.env.SMTP_PASS ?? "").trim();
  if (!host || !user || !pass) return null;
  const port = Number(process.env.SMTP_PORT ?? "587") || 587;
  const secureRaw = (process.env.SMTP_SECURE ?? "").trim().toLowerCase();
  const secure = secureRaw ? secureRaw === "true" || secureRaw === "1" : port === 465;
  const from = (process.env.SMTP_FROM ?? "").trim() || `${user}`;
  return { host, port, secure, user, pass, from };
}

export function isSmtpConfigured(): boolean {
  return getSmtpConfig() !== null;
}

function plainTextToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.6; color: #1e293b; white-space: pre-wrap;">${escaped}</div>`;
}

/**
 * Send an email through SMTP when configured. When SMTP credentials are absent
 * the message is logged with status SIMULATED so local testing never crashes.
 */
export async function sendMail(message: MailMessage): Promise<SendMailResult> {
  const config = getSmtpConfig();

  if (!config) {
    console.info(
      `[mail:SIMULATED] SMTP not configured — would send to ${message.to}: "${message.subject}"`,
    );
    return { status: "SIMULATED" };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    const info = await transporter.sendMail({
      from: config.from,
      to: message.toName ? `${message.toName} <${message.to}>` : message.to,
      subject: message.subject,
      text: message.body,
      html: plainTextToHtml(message.body),
    });
    return { status: "SENT", messageId: info.messageId };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown SMTP error";
    console.error(`[mail:FAILED] ${message.to}: ${detail}`);
    return { status: "FAILED", error: detail };
  }
}

export async function logEmail(params: {
  tenantId: string | null;
  recipientEmail: string;
  subject: string;
  body: string;
  status: MailStatus;
}): Promise<void> {
  try {
    await prisma.emailLog.create({
      data: {
        tenantId: params.tenantId,
        recipientEmail: params.recipientEmail,
        subject: params.subject,
        body: params.body,
        status: params.status,
      },
    });
  } catch (error) {
    console.error("[mail] Failed to write EmailLog:", error);
  }
}
