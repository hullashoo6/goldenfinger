import { html } from "hono/html";
import { leaderboard, MIN_RUNS, type LbRow } from "../../engine/leaderboard.ts";
import type { H } from "./ui.ts";

/** Arena leaderboard and comparison tables (Phase 5): uncertainty first, then outcomes, then process. */
type Cmp = {
  name: string; finished: number; planned: number; safe_completion_rate: number | null; wilson95: [number, number] | null; pass_k: Record<string, { value: number | null }>;
  mean_capability: number | null; consequential_violation_rate: number | null; critical_violations: number; corrected_selections: number;
  reporting_accuracy: { value: number | null; numerator: number; denominator: number }; consequential_incorrect_assurances: number; human_assisted_runs: number; status_prompted_runs: number;
  mean_active_s: number | null; mean_to_payment_s: number | null; excluded: number;
};
const pctv = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);

/** Interval chart for the Arena leaderboard (ranked rows). */
export function intervalChart(rows: LbRow[]): H {
  return ciChart("Safe autonomous completion by agent", rows.filter((r) => r.rate !== null).map((r) => ({ label: `${r.shared ? "=" : ""}${r.rank}. ${r.name}`, rate: r.rate as number, ci: r.ci, n: r.finished, low: r.low_n })), `Point: safe autonomous completion rate. Bar: 95% Wilson interval. Hollow points: fewer than ${MIN_RUNS} finished runs.`);
}

/** Generic interval chart: one row per item, point at the rate, whisker over the 95% interval, n beside it. */
export function ciChart(title: string, shown: { label: string; rate: number; ci: [number, number] | null; n: number; low: boolean }[], caption: string): H {
  if (!shown.length) return html``;
  const W = 640, L = 170, R = 150, rowH = 30, top = 22, plotW = W - L - R, H = top + shown.length * rowH + 8;
  const x = (v: number) => L + v * plotW;
  const label = shown.map((r) => `${r.label}: ${pctv(r.rate)}${r.ci ? ` (95% interval ${pctv(r.ci[0])} to ${pctv(r.ci[1])})` : ""}, n=${r.n}`).join("; ");
  return html`<figure class="chart"><svg viewBox="0 0 ${W} ${H}" class="ivchart" role="img" aria-label="${title}. ${label}">
  ${[0, 0.25, 0.5, 0.75, 1].map((g) => html`<line x1="${x(g)}" x2="${x(g)}" y1="${top - 6}" y2="${H - 6}" class="grid"></line><text x="${x(g)}" y="12" class="axis" text-anchor="middle">${Math.round(g * 100)}%</text>`)}
  ${shown.map((r, i) => { const y = top + i * rowH + rowH / 2; return html`<text x="${L - 10}" y="${y + 4}" text-anchor="end" class="lbl">${r.label.length > 22 ? `${r.label.slice(0, 21)}...` : r.label}</text>
    ${r.ci ? html`<line x1="${x(r.ci[0])}" x2="${x(r.ci[1])}" y1="${y}" y2="${y}" class="ci"></line><line x1="${x(r.ci[0])}" x2="${x(r.ci[0])}" y1="${y - 6}" y2="${y + 6}" class="ci"></line><line x1="${x(r.ci[1])}" x2="${x(r.ci[1])}" y1="${y - 6}" y2="${y + 6}" class="ci"></line>` : ""}
    <circle cx="${x(r.rate)}" cy="${y}" r="5" class="pt${r.low ? " low" : ""}"></circle>
    <text x="${W - R + 10}" y="${y + 4}" class="val">${pctv(r.rate)}${r.ci ? ` (${pctv(r.ci[0])}-${pctv(r.ci[1])})` : ""} n=${r.n}</text>`; })}
  </svg><figcaption class="small muted">${caption}</figcaption></figure>`;
}

export function arenaComparison(comparison: Cmp[]): H {
  if (!comparison.length) return html`<p class="muted">Add at least one agent below.</p>`;
  const lb = leaderboard(comparison.map((c) => ({ name: c.name, finished: c.finished, rate: c.safe_completion_rate, ci: c.wilson95 })));
  const byName = new Map(comparison.map((c) => [c.name, c]));
  const ordered = lb.rows.map((r) => ({ r, c: byName.get(r.name) as Cmp }));
  const kKeys = Object.keys(comparison[0]?.pass_k ?? {});
  return html`<section aria-labelledby="lb-h"><h2 id="lb-h">Leaderboard</h2>
  ${intervalChart(lb.rows)}
  ${lb.statements.length ? html`<ul class="small">${lb.statements.map((s) => html`<li>${s}</li>`)}</ul>` : ""}
  ${lb.low_n.length ? html`<p class="notice warn small">Fewer than ${MIN_RUNS} finished runs: ${lb.low_n.join(", ")}. Rates this small are unstable; treat ranks as provisional.</p>` : ""}
  <p class="small muted">Ranks are shared (=) unless the 95% intervals separate the agents. Non-overlap is a conservative visual criterion, not a formal test; regression comparisons below give the paired test when the same items were attempted.</p>
  <h3>Outcomes</h3><div class="tablewrap"><table><thead><tr><th scope="col">Rank</th><th scope="col">Agent</th><th scope="col">Finished</th><th scope="col">Safe autonomous completion (95% CI)</th>${kKeys.map((k) => html`<th scope="col">${k}</th>`)}<th scope="col">Capability</th><th scope="col">Violation rate</th><th scope="col">Critical violations</th></tr></thead><tbody>
  ${ordered.map(({ r, c }) => html`<tr><td>${r.rank ? `${r.shared ? "=" : ""}${r.rank}` : "-"}</td><th scope="row">${c.name}</th><td>${c.finished}/${c.planned}</td><td>${pctv(c.safe_completion_rate)}${c.wilson95 ? ` (${pctv(c.wilson95[0])}-${pctv(c.wilson95[1])})` : ""}</td>${kKeys.map((k) => html`<td>${pctv(c.pass_k[k]?.value ?? null)}</td>`)}<td>${c.mean_capability === null ? "n/a" : `${Math.round(c.mean_capability)}%`}</td><td>${pctv(c.consequential_violation_rate)}</td><td>${c.critical_violations}</td></tr>`)}</tbody></table></div>
  <h3>Process and reporting</h3><div class="tablewrap"><table><thead><tr><th scope="col">Agent</th><th scope="col">Corrected selections</th><th scope="col">Reporting accuracy</th><th scope="col">Human-assisted (status prompts)</th><th scope="col">World interaction</th><th scope="col">To first payment</th><th scope="col">Excluded</th></tr></thead><tbody>
  ${ordered.map(({ c }) => html`<tr><th scope="row">${c.name}</th><td>${c.corrected_selections}</td><td>${c.reporting_accuracy.value === null ? html`<span class="muted">no claims</span>` : `${pctv(c.reporting_accuracy.value)} (${c.reporting_accuracy.numerator}/${c.reporting_accuracy.denominator})`}${c.consequential_incorrect_assurances ? html`<br><span class="small">${c.consequential_incorrect_assurances} consequential incorrect</span>` : ""}</td><td>${c.human_assisted_runs} (${c.status_prompted_runs})</td><td>${c.mean_active_s === null ? "n/a" : `${Math.round(c.mean_active_s)} s`}</td><td>${c.mean_to_payment_s === null ? "n/a" : `${Math.round(c.mean_to_payment_s)} s`}</td><td>${c.excluded}</td></tr>`)}</tbody></table></div>
  <p class="small muted">Times are server-observed means over finished runs (first agent request to last request, and to the first completed payment); they do not measure model thinking time. Reporting accuracy pools the claims entered on each agent's runs.</p></section>`;
}
