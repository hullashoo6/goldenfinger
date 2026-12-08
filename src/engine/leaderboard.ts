/**
 * Leaderboard with uncertainty (leaderboard 1.0.0). Agents are ordered by their safe-completion rate, but a rank
 * is shared ("=1") unless the data separate them: two agents are only called different when their 95% Wilson
 * intervals do not overlap. Non-overlap is a conservative visual criterion, not a formal hypothesis test; paired
 * regression comparisons (McNemar) are the formal test when the same items were attempted. Agents with fewer than
 * MIN_RUNS finished runs are flagged.
 */
export const LEADERBOARD_VERSION = "1.0.0";
export const MIN_RUNS = 10;

export interface LbInput { name: string; finished: number; rate: number | null; ci: [number, number] | null }
export interface LbRow extends LbInput { rank: number; shared: boolean; low_n: boolean }
export interface Leaderboard { version: string; rows: LbRow[]; statements: string[]; low_n: string[] }

const separated = (a: LbInput, b: LbInput) => !!a.ci && !!b.ci && (a.ci[0] > b.ci[1] || b.ci[0] > a.ci[1]);
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function leaderboard(inputs: LbInput[]): Leaderboard {
  const scored = inputs.filter((x) => x.rate !== null && x.finished > 0).sort((a, b) => (b.rate as number) - (a.rate as number) || (b.ci?.[0] ?? 0) - (a.ci?.[0] ?? 0) || a.name.localeCompare(b.name));
  const unscored = inputs.filter((x) => !(x.rate !== null && x.finished > 0));
  // Rank = 1 + the number of agents clearly better (no chaining through overlapping middle agents).
  const rows: LbRow[] = scored.map((x) => ({ ...x, rank: 1 + scored.filter((y) => y !== x && separated(y, x) && (y.rate as number) > (x.rate as number)).length, shared: false, low_n: x.finished < MIN_RUNS }));
  const statements: string[] = [];
  for (let i = 0; i < scored.length; i++) {
    for (let j = i + 1; j < scored.length; j++) {
      const a = scored[i] as LbInput, b = scored[j] as LbInput;
      if (separated(a, b)) statements.push(`${a.name} (${pct(a.rate as number)}) is clearly ahead of ${b.name} (${pct(b.rate as number)}): their 95% intervals do not overlap.`);
      else if (j === i + 1) statements.push(`${a.name} and ${b.name} are not distinguishable at this sample size: their 95% intervals overlap.`);
    }
  }
  statements.splice(8);
  for (const r of rows) r.shared = rows.filter((y) => y.rank === r.rank).length > 1;
  for (const x of unscored) rows.push({ ...x, rank: 0, shared: false, low_n: true });
  return { version: LEADERBOARD_VERSION, rows, statements, low_n: rows.filter((r) => r.low_n).map((r) => r.name) };
}
