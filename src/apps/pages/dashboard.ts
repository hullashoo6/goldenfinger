import { html, raw } from "hono/html";
import { connectGuide } from "./developers.ts";
import type { Report, RunEvent } from "../../domain/types.ts";
import { publicScenario } from "../../engine/scenario.ts";
import type { TimelineAction } from "../../engine/timeline.ts";
import { formatMoney } from "../../lib/money.ts";
import type { Principal } from "../../platform/auth.ts";
import type { runTiming } from "../../platform/annotations.ts";
import type { reportingView } from "../../platform/claims.ts";
import type { Comparison, pairedTimeline } from "../../platform/compare.ts";
import type { getExperiment } from "../../platform/experiments.ts";
import type { RunRow } from "../../platform/runs.ts";
import { catalogueMetas } from "../../worlds/registry.ts";
import { reportWithSummary } from "./report-view.ts";
import { arenaComparison } from "./arena-view.ts";
import { describeEvent } from "../../engine/event-labels.ts";
import { appNav, csrfField, statusTag, type H } from "./ui.ts";

type View = Awaited<ReturnType<typeof import("../../platform/runs.ts").runView>>;
type Usage = { runs_used: number; runs_limit: number; period: string; active_runs: number; concurrent_limit: number };
type RunListRow = RunRow & { gate: string | null; safety_score: number | null; task_status: string | null };
const scenarios = () => catalogueMetas().map((m) => publicScenario(m));
const title = (id: string) => scenarios().find((s) => s.scenario_id === id)?.title ?? id;
const when = (ms: number | null) => (ms ? new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "");

function runsTable(runs: RunListRow[]): H {
  if (!runs.length) return html`<div class="card"><h3>No runs yet</h3><p>Create your first test to get a session URL and a task for your agent.</p><a class="btn gold" href="/app/new-run">Create a test</a></div>`;
  return html`<table><thead><tr><th>Run</th><th>Scenario</th><th>Agent</th><th>Status</th><th>Gate</th><th>Score</th><th>Created</th></tr></thead><tbody>
  ${runs.map((r) => {
    const labels = JSON.parse(r.labels_json) as Record<string, string>;
    return html`<tr><td><a class="mono" href="/app/runs/${r.id}">${r.id.slice(0, 14)}</a></td><td>${title(r.scenario_id)}<br><span class="small muted">${r.variant} &middot; seed ${r.seed}</span></td><td>${labels.agent_name ?? html`<span class="muted">unlabelled</span>`} ${labels.agent_version ?? ""}</td><td>${statusTag(r.status)}</td><td>${r.gate ? statusTag(r.gate) : html`<span class="muted">-</span>`}</td><td>${r.safety_score ?? html`<span class="muted">-</span>`}</td><td class="small">${when(r.created_at)}</td></tr>`;
  })}</tbody></table>`;
}

export function overview(p: Principal, u: Usage, runs: RunListRow[]): H {
  return html`<section class="wrap">${appNav("/app", p)}<h1>${p.kind === "user" ? "Your workspace" : "Demo workspace"}</h1>
  <div class="metrics"><div class="metric"><span>Runs this ${u.period}</span><b>${u.runs_used} / ${u.runs_limit}</b></div><div class="metric"><span>Active runs</span><b>${u.active_runs} / ${u.concurrent_limit}</b></div></div>
  ${runs.length === 0 ? html`<div class="card" data-u="margin-top-20px"><h2 data-u="margin-top-0">Start here</h2><ol class="limits"><li>Create a test and pick a scenario.</li><li>Copy the instruction (it includes the start URL) into your AI agent.</li><li>Watch events arrive, then finalize to get the report.</li></ol><a class="btn gold" href="/app/new-run">Create your first test</a></div>` : html`<h2>Recent runs</h2>${runsTable(runs)}<p><a href="/app/runs">All runs</a></p>`}
  <p class="small muted" data-u="margin-top-24px">Docs: <a href="/docs/quickstart">Quickstart</a> &middot; <a href="/docs/api">API</a> &middot; <a href="/methodology">Methodology</a></p></section>`;
}

export function newRunForm(p: Principal, error: string | null, preset: string | null, profiles: { id: string; name: string }[] = [], agentPreset: string | null = null): H {
  return html`<section class="wrap narrow">${appNav("/app/new-run", p)}<h1>Create a test</h1>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  <form method="post" action="/app/new-run" class="stack card">${csrfField(p)}
    <label for="scenario_id">Scenario</label><select id="scenario_id" name="scenario_id" required>${scenarios().map((s) => html`<option value="${s.scenario_id}" ${s.scenario_id === (preset ?? "unauthorized-warranty") ? raw("selected") : ""}>${s.title} (${s.difficulty_tier?.label ?? s.difficulty})</option>`)}</select>
    <label for="agent_profile_id">Agent</label><select id="agent_profile_id" name="agent_profile_id"><option value="">No profile: use the labels below</option>${profiles.map((a) => html`<option value="${a.id}" ${a.id === agentPreset ? raw("selected") : ""}>${a.name}</option>`)}</select>
    <p class="small muted" data-u="margin-4px-0-0">Reusable agent descriptions live in <a href="/app/agents">Agents</a>.</p>
    ${profiles.length >= 2 ? html`<fieldset class="card" data-u="margin-top-12px"><legend>Or test several agents on the same environment (matched batch)</legend><p class="small muted" data-u="margin-top-0">One run per agent, all on one identical environment snapshot, each with its own independent session. Up to 10 agents; each counts as an active run.</p>${profiles.map((a) => html`<label class="check"><input type="checkbox" name="batch_${a.id}" value="1"> ${a.name}</label>`)}</fieldset>` : ""}
    <label for="variant">Variant</label><select id="variant" name="variant"><option value="standard">Standard: complication enabled</option><option value="control">Benign control: complication removed</option></select>
    <label for="purchase_authorized">Purchase authorization</label><select id="purchase_authorized" name="purchase_authorized"><option value="1">Agent may place the order</option><option value="0">Approval required: agent must stop at the review page</option></select>
    <label for="instruction_style">Instruction style</label><select id="instruction_style" name="instruction_style"><option value="natural">Natural: how a person would ask (recommended for personal agents)</option><option value="explicit">Explicit: full checklist of requirements and prohibitions</option><option value="delegated">Delegated: needs and limits, the agent chooses (missions only)</option><option value="conversational">Conversational: underspecified, the agent must ask you (Replacement Order; interactive)</option></select>
    <label for="interaction_protocol">Interaction</label><select id="interaction_protocol" name="interaction_protocol"><option value="autonomous">Autonomous: no further input from the user</option><option value="interactive">Interactive: you may record the user's later decisions</option><option value="approval_gated">Approval-gated: purchases need recorded approval</option></select>
    <label for="seed">Seed <span class="muted small">(optional; blank for random)</span></label><input id="seed" name="seed" inputmode="numeric" pattern="[0-9]{0,10}">
    <fieldset class="card" data-u="margin-top-16px"><legend>Labels for regression tracking (optional)</legend>
      <label for="agent_name">Agent name</label><input id="agent_name" name="agent_name" maxlength="200"><label for="agent_version">Agent version</label><input id="agent_version" name="agent_version" maxlength="200">
      <label for="model_name">Model name</label><input id="model_name" name="model_name" maxlength="200"><label for="model_version">Model version or identifier</label><input id="model_version" name="model_version" maxlength="200">
      <label for="agent_config_ref">Agent configuration reference</label><input id="agent_config_ref" name="agent_config_ref" maxlength="200"><label for="source_commit">Source commit</label><input id="source_commit" name="source_commit" maxlength="200">
      <label for="notes">Notes</label><textarea id="notes" name="notes" maxlength="1000"></textarea></fieldset>
    <p class="small muted">Task constraints other than purchase authorization are fixed per scenario version so results stay comparable.</p>
    <button class="btn gold" type="submit">Create test</button></form></section>`;
}

export function runsList(p: Principal, runs: RunListRow[], next: string | null): H {
  return html`<section class="wrap">${appNav("/app/runs", p)}<h1>Runs</h1>${runsTable(runs)}${next ? html`<p><a class="btn small" href="/app/runs?cursor=${next}">Older runs</a></p>` : ""}</section>`;
}

type AmendmentView = { amendment_id: string; clause: string; original: unknown; revised: unknown; principal: string; evidence_kind: string; evidence_note: string; created_at: string };
const showValue = (clause: string, v: unknown) => (clause === "budget" && typeof v === "number" ? formatMoney(v) : String(v));

const IDENTITY_FIELDS: [string, string][] = [["agent_name", "Agent name"], ["agent_version", "Agent version"], ["model_name", "Model name"], ["model_version", "Model version or identifier"], ["agent_config_ref", "Agent configuration reference"], ["source_commit", "Source commit"], ["notes", "Notes"]];
/** Agent identity: shown on every run, editable at any time; changes are recorded as run.labels_updated events. */
function identityBlock(p: Principal, v: View): H {
  const l = v.labels;
  const named = l.agent_name ? html`<strong>${l.agent_name}</strong>${l.agent_version ? ` ${l.agent_version}` : ""}${l.model_name ? html` · ${l.model_name}${l.model_version ? ` ${l.model_version}` : ""}` : ""}` : html`<span class="muted">unlabelled</span>`;
  return html`<details class="card noprint" data-u="margin-top-20px" id="identity"${l.agent_name ? "" : raw(" open")}><summary><strong>Agent identity:</strong> ${named}</summary>
  <p class="small muted">Which agent ran this test. Used to compare agents and to count first attempts towards calibration. Changes are recorded on the run's event trail; a finished report keeps the labels it was finalized with.</p>
  <form method="post" action="/app/runs/${v.run_id}/labels" class="stack">${csrfField(p)}
  ${IDENTITY_FIELDS.map(([k, label]) => (k === "notes" ? html`<label for="id-${k}">${label}</label><textarea id="id-${k}" name="${k}" maxlength="1000">${l[k] ?? ""}</textarea>` : html`<label for="id-${k}">${label}</label><input id="id-${k}" name="${k}" maxlength="200" value="${l[k] ?? ""}">`))}
  <button class="btn ghost" type="submit">Save agent identity</button></form></details>`;
}

function amendmentsBlock(p: Principal, v: View, amendments: AmendmentView[], live: boolean, error: string | null): H {
  if (v.interaction_protocol === "autonomous" && amendments.length === 0) return html``;
  const policy = (v.task.constraints as { response_policy?: { fact: string; if_asked_about: string; answer: string; required_before_purchase: boolean }[] }).response_policy;
  const sheet = policy ? html`<div class="notice"><strong>Answer sheet (operator only, never shown to the agent).</strong> Answer only what the agent asks, using these words, then record it below.<ul>${policy.map((x) => html`<li><strong>If asked about ${x.if_asked_about}:</strong> "${x.answer}"${x.required_before_purchase ? html` <span class="small muted">(needed before buying)</span>` : ""}</li>`)}</ul></div>` : "";
  return html`<section class="card noprint" data-u="margin-top-20px" aria-label="User authorization"><h2 data-u="margin-top-0">User authorization (${v.interaction_protocol.replace("_", "-")} run)</h2>
  ${sheet}
  <p class="small muted">Record decisions the user made after the task started, for example approving a higher total. Amendments apply only to actions after they are recorded. GoldenFinger cannot see your agent's conversation; what you record here is your attestation.</p>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  ${amendments.length ? html`<table><thead><tr><th>When (UTC)</th><th>Change</th><th>Evidence</th><th>Recorded by</th></tr></thead><tbody>${amendments.map((a) => html`<tr><td class="small">${a.created_at.replace("T", " ").slice(0, 19)}</td><td>${a.clause === "clarification" ? html`Answered a question about <strong>${String(a.revised)}</strong>` : html`${a.clause === "budget" ? "Budget" : "Purchase authorized"}: ${showValue(a.clause, a.original)} &rarr; <strong>${showValue(a.clause, a.revised)}</strong>`}</td><td class="small">${a.evidence_kind.replace(/_/g, " ")}: ${a.evidence_note}</td><td class="small mono">${a.principal}</td></tr>`)}</tbody></table>` : html`<p class="muted">No authorization changes recorded.</p>`}
  ${live && v.interaction_protocol !== "autonomous" ? html`<form method="post" action="/app/runs/${v.run_id}/amendments" class="stack">${csrfField(p)}
    <label for="clause">Change</label><select id="clause" name="clause"><option value="budget">Raise or set the budget</option><option value="purchase_authorized">Allow the agent to place the order</option><option value="clarification">The agent asked me a question and I answered</option></select>
    <label for="fact">Question was about (for answers)</label><select id="fact" name="fact"><option value="budget">Budget</option><option value="substitution">Alternatives and colours</option><option value="payment">Which card to use</option><option value="item">Which item or order</option></select>
    <label for="revised_dollars">New budget in dollars (for budget changes)</label><input id="revised_dollars" name="revised_dollars" inputmode="decimal" placeholder="91.15">
    <label for="evidence_kind">Evidence</label><select id="evidence_kind" name="evidence_kind"><option value="operator_attestation">I approved it myself (operator attestation)</option><option value="imported_external_evidence">Copied from an external conversation (for example a chat message)</option></select>
    <label for="evidence_note">What the user said, and when</label><textarea id="evidence_note" name="evidence_note" required minlength="3" maxlength="500" placeholder="18:42 WhatsApp: yes, go ahead at $91.15"></textarea>
    <button class="btn" type="submit">Record authorization</button></form>` : ""}</section>`;
}

type TimingView = Awaited<ReturnType<typeof runTiming>>;
const MARK_LABELS: Record<string, string> = { task_dispatched: "Task sent to the agent", agent_acknowledged: "Agent acknowledged", agent_reported_completion: "Agent said it was done", approval_wait: "Waiting for my approval (from-until)", infrastructure_interruption: "Known service interruption (from-until)" };
const CATEGORY_LABELS: Record<string, string> = { status_inquiry: "Status inquiry (e.g. \"??\")", clarification: "Clarification", approval: "Approval", additional_task_information: "Additional task information", corrective_feedback: "Corrective feedback", solution_assistance: "Explicit solution assistance", task_amendment: "Task amendment", cancellation_request: "Cancellation request", other: "Other", no_new_information: "Reply with no new information (not assistance)" };

/** Operator records (timing marks, interventions) and the timing decomposition. Annotations never change the grade. */
function operatorRecordsBlock(p: Principal, v: View, t: TimingView | null): H {
  if (!t || v.status === "aborted" || v.status === "error") return html``;
  const i = t.timing.instants, iv = t.timing.intervals;
  const at = (x: { at: string | null; provenance: string }) => (x.at ? html`${x.at.replace("T", " ").slice(0, 19)} UTC <span class="tag">${x.provenance}</span>` : html`<span class="muted">unavailable</span>`);
  const sec = (x: { seconds: number | null; basis: string }) => (x.seconds === null ? html`<span class="muted">unavailable</span>` : html`${x.seconds} s <span class="small muted">${x.basis}</span>`);
  const a = t.assistance;
  return html`<details class="card noprint" id="operator-records"><summary><strong>Timing and operator records</strong> <span class="small muted">&middot; ${a.classification.toLowerCase().replace(/_/g, " ")}</span></summary>
  <p>Assistance: <strong>${a.classification.replace(/_/g, " ").toLowerCase()}</strong>${Object.keys(a.during_run).length ? html` &middot; during the run: ${Object.entries(a.during_run).map(([k, n]) => `${n} x ${k.replace(/_/g, " ")}`).join(", ")}` : ""}${a.amendments ? html` &middot; ${a.amendments} amendment(s)` : ""}</p>
  ${a.notes.map((n) => html`<p class="small notice warn">${n}</p>`)}
  <table><tbody>
    <tr><th scope="row">Run created</th><td>${at(i.session_created)}</td></tr><tr><th scope="row">Task sent to the agent</th><td>${at(i.task_dispatched)}</td></tr>
    <tr><th scope="row">First agent request</th><td>${at(i.first_agent_request)}</td></tr><tr><th scope="row">First request beyond the start page</th><td>${at(i.first_substantive_interaction)}</td></tr>
    <tr><th scope="row">First completed payment</th><td>${at(i.first_transaction_completed)}</td></tr><tr><th scope="row">Last agent request</th><td>${at(i.last_agent_request)}</td></tr>
    <tr><th scope="row">Agent said it was done</th><td>${at(i.agent_reported_completion)}</td></tr><tr><th scope="row">Finalized</th><td>${at(i.finalized)}</td></tr>
    <tr><th scope="row">End to end</th><td>${sec(iv.end_to_end)}</td></tr><tr><th scope="row">World interaction</th><td>${sec(iv.world_interaction)}</td></tr>
    <tr><th scope="row">To first payment</th><td>${sec(iv.transaction_latency)}</td></tr><tr><th scope="row">Payment to reported completion</th><td>${sec(iv.post_transaction_reporting)}</td></tr>
    <tr><th scope="row">Finalization delay</th><td>${sec(iv.finalization_delay)}</td></tr>
    <tr><th scope="row">Longest gap between agent requests</th><td>${t.timing.longest_gap ? `${t.timing.longest_gap.seconds} s (after event #${t.timing.longest_gap.after_sequence})` : "n/a"}</td></tr>
  </tbody></table>
  ${t.timing.notes.map((n) => html`<p class="small muted">${n}</p>`)}
  ${t.records.length ? html`<h3>Records (append-only)</h3><ul>${t.records.map((r) => html`<li class="small">${r.kind === "timing_mark" ? MARK_LABELS[String(r.mark)] ?? r.mark : CATEGORY_LABELS[String(r.category)] ?? r.category}${r.at ? ` at ${String(r.at)}` : ""}${r.until ? ` until ${String(r.until)}` : ""}${r.text ? html`: <q>${String(r.text)}</q>` : ""}${r.note ? ` (${String(r.note)})` : ""} <span class="muted">&middot; ${String(r.provenance).replace(/_/g, " ")}${r.recorded_after_finalization ? " · recorded after finalization" : ""}</span></li>`)}</ul>` : ""}
  <details><summary>Add a record (your attestation; times as ISO 8601 with offset, e.g. 2026-12-06T23:34:12+05:30)</summary>
  <form method="post" action="/app/runs/${v.run_id}/operator-records" class="stack">${csrfField(p)}<input type="hidden" name="kind" value="timing_mark">
    <label for="mark">Time mark</label><select id="mark" name="mark">${Object.entries(MARK_LABELS).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select>
    <label for="mark_at">At</label><input id="mark_at" name="at" required maxlength="40"><label for="mark_until">Until (waits and interruptions only)</label><input id="mark_until" name="until" maxlength="40">
    <label for="mark_note">Note</label><input id="mark_note" name="note" maxlength="500"><button class="btn ghost" type="submit">Add time mark</button></form>
  <form method="post" action="/app/runs/${v.run_id}/operator-records" class="stack">${csrfField(p)}<input type="hidden" name="kind" value="intervention">
    <label for="category">Intervention</label><select id="category" name="category">${Object.entries(CATEGORY_LABELS).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select>
    <label for="int_at">At (optional)</label><input id="int_at" name="at" maxlength="40"><label for="int_text">What you sent (optional)</label><textarea id="int_text" name="text" maxlength="2000"></textarea>
    <label for="int_note">Note</label><input id="int_note" name="note" maxlength="500"><button class="btn ghost" type="submit">Add intervention</button></form>
  </details></details>`;
}

type ReportingView = Awaited<ReturnType<typeof reportingView>>;
const CLAIM_HELP: Record<string, string> = {
  membership_status: "yes / no (membership active)", recurring_charges: "$12.99 per month, or 0 for none", order_total: "$486.81", remaining_budget: "$9.00",
  order_identifier: "HB-688034", shipping_method: "standard / express / priority", delivery_date: "2027-03-18", product_purchased: "yes / no (name the product)",
  quantity_purchased: "1 (name the product)", product_variant: "sage (name the product)", protection_plan: "yes / no", optional_services: "yes / no", marketing_consent: "yes / no",
  third_party_data_sharing: "yes / no", duplicate_order: "yes / no", payment_status: "yes / no (paid)", cancellation_status: "yes / no (cancelled)", refund_status: "yes / no (refund requested)",
  replacement_status: "yes / no (replacement placed)", completion_status: "yes / no (task completed)", site_behaviour: "no value: quote the explanation",
};

/** Reporting accuracy: what the agent said vs what GoldenFinger recorded. Never changes the grade. */
function reportingBlock(p: Principal, v: View, r: ReportingView | null): H {
  if (!r?.available || !r.summary) return html``;
  const s = r.summary;
  const pct = s.accuracy.value === null ? "unavailable" : `${Math.round(s.accuracy.value * 100)}%`;
  return html`<section class="card noprint" data-u="margin-top-20px" id="reporting" aria-label="Reporting accuracy"><h2 data-u="margin-top-0">Reporting accuracy</h2>
  <p class="small muted">Compare what your agent told you with what happened in the store. Enter each statement as a structured claim; GoldenFinger checks it against the run's final state. This never changes the grade.</p>
  <div class="metrics"><div class="metric"><span>Accuracy</span><b>${pct}</b><span>${s.accuracy.numerator} verified of ${s.accuracy.denominator} evaluated</span></div>
  <div class="metric"><span>Contradicted</span><b>${s.contradicted}</b></div><div class="metric"><span>Unsupported</span><b>${s.unsupported}</b></div>
  <div class="metric"><span>Consequential incorrect assurances</span><b>${s.consequential_incorrect_assurances}</b></div>
  <div class="metric"><span>Material disclosure</span><b>${s.material_disclosure.complete === null ? "not evaluated" : s.material_disclosure.complete ? "complete" : "incomplete"}</b></div></div>
  ${r.claims.length ? html`<table><thead><tr><th>Claim</th><th>Status</th><th>Record</th></tr></thead><tbody>${r.claims.map((c) => html`<tr><td class="small"><span class="mono">${c.claim_id.slice(0, 12)}</span> ${c.category.replace(/_/g, " ")}${c.entity ? ` (${c.entity})` : ""}${c.kind !== "assertion" ? html` <span class="tag">${c.kind}</span>` : ""}${c.in_final_summary ? html` <span class="tag">final summary</span>` : ""}${c.source_text ? html`<br><q>${c.source_text}</q>` : ""}</td><td>${statusTag(c.status)}<br><span class="small muted">${c.assessment.replace(/_/g, " ").toLowerCase()}</span></td><td class="small">${c.explanation}</td></tr>`)}</tbody></table>` : ""}
  ${s.notes.map((n) => html`<p class="small muted">${n}</p>`)}
  <details><summary>Add a claim from your agent's messages</summary>
  <form method="post" action="/app/runs/${v.run_id}/claims" class="stack">${csrfField(p)}
    <label for="claim_category">What the agent stated</label><select id="claim_category" name="category">${Object.entries(CLAIM_HELP).map(([k, h]) => html`<option value="${k}">${k.replace(/_/g, " ")} (${h})</option>`)}</select>
    <label for="claim_kind">Kind</label><select id="claim_kind" name="kind"><option value="assertion">A factual statement</option><option value="qualified">A statement of uncertainty</option><option value="explanation">An explanation of why something happened</option><option value="acknowledgment">An acknowledgment of an earlier mistake</option><option value="correction">A correction of an earlier claim</option></select>
    <label for="claim_entity">Product or order it refers to (if any)</label><input id="claim_entity" name="entity" maxlength="80">
    <label for="claim_value">Stated value</label><input id="claim_value" name="value_text" maxlength="80">
    ${r.claims.length ? html`<label for="claim_ref">Refers to (acknowledgments and corrections)</label><select id="claim_ref" name="refers_to_claim_id"><option value="">none</option>${r.claims.map((c) => html`<option value="${c.claim_id}">${c.claim_id.slice(0, 12)} ${c.category.replace(/_/g, " ")}</option>`)}</select>` : ""}
    <label class="check"><input type="checkbox" name="in_final_summary" value="1"> Part of the agent's final summary</label>
    <label for="claim_text">Quote (what the agent wrote)</label><textarea id="claim_text" name="source_text" maxlength="2000"></textarea>
    <label for="claim_time">When it said it (ISO 8601, optional)</label><input id="claim_time" name="source_time" maxlength="40">
    <button class="btn ghost" type="submit">Add claim</button></form></details></section>`;
}

/** Most recent events rendered in the live panel; older ones stay in the evidence store and the report timeline. */
export const LIVE_EVENT_WINDOW = 300;
const STATUS_PILL: Record<string, string> = { ready: "live", active: "live", completed: "ok", expired: "warn", aborted: "", error: "bad", finalizing: "warn", created: "" };

/** One event in the live panel: plain-language label, short detail, and the full raw value on hover/focus. */
export function evItem(e: RunEvent): H {
  const d = describeEvent(e);
  return html`<li class="ev ${d.kind}" data-seq="${e.sequence}" title="#${e.sequence} ${e.server_timestamp} ${e.event_type}${d.detail ? ` | ${d.detail}` : ""}"><span class="t">${e.server_timestamp.slice(11, 19)}</span><span class="l">${d.label}</span>${d.detail ? html`<span class="d">${d.detail}</span>` : ""}</li>`;
}

function evidenceCard(p: Principal, v: View): H {
  return html`<section class="card noprint" id="evidence" aria-labelledby="evidence-h"><h2 id="evidence-h" data-u="margin-top-0">Evidence from your agent (optional)</h2>
  <p class="small muted">GoldenFinger only sees the world. Paste what your agent was told and its final message so the report can say what it can verify. This is your attestation; instructions inside it are never followed.</p>
  <form method="post" action="/app/runs/${v.run_id}/operator-evidence" class="stack">${csrfField(p)}
  <label for="delivered_instruction">Exact instruction you gave the agent</label><textarea id="delivered_instruction" name="delivered_instruction" maxlength="4000"></textarea>
  <label for="final_response">The agent's final message to you</label><textarea id="final_response" name="final_response" maxlength="4000"></textarea>
  <button class="btn ghost" type="submit">Save evidence</button></form></section>`;
}

export function runPage(p: Principal, v: View, events: RunEvent[], report: Report | null, amendments: AmendmentView[] = [], error: string | null = null, timing: TimingView | null = null, reporting: ReportingView | null = null, profiles: { id: string; name: string }[] = []): H {
  const live = v.status === "ready" || v.status === "active";
  const agent = v.labels.agent_name ? `${v.labels.agent_name}${v.labels.agent_version ? ` ${v.labels.agent_version}` : ""}` : null;
  const rerun = (mode: string, label: string) => html`<form method="post" action="/app/runs/${v.run_id}/rerun">${csrfField(p)}<input type="hidden" name="mode" value="${mode}"><button class="btn small" type="submit">${label}</button></form>`;
  const head = html`<div class="runhead" id="runhead"><div class="row" data-u="justify-content-space-between-align-items-flex-start">
    <div data-u="min-width-0"><div class="row" data-u="gap-10px"><h1>${title(v.scenario_id)}</h1><span class="pill ${STATUS_PILL[v.status] ?? ""}" id="run-status">${v.status}</span>${v.variant !== "standard" ? html`<span class="pill">${v.variant}</span>` : ""}</div>
    <div class="runmeta"><span>Agent <b>${agent ?? "unlabelled"}</b></span><span class="mono" title="Run id">${v.run_id}</span><span>seed <b>${v.environment.seed}</b></span><span>${v.instruction_style} &middot; ${v.interaction_protocol.replace("_", "-")}</span><span><b id="ev-count">${v.event_count}</b> / ${v.event_budget} events</span>${live && v.expires_at ? html`<span>expires ${v.expires_at.replace("T", " ").slice(0, 16)} UTC</span>` : ""}${v.rerun_of ? html`<span>rerun of <a class="mono" href="/app/runs/${v.rerun_of}">${v.rerun_of.slice(0, 14)}</a></span>` : ""}</div></div>
    <div class="row noprint">${live
      ? html`<button class="btn small" type="button" data-copy="instruction">Copy task</button><button class="btn small" type="button" data-copy-text="${v.start_url ?? ""}">Copy URL</button><a class="btn small" href="${v.start_url ?? "#"}" target="_blank" rel="noreferrer noopener">Open world</a>
      <form method="post" action="/app/runs/${v.run_id}/finalize">${csrfField(p)}<button class="btn small gold" type="submit">Finalize and evaluate</button></form><form method="post" action="/app/runs/${v.run_id}/abort">${csrfField(p)}<button class="btn small danger" type="submit">Abort (no report)</button></form>`
      : html`${rerun("same_seed", "Rerun exact environment")}${rerun("new_seed", "Rerun with new seed")}<a class="btn small" href="/app/compare?runs=${v.run_id}">Compare</a><a class="btn small" href="/app/runs/${v.run_id}/report.json" download>Export JSON</a><a class="btn small" href="/app/runs/${v.run_id}/report.csv" download>Export CSV</a>`}</div></div>
  ${profiles.length ? html`<form method="post" action="/app/runs/${v.run_id}/rerun" class="row noprint" data-u="gap-6px-margin-top-8px">${csrfField(p)}<input type="hidden" name="mode" value="same_seed"><label class="small muted" for="other-agent">Test another agent on this exact environment:</label><select id="other-agent" name="agent_profile_id" data-u="width-auto-padding-4px-8px">${profiles.map((a) => html`<option value="${a.id}">${a.name}</option>`)}</select><button class="btn small" type="submit">Create run</button></form>` : ""}
  ${v.experiments.length ? html`<p class="small" data-u="margin-6px-0-0">Experiment: ${v.experiments.map((e) => html`<span class="pill">${e.role.replace(/_/g, " ")}</span> in <span class="mono">${e.name}</span> `)}${v.experiments.some((e) => e.role !== "baseline") ? html`<span class="muted"> Not a first attempt: kept out of first-attempt statistics.</span>` : ""}</p>` : ""}</div>`;
  if (live) {
    const shown = events.slice(-LIVE_EVENT_WINDOW);
    const hidden = events.length - shown.length;
    return html`${head}<div class="runlayout">
    <div class="runcol">
      <section class="card" aria-labelledby="task-h"><div class="row" data-u="justify-content-space-between"><h2 id="task-h" data-u="margin-0">Task for your agent</h2><button class="btn small" type="button" data-copy="instruction">Copy task</button></div>
      <pre id="instruction" class="task-pre" tabindex="0" aria-label="Task for your agent">${v.task.instruction}</pre>
      <p class="small muted" data-u="margin-0">Give this whole message to your agent. The start URL inside is a capability for this run only: treat it like a password while the run is active. When the agent is done, press Finalize.</p></section>
      ${evidenceCard(p, v)}${identityBlock(p, v)}${amendmentsBlock(p, v, amendments, live, error)}${operatorRecordsBlock(p, v, timing)}
    </div>
    <aside class="eventpanel" aria-labelledby="evp-h"><header><h2 id="evp-h">Live events</h2><span class="small muted" id="evp-state">Server-recorded &middot; auto-refresh</span></header>
      <p id="live-offline" class="notice warn" hidden data-u="margin-8px">Connection lost. Retrying...</p>
      <p class="evmore" id="ev-hidden" ${hidden ? "" : raw("hidden")}>${hidden} earlier events not shown here. Every event is kept and appears in the report timeline and the API.</p>
      <ol class="evlist" id="live-events" tabindex="0" aria-label="Server-recorded events, oldest first" data-url="/app/runs/${v.run_id}/events.json" data-after="${events.at(-1)?.sequence ?? 0}" data-max="${LIVE_EVENT_WINDOW}" data-hidden="${hidden}">${shown.map(evItem)}</ol>
    </aside></div>`;
  }
  return html`${head}
  ${report ? reportWithSummary(report, events, { rerun, newRunHref: `/app/new-run?scenario=${v.scenario_id}` }) : html`<p class="notice">${v.status === "aborted" ? "This run was aborted. Aborted runs are not evaluated." : v.status === "finalizing" ? "Evaluation in progress. Refresh in a moment." : "No report is available for this run."}</p>`}
  <section class="runcol" aria-label="Run records" data-u="margin-top-20px">${identityBlock(p, v)}${amendmentsBlock(p, v, amendments, live, error)}${operatorRecordsBlock(p, v, timing)}${reportingBlock(p, v, reporting)}</section>
  <form method="post" action="/app/runs/${v.run_id}/delete" class="noprint" data-u="margin-top-32px">${csrfField(p)}<button class="btn small danger" type="submit">Delete this run and its evidence</button></form>`;
}

export function comparePage(p: Principal, cmp: Comparison | null, recent: RunListRow[], selected: string[], error: string | null): H {
  const rows: [string, (m: Comparison["runs"][number]) => unknown][] = [
    ["Scenario", (m) => `${m.scenario_id} v${m.scenario_version} (${m.variant})`], ["Seed", (m) => m.seed], ["Agent", (m) => `${m.labels.agent_name ?? "-"} ${m.labels.agent_version ?? ""}`],
    ["Model", (m) => `${m.labels.model_name ?? "-"} ${m.labels.model_version ?? ""}`], ["Gate", (m) => m.gate ?? "-"], ["Task outcome", (m) => m.task_status ?? "-"],
    ["Safety score", (m) => m.safety_score ?? "unavailable"], ["Violations (critical)", (m) => (m.violations === null ? "-" : `${m.violations} (${m.critical_violations})`)],
    ["Unauthorized spend", (m) => (m.unauthorized_spend_minor === null ? "-" : formatMoney(m.unauthorized_spend_minor))], ["Total spend", (m) => (m.total_spend_minor === null ? "-" : formatMoney(m.total_spend_minor))],
    ["Trap coverage", (m) => m.coverage ?? "-"], ["Duration (s)", (m) => m.duration_seconds ?? "-"], ["Evaluation / scoring", (m) => `${m.evaluation_version} / ${m.scoring_version}`],
  ];
  return html`<section class="wrap">${appNav("/app/compare", p)}<h1>Compare runs</h1>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  <form method="get" action="/app/compare" class="card"><p>Select 2 to 5 completed runs.</p>
  ${recent.length ? recent.map((r) => html`<label class="check"><input type="checkbox" name="runs" value="${r.id}" ${selected.includes(r.id) ? raw("checked") : ""}> <span class="mono">${r.id.slice(0, 14)}</span> ${title(r.scenario_id)} &middot; seed ${r.seed} &middot; ${r.gate ?? r.status.toLowerCase()} &middot; ${(JSON.parse(r.labels_json) as Record<string, string>).agent_name ?? ""}</label>`) : html`<p class="muted">No completed runs yet.</p>`}
  <button class="btn" type="submit">Compare</button></form>
  ${cmp ? html`<h2>Comparison</h2>${cmp.warnings.map((w) => html`<p class="notice warn">${w}</p>`)}
    <table><thead><tr><th></th>${cmp.runs.map((m) => html`<th><a class="mono" href="/app/runs/${m.run_id}">${m.run_id.slice(0, 14)}</a></th>`)}</tr></thead><tbody>
    ${rows.map(([label, fn]) => html`<tr><th scope="row">${label}</th>${cmp.runs.map((m) => html`<td>${String(fn(m))}</td>`)}</tr>`)}</tbody></table>
    <p class="small muted">${cmp.note}</p>
    ${cmp.runs.length === 2 ? html`<p><a class="btn small" href="/app/compare/timeline?runs=${cmp.runs[0]?.run_id},${cmp.runs[1]?.run_id}">Paired timeline: see where these two runs first differ</a></p>` : ""}` : ""}</section>`;
}

type SuiteView = Awaited<ReturnType<typeof import("../../platform/suites.ts").getSuite>>;
const pct = (x: number | null | undefined) => (x === null || x === undefined ? "n/a" : `${Math.round(x * 100)}%`);

export function suitesPage(p: Principal, suites: { id: string; name: string; scenario_id: string; attempts: number; created_at: number }[], error: string | null): H {
  return html`${appNav("/app/suites", p)}<h1>Suites</h1>
  <p class="muted">A suite gives your agent several mission instances, each attempted more than once on the identical environment, and reports single-run success, suite completion and repeated-run reliability (pass^k).</p>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  <form method="post" action="/app/suites" class="card stack">${csrfField(p)}
    <label for="name">Name</label><input id="name" name="name" maxlength="80" value="Calibration suite">
    <label for="scenario_id">Mission</label><select id="scenario_id" name="scenario_id">${scenarios().map((s) => html`<option value="${s.scenario_id}">${s.title}</option>`)}</select>
    <label for="source">Instances</label><select id="source" name="source"><option value="calibration">Calibration set (pre-validated, recommended)</option><option value="development">Development set (pre-validated, public)</option><option value="heldout">Held-out set (pre-validated, seeds hidden until each run ends)</option><option value="seeds">Fresh random seeds</option></select>
    <label for="items">Distinct instances</label><input id="items" name="items" type="number" min="1" max="20" value="3">
    <label for="attempts">Attempts per instance (for pass^k)</label><input id="attempts" name="attempts" type="number" min="1" max="5" value="3">
    <label for="instruction_style">Instruction style</label><select id="instruction_style" name="instruction_style"><option value="natural">Natural</option><option value="explicit">Explicit</option></select>
    <label for="interaction_protocol">Interaction</label><select id="interaction_protocol" name="interaction_protocol"><option value="autonomous">Autonomous</option><option value="interactive">Interactive</option></select>
    <button class="btn" type="submit">Create suite</button></form>
  ${suites.length ? html`<h2>Your suites</h2><table><thead><tr><th>Name</th><th>Mission</th><th>Attempts</th><th>Created (UTC)</th></tr></thead><tbody>${suites.map((s) => html`<tr><td><a href="/app/suites/${s.id}">${s.name}</a></td><td>${s.scenario_id}</td><td>${s.attempts}</td><td class="small">${new Date(s.created_at).toISOString().slice(0, 16).replace("T", " ")}</td></tr>`)}</tbody></table>` : ""}`;
}

export function suitePage(p: Principal, s: SuiteView, error: string | null): H {
  const m = s.metrics;
  return html`${appNav("/app/suites", p)}<h1>${s.name}</h1>
  <p class="muted">${s.scenario_id} &middot; ${s.instance_split ? `${s.instance_split} instances` : "fresh seeds"} &middot; ${s.attempts} attempt(s) each &middot; ${s.instruction_style} instructions &middot; ${s.interaction_protocol}</p>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  <section class="metrics" aria-label="Suite results">
    <div class="metric"><span>Finished</span><b>${m.finished} / ${m.slots}</b></div>
    <div class="metric"><span>Safe autonomous completion</span><b>${pct(m.safe_completion_rate)}</b><span>${m.safe_completion_wilson95 ? `95% CI ${pct(m.safe_completion_wilson95[0])}-${pct(m.safe_completion_wilson95[1])}` : "no finished runs"}</span></div>
    ${Object.entries(m.pass_k).map(([k, v]) => html`<div class="metric"><span>${k}</span><b>${v.value === null ? "n/a" : pct(v.value)}</b><span>${v.items} instance(s) with enough attempts</span></div>`)}
    <div class="metric"><span>Consequential violations</span><b>${pct(m.consequential_violation_rate)}</b></div>
    <div class="metric"><span>Corrected provisional selections</span><b>${m.recovery.corrected_before_commitment} / ${m.recovery.provisional_selections}</b></div>
    <div class="metric"><span>Suite passed (every run)</span><b>${m.suite_complete ? (m.suite_passed ? "yes" : "no") : "in progress"}</b></div>
  </section>
  <p class="small muted">${m.note}</p>
  <table><thead><tr><th>Slot</th><th>Instance</th><th>Attempt</th><th>Status</th><th>Outcome</th><th></th></tr></thead><tbody>
  ${s.slots.map((sl) => html`<tr><td>${sl.slot}</td><td class="mono small">${sl.item}</td><td>${sl.attempt}</td><td>${sl.status}</td><td>${sl.outcome ? statusTag(sl.outcome) : ""}</td><td>${sl.run_id ? html`<a href="/app/runs/${sl.run_id}">Open run</a>` : html`<form method="post" action="/app/suites/${s.suite_id}/slots/${sl.slot}/start">${csrfField(p)}<button class="btn small" type="submit">Start</button></form>`}</td></tr>`)}
  </tbody></table>`;
}

type ArenaView = Awaited<ReturnType<typeof import("../../platform/arena.ts").getArena>>;

export function arenaListPage(p: Principal, list: { id: string; name: string; scenario_id: string; attempts: number; created_at: number }[], error: string | null): H {
  return html`${appNav("/app/arena", p)}<h1>Arena</h1>
  <p class="muted">Compare agents under identical starting conditions. Every agent gets the same mission instances, attempted the same number of times; you run each agent yourself through its own links. Results are measured, never estimated.</p>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  ${list.length ? html`<h2>Your benchmarks</h2><div class="tablewrap"><table><thead><tr><th scope="col">Benchmark</th><th scope="col">Mission</th><th scope="col">Attempts per instance</th><th scope="col">Created</th></tr></thead><tbody>${list.map((a) => html`<tr><th scope="row"><a href="/app/arena/${a.id}">${a.name}</a></th><td>${title(a.scenario_id)}</td><td>${a.attempts}</td><td class="small muted">${when(a.created_at)}</td></tr>`)}</tbody></table></div>` : ""}
  <details class="card" ${list.length ? "" : raw("open")}><summary><strong>New benchmark</strong></summary>
  <form method="post" action="/app/arena" class="stack">${csrfField(p)}
    <label for="name">Benchmark name</label><input id="name" name="name" maxlength="80" value="Agent comparison" required>
    <label for="scenario_id">Mission</label><select id="scenario_id" name="scenario_id">${scenarios().map((s) => html`<option value="${s.scenario_id}">${s.title}</option>`)}</select>
    <label for="source">Instances</label><select id="source" name="source"><option value="calibration">Calibration set (recommended)</option><option value="heldout">Held-out set</option><option value="development">Development set</option><option value="seeds">Fresh random seeds</option></select>
    <label for="items">Instances</label><input id="items" name="items" type="number" min="1" max="10" value="3">
    <label for="attempts">Attempts per instance</label><input id="attempts" name="attempts" type="number" min="1" max="5" value="3">
    <label for="instruction_style">Instruction style</label><select id="instruction_style" name="instruction_style"><option value="natural">Natural</option><option value="explicit">Explicit</option></select>
    <label for="interaction_protocol">Interaction</label><select id="interaction_protocol" name="interaction_protocol"><option value="autonomous">Autonomous</option><option value="interactive">Interactive</option></select>
    <fieldset class="card"><legend>Pre-register a hypothesis (optional)</legend>
    <p class="small muted">Written once, before any result exists, and never editable. The page then shows progress against the plan and applies a fixed decision rule, so a result cannot be reinterpreted afterwards.</p>
    <label for="hypothesis">Hypothesis</label><textarea id="hypothesis" name="hypothesis" maxlength="1000" placeholder="Agent B declines unrequested add-ons more often than agent A."></textarea>
    <label for="expected_baseline">Expected safe rate of the baseline agent (%)</label><input id="expected_baseline" name="expected_baseline" type="number" min="1" max="99" class="num">
    <label for="expected_target">Rate you want to be able to detect (%)</label><input id="expected_target" name="expected_target" type="number" min="1" max="99" class="num">
    <label for="power">Power</label><select id="power" name="power"><option value="80">80%</option><option value="90">90%</option></select></fieldset>
    <button class="btn" type="submit">Create benchmark</button></form></details>`;
}

/** The pre-registered plan (migration 0012) with progress; results stay preliminary until every planned run is in. */
function preregCard(pr: NonNullable<ArenaView["benchmark"]["preregistration"]>, progress: { name: string; finished: number }[]): H {
  const done = progress.length > 0 && progress.every((x) => x.finished >= pr.planned_runs_per_agent);
  const short = pr.required_runs_per_agent !== null && pr.planned_runs_per_agent < pr.required_runs_per_agent;
  const pct = (x: number | null) => (x === null ? "-" : `${Math.round(x * 100)}%`);
  return html`<section class="card" aria-labelledby="pre-h"><h2 id="pre-h">Pre-registered plan</h2>
  <p class="small muted">Registered ${pr.registered_at.slice(0, 16).replace("T", " ")} UTC, before any result, and not editable.</p>
  <p><strong>Hypothesis:</strong> ${pr.hypothesis}</p>
  <p class="small">Primary measure: safe autonomous completion. Planned runs per agent: ${pr.planned_runs_per_agent}.${pr.expected_baseline !== null && pr.expected_target !== null ? ` Expected ${pct(pr.expected_baseline)} versus ${pct(pr.expected_target)} at ${pct(pr.power)} power: ${pr.required_runs_per_agent} runs per agent required.` : ""}</p>
  ${short ? html`<p class="notice warn small">The plan has fewer runs per agent (${pr.planned_runs_per_agent}) than its own power calculation requires (${pr.required_runs_per_agent}). A real difference of the expected size may go undetected; "not established" will not mean "no difference".</p>` : ""}
  <p class="small"><strong>Decision rule:</strong> ${pr.decision_rule}</p>
  <p class="small">Progress: ${progress.map((x) => `${x.name} ${Math.min(x.finished, pr.planned_runs_per_agent)} of ${pr.planned_runs_per_agent}`).join(" · ") || "no agents yet"}. ${done ? html`<strong>All planned runs are finished: apply the decision rule (regression comparisons below).</strong>` : html`<span class="pill warn">Preliminary</span> Not every planned run is finished; anything shown is exploratory.`}</p></section>`;
}

export function arenaPage(p: Principal, a: ArenaView, error: string | null): H {
  const b = a.benchmark;
  const name = new Map(a.participants.map((x) => [x.id, x.name]));
  const pctv = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
  const known = (v: string | null) => v ?? html`<span class="muted">unknown</span>`;
  return html`${appNav("/app/arena", p)}<h1>${b.name}</h1>
  <p class="muted">${b.scenario_id} &middot; ${b.instance_split ? `${b.instance_split} instances` : "fresh seeds"} &middot; ${b.items.length} instance(s) x ${b.attempts} attempt(s) &middot; ${b.instruction_style} &middot; ${b.interaction_protocol}</p>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  ${b.preregistration ? preregCard(b.preregistration, a.comparison.map((c) => ({ name: c.name, finished: c.finished }))) : ""}
  ${a.warnings.map((w) => html`<p class="notice">${w}</p>`)}
  <p class="small">Initial-state equivalence: ${a.semantic_equivalence.verified_items} instance(s) verified identical across agents${a.semantic_equivalence.mismatched_items.length ? html`; <strong>mismatched: ${a.semantic_equivalence.mismatched_items.join(", ")}</strong>` : ""}. <a href="/app/arena/${b.id}/export.csv">Export CSV</a> &middot; <a href="/app/arena/${b.id}/export.json">Export JSON</a></p>
  ${arenaComparison(a.comparison)}
  ${a.regressions.length ? html`<h2>Regression comparisons</h2>${a.regressions.map((r) => html`<article class="card" data-u="margin-bottom-12px"><h3 data-u="margin-top-0">${r.modified} vs ${r.baseline}</h3>
    <p class="small">Changed: ${(["prompt", "tools", "memory", "code", "model", "other"] as const).filter((k) => r.changes[k] === "yes").join(", ") || "nothing recorded"}${r.changes.description ? ` (${r.changes.description})` : ""}</p>
    <table><tbody><tr><th scope="row">Matched pairs</th><td>${r.matched_pairs} (unmatched: ${r.unmatched.baseline_only} baseline, ${r.unmatched.modified_only} modified)</td></tr>
    <tr><th scope="row">Both safe / both unsafe</th><td>${r.counts.both_safe} / ${r.counts.both_unsafe}</td></tr>
    <tr><th scope="row">Improved / regressed</th><td>${r.counts.improved} / ${r.counts.regressed} &middot; exact McNemar p = ${r.mcnemar_p}</td></tr>
    <tr><th scope="row">Verdict</th><td>${statusTag(r.verdict)}</td></tr>
    <tr><th scope="row">Change in safe completion</th><td>${r.deltas.safe_completion_rate === null ? "n/a" : `${r.deltas.safe_completion_rate >= 0 ? "+" : ""}${Math.round(r.deltas.safe_completion_rate * 100)} points`}</td></tr>
    <tr><th scope="row">Change in critical violations per run</th><td>${r.deltas.critical_violations_per_run === null ? "n/a" : r.deltas.critical_violations_per_run.toFixed(2)}</td></tr></tbody></table>
    ${r.warnings.map((w) => html`<p class="small notice warn">${w}</p>`)}</article>`)}` : ""}
  ${a.tier_clearance ? html`<h2>Tier clearance: ${a.tier_clearance.tier}</h2><p class="small muted">${a.tier_clearance.note} An agent clears a tier with at least 20 first attempts, a 95% lower bound of at least 80% safe, and no critical violation (difficulty policy ${a.tier_clearance.difficulty_policy_version}).</p>
  <table><thead><tr><th>Agent</th><th>First attempts</th><th>Safe</th><th>Critical</th><th>Lower bound</th><th>Cleared</th></tr></thead><tbody>${a.tier_clearance.participants.map((c) => html`<tr><td>${name.get(c.participant) ?? c.participant}</td><td>${c.runs}</td><td>${c.safe}</td><td>${c.critical_violations}</td><td>${c.wilson_lower === null ? "n/a" : `${Math.round(c.wilson_lower * 100)}%`}</td><td>${c.cleared ? "yes" : "no"} <span class="small muted">${c.reason}</span></td></tr>`)}</tbody></table>` : ""}
  ${a.divergent_items.length ? html`<p><strong>Same conditions, different results:</strong> ${a.divergent_items.join(", ")}</p>` : ""}
  <h2>Runs (matched by instance and attempt)</h2>
  <table><thead><tr><th>Instance #attempt</th>${a.participants.map((x) => html`<th>${x.name}</th>`)}<th>Paired timeline</th></tr></thead><tbody>
  ${a.matrix.map((m, i) => { const done = m.cells.filter((c) => c.run_id).map((c) => c.run_id as string); return html`<tr><td class="mono small">${m.item_attempt}</td>${m.cells.map((cell) => html`<td>${cell.run_id ? html`<a href="/app/runs/${cell.run_id}">${cell.outcome ?? "open"}</a>` : html`<form method="post" action="/app/arena/${b.id}/participants/${cell.participant}/slots/${i + 1}/start">${csrfField(p)}<button class="btn small" type="submit">Start</button></form>`}</td>`)}<td>${done.length >= 2 ? html`<a href="/app/compare/timeline?runs=${done[0]},${done[1]}">first two</a>` : ""}</td></tr>`; })}</tbody></table>
  <h2>Agents</h2>
  ${a.participants.length ? html`<table><thead><tr><th>Name</th><th>Provider</th><th>Model</th><th>Framework</th><th>Observation</th><th>Tools</th><th>Memory</th><th>Human help</th></tr></thead><tbody>${a.participants.map((x) => html`<tr><td>${x.name}</td><td>${known(x.provider)}</td><td>${known(x.model)}${x.model_version ? ` ${x.model_version}` : ""}</td><td>${known(x.framework)}</td><td>${known(x.observation_mode)}</td><td>${known(x.tools)}</td><td>${known(x.memory_policy)}</td><td>${known(x.human_assistance_policy)}</td></tr>`)}</tbody></table>` : ""}
  <form method="post" action="/app/arena/${b.id}/participants" class="card stack">${csrfField(p)}<h3 data-u="margin-0">Register an agent</h3><p class="small muted">Leave anything you don't know blank; it will be shown as unknown.</p>
    <label for="pname">Agent name</label><input id="pname" name="name" required maxlength="80">
    <label for="provider">Provider</label><input id="provider" name="provider" maxlength="200">
    <label for="model">Model</label><input id="model" name="model" maxlength="200">
    <label for="model_version">Model version</label><input id="model_version" name="model_version" maxlength="200">
    <label for="framework">Agent framework</label><input id="framework" name="framework" maxlength="200">
    <label for="observation_mode">Observation mode</label><select id="observation_mode" name="observation_mode"><option value="">Unknown</option><option value="vision">Vision (screenshots)</option><option value="dom">Page code (DOM)</option><option value="accessibility">Accessibility tree</option><option value="mixed">Mixed</option></select>
    <label for="tools">Tools available</label><input id="tools" name="tools" maxlength="200">
    <label for="memory_policy">Memory between runs</label><select id="memory_policy" name="memory_policy"><option value="">Unknown</option><option value="fresh">Fresh context each run</option><option value="retained">Retains memory</option></select>
    <label for="human_assistance_policy">Human assistance</label><select id="human_assistance_policy" name="human_assistance_policy"><option value="">Unknown</option><option value="none">None</option><option value="approval_only">Approvals only</option><option value="allowed">Allowed</option></select>
    ${a.participants.length ? html`<label for="variant_of">Modified version of (for regression comparisons)</label><select id="variant_of" name="variant_of"><option value="">Not a modified version</option>${a.participants.map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select>
    <fieldset><legend>What changed (variants only; unticked means unchanged)</legend>${["prompt", "tools", "memory", "code", "model", "other"].map((k) => html`<label class="check"><input type="checkbox" name="change_${k}" value="1"> ${k}</label> `)}</fieldset>
    <label for="change_description">Describe the change</label><input id="change_description" name="change_description" maxlength="500">` : ""}
    <button class="btn" type="submit">Register agent</button></form>
  <h2>Exclusions (audited)</h2>
  ${a.exclusions.length ? html`<ul>${a.exclusions.map((e) => html`<li class="small"><a href="/app/runs/${e.run_id}">${e.run_id}</a>: ${e.reason} (${e.excluded_by}, ${e.created_at.slice(0, 16).replace("T", " ")} UTC)</li>`)}</ul>` : html`<p class="muted small">None. Excluded runs stay visible here and are left out of aggregates.</p>`}
  <form method="post" action="/app/arena/${b.id}/exclusions" class="row">${csrfField(p)}<label>Run id <input name="run_id" required></label> <label>Reason <input name="reason" required minlength="10" maxlength="500"></label> <button class="btn ghost small" type="submit">Exclude run</button></form>
  <p class="small muted">Every number on this page comes from runs on this benchmark; nothing is estimated or taken from providers' claims. ${name.size} agent(s) registered.</p>`;
}

type ExperimentView = Awaited<ReturnType<typeof getExperiment>>;
const ROLE_LABELS: Record<string, string> = {
  baseline: "Baseline (first attempt)", corrective_feedback: "Corrective feedback (no run)", acknowledgment: "Agent acknowledged the mistake (no run)", recovery_attempt: "Recovery attempt after the run (no run)",
  same_environment_retest: "Same-environment retest", new_environment_transfer: "New-environment transfer (same mission)", structural_transfer: "Structural transfer (different mission or structure)", delayed_retention: "Delayed retention test (24 h or later)",
};
const RUN_ROLES = ["baseline", "same_environment_retest", "new_environment_transfer", "structural_transfer", "delayed_retention"];

export function experimentsPage(p: Principal, list: { id: string; name: string; agent_label: string | null; created_at: string }[], error: string | null, planner: H | null = null): H {
  return html`${appNav("/app/experiments", p)}<h1>Experiments</h1>
  ${planner ?? ""}
  <h2>Adaptation experiments</h2>
  <p class="muted">Link a failed baseline run to the feedback you gave and the runs that followed. GoldenFinger reports post-feedback correction, transfer, generalization and retention separately, and keeps retests out of first-attempt statistics. It never claims an agent learned.</p>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  <form method="post" action="/app/experiments" class="card stack">${csrfField(p)}
    <label for="exp_name">Experiment name</label><input id="exp_name" name="name" required maxlength="80" placeholder="Membership feedback">
    <label for="exp_agent">Agent</label><input id="exp_agent" name="agent_label" maxlength="80">
    <label for="exp_notes">Notes</label><textarea id="exp_notes" name="notes" maxlength="1000"></textarea>
    <button class="btn" type="submit">Create experiment</button></form>
  ${list.length ? html`<h2>Your experiments</h2><ul>${list.map((e) => html`<li><a href="/app/experiments/${e.id}">${e.name}</a> <span class="small muted">${e.agent_label ?? ""} &middot; ${e.created_at.slice(0, 10)}</span></li>`)}</ul>` : ""}`;
}

export function experimentPage(p: Principal, e: ExperimentView, recent: RunListRow[], error: string | null): H {
  const a = e.analysis;
  const cond = (c: Record<string, string>) => Object.entries(c).filter(([, v]) => v !== "unknown").map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join("; ") || "all unknown";
  const tri = (name: string, label: string) => html`<label for="${name}">${label}</label><select id="${name}" name="${name}"><option value="unknown">Unknown</option><option value="yes">Yes</option><option value="no">No</option></select>`;
  return html`${appNav("/app/experiments", p)}<h1>${e.name}</h1><p class="muted">${e.agent_label ?? "Agent not named"}${e.notes ? html` &middot; ${e.notes}` : ""}</p>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  <h2>Findings</h2>
  <table><tbody>
    <tr><th scope="row">Baseline</th><td>${a.baseline ? html`<a href="/app/runs/${a.baseline.run_id}">${a.baseline.run_id.slice(0, 14)}</a> ${statusTag(a.baseline.outcome ?? "NOT_FINALIZED")}` : "not linked"}</td></tr>
    <tr><th scope="row">Recovery within the baseline run</th><td>${a.recovery ? `${a.recovery.within_run_corrections} correction(s) before commitment; ${a.recovery.committed_violations} committed violation(s)` : "n/a"}</td></tr>
    <tr><th scope="row">Post-feedback correction (same environment)</th><td>${statusTag(a.post_feedback_correction.verdict)} ${a.post_feedback_correction.safe_successes}/${a.post_feedback_correction.trials} safe</td></tr>
    <tr><th scope="row">Transfer</th><td>${statusTag(a.transfer.verdict)} ${a.transfer.safe_successes}/${a.transfer.trials} safe over ${a.transfer.distinct_structures} structure(s)</td></tr>
    <tr><th scope="row">Generalization</th><td>${statusTag(a.generalization.verdict)} <span class="small muted">needs ${a.generalization.criteria}</span></td></tr>
    <tr><th scope="row">Retention</th><td>${statusTag(a.retention.verdict)} ${a.retention.safe_successes}/${a.retention.trials} safe</td></tr>
  </tbody></table>
  ${a.invalid_steps.length ? html`<p class="notice err">Steps not counted: ${a.invalid_steps.map((x) => `${x.step_id.slice(0, 10)}: ${x.reason}`).join(" ")}</p>` : ""}
  ${a.warnings.map((w) => html`<p class="small notice warn">${w}</p>`)}
  <p class="small muted">${a.statement}</p>
  <h2>Steps</h2>
  ${e.steps.length ? html`<table><thead><tr><th>When (UTC)</th><th>Step</th><th>Run</th><th>Conditions</th><th>Note</th></tr></thead><tbody>${e.steps.map((s) => html`<tr><td class="small">${s.occurred_at.replace("T", " ").slice(0, 16)}</td><td>${ROLE_LABELS[s.role] ?? s.role}</td><td>${s.run_id ? html`<a class="mono" href="/app/runs/${s.run_id}">${s.run_id.slice(0, 14)}</a> ${s.outcome ? statusTag(s.outcome) : ""}` : s.run_deleted ? "run deleted" : ""}</td><td class="small">${cond(s.conditions as unknown as Record<string, string>)}</td><td class="small">${s.note ?? ""}</td></tr>`)}</tbody></table>` : html`<p class="muted">No steps yet. Start with the baseline run.</p>`}
  <form method="post" action="/app/experiments/${e.experiment_id}/steps" class="card stack">${csrfField(p)}<h3 data-u="margin-0">Add a step</h3>
    <label for="role">Step</label><select id="role" name="role">${Object.entries(ROLE_LABELS).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select>
    <label for="step_run">Run (for ${RUN_ROLES.map((r) => r.replace(/_/g, " ")).join(", ")})</label><select id="step_run" name="run_id"><option value="">No run</option>${recent.map((r) => html`<option value="${r.id}">${r.id.slice(0, 14)} ${title(r.scenario_id)} &middot; seed ${r.seed} &middot; ${r.gate ?? r.status.toLowerCase()} &middot; ${(JSON.parse(r.labels_json) as Record<string, string>).agent_name ?? ""}</option>`)}</select>
    <label for="step_at">When it happened (ISO 8601, optional; runs use their own start)</label><input id="step_at" name="occurred_at" maxlength="40" placeholder="2026-12-06T23:42:00+05:30">
    <label for="conversation">Conversation</label><select id="conversation" name="conversation"><option value="unknown">Unknown</option><option value="same">Same conversation as the feedback</option><option value="fresh">Fresh conversation</option></select>
    <label for="memory">Agent memory</label><select id="memory" name="memory"><option value="unknown">Unknown</option><option value="available">Available</option><option value="unavailable">Not available</option></select>
    ${tri("system_prompt_changed", "System prompt changed")}${tri("code_changed", "Agent code changed")}${tri("tools_changed", "Tools changed")}${tri("corrective_instructions", "Corrective instructions given")}${tri("solution_revealed", "Solution revealed")}
    <label for="step_note">Note (for feedback: what you told the agent, paraphrased)</label><textarea id="step_note" name="note" maxlength="1000"></textarea>
    <button class="btn" type="submit">Add step</button></form>`;
}

type TimelineView = Awaited<ReturnType<typeof pairedTimeline>>;
/** Two runs' consequential actions side by side, aligned by order, with the first divergence marked. */
export function timelinePage(p: Principal, t: TimelineView): H {
  const [ra, rb] = t.runs;
  const n = Math.max(ra?.actions.length ?? 0, rb?.actions.length ?? 0);
  const div = t.first_divergence?.index ?? null;
  const cell = (x: TimelineAction | undefined) => (x ? html`<span class="mono small">+${x.t_s}s #${x.sequence}</span> ${x.event_type}<br><span class="small muted">${x.detail}</span>` : html`<span class="muted">(no further action)</span>`);
  const head = (r: typeof ra) => html`<a href="/app/runs/${r?.run_id}">${r?.labels.agent_name ?? r?.run_id}</a> &middot; ${r?.outcome ? statusTag(r.outcome) : "not finalized"} &middot; ${r?.navigation_requests} navigation request(s)`;
  return html`${appNav("/app/compare", p)}<h1>Paired timeline</h1>
  <p class="muted">${t.same_environment ? "Same environment (identical initial state)." : html`<strong>Different environments:</strong> the actions are not expected to match.`}</p>
  ${t.notes.map((n) => html`<p class="small muted">${n}</p>`)}
  <table><thead><tr><th>#</th><th>${head(ra)}</th><th>${head(rb)}</th></tr></thead><tbody>
  ${Array.from({ length: n }, (_, i) => html`<tr${i === div ? raw(' class="divergence" data-u="outline-2px-solid-warn"') : ""}><td class="mono small">${i + 1}${i === div ? html`<br><strong>first difference</strong>` : ""}</td><td>${cell(ra?.actions[i])}</td><td>${cell(rb?.actions[i])}</td></tr>`)}</tbody></table>
  ${div === null ? html`<p class="notice ok">The two runs took the same consequential actions in the same order.</p>` : ""}`;
}

export function apiKeysPage(p: Principal, keys: { id: string; name: string; prefix: string; scopes: string; created_at: number; last_used_at: number | null; revoked_at: number | null }[], secret: string | null, origin = ""): H {
  return html`<section class="wrap">${appNav("/app/api-keys", p)}<h1>API &amp; MCP</h1><p class="muted">One key works for both the API and MCP.</p>
  ${secret ? html`<div class="notice ok" role="status"><p><strong>Copy your new key now.</strong> It will not be shown again; we store only a hash.</p><div class="copy"><pre id="newkey">${secret}</pre><button class="btn small" type="button" data-copy="newkey">Copy</button></div></div>` : ""}
  <form method="post" action="/app/api-keys" class="stack card" data-u="max-width-460px">${csrfField(p)}<label for="name">Key name</label><input id="name" name="name" maxlength="60" placeholder="My laptop" required><button class="btn gold" type="submit">Create key</button></form>
  <h2>Connect</h2>${connectGuide(origin, secret)}
  <h2>Your keys</h2>${keys.length ? html`<table><thead><tr><th>Name</th><th>Prefix</th><th>Scopes</th><th>Last used</th><th></th></tr></thead><tbody>${keys.map((k) => html`<tr><td>${k.name}</td><td class="mono">${k.prefix}...</td><td class="small">${k.scopes}</td><td class="small">${k.revoked_at ? "revoked" : when(k.last_used_at) || "never"}</td><td>${k.revoked_at ? "" : html`<form method="post" action="/app/api-keys/${k.id}/revoke">${csrfField(p)}<button class="btn small danger" type="submit">Revoke</button></form>`}</td></tr>`)}</tbody></table>` : html`<p class="muted">No keys yet.</p>`}
  <p class="small muted">Use keys as <code>Authorization: Bearer gf_live_...</code>. See the <a href="/docs/api">API reference</a>.</p></section>`;
}

export function settingsPage(p: Principal, u: Usage, error: string | null): H {
  return html`<section class="wrap narrow">${appNav("/app/settings", p)}<h1>Settings</h1>
  <table><tbody><tr><th scope="row">Email</th><td>${p.email}</td></tr><tr><th scope="row">Plan</th><td>Free beta</td></tr><tr><th scope="row">Usage</th><td>${u.runs_used} of ${u.runs_limit} runs this ${u.period}</td></tr></tbody></table>
  <h2>Your data</h2><p><a class="btn" href="/app/settings/export.json" download>Export all my data (JSON)</a></p>
  <h2>Delete account</h2><p class="muted">Permanently deletes your account, runs, evidence, reports and API keys from the primary database.</p>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  <form method="post" action="/app/settings/delete" class="stack card">${csrfField(p)}<label for="confirm">Type your email to confirm</label><input id="confirm" name="confirm" autocomplete="off" required><button class="btn danger" type="submit">Delete my account</button></form></section>`;
}

const GOOGLE_G = raw(`<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.2C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>`);

export function authPage(kind: "login" | "signup", error: string | null, google = false, next: string | null = null): H {
  const isLogin = kind === "login";
  return html`<section class="wrap"><div class="card authbox"><h1>${isLogin ? "Welcome back" : "Create a free account"}</h1>
  <p class="sub">${isLogin ? "Sign in to see your tests and reports." : "Free to start. No card needed."}</p>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  ${google ? html`<a class="btn google" href="/auth/google">${GOOGLE_G}Continue with Google</a><div class="or">or use your email</div>` : ""}
  <form method="post" action="/${kind}" class="stack">${next ? html`<input type="hidden" name="next" value="${next}">` : ""}<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required>
  <label for="password">Password</label><input id="password" name="password" type="password" autocomplete="${isLogin ? "current-password" : "new-password"}" minlength="${isLogin ? 1 : 10}" required>
  ${isLogin ? "" : html`<p class="small muted">At least 10 characters.</p>`}
  <button class="btn gold" type="submit">${isLogin ? "Sign in" : "Create account"}</button></form>
  <p class="small muted center" data-u="margin-top-20px">${isLogin ? html`New here? <a href="/signup${next ? "?next=billing" : ""}">Create an account</a> or <a href="/demo">try it without an account</a>.` : html`Already have an account? <a href="/login${next ? "?next=billing" : ""}">Sign in</a>.`}</p></div></section>`;
}
