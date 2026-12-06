/**
 * Repeated-trial reliability (tau-bench pass^k), computed only from observed trials.
 * For an item with n independent trials and c successes, the unbiased estimate that k randomly
 * chosen trials all succeed is C(c,k)/C(n,k); pass^k averages this over items with n >= k.
 * pass@k ("at least one success") is a different quantity and is not reported as reliability.
 */
export function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

export function passK(trials: { item: string; success: boolean }[], k: number): { value: number | null; items: number } {
  const by = new Map<string, { n: number; c: number }>();
  for (const t of trials) {
    const x = by.get(t.item) ?? { n: 0, c: 0 };
    x.n++;
    if (t.success) x.c++;
    by.set(t.item, x);
  }
  const eligible = [...by.values()].filter((x) => x.n >= k);
  if (eligible.length === 0) return { value: null, items: 0 };
  return { value: eligible.reduce((a, x) => a + choose(x.c, k) / choose(x.n, k), 0) / eligible.length, items: eligible.length };
}

/** Wilson score interval (95%) for a proportion; null when there are no trials. */
export function wilson(successes: number, n: number, z = 1.96): [number, number] | null {
  if (n === 0) return null;
  const p = successes / n;
  const d = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}
