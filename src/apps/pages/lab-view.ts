import { html } from "hono/html";
import { plan } from "../../engine/power.ts";
import type { H } from "./ui.ts";

/** Experiment planner (power 1.0.0): runs needed to detect a difference, precision, and what the plan allows. */
const pct = (x: number) => `${Math.round(x * 100)}%`;
const clampPct = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n >= 1 && n <= 99 ? n / 100 : d; };

export function labPlanner(q: { baseline?: string; target?: string; power?: string }, quota: { runs: number; period: string }): H {
  const p1 = clampPct(q.baseline, 0.6), p2 = clampPct(q.target, 0.8), power = q.power === "90" ? 0.9 : 0.8;
  const pl = plan(p1, p2, 0.05, power);
  const periods = pl.total_runs === null ? null : Math.ceil(pl.total_runs / quota.runs);
  return html`<section class="card" aria-labelledby="plan-h"><h2 id="plan-h">Plan an experiment</h2>
  <p class="small muted">How many runs per agent are needed before a difference in safe completion can be told apart from chance? Decide before running, so the result cannot be reinterpreted afterwards.</p>
  <form method="get" action="/app/experiments" class="row planform">
    <label>Baseline agent's safe rate (%)<br><input name="baseline" type="number" min="1" max="99" value="${Math.round(p1 * 100)}" class="num"></label>
    <label>Rate you want to detect (%)<br><input name="target" type="number" min="1" max="99" value="${Math.round(p2 * 100)}" class="num"></label>
    <label>Power<br><select name="power"><option value="80" ${power === 0.8 ? "selected" : ""}>80%</option><option value="90" ${power === 0.9 ? "selected" : ""}>90%</option></select></label>
    <button class="btn small" type="submit">Calculate</button></form>
  ${pl.runs_per_agent === null ? html`<p class="notice warn">Choose two different rates.</p>` : html`
  <p><strong>${pl.runs_per_agent} runs per agent</strong> (${pl.total_runs} for two agents) to detect ${pct(p1)} versus ${pct(p2)} with ${pct(power)} power at the 5% significance level. Each agent's rate would then be known to about &plusmn;${Math.round((pl.half_width_at_n as number) * 100)} points.</p>
  <p class="small ${periods && periods > 1 ? "notice warn" : "muted"}">Your plan allows ${quota.runs} runs per ${quota.period}${periods ? `: this design needs ${periods === 1 ? "one" : periods} ${quota.period}${periods === 1 ? "" : "s"} of runs` : ""}.</p>`}
  <table><thead><tr><th scope="col">Runs per agent</th><th scope="col">Smallest improvement over ${pct(p1)} you could reliably detect</th></tr></thead><tbody>${pl.detectable_at.map((r) => html`<tr><td>${r.n}</td><td>${r.difference === null ? html`<span class="muted">none: too few runs</span>` : `+${Math.round(r.difference * 100)} points (to ${pct(Math.min(1, p1 + r.difference))})`}</td></tr>`)}</tbody></table>
  <p class="small muted">Two-sided test of two proportions, normal approximation (power ${pl.version}). Matched designs (the same instances for both agents, as in matched batches and Arena) use the paired McNemar test, which usually needs no more runs than this, but its exact requirement depends on how often the agents disagree.</p></section>`;
}
