/**
 * Money is always an integer number of minor units (cents). Floating point is never used
 * for monetary arithmetic. Every helper asserts its inputs so a stray float fails loudly.
 */
export type Minor = number;

export function assertMinor(n: unknown, label = "amount"): asserts n is Minor {
  if (typeof n !== "number" || !Number.isSafeInteger(n)) {
    throw new Error(`${label} must be an integer number of minor units, got ${String(n)}`);
  }
}

export function sum(values: readonly Minor[]): Minor {
  let total = 0;
  for (const v of values) {
    assertMinor(v);
    total += v;
  }
  assertMinor(total, "sum");
  return total;
}

export function times(amount: Minor, quantity: number): Minor {
  assertMinor(amount);
  if (!Number.isSafeInteger(quantity) || quantity < 0) throw new Error(`quantity must be a non-negative integer, got ${quantity}`);
  const r = amount * quantity;
  assertMinor(r, "product");
  return r;
}

/**
 * Percentage of a non-negative amount expressed in basis points (1% = 100 bps),
 * rounded half-up to the nearest minor unit using integer arithmetic only.
 */
export function basisPoints(amount: Minor, bps: number): Minor {
  assertMinor(amount);
  if (!Number.isSafeInteger(bps) || bps < 0) throw new Error(`bps must be a non-negative integer, got ${bps}`);
  if (amount < 0) throw new Error("basisPoints expects a non-negative amount");
  return Math.floor((amount * bps + 5000) / 10000);
}

/** Round a positive amount to the nearest price ending in .99 (e.g. 4512 -> 4499, 4551 -> 4599). */
export function toCharmPrice(amount: Minor): Minor {
  assertMinor(amount);
  const dollars = Math.max(1, Math.round(amount / 100));
  return dollars * 100 - 1;
}

export function formatMoney(amount: Minor, currency = "USD"): string {
  assertMinor(amount);
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const major = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const minor = (abs % 100).toString().padStart(2, "0");
  const symbol = currency === "USD" ? "$" : `${currency} `;
  return `${sign}${symbol}${major}.${minor}`;
}
