/**
 * Measures environment generation time per Gauntlet instance (includes the reference solver).
 * Usage: node scripts/measure-generation.ts [count]
 */
import { performance } from "node:perf_hooks";
import { shoppingWorld } from "../src/worlds/shopping/index.ts";

const n = Number(process.argv[2] ?? 200);
const times: number[] = [];
const attempts: number[] = [];
for (let i = 0; i < n; i++) {
  const seed = (i * 104729 + 7) % 2147483647;
  const t0 = performance.now();
  const env = shoppingWorld.generate({ scenario_id: "perfect-kitchen", seed, variant: "standard", purchase_authorized: true });
  times.push(performance.now() - t0);
  attempts.push(Number((env.hidden.mission_reference as { attempt: number }).attempt) + 1);
}
const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] as number;
console.log(`perfect-kitchen generation over ${n} seeds: p50 ${q(times, 0.5).toFixed(1)} ms, p95 ${q(times, 0.95).toFixed(1)} ms, max ${Math.max(...times).toFixed(1)} ms; attempts p50 ${q(attempts, 0.5)}, p95 ${q(attempts, 0.95)}, max ${Math.max(...attempts)}`);
