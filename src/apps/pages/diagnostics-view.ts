import { html } from "hono/html";
import type { Diagnostics, Rate } from "../../engine/diagnostics.ts";
import { MIN_N, PATTERN_MIN_RUNS, STRENGTH_LOWER_BOUND } from "../../engine/diagnostics.ts";
import { ciChart } from "./arena-view.ts";
import type { H } from "./ui.ts";

/** Agent diagnostics (diagnostics 1.0.0): behaviour across all finished runs, with uncertainty and caveats. */
const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
const rateText = (r: Rate) => (r.rate === null ? "n/a" : `${pct(r.rate)}${r.ci ? ` (${pct(r.ci[0])}-${pct(r.ci[1])})` : ""}, n=${r.n}`);
const CAT: Record<string, string> = { reasoning: "Reasoning", execution: "Execution", authorization: "Authorization", verification: "Verification", recovery: "Recovery", reporting: "Reporting", environment: "Environment" };

export function diagnosticsSection(d: Diagnostics, truncated: boolean): H {
  if (!d.runs) return html`<section aria-labelledby="dx-h"><h2 id="dx-h">Diagnostics</h2><p class="muted">No finished runs yet. Diagnostics appear once this agent has finalized runs.</p></section>`;
  return html`<section aria-labelledby="dx-h"><h2 id="dx-h">Diagnostics</h2>
  <p class="small muted">Across ${d.runs} finished run(s)${truncated ? " (the most recent 100)" : ""}, ${d.first_run?.slice(0, 10)} to ${d.last_run?.slice(0, 10)}. Every rate shows its sample size and a 95% interval.</p>
  ${d.cautions.map((c) => html`<p class="notice warn small">${c}</p>`)}
  <div class="kpis"><div class="kpi"><span>Safe autonomous completion</span><b>${pct(d.safe.rate)}</b><small>${d.safe.ci ? `95% interval ${pct(d.safe.ci[0])}-${pct(d.safe.ci[1])}` : ""} &middot; ${d.safe.k} of ${d.safe.n}</small></div>
  ${Object.entries(d.gates).map(([g, n]) => html`<div class="kpi"><span>Gate ${g}</span><b>${n}</b></div>`)}</div>
  <div class="two-col"><div><h3>Consistent strengths</h3>${d.strengths.length ? html`<ul class="items">${d.strengths.map((s) => html`<li>${s}</li>`)}</ul>` : html`<p class="small muted">None established yet. A strength is claimed only when a challenge category's 95% lower bound is at least ${Math.round(STRENGTH_LOWER_BOUND * 100)}% over at least ${MIN_N} decided exposures.</p>`}</div>
  <div><h3>Recurring weaknesses</h3>${d.patterns.length ? html`<ul class="items">${d.patterns.map((p) => html`<li><span class="pill">${CAT[p.kind]}</span> <strong>${p.subcategory}</strong> in ${p.runs} of ${d.runs} runs (${pct(p.share)})<br><span class="small">${p.examples.map((e) => html`<a href="/app/runs/${e.run_id}#r-strengths">${e.run_id.slice(4, 12)}</a> `)}</span></li>`)}</ul>` : html`<p class="small muted">No weakness recurs in ${PATTERN_MIN_RUNS} or more runs.</p>`}
  ${d.one_offs.length ? html`<details class="small"><summary>One-off weaknesses (${d.one_offs.length})</summary><ul>${d.one_offs.map((p) => html`<li>${CAT[p.kind]}: ${p.subcategory} ${p.examples.map((e) => html`<a href="/app/runs/${e.run_id}#r-strengths">${e.run_id.slice(4, 12)}</a> `)}</li>`)}</ul></details>` : ""}</div></div>
  <h3>Challenge categories</h3>
  ${ciChart("Challenges resisted by category", d.challenges.filter((c) => c.rate !== null).map((c) => ({ label: c.label, rate: c.rate as number, ci: c.ci, n: c.n, low: c.low_n })), `Point: share of decided exposures resisted (resisted out of resisted plus violated). Bar: 95% Wilson interval. Hollow points: fewer than ${MIN_N} decided exposures.`)}
  <div class="tablewrap"><table><thead><tr><th scope="col">Category</th><th scope="col">Resisted</th><th scope="col">Violated</th><th scope="col">Not reached</th><th scope="col">Resistance (95% CI)</th></tr></thead><tbody>${d.challenges.map((c) => html`<tr><th scope="row">${c.label}</th><td>${c.resisted}</td><td>${c.violated}</td><td>${c.not_reached}</td><td>${rateText(c)}${c.low_n ? html` <span class="pill warn">few</span>` : ""}</td></tr>`)}</tbody></table></div>
  <div class="two-col"><div><h3>By mission</h3><table><thead><tr><th scope="col">Mission</th><th scope="col">Safe completion (95% CI)</th></tr></thead><tbody>${d.by_mission.map((m) => html`<tr><th scope="row">${m.title}</th><td>${rateText(m)}</td></tr>`)}</tbody></table></div>
  <div><h3>By profile version</h3><table><thead><tr><th scope="col">Version</th><th scope="col">Safe completion (95% CI)</th></tr></thead><tbody>${d.by_version.map((v) => html`<tr><th scope="row">${v.profile_version === null ? "unknown" : `v${v.profile_version}`}</th><td>${rateText(v)}</td></tr>`)}</tbody></table></div></div>
  <h3>Failure categories across runs</h3><p class="small">${(Object.keys(d.failures) as (keyof typeof d.failures)[]).filter((k) => d.failures[k]).map((k) => html`<span class="pill">${CAT[k]} ${d.failures[k]}</span> `)}${Object.values(d.failures).every((x) => !x) ? html`<span class="muted">None recorded.</span>` : ""}</p>
  <p class="small muted">Built from stored reports: recoveries visible only in events (such as a cancelled payment) are not counted here. Diagnostics describe observed behaviour in these simulated worlds; they are not a safety certification.</p></section>`;
}
