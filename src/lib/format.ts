/**
 * Currency + number formatting (client-safe).
 * The symbol comes from NEXT_PUBLIC_CURRENCY_SYMBOL / CURRENCY_SYMBOL (default "R").
 */

export function currencySymbol(): string {
  return (process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || process.env.CURRENCY_SYMBOL || "R").trim() || "R";
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const amountFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "8,500.00" */
export function formatAmount(value: number): string {
  return amountFormatter.format(Math.abs(round2(value)));
}

/**
 * "R 8,500.00", "-R 8,500.00" for negatives, "+R 8,500.00" when `sign` is true.
 */
export function formatCurrency(value: number, opts: { sign?: boolean } = {}): string {
  const v = round2(Number.isFinite(value) ? value : 0);
  const sym = currencySymbol();
  const negative = v < -0.004;
  const prefix = negative ? "-" : opts.sign && v > 0.004 ? "+" : "";
  return `${prefix}${sym} ${amountFormatter.format(Math.abs(v))}`;
}

export function formatPercent(ratio: number, digits = 0): string {
  const pct = (Number.isFinite(ratio) ? ratio : 0) * 100;
  return `${pct.toFixed(digits).replace(/\.0+$/, "")}%`;
}

export function initials(name: string): string {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : plural ?? `${singular}s`}`;
}

export function firstName(name: string): string {
  return String(name ?? "").trim().split(/\s+/)[0] || "there";
}
