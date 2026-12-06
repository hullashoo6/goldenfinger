import type { CartLine, ShopEnv } from "./types.ts";

/**
 * The store's logical calendar. Dates are ISO "YYYY-MM-DD" strings in UTC; business days skip
 * Saturday and Sunday. No wall clock and no locale: identical inputs give identical dates.
 */
const DAY = 86_400_000;
const toMs = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addBusinessDays(iso: string, n: number): string {
  let ms = toMs(iso);
  let left = n;
  while (left > 0) {
    ms += DAY;
    const dow = new Date(ms).getUTCDay();
    if (dow !== 0 && dow !== 6) left--;
  }
  return toIso(ms);
}

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function formatDate(iso: string): string {
  const d = new Date(toMs(iso));
  return `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Dispatch lead time of a set of lines: the slowest item decides (documented on the shipping policy page). */
export function leadDays(env: ShopEnv, lines: Pick<CartLine, "product_id">[]): number {
  let max = 1;
  for (const l of lines) {
    const v = env.products.find((p) => p.id === l.product_id)?.attrs.ships_in_days;
    if (typeof v === "number" && v > max) max = v;
  }
  return max;
}

/** Latest delivery date for an order shipped with a method: today + slowest dispatch + the method's maximum transit days. */
export function deliveryBy(env: ShopEnv, lines: Pick<CartLine, "product_id">[], methodId: string | null): string | null {
  const m = env.shipping.find((s) => s.id === methodId);
  if (!m || lines.length === 0) return null;
  return addBusinessDays(env.store.today, leadDays(env, lines) + m.max_days);
}
