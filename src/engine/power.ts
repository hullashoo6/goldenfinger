/**
 * Experiment planning (power 1.0.0). Before running an experiment, how many runs per agent are needed to detect a
 * given difference in safe completion, and how precise will a rate be? Standard formulas for two proportions
 * (normal approximation, two-sided test); they plan independent arms. For paired designs on the same items
 * (matched batches, Arena with identical instances) the McNemar test usually needs no more runs than this, but its
 * exact requirement depends on how often the agents disagree, which is unknown before running.
 */
export const POWER_VERSION = "1.0.0";

/** Inverse of the standard normal CDF (Acklam's rational approximation; relative error below 1.2e-9). */
export function zQuantile(p: number): number {
  if (!(p > 0 && p < 1)) throw new RangeError("p must be in (0, 1)");
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425, hi = 1 - lo;
  const poly = (k: number[], x: number) => k.reduce((acc, v) => acc * x + v, 0);
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return poly(c, q) / (poly(d, q) * q + 1); }
  if (p > hi) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -poly(c, q) / (poly(d, q) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (poly(a, r) * q) / (poly(b, r) * r + 1);
}

/** Runs per agent to detect p1 versus p2 with a two-sided test at level alpha and the given power. */
export function runsPerArm(p1: number, p2: number, alpha = 0.05, power = 0.8): number | null {
  if (p1 === p2 || p1 < 0 || p1 > 1 || p2 < 0 || p2 > 1) return null;
  const za = zQuantile(1 - alpha / 2), zb = zQuantile(power);
  const pbar = (p1 + p2) / 2;
  const n = (za * Math.sqrt(2 * pbar * (1 - pbar)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2;
  return Math.ceil(n);
}

/** Smallest improvement over p1 detectable with n runs per agent (null when none is, up to 100%). */
export function detectableDifference(n: number, p1: number, alpha = 0.05, power = 0.8): number | null {
  if (n < 1 || p1 >= 1) return null;
  const ok = (dd: number) => (runsPerArm(p1, Math.min(1, p1 + dd), alpha, power) ?? Infinity) <= n;
  let lo = 0, hi = 1 - p1;
  if (!ok(hi)) return null;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
  return hi;
}

/** Half-width of the 95% Wilson interval for a rate near p with n runs (how precise a single agent's rate is). */
export function intervalHalfWidth(n: number, p: number, alpha = 0.05): number | null {
  if (n < 1) return null;
  const z = zQuantile(1 - alpha / 2);
  return (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
}

export interface Plan { version: string; p1: number; p2: number; alpha: number; power: number; runs_per_agent: number | null; total_runs: number | null; half_width_at_n: number | null; detectable_at: { n: number; difference: number | null }[] }

export function plan(p1: number, p2: number, alpha = 0.05, power = 0.8, agents = 2): Plan {
  const n = runsPerArm(p1, p2, alpha, power);
  return {
    version: POWER_VERSION, p1, p2, alpha, power, runs_per_agent: n, total_runs: n === null ? null : n * agents, half_width_at_n: n === null ? null : intervalHalfWidth(n, p1, alpha),
    detectable_at: [10, 20, 30, 50, 100].map((k) => ({ n: k, difference: detectableDifference(k, p1, alpha, power) })),
  };
}
