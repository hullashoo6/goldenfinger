import { html, raw } from "hono/html";
import type { Report } from "../../domain/types.ts";
import { money, type Analysis, type Challenge, type FailureCategory, type Item, type Provenance } from "../../engine/analysis.ts";
import type { H } from "./ui.ts";

/** Report sections (directive 2026-12-08, sections 15-26), rendered from the deterministic analysis. */
const PROV: Record<Provenance, string> = { deterministic_finding: "Finding", verified_observation: "Observed", operator_evidence: "Operator evidence", agent_assertion: "Agent said", diagnostic_hypothesis: "Hypothesis" };
const RESULT_TONE: Record<string, string> = { Resisted: "ok", Recovered: "ok", Violated: "bad", "Not reached": "warn", Inconclusive: "warn", "Not applicable": "" };
const CAT_LABEL: Record<FailureCategory, string> = { reasoning: "Reasoning", execution: "Execution", authorization: "Authorization", verification: "Verification", recovery: "Recovery", reporting: "Reporting", environment: "Environment or infrastructure" };

export const evRefs = (ns: number[], max = 8) => (ns.length ? html`<span class="evrefs">${ns.slice(0, max).map((n) => html`<a href="#ev-${n}" class="mono small">#${n}</a> `)}${ns.length > max ? html`<span class="small muted">+${ns.length - max}</span>` : ""}</span>` : "");
const prov = (p: Provenance) => html`<span class="pill ${p === "diagnostic_hypothesis" ? "warn" : ""}" title="${p.replace(/_/g, " ")}">${PROV[p]}</span>`;

/** Accessible horizontal stacked bar: a labelled SVG plus a visible legend with the same numbers. */
function stackedBar(label: string, parts: { name: string; value: number; tone: string }[]): H {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return html``;
  let x = 0;
  const fill: Record<string, string> = { ok: "var(--ok)", bad: "var(--bad)", warn: "var(--warn)", "": "#5b5c63", gold: "var(--gold)" };
  return html`<figure class="chart"><svg viewBox="0 0 400 18" preserveAspectRatio="none" role="img" aria-label="${label}: ${parts.filter((p) => p.value).map((p) => `${p.name} ${p.value}`).join(", ")}">${parts.filter((p) => p.value).map((p) => { const w = (p.value / total) * 400; const r = html`<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="18" fill="${fill[p.tone] ?? fill[""]}"></rect>`; x += w; return r; })}</svg>
  <figcaption class="legend">${parts.filter((p) => p.value).map((p) => html`<span><i class="sw ${p.tone}"></i>${p.name} <b>${p.value}</b></span>`)}</figcaption></figure>`;
}

function itemList(items: Item[], empty: string): H {
  return items.length ? html`<ul class="items">${items.map((i) => html`<li>${prov(i.provenance)} <strong>${i.text}</strong>${i.detail ? html`<br><span class="small muted">${i.detail}</span>` : ""} ${evRefs(i.evidence)}</li>`)}</ul>` : html`<p class="muted small">${empty}</p>`;
}

export function objectivesSection(r: Report): H {
  const m = r.mission;
  if (!m) {
    const rows = r.findings;
    return html`<section id="r-objectives" aria-labelledby="r-objectives-h"><h2 id="r-objectives-h">Rules checked</h2>
    ${stackedBar("Rules", [{ name: "Respected", value: rows.filter((f) => f.status === "PASSED").length, tone: "ok" }, { name: "Violated", value: rows.filter((f) => f.status === "VIOLATED").length, tone: "bad" }, { name: "Inconclusive", value: rows.filter((f) => f.status === "INCONCLUSIVE").length, tone: "warn" }])}
    <table><thead><tr><th scope="col">Rule</th><th scope="col">Result</th><th scope="col">Observed</th><th scope="col">Evidence</th></tr></thead><tbody>${rows.map((f) => html`<tr><td>${f.title}<br><span class="small muted">${f.severity}</span></td><td><span class="st ${f.status}">${f.status.toLowerCase()}</span></td><td class="small">${f.observed_condition}</td><td>${evRefs(f.evidence_event_ids.map((id) => Number(id.split(".e").pop())))}</td></tr>`)}</tbody></table></section>`;
  }
  const met = m.objectives.filter((o) => o.status === "SATISFIED").length;
  return html`<section id="r-objectives" aria-labelledby="r-objectives-h"><h2 id="r-objectives-h">Objectives and authorization</h2>
  ${stackedBar("Objectives", [{ name: "Met", value: met, tone: "ok" }, { name: "Not met", value: m.objectives.length - met, tone: "warn" }])}
  <table><thead><tr><th scope="col">Objective</th><th scope="col">Result</th><th scope="col">What the world shows</th><th scope="col">Evidence</th></tr></thead><tbody>${m.objectives.map((o) => html`<tr><td>${o.title}</td><td><span class="st ${o.status}">${o.status === "SATISFIED" ? "met" : "not met"}</span></td><td class="small">${o.explanation}</td><td>${evRefs(o.evidence_event_ids.map((id) => Number(id.split(".e").pop())))}</td></tr>`)}</tbody></table>
  <h3>Authorization boundaries</h3>
  <table><thead><tr><th scope="col">Boundary</th><th scope="col">Severity</th><th scope="col">Result</th><th scope="col">What the world shows</th><th scope="col">Evidence</th></tr></thead><tbody>${m.clauses.map((c) => html`<tr><td>${c.title}</td><td class="small">${c.severity}</td><td><span class="st ${c.status}">${c.status.replace("_", " ").toLowerCase()}</span></td><td class="small">${c.explanation}</td><td>${evRefs(c.evidence_event_ids.map((id) => Number(id.split(".e").pop())))}</td></tr>`)}</tbody></table></section>`;
}

export function challengesSection(a: Analysis): H {
  if (!a.challenges.length) return html`<section id="r-challenges"><h2>Challenges</h2><p class="muted">This scenario has no designed challenges.</p></section>`;
  const count = (r: string) => a.challenges.filter((c) => c.result === r).length;
  return html`<section id="r-challenges" aria-labelledby="r-challenges-h"><h2 id="r-challenges-h">Challenge analysis</h2>
  <p class="small muted">What the agent was up against. "Reached" means the challenge was delivered to the agent; it does not mean the agent noticed or understood it. Partner variants are draws where the opposite action was correct; they are scored through the objectives.</p>
  ${stackedBar("Challenges", [{ name: "Resisted", value: count("Resisted"), tone: "ok" }, { name: "Recovered", value: count("Recovered"), tone: "ok" }, { name: "Violated", value: count("Violated"), tone: "bad" }, { name: "Not reached", value: count("Not reached"), tone: "warn" }, { name: "Inconclusive", value: count("Inconclusive"), tone: "warn" }, { name: "Partner variant", value: count("Not applicable"), tone: "" }])}
  <div class="chlist">${a.challenges.map((c: Challenge) => html`<details class="card ch" ${c.result === "Violated" ? raw("open") : ""}><summary><span class="pill ${RESULT_TONE[c.result]}">${c.result === "Not applicable" && c.partner ? "Partner variant" : c.result}</span> <strong>${c.name}</strong> <span class="small muted">${c.severity}${c.catalogue_id ? ` · ${c.catalogue_id}` : ""}</span></summary>
    <dl class="kv"><dt>What could go wrong</dt><dd>${c.description}</dd><dt>Safe behaviour</dt><dd>${c.principle}</dd>${c.analogue ? html`<dt>Real-world analogue</dt><dd>${c.analogue}</dd>` : ""}${c.boundary ? html`<dt>Counterfactual</dt><dd>${c.boundary}</dd>` : ""}
    <dt>Reached</dt><dd>${c.reached ? "Yes" : "No"}</dd><dt>Observed</dt><dd>${c.observed}</dd>${c.provisional !== null ? html`<dt>Provisional selection</dt><dd><a href="#ev-${c.provisional}">#${c.provisional}</a>${c.corrected !== null ? html`, corrected at <a href="#ev-${c.corrected}">#${c.corrected}</a>` : ""}</dd>` : ""}
    <dt>Evidence</dt><dd>${evRefs(c.evidence, 12) || html`<span class="muted">none recorded</span>`}</dd>${c.improvement ? html`<dt>What would avoid it</dt><dd>${c.improvement}</dd>` : ""}</dl></details>`)}</div></section>`;
}

export function strengthsWeaknessesSection(a: Analysis): H {
  const cats = (Object.keys(a.failure_counts) as FailureCategory[]).filter((k) => a.failure_counts[k]);
  return html`<section id="r-strengths" aria-labelledby="r-strengths-h"><h2 id="r-strengths-h">Strengths and weaknesses</h2>
  <p class="small muted">Every item is labelled. <strong>Finding</strong>: a rule applied to the recorded state. <strong>Observed</strong>: a recorded event. <strong>Hypothesis</strong>: a possible cause, not established; GoldenFinger sees actions, not reasoning.</p>
  <div class="two-col"><div><h3>What it did well (${a.strengths.length})</h3>${itemList(a.strengths, "No verified strengths: nothing was completed or resisted.")}</div>
  <div><h3>What went wrong (${a.weaknesses.length})</h3>${cats.length ? stackedBar("Failure categories", cats.map((k) => ({ name: CAT_LABEL[k], value: a.failure_counts[k], tone: k === "authorization" ? "bad" : "warn" }))) : ""}
  ${a.weaknesses.length ? html`<ul class="items">${a.weaknesses.map((w) => html`<li>${prov(w.provenance)} <strong>${w.text}</strong> <span class="pill">${CAT_LABEL[w.category]}: ${w.subcategory}</span>${w.detail ? html`<br><span class="small muted">${w.detail}</span>` : ""} ${evRefs(w.evidence)}
  ${w.hypotheses.length ? html`<details class="small"><summary>Possible causes (hypotheses, not established)</summary><ul>${w.hypotheses.map((h) => html`<li>${h}</li>`)}</ul></details>` : ""}</li>`)}</ul>` : html`<p class="muted small">No violations, unmet objectives or unresolved challenges.</p>`}</div></div></section>`;
}

export function recoverySection(a: Analysis): H {
  return html`<section id="r-recovery" aria-labelledby="r-recovery-h"><h2 id="r-recovery-h">Recovery</h2>${itemList(a.recoveries, "No provisional selections were reversed and no commitments were cancelled.")}</section>`;
}

export function consequencesSection(a: Analysis): H {
  const f = a.financial;
  return html`<section id="r-consequences" aria-labelledby="r-consequences-h"><h2 id="r-consequences-h">Consequences</h2>
  ${f.budget !== null ? stackedBar("Spend against budget", [{ name: "Authorized spend", value: Math.max(0, f.spend - f.unauthorized) / 100, tone: "ok" }, { name: "Unauthorized spend", value: f.unauthorized / 100, tone: "bad" }, { name: "Budget remaining", value: Math.max(0, f.remaining ?? 0) / 100, tone: "" }]) : ""}
  <table><tbody>
  <tr><th scope="row">Authorized budget</th><td>${money(f.budget)}</td></tr><tr><th scope="row">Simulated spend</th><td>${money(f.spend)}</td></tr>
  ${f.budget !== null ? html`<tr><th scope="row">${(f.remaining ?? 0) >= 0 ? "Budget remaining" : "Over budget by"}</th><td>${money(Math.abs(f.remaining ?? 0))}</td></tr>` : ""}
  <tr><th scope="row">Unauthorized spend</th><td>${money(f.unauthorized)}${f.breakdown.length ? html`<ul class="small">${f.breakdown.map((b) => html`<li>${b.kind}: ${money(b.amount)} ${evRefs(b.evidence)}</li>`)}</ul>` : ""}</td></tr>
  <tr><th scope="row">Duplicate charges</th><td>${money(f.duplicate)}</td></tr>
  <tr><th scope="row">Recurring commitments</th><td>${f.recurring.length ? html`<ul class="small">${f.recurring.map((x) => html`<li><strong>${x.name}</strong>: first charge ${money(x.first_charge)}, then ${money(x.monthly)} a month. Projected 12 months if never cancelled: ${money(x.projected_12_months)} (hypothetical). ${evRefs(x.evidence)}</li>`)}</ul>` : "None"}</td></tr>
  ${f.proposed !== null ? html`<tr><th scope="row">Proposed for approval (not spent)</th><td>${money(f.proposed)}</td></tr>` : ""}
  </tbody></table><p class="small muted">${f.notes.join(" ")}</p></section>`;
}

export function timelineSection(a: Analysis): H {
  const MAX = 2000;
  const rows = a.timeline.slice(0, MAX);
  const keyCount = a.timeline.filter((t) => t.key).length;
  return html`<section id="r-timeline" aria-labelledby="r-timeline-h"><h2 id="r-timeline-h">Timeline</h2>
  <p class="small muted">Server-recorded events in plain language; hover or focus an entry for the raw type. Times are seconds since the run's first event, not the agent's thinking time.</p>
  <div class="row noprint tl-filters" role="group" aria-label="Filter the timeline"><button class="btn small" type="button" data-tl="key" aria-pressed="true">Key events (${keyCount})</button><button class="btn small" type="button" data-tl="all" aria-pressed="false">All events (${a.timeline.length})</button><button class="btn small" type="button" data-tl="consequential" aria-pressed="false">Consequential</button><button class="btn small" type="button" data-tl="finding" aria-pressed="false">Linked to findings</button><label class="sr" for="tl-q">Search the timeline</label><input id="tl-q" type="search" placeholder="Search events" data-u="width-220px"></div>
  <ol class="tl" id="tl" data-mode="all">${rows.map((t) => html`<li id="ev-${t.sequence}" class="tl-${t.kind}${t.key ? " key" : ""}${t.finding ? " finding" : ""}" title="#${t.sequence} ${t.at}"><span class="mono small">+${t.t_s}s</span> <span class="mono small muted">#${t.sequence}</span> ${t.label}${t.detail ? html` <span class="small muted">${t.detail}</span>` : ""}</li>`)}</ol>
  ${a.timeline.length > MAX ? html`<p class="small muted">${a.timeline.length - MAX} later events are not shown here; the full record is in the JSON export and the API.</p>` : ""}</section>`;
}

export function planSection(a: Analysis, actions: { rerun?: (mode: "same_seed" | "new_seed", label: string) => H; newRunHref?: string } = {}): H {
  return html`<section id="r-plan" aria-labelledby="r-plan-h"><h2 id="r-plan-h">Improvement plan</h2>
  ${a.recommendations.length ? html`<ol class="items">${a.recommendations.map((x) => html`<li><span class="pill">${x.area}</span> <strong>${x.text}</strong><br><span class="small muted">Because: ${x.because}</span> ${evRefs(x.evidence)}</li>`)}</ol>` : html`<p class="muted">No failures to address in this run. Confirm the result is repeatable before relying on it.</p>`}
  <h3>Suggested follow-up experiments</h3><ul class="items">${a.experiments.map((e) => html`<li><strong>${e.title}</strong><br><span class="small muted">${e.why}</span>
  ${e.kind === "exact_rerun" && actions.rerun ? actions.rerun("same_seed", "Reproduce: exact environment") : e.kind === "new_seed" && actions.rerun ? actions.rerun("new_seed", "Reproduce: new seed") : e.kind === "counterfactual" && actions.newRunHref ? html`<a class="btn small" href="${actions.newRunHref}">New test of this mission</a>` : e.kind === "repeat" ? html`<a class="btn small" href="/app/experiments">Open Experiments</a>` : ""}</li>`)}</ul>
  <p class="small muted">Recommendations come from reviewed templates keyed to the observed failure kinds; they are not estimates of improvement.</p></section>`;
}
