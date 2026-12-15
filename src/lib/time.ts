/**
 * Timezone-aware date helpers (client-safe — no server-only imports).
 * All calendar calculations happen in the app timezone (NEXT_PUBLIC_APP_TIMEZONE),
 * defaulting to Africa/Johannesburg.
 *
 * Date-only values (billing days, payment dates, lease dates) are stored at
 * 12:00 UTC so they render as the same calendar day across common timezones.
 */

export const APP_TZ = process.env.NEXT_PUBLIC_APP_TIMEZONE || "Africa/Johannesburg";
export const MS_DAY = 86_400_000;

export type TzParts = {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
  second: number;
};

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export function tzParts(date: Date | string = new Date()): TzParts {
  const out: Record<string, number> = {};
  for (const part of partsFormatter.formatToParts(toDate(date))) {
    if (part.type !== "literal") out[part.type] = Number(part.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: (out.hour ?? 0) % 24,
    minute: out.minute ?? 0,
    second: out.second ?? 0,
  };
}

export function tzOffsetMs(date: Date): number {
  const p = tzParts(date);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - date.getTime();
}

/** UTC instant corresponding to 00:00 on the given calendar day in the app timezone. */
export function startOfDayInTz(year: number, month: number, day: number): Date {
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0);
  return new Date(guess - tzOffsetMs(new Date(guess)));
}

export function startOfDay(date: Date | string = new Date()): Date {
  const p = tzParts(date);
  return startOfDayInTz(p.year, p.month, p.day);
}

export function endOfDay(date: Date | string = new Date()): Date {
  return new Date(startOfDay(date).getTime() + MS_DAY - 1);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_DAY);
}

/** Date-only storage: 12:00 UTC on the given calendar day. */
export function dateOnly(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addMonths(year: number, month: number, offset: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + offset;
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 + 1 };
}

export function parseIsoDateParts(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

/** Parse "YYYY-MM-DD" into a date-only value (12:00 UTC). */
export function parseIsoDate(value: string): Date | null {
  const parts = parseIsoDateParts(value);
  return parts ? dateOnly(parts.year, parts.month, parts.day) : null;
}

/** Format a Date as "YYYY-MM-DD" in the app timezone (for <input type="date">). */
export function isoDateOf(value: Date | string): string {
  const p = tzParts(value);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function monthKeyOf(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function monthKeyFor(date: Date | string): string {
  const p = tzParts(date);
  return monthKeyOf(p.year, p.month);
}

export function parseMonthKey(key: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(key.trim());
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year: Number(match[1]), month };
}

export function clampBillingDay(billingDay: number): number {
  const n = Math.round(Number(billingDay) || 1);
  return Math.min(Math.max(1, n), 28);
}

/** Due date (12:00 UTC on the billing day) for a rent period such as "2026-12". */
export function periodDueDate(periodKey: string, billingDay: number): Date {
  const period = parseMonthKey(periodKey) ?? (() => {
    const p = tzParts();
    return { year: p.year, month: p.month };
  })();
  const day = Math.min(clampBillingDay(billingDay), daysInMonth(period.year, period.month));
  return dateOnly(period.year, period.month, day);
}

/** Current rental period (billing month) in the app timezone. */
export function currentPeriod(now: Date = new Date()): { key: string; year: number; month: number } {
  const p = tzParts(now);
  return { key: monthKeyOf(p.year, p.month), year: p.year, month: p.month };
}

/** Next rent due date on/after today for a given billing day. */
export function nextDueDateFor(billingDay: number, now: Date = new Date()): Date {
  const p = tzParts(now);
  const day = clampBillingDay(billingDay);
  const todayStart = startOfDayInTz(p.year, p.month, p.day);
  let candidate = dateOnly(p.year, p.month, Math.min(day, daysInMonth(p.year, p.month)));
  if (candidate.getTime() < todayStart.getTime()) {
    const next = addMonths(p.year, p.month, 1);
    candidate = dateOnly(next.year, next.month, Math.min(day, daysInMonth(next.year, next.month)));
  }
  return candidate;
}

/* ───────────────────────────── Formatting ───────────────────────────── */

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: APP_TZ });
const dateLongFmt = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: APP_TZ });
const dateTimeFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: APP_TZ });
const monthYearFmt = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: APP_TZ });
const dayMonthFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: APP_TZ });
const weekdayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: APP_TZ });

function safeFormat(formatter: Intl.DateTimeFormat, value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "—";
  return formatter.format(d);
}

/** "15 Dec 2026" */
export function formatDate(value: Date | string | null | undefined): string {
  return safeFormat(dateFmt, value);
}

/** "Tuesday, 15 December 2026" */
export function formatDateLong(value: Date | string | null | undefined): string {
  return safeFormat(dateLongFmt, value);
}

/** "15 Dec 2026, 14:05" */
export function formatDateTime(value: Date | string | null | undefined): string {
  return safeFormat(dateTimeFmt, value);
}

/** "December 2026" */
export function formatMonthYear(value: Date | string | null | undefined): string {
  return safeFormat(monthYearFmt, value);
}

/** "15 Dec" */
export function formatDayMonth(value: Date | string | null | undefined): string {
  return safeFormat(dayMonthFmt, value);
}

export function formatWeekday(value: Date | string | null | undefined): string {
  return safeFormat(weekdayFmt, value);
}

/** "Today", "Yesterday", "3 days ago" or "12 Nov 2026". */
export function formatRelative(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "—";
  const diff = Math.round((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / MS_DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff > 1 && diff < 7) return `${diff} days ago`;
  if (diff === -1) return "Tomorrow";
  return formatDate(d);
}

/** Whole days between two calendar days (a − b), in the app timezone. */
export function daysBetween(a: Date | string, b: Date | string): number {
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / MS_DAY);
}
