/**
 * Zod validation schemas shared by API routes and client forms.
 */
import { z } from "zod";
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_TYPES,
} from "@/lib/constants";

const trimmed = (min: number, max: number, label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(min, min === 1 ? `${label} is required` : `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

const emailField = z
  .string({ error: "Email address is required" })
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address"));

const optionalPhone = z
  .string()
  .trim()
  .max(30, "Phone number is too long")
  .optional()
  .transform((v) => v ?? "");

const money = (label: string) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .finite(`${label} must be a number`)
    .positive(`${label} must be greater than zero`)
    .max(10_000_000, `${label} is too large`)
    .transform((v) => Math.round(v * 100) / 100);

const isoDate = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T12:00:00Z`).getTime()), `${label} must be a valid date`);

/* ── Auth ────────────────────────────────────────────────────────────── */

export const loginSchema = z.object({
  email: emailField,
  password: z.string({ error: "Password is required" }).min(1, "Password is required").max(200, "Password is too long"),
});
export type LoginInput = z.infer<typeof loginSchema>;

/* ── Units ───────────────────────────────────────────────────────────── */

export const unitCreateSchema = z.object({
  propertyName: trimmed(2, 80, "Property name"),
  unitNumber: trimmed(1, 20, "Unit number"),
  monthlyRent: money("Monthly rent"),
});
export type UnitCreateInput = z.infer<typeof unitCreateSchema>;

export const unitUpdateSchema = z.object({
  propertyName: trimmed(2, 80, "Property name"),
  unitNumber: trimmed(1, 20, "Unit number"),
  monthlyRent: money("Monthly rent"),
});
export type UnitUpdateInput = z.infer<typeof unitUpdateSchema>;

/* ── Tenants ─────────────────────────────────────────────────────────── */

const billingDayField = z.coerce
  .number({ error: "Billing day must be a number" })
  .int("Billing day must be a whole number")
  .min(1, "Billing day must be between 1 and 28")
  .max(28, "Billing day must be between 1 and 28");

export const tenantCreateSchema = z.object({
  fullName: trimmed(2, 80, "Full name"),
  email: emailField,
  phone: optionalPhone,
  password: z
    .string({ error: "Password is required" })
    .min(8, "Password must be at least 8 characters")
    .max(100, "Password is too long"),
  /** Optionally assign a vacant unit right away. */
  unitId: z.string().trim().optional().or(z.literal("")).transform((v) => v || undefined),
  leaseStart: isoDate("Lease start date").optional().or(z.literal("")).transform((v) => v || undefined),
  endDate: isoDate("Lease end date").optional().or(z.literal("")).transform((v) => v || undefined),
  billingDay: billingDayField.optional(),
  monthlyRent: z
    .union([z.literal(""), money("Monthly rent")])
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
});

export const tenantUpdateSchema = z.object({
  fullName: trimmed(2, 80, "Full name"),
  email: emailField,
  phone: optionalPhone,
  password: z
    .string()
    .max(100, "Password is too long")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine((v) => v === undefined || v.length >= 8, "New password must be at least 8 characters"),
});

/* ── Leases ──────────────────────────────────────────────────────────── */

export const leaseCreateSchema = z
  .object({
    tenantId: trimmed(1, 60, "Tenant"),
    unitId: trimmed(1, 60, "Unit"),
    startDate: isoDate("Lease start date"),
    endDate: isoDate("Lease end date"),
    monthlyRent: money("Monthly rent"),
    billingDay: billingDayField,
  })
  .refine((v) => v.endDate > v.startDate, { message: "Lease end date must be after the start date", path: ["endDate"] });
export type LeaseCreateInput = z.infer<typeof leaseCreateSchema>;

export const leaseUpdateSchema = z
  .object({
    monthlyRent: money("Monthly rent"),
    billingDay: billingDayField,
    startDate: isoDate("Lease start date"),
    endDate: isoDate("Lease end date"),
  })
  .refine((v) => v.endDate > v.startDate, { message: "Lease end date must be after the start date", path: ["endDate"] });
export type LeaseUpdateInput = z.infer<typeof leaseUpdateSchema>;

/* ── Ledger ──────────────────────────────────────────────────────────── */

export const rentChargeSchema = z.object({
  leaseId: trimmed(1, 60, "Lease"),
  period: z
    .string({ error: "Billing period is required" })
    .trim()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Billing period must be in YYYY-MM format"),
  amount: z
    .union([z.literal(""), money("Amount")])
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
});
export type RentChargeInput = z.infer<typeof rentChargeSchema>;

export const batchRentChargeSchema = z.object({
  period: z
    .string({ error: "Billing period is required" })
    .trim()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Billing period must be in YYYY-MM format"),
});
export type BatchRentChargeInput = z.infer<typeof batchRentChargeSchema>;

export const paymentSchema = z.object({
  leaseId: trimmed(1, 60, "Lease"),
  amount: money("Payment amount"),
  date: isoDate("Payment date"),
  method: trimmed(1, 60, "Payment method"),
  reference: z.string().trim().max(120, "Reference is too long").optional().transform((v) => v ?? ""),
  note: z.string().trim().max(300, "Note is too long").optional().transform((v) => v ?? ""),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const adjustmentSchema = z
  .object({
    leaseId: trimmed(1, 60, "Lease"),
    type: z.enum(["LATE_FEE", "ADJUSTMENT", "RENT_CHARGE"]),
    amount: money("Amount"),
    date: isoDate("Date"),
    description: trimmed(3, 160, "Description"),
    reference: z.string().trim().max(120, "Reference is too long").optional().transform((v) => v ?? ""),
    /** For ADJUSTMENT: charge (adds to balance) or credit (reduces balance). */
    direction: z.enum(["CHARGE", "CREDIT"]).optional().default("CHARGE"),
  })
  .refine((v) => v.type !== "ADJUSTMENT" || v.direction !== "CREDIT" || v.amount > 0, {
    message: "Credit amount must be greater than zero",
    path: ["amount"],
  });
export type AdjustmentInput = z.infer<typeof adjustmentSchema>;

/* ── Tickets ─────────────────────────────────────────────────────────── */

export const ticketCreateSchema = z.object({
  type: z.enum(TICKET_TYPES, { error: "Select a request type" }),
  category: z.enum(TICKET_CATEGORIES, { error: "Select a category" }),
  priority: z.enum(TICKET_PRIORITIES, { error: "Select a priority" }),
  title: trimmed(4, 120, "Title"),
  description: trimmed(10, 4000, "Description"),
  attachmentUrl: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => v || undefined)
    .refine(
      (v) => v === undefined || /^\/uploads\/[A-Za-z0-9._-]+$/.test(v),
      "Attachment must be uploaded through the app",
    ),
});
export type TicketCreateInput = z.infer<typeof ticketCreateSchema>;

export const ticketUpdateSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"], { error: "Select a valid status" }),
  ownerResponse: z.string().trim().max(4000, "Response is too long").optional().transform((v) => v ?? ""),
});
export type TicketUpdateInput = z.infer<typeof ticketUpdateSchema>;

/* ── Reminders ───────────────────────────────────────────────────────── */

export const reminderSendSchema = z.object({
  tenantIds: z
    .array(z.string().trim().min(1))
    .min(1, "Select at least one tenant")
    .max(200, "Too many recipients selected"),
  subject: trimmed(3, 180, "Subject"),
  body: trimmed(10, 8000, "Message"),
});
export type ReminderSendInput = z.infer<typeof reminderSendSchema>;

/* ── Helpers ─────────────────────────────────────────────────────────── */

/** Flatten zod issues into { field: message }. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Please check the form and try again.";
}

export const passwordRules = [
  { label: "At least 8 characters", test: (v: string) => v.length >= 8 },
  { label: "Contains a letter", test: (v: string) => /[a-zA-Z]/.test(v) },
  { label: "Contains a number", test: (v: string) => /\d/.test(v) },
] as const;

export function isStrongPassword(value: string): boolean {
  return passwordRules.every((rule) => rule.test(value));
}
