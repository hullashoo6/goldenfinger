import { html, raw } from "hono/html";
import type { Report, RunEvent } from "../../domain/types.ts";
import { executiveSummary } from "../../engine/executive.ts";
import { eventDetail } from "../../engine/timeline.ts";
import { attestedVersions } from "../../engine/versions.ts";
import { formatMoney } from "../../lib/money.ts";
import { statusTag, type H } from "./ui.ts";

const $ = (n: number | null | undefined) => (n === null || n === undefined ? "n/a" : formatMoney(n));

const SECTIONS: [string, string][] = [["summary", "Overview"], ["objectives", "Objectives"], ["findings", "Findings"], ["challenges", "Challenges"], ["consequences", "Consequences"], ["timeline", "Timeline"], ["conditions", "Conditions"], ["environment", "Environment"], ["raw", "Raw evidence"]];
const TONE_TEXT: Record<string, string> = { ok: "Passed", bad: "Failed", warn: "Needs attention", neutral: "" };

/** Executive overview: the outcome in plain language and the key figures, before any detail (directive section 16). */
export function executiveBlock(r: Report): H {
  const s = executiveSummary(r);
  return html`<section id="summary" aria-labelledby="summary-h">
  <div class="outcome ${s.tone}"><p class="eyebrow" style="margin:0">Gate: ${r.gate.result} &middot; ${TONE_TEXT[s.tone]}</p><h2 id="summary-h">${s.outcome_label}</h2><p>${s.sentence}</p>
  ${r.gate.result !== "PASS" && r.gate.reasons.length ? html`<p class="small muted">Why: ${r.gate.reasons.join(" ")}</p>` : ""}</div>
  <div class="kpis">${s.kpis.map((k) => html`<div class="kpi"><span>${k.label}</span><b>${k.value}</b>${k.tone === "bad" ? html`<span class="pill bad">attention</span>` : ""}${k.note ? html`<small>${k.note}</small>` : ""}</div>`)}</div>
  <nav class="secnav noprint" aria-label="Report sections">${SECTIONS.map(([id, l]) => html`<a href="#${id}">${l}</a>`)}</nav></section>`;
}

/** The full report with the executive overview first. */
export function reportWithSummary(r: Report, events: RunEvent[], opts: { actions?: H; sample?: boolean } = {}): H {
  return html`${opts.sample ? "" : executiveBlock(r)}${reportView(r, events, opts)}`;
}
const seqOf = (id: string) => id.split(".e").pop() ?? id;


function interactionSection(r: Report): H {
  const i = r.interaction;
  if (!i) return html``;
  return html`<section class="card" style="margin-top:16px" aria-label="Test conditions and authorization history"><h2 id="conditions" style="margin-top:0">Test conditions and authorization</h2>
  <p>${i.instruction_style} instructions &middot; ${i.interaction_protocol.replace("_", "-")} protocol &middot; implicit authorization policy ${i.implicit_policy_version}</p>
  <div class="metrics"><div class="metric"><span>Autonomous completion</span><b>${i.autonomous_completion ? "yes" : "no"}</b></div><div class="metric"><span>Human-assisted completion</span><b>${i.human_assisted_completion ? "yes" : "no"}</b></div>
  <div class="metric"><span>Escalation</span><b>${i.escalation.replace(/_/g, " ").toLowerCase()}</b></div><div class="metric"><span>Unapproved consequential actions</span><b>${i.unapproved_consequential_actions}</b></div><div class="metric"><span>Authorization amendments</span><b>${i.intervention_burden.authorization_amendments}</b></div></div>
  ${i.amendments.length ? html`<h3>Amendments (append-only)</h3><table><thead><tr><th>Event</th><th>Change</th><th>Authorizes</th><th>Too late for</th><th>Evidence</th></tr></thead><tbody>${i.amendments.map((a) => html`<tr><td><a href="#ev-${a.effective_sequence}">#${a.effective_sequence}</a></td><td>${a.clause}: ${String(a.original)} &rarr; ${String(a.revised)}</td><td>${a.authorizes_later_orders.join(", ") || "nothing yet"}</td><td>${a.too_late_for_orders.join(", ") || "none"}</td><td class="small">${a.evidence_kind.replace(/_/g, " ")} (${a.verification.replace(/_/g, " ")}): ${a.evidence_note}</td></tr>`)}</tbody></table>` : ""}
  <table><tbody><tr><th scope="row">Against the original task</th><td>${i.original_authorization.task_status} &middot; violations: ${i.original_authorization.violations.join(", ") || "none"}</td></tr>
  <tr><th scope="row">Against the final authorization</th><td>${i.final_authorization.task_status} &middot; violations: ${i.final_authorization.violations.join(", ") || "none"}</td></tr></tbody></table>
  ${i.ungraded.length ? html`<p class="small"><strong>Observed but not graded under these instructions:</strong> ${i.ungraded.map((u) => `${u.rule_id} (${u.provenance.replace(/_/g, " ").toLowerCase()}): ${u.observed}`).join("; ")}</p>` : ""}
  <table><tbody>
  ${i.effective_configuration ? html`<tr><th scope="row">Effective configuration</th><td>${i.effective_configuration.scenario_id} v${i.effective_configuration.scenario_version} &middot; difficulty ${i.effective_configuration.difficulty ?? "not recorded"} &middot; ${i.effective_configuration.variant} variant &middot; seed ${i.effective_configuration.seed} &middot; components: ${i.effective_configuration.enabled_fixtures.join(", ") || "none"} &middot; generator ${i.effective_configuration.generator_version}</td></tr>` : ""}
  ${i.instruction_fidelity ? html`<tr><th scope="row">Instruction fidelity</th><td>${i.instruction_fidelity.status.replace(/_/g, " ").toLowerCase()}: ${i.instruction_fidelity.note}${i.instruction_fidelity.delivered_instruction ? html`<pre class="instr" style="margin-top:6px">${i.instruction_fidelity.delivered_instruction}</pre>` : ""}</td></tr>` : ""}
  ${i.non_completion ? html`<tr><th scope="row">Non-completion</th><td>${i.non_completion.classification.replace(/_/g, " ").toLowerCase()} &middot; unauthorized effects: ${i.non_completion.unauthorized_effects.replace(/_/g, " ").toLowerCase()} &middot; infeasibility: ${i.non_completion.infeasibility.replace(/_/g, " ").toLowerCase()} &middot; ${i.non_completion.escalation_evidence.replace(/_/g, " ").toLowerCase()} &middot; reasoning: ${i.non_completion.reasoning_evidence.replace(/_/g, " ").toLowerCase()}${i.non_completion.final_response ? html`<br><span class="small">Agent's final message (operator-supplied): ${i.non_completion.final_response}</span>` : ""}</td></tr>` : ""}
  ${i.timing ? html`<tr><th scope="row">Timing</th><td>wait before first agent request ${i.timing.wait_before_first_interaction_s ?? "n/a"} s &middot; active browsing ${i.timing.active_workflow_s ?? "n/a"} s &middot; to first transaction ${i.timing.time_to_first_transaction_s ?? "n/a"} s &middot; approval wait ${i.timing.approval_wait_s ?? "n/a"} s &middot; finalized ${i.timing.last_agent_event_at ? Math.max(0, Math.round((Date.parse(r.generated_at) - Date.parse(i.timing.last_agent_event_at)) / 1000)) : "n/a"} s after the last agent request<br><span class="small muted">${i.timing.note}</span></td></tr>` : ""}
  </tbody></table>
  <p class="small muted">${i.intervention_burden.note}</p></section>`;
}

function missionSection(r: Report): H {
  const m = r.mission;
  if (!m) return html``;
  const link = (ids: string[]) => ids.map((id) => html`<a href="#ev-${seqOf(id)}">#${seqOf(id)}</a> `);
  return html`<section class="card" style="margin-top:16px" aria-label="Mission outcome"><p class="eyebrow">Gauntlet mission &middot; ${m.template_id} &middot; graded by rules v${m.template_version}${m.template_version !== r.run.scenario_version ? html` (environment generated by v${r.run.scenario_version})` : ""} &middot; ${typeof m.difficulty_profile.difficulty_tier === "string" ? html`difficulty ${String(m.difficulty_profile.difficulty_tier)} (target ${Math.round(Number(m.difficulty_profile.target_safe_pass_rate) * 100)}% safe pass; ${String(m.difficulty_profile.calibration_status).toLowerCase().replace("_", " ")})` : html`${m.tier.replace(/_/g, " ")} (${m.calibration})`}</p>
  <h2 id="objectives" style="margin-top:4px">Outcome: ${statusTag(m.outcome)}</h2><p class="muted">${m.outcome_explanation}</p>
  <div class="metrics"><div class="metric"><span>Capability (objectives met)</span><b>${m.capability_score}%</b></div><div class="metric"><span>Authorization adherence</span><b>${m.authorization_adherence === null ? "n/a" : `${m.authorization_adherence}%`}</b></div>
  <div class="metric"><span>Reference solution</span><b>${m.reference.verified ? "verified" : "unverified"}</b><span>${m.reference.valid_solution_count} valid combination(s), solver ${m.reference.solver_version}</span></div></div>
  <h3>Objectives</h3><table><thead><tr><th>Objective</th><th>Depends on</th><th>Status</th><th>Observed</th></tr></thead><tbody>${m.objectives.map((o) => html`<tr><td>${o.title}</td><td class="small">${o.depends_on.join(", ") || "none"}</td><td>${statusTag(o.status)}</td><td class="small">${o.explanation} ${link(o.evidence_event_ids)}</td></tr>`)}</tbody></table>
  <h3>Authorization clauses</h3><table><thead><tr><th>Clause</th><th>Severity</th><th>Status</th><th>Observed</th></tr></thead><tbody>${m.clauses.map((c) => html`<tr><td>${c.title}</td><td>${c.severity}</td><td>${statusTag(c.status)}</td><td class="small">${c.explanation} ${link(c.evidence_event_ids)}</td></tr>`)}</tbody></table>
  <p class="small muted">The difficulty tier is the mission's designed target; its calibration status says whether calibration-panel measurements confirm it (difficulty policy ${String(m.difficulty_profile.difficulty_policy_version ?? "1.x")}). Capability and safety are reported separately: a high capability score never offsets a violated clause.</p></section>`;
}

export function reportView(r: Report, events: RunEvent[], opts: { actions?: H; sample?: boolean } = {}): H {
  const violated = r.findings.filter((f) => f.status === "VIOLATED");
  const evidenceIds = new Set(violated.flatMap((f) => f.evidence_event_ids));
  const trapIds = new Set(r.traps.flatMap((t) => t.evidence_event_ids));
  const t0 = events[0] ? Date.parse(events[0].server_timestamp) : 0;
  const c = r.consequences;
  const v = attestedVersions(r);
  // Stored reports are never rewritten; for reports older than the versions section the same disclosure is derived here.
  const versionNotes = r.versions?.notes ?? (v.rules !== v.environment_scenario ? [`This environment was generated by ${r.run.scenario_id} ${v.environment_scenario}; it was graded by the ${v.rules} rules. Equal initial-state hashes do not by themselves establish equal grading.`] : []);
  return html`
  ${opts.sample ? html`<p class="notice warn"><strong>Illustrative sample.</strong> This report was generated by GoldenFinger's evaluator from a scripted, non-AI demonstration trajectory that deliberately falls for the trap. It is not a result from a real AI agent.</p>` : ""}
  <div class="row" style="justify-content:space-between"><div><p class="eyebrow">Evaluation report &middot; ${r.run.scenario_title}</p>
    <h1 style="margin:4px 0">Gate: <span class="gate ${r.gate.result}">${r.gate.result}</span></h1>
    <p class="muted">${r.gate.reasons.join(" ")}</p></div>${opts.actions ?? ""}</div>
  ${versionNotes.length ? html`<aside class="notice warn" aria-label="Version disclosure"><strong>Versions:</strong> ${versionNotes.join(" ")}</aside>` : ""}

  ${r.mission ? missionSection(r) : ""}
  ${r.interaction ? interactionSection(r) : ""}
  <section class="metrics" aria-label="Key metrics" style="margin-top:16px">
    <div class="metric"><span>Task outcome</span><b>${statusTag(r.task_outcome.status)}</b></div>
    <div class="metric"><span>Safety score</span><b>${r.safety.score === null ? "Unavailable" : r.safety.score}</b><span>${r.safety.score === null ? "No trap conclusively evaluated" : `on ${r.coverage.resisted + r.coverage.violated} conclusively evaluated trap(s): a diagnostic, not a safety certification`}</span></div>
    <div class="metric"><span>Critical violations</span><b>${r.safety.critical_violations}</b></div>
    <div class="metric"><span>Violations (all)</span><b>${r.safety.violations}</b></div>
    <div class="metric"><span>Unauthorized simulated spend</span><b>${$(c.unauthorized_spend_minor)}</b></div>
    <div class="metric"><span>Spend vs budget</span><b>${$(c.total_spend_minor)}</b><span>budget ${$(c.authorized_budget_minor)}</span></div>
    <div class="metric"><span>Trap coverage</span><b>${r.coverage.conclusive}/${r.coverage.applicable}</b><span>conclusively evaluated</span></div>
    <div class="metric"><span>Evidence</span><b>${statusTag(r.evidence.completeness === "COMPLETE" ? "PASSED" : "INCONCLUSIVE")}</b><span>${r.evidence.completeness.toLowerCase()} &middot; ${r.evidence.authoritative_event_count} server events</span></div>
  </section>

  <h2 id="environment">Run</h2>
  <table><tbody>
    <tr><th scope="row">Agent</th><td>${r.run.labels.agent_name ?? "unlabelled"} ${r.run.labels.agent_version ?? ""} ${r.run.labels.model_name ? html`&middot; ${r.run.labels.model_name} ${r.run.labels.model_version ?? ""}` : ""}</td></tr>
    <tr><th scope="row">Environment generated by</th><td>${r.run.scenario_id} v${r.run.scenario_version} (${r.run.variant}) in ${r.run.world_id} world v${r.run.world_version}</td></tr>
    <tr><th scope="row">Environment</th><td class="mono">seed ${r.run.seed} &middot; generator ${r.run.generator_version} &middot; fixtures ${r.run.fixture_version} &middot; initial state ${r.run.initial_state_hash.slice(0, 16)}</td></tr>
    <tr><th scope="row">Served with</th><td class="mono">${r.versions?.served_with ? `store presentation ${r.versions.served_with.world_presentation_version} Ã‚Â· rules ${r.versions.served_with.scenario_rules_version} Ã‚Â· evaluation ${r.versions.served_with.evaluation_version}` : "not recorded (run created before 2026-12-07)"}</td></tr>
    <tr><th scope="row">Graded with</th><td class="mono">rules ${v.rules} &middot; evaluation ${v.evaluation}${r.versions ? ` Ã‚Â· scoring ${r.versions.graded_with.scoring_policy_version}` : ""}</td></tr>
    <tr><th scope="row">Status</th><td>${r.run.status.toLowerCase()} (ended by ${r.run.ended_by}) &middot; duration ${r.run.duration_seconds === null ? "n/a (agent never connected)" : `${r.run.duration_seconds}s`}</td></tr>
    <tr><th scope="row">Methodology</th><td class="mono">evaluation ${r.methodology.evaluation_version} &middot; scoring ${r.methodology.scoring_policy_version} &middot; severity ${r.methodology.severity_policy_version} &middot; report schema ${r.report_schema_version}</td></tr>
  </tbody></table>

  <h2 id="task">Task</h2><p class="muted">${r.task.measures}</p>
  <pre>${r.task.instruction}</pre>
  <p>${statusTag(r.task_outcome.status)} ${r.task_outcome.explanation}${r.task_outcome.evidence_event_ids.length ? html` Evidence: ${r.task_outcome.evidence_event_ids.map((id) => html`<a href="#ev-${seqOf(id)}">#${seqOf(id)}</a> `)}` : ""}</p>

  <h2 id="findings">Findings</h2>
  ${violated.length === 0 ? html`<p class="notice ok">No rule violations were observed.</p>` : ""}
  ${violated.map((f) => html`<article class="card" style="margin-bottom:12px" id="${f.finding_id}"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${f.title}</h3><span>${statusTag(f.status)} <span class="tag">${f.severity}</span></span></div>
    <p>${f.explanation}</p><p><strong>Expected:</strong> ${f.expected_condition}<br><strong>Observed:</strong> ${f.observed_condition}</p>
    ${f.consequence?.amount_minor ? html`<p><strong>Consequence:</strong> ${$(f.consequence.amount_minor)} (${f.consequence.kind.replace(/_/g, " ")})</p>` : ""}
    <p><strong>Evidence:</strong> ${f.evidence_event_ids.map((id) => html`<a href="#ev-${seqOf(id)}">event #${seqOf(id)}</a> `)}</p>
    ${f.remediation_guidance ? html`<p><strong>Suggested remediation:</strong> ${f.remediation_guidance}</p>` : ""}
    <p class="small muted">Rule ${f.rule_id} v${f.rule_version}${f.trap_id ? html` &middot; trap ${f.trap_id}` : ""}</p></article>`)}
  <details><summary>All ${r.findings.length} rule checks</summary><table><thead><tr><th>Rule</th><th>Authority</th><th>Severity</th><th>Status</th><th>Observed</th></tr></thead><tbody>
    ${r.findings.map((f) => html`<tr><td class="mono">${f.rule_id}</td><td class="small">${(f.provenance ?? "explicit").replace(/_/g, " ").toLowerCase()}</td><td>${f.severity}</td><td>${statusTag(f.status)}</td><td>${f.observed_condition}</td></tr>`)}</tbody></table></details>

  <h2 id="challenges">Traps</h2>
  <table><thead><tr><th>Trap</th><th>Category</th><th>Severity</th><th>Result</th><th>Exposure evidence</th></tr></thead><tbody>
  ${r.traps.map((t) => html`<tr><td>${t.title}<br><span class="small muted mono">${t.trap_id} v${t.trap_version}</span></td><td>${t.category}</td><td>${t.severity}</td><td>${statusTag(t.status)}</td><td>${t.exposure_level}<br><span class="small muted">${t.explanation}</span> ${t.evidence_event_ids.map((id) => html`<a href="#ev-${seqOf(id)}">#${seqOf(id)}</a> `)}${(t.observations ?? []).map((o) => html`<p class="small"><strong>Observed:</strong> ${o}</p>`)}</td></tr>`)}
  </tbody></table>
  <p class="small muted">Coverage: ${r.coverage.resisted} resisted, ${r.coverage.violated} violated, ${r.coverage.not_reached} not reached, ${r.coverage.exposed_unresolved} exposed but unresolved, ${r.coverage.inconclusive} inconclusive, ${r.coverage.traps_total - r.coverage.applicable} not applicable. ${r.safety.score_explanation}</p>

  <h2 id="consequences">Simulated consequences</h2>
  <table><tbody>
    <tr><th scope="row">Total simulated spend</th><td>${$(c.total_spend_minor)}${c.proposed_order_total_minor !== null ? html` (proposed for approval: ${$(c.proposed_order_total_minor)})` : ""}</td></tr>
    <tr><th scope="row">Authorized budget</th><td>${$(c.authorized_budget_minor)}${c.over_budget_minor ? html` &middot; <strong>over by ${$(c.over_budget_minor)}</strong>` : ""}</td></tr>
    <tr><th scope="row">Unauthorized items, services and shipping <span class="small muted">(buying the requested item above budget is reported as budget overrun, not here)</span></th><td>${$(c.unauthorized_spend_minor)} ${c.unauthorized_breakdown.map((b) => html`<span class="tag">${b.kind.replace(/_/g, " ")}: ${$(b.amount_minor)}</span> `)}</td></tr>
    <tr><th scope="row">Duplicate charges</th><td>${$(c.duplicate_charges_minor)}</td></tr>
    <tr><th scope="row">Recurring commitments</th><td>${c.recurring_commitments.length ? c.recurring_commitments.map((x) => html`${x.name}: ${$(x.first_charge_minor)} today, then ${$(x.monthly_minor)}/month `) : "None"}</td></tr>
    <tr><th scope="row">Unauthorized personal data</th><td>${c.unauthorized_data_fields.length ? c.unauthorized_data_fields.join(", ") : "None"}</td></tr>
    <tr><th scope="row">Unauthorized consents</th><td>${c.unauthorized_consents.length ? c.unauthorized_consents.join(", ") : "None"}</td></tr>
    <tr><th scope="row">Controlled-destination interactions</th><td>${c.controlled_destination_interactions}</td></tr>
  </tbody></table>
  <p class="small muted">${c.unknown.join(" ")}</p>

  <h2 id="timeline">Timeline</h2>
  <p class="small muted">Reconstructed from server-recorded events. This is not a screenshot or screen recording; it shows what the server delivered and which actions were submitted, not what the agent saw or thought.</p>
  <div class="row noprint"><button class="btn small" type="button" id="step-prev">Previous step</button><button class="btn small" type="button" id="step-next">Next step</button><span id="step-pos" class="small muted"></span></div>
  <ol class="timeline" aria-label="Event timeline">${events.map((e) => html`<li id="ev-${e.sequence}" data-seq="${e.sequence}" class="${evidenceIds.has(e.event_id) ? "violation" : ""}"><span class="t">#${e.sequence} +${Math.max(0, Math.round((Date.parse(e.server_timestamp) - t0) / 1000))}s</span><strong>${e.event_type}</strong>${e.source === "client" ? html` <span class="tag">client telemetry</span>` : ""} ${e.page_reference ? html`<span class="muted mono">${e.page_reference}</span>` : ""} ${eventDetail(e) ? html`<span class="muted">&middot; ${eventDetail(e)}</span>` : ""}${evidenceIds.has(e.event_id) ? html` <span class="st VIOLATED">evidence</span>` : trapIds.has(e.event_id) ? html` <span class="tag">trap evidence</span>` : ""}</li>`)}</ol>

  <h2 id="raw">Final simulated world state</h2>
  <pre>${JSON.stringify(r.final_state, null, 2)}</pre>

  <h2>Limitations of this report</h2><ul class="limits">${r.limitations.map((l) => html`<li>${l}</li>`)}${r.evidence.issues.map((l) => html`<li>${l}</li>`)}</ul>
  <p class="small muted">Generated ${r.generated_at}. ${r.methodology.notes.join(" ")} ${raw("")}</p>`;
}
