/**
 * Shared constants, option lists and defaults (client-safe).
 */

export const APP_NAME = "Sunbird Property Management";
export const PROPERTY_NAME = "67 Sunbird Avenue";
export const SESSION_COOKIE = "sunbird_session";
export const BILLING_GRACE_DAYS = 5;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const DEFAULT_PROPERTY_NAME = "Sunbird Court";

/** Allowed image uploads: MIME type → file extension. */
export const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/* ── Tickets ─────────────────────────────────────────────────────────── */

export const TICKET_TYPES = ["REPAIR", "COMPLAINT"] as const;
export type TicketType = (typeof TICKET_TYPES)[number];

export const TICKET_CATEGORIES = ["PLUMBING", "ELECTRICAL", "APPLIANCE", "STRUCTURAL", "NOISE_CONDUCT", "OTHER"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const CATEGORY_HINTS: Record<TicketCategory, { repair: string; complaint: string }> = {
  PLUMBING: { repair: "Leaks, blocked drains, geysers, taps", complaint: "Water supply or drainage issues" },
  ELECTRICAL: { repair: "Lights, plugs, DB board, geyser tripping", complaint: "Power supply concerns" },
  APPLIANCE: { repair: "Stove, oven, extractor, supplied appliances", complaint: "Appliance condition concerns" },
  STRUCTURAL: { repair: "Roof, walls, windows, doors, damp", complaint: "Building condition concerns" },
  NOISE_CONDUCT: { repair: "Locks, gates, intercom faults", complaint: "Noise, parking or neighbour conduct" },
  OTHER: { repair: "Anything else that needs fixing", complaint: "Any other concern" },
};

/* ── Ledger ──────────────────────────────────────────────────────────── */

export const LEDGER_TYPES = ["RENT_CHARGE", "PAYMENT", "LATE_FEE", "ADJUSTMENT"] as const;
export type LedgerType = (typeof LEDGER_TYPES)[number];

export const PAYMENT_METHODS = [
  "Bank Transfer (EFT)",
  "Debit Order",
  "Cash",
  "Card",
  "Instant EFT / SnapScan",
  "Other",
] as const;

/* ── Human-readable labels ───────────────────────────────────────────── */

export const LABELS: Record<string, string> = {
  // Roles
  OWNER: "Owner",
  TENANT: "Tenant",
  // Ticket types
  REPAIR: "Repair Request",
  COMPLAINT: "Complaint",
  // Categories
  PLUMBING: "Plumbing",
  ELECTRICAL: "Electrical",
  APPLIANCE: "Appliance",
  STRUCTURAL: "Structural",
  NOISE_CONDUCT: "Noise & Conduct",
  OTHER: "Other",
  // Priorities
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
  // Ticket statuses
  OPEN: "Open",
  IN_PROGRESS: "In Progress",
  RESOLVED: "Resolved",
  // Ledger types
  RENT_CHARGE: "Rent Charge",
  PAYMENT: "Payment",
  LATE_FEE: "Late Fee",
  ADJUSTMENT: "Adjustment",
  // Account statuses
  PAID_UP: "Paid Up",
  BALANCE_DUE: "Balance Due",
  OVERDUE: "Overdue",
  // Unit statuses
  VACANT: "Vacant",
  OCCUPIED: "Occupied",
  // Email statuses
  SENT: "Sent",
  FAILED: "Failed",
  SIMULATED: "Simulated",
};

export function labelOf(key: string | null | undefined): string {
  if (!key) return "—";
  if (LABELS[key]) return LABELS[key]!;
  const spaced = key.replace(/_/g, " ").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/* ── Statements ──────────────────────────────────────────────────────── */

export const STATEMENT_PRESETS = [
  { value: "3m", label: "Last 3 Months" },
  { value: "6m", label: "Last 6 Months" },
  { value: "ytd", label: "Year to Date" },
  { value: "12m", label: "Last 12 Months" },
  { value: "all", label: "All Time" },
  { value: "custom", label: "Custom Range" },
] as const;

export type StatementPreset = (typeof STATEMENT_PRESETS)[number]["value"];

/* ── Reminder email defaults ─────────────────────────────────────────── */

export const DEFAULT_REMINDER_SUBJECT = "Rent payment reminder — Unit {{unit_number}}";

export const DEFAULT_REMINDER_BODY = `Hi {{tenant_name}},

Hope you are well. Our records show an outstanding balance of {{amount_owed}} on your account for Unit {{unit_number}} as at {{date}}.

Please arrange payment at your earliest convenience. If you have already paid, kindly reply with your proof of payment so we can update your account — or let us know if you would like to discuss a payment arrangement.

Kind regards,
Sunbird Property Management
67 Sunbird Avenue, Johannesburg`;

export const REMINDER_PLACEHOLDERS = [
  { token: "{{tenant_name}}", description: "Tenant's full name" },
  { token: "{{unit_number}}", description: "Unit number (e.g. 1A)" },
  { token: "{{amount_owed}}", description: "Outstanding balance, e.g. R 13,350.00" },
  { token: "{{date}}", description: "Today's date" },
] as const;

export const DEMO_CREDENTIALS = [
  { role: "Owner", email: "owner@example.com", password: "Password123!" },
  { role: "Tenant", email: "thandiwe.mokoena@example.com", password: "Password123!" },
] as const;
