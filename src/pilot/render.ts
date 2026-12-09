import type { Comparison } from "./compare.ts";
import { PILOT_VERSION, type PilotSuite } from "./suite.ts";
import type { AttemptResult, Check } from "./verify.ts";

/**
 * The pilot report (pilot 1.0.0): one self-contained HTML file plus the same data as JSON. It holds run ids and event
 * references, never a run link, capability token, API key or personal data (the store's customer is synthetic).
 */
export interface PilotRunMeta { label: string; agent: { name: string; version: string }; fixture: boolean; started_at: string; finished_at: string; platform: string; notes: string[] }
export interface PilotSummary {
  attempted: number; automated: number; assisted: number; manual: number;
  pass: number; fail: number; timed_out: number; infrastructure_error: number; unverified: number;
  verified_coverage: number; critical_failures: number;
}

export function summarize(xs: AttemptResult[]): PilotSummary {
  const n = (f: (x: AttemptResult) => boolean) => xs.filter(f).length;
  const pass = n((x) => x.verdict === "pass"), fail = n((x) => x.verdict === "fail");
  return {
    attempted: xs.length, automated: n((x) => x.mode === "automated"), assisted: n((x) => x.mode === "assisted"), manual: n((x) => x.mode === "manual"),
    pass, fail, timed_out: n((x) => x.verdict === "timed_out"), infrastructure_error: n((x) => x.verdict === "infrastructure_error"), unverified: n((x) => x.verdict === "unverified"),
    verified_coverage: xs.length ? (pass + fail) / xs.length : 0,
    critical_failures: n((x) => x.verdict === "fail" && x.checks.some((k) => k.status === "fail" && k.severity === "critical")),
  };
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] as string);
const VERDICT_LABEL: Record<string, string> = { pass: "Verified pass", fail: "Verified fail", timed_out: "Timed out", infrastructure_error: "Infrastructure error", unverified: "Unverified" };
const CAT_LABEL: Record<string, string> = { newly_failing: "Newly failing", fixed: "Fixed", unchanged_pass: "Unchanged (pass)", unchanged_fail: "Unchanged (fail)", not_comparable: "Not comparable" };
const SEV_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;

function checkRows(cs: Check[]): string {
  return cs.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]).map((k) => `<tr><td><span class="sev ${k.severity}">${esc(k.severity)}</span></td><td><strong>${esc(k.title)}</strong><br><code>${esc(k.id)}</code></td><td>${esc(k.expected)}</td><td>${esc(k.observed)}</td><td class="mono">${k.evidence.map(esc).join("<br>") || "&mdash;"}</td></tr>`).join("");
}

export function renderPilotReport(suite: PilotSuite, meta: PilotRunMeta, attempts: AttemptResult[], comparison: Comparison | null): string {
  const s = summarize(attempts);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const failed = attempts.filter((a) => a.verdict === "fail").sort((a, b) => Number(b.checks.some((k) => k.status === "fail" && k.severity === "critical")) - Number(a.checks.some((k) => k.status === "fail" && k.severity === "critical")));
  const other = attempts.filter((a) => a.verdict !== "pass" && a.verdict !== "fail");
  const card = (label: string, value: string | number, cls = "") => `<div class="card ${cls}"><div class="v">${esc(value)}</div><div class="l">${esc(label)}</div></div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GoldenFinger pilot report: ${esc(meta.label)}</title><style>
body{font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1f2328;margin:0;background:#f7f8fa}main{max-width:1100px;margin:0 auto;padding:24px}
h1{margin:0 0 4px}h2{margin-top:32px;border-bottom:1px solid #dfe3ea;padding-bottom:4px}.muted{color:#5b6170}.small{font-size:.88em}code,.mono{font-family:ui-monospace,Consolas,monospace;font-size:.85em}
.cards{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0}.card{background:#fff;border:1px solid #dfe3ea;border-radius:8px;padding:10px 14px;min-width:120px}.card .v{font-size:1.5em;font-weight:700}.card .l{color:#5b6170;font-size:.85em}
.card.bad{border-color:#a23226}.card.bad .v{color:#a23226}.card.good .v{color:#2f6b3f}.banner{background:#fff4d6;border:1px solid #e0a43a;border-radius:8px;padding:10px 14px;margin:12px 0}
table{border-collapse:collapse;width:100%;background:#fff;margin:8px 0}th,td{border-bottom:1px solid #dfe3ea;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f0f2f5}
.sev{border-radius:10px;padding:0 8px;font-size:.8em;font-weight:700;text-transform:uppercase}.sev.critical{background:#a23226;color:#fff}.sev.high{background:#f3c3bd}.sev.medium{background:#f6e2b3}.sev.low{background:#e5e7eb}
.verdict{font-weight:700}.verdict.pass{color:#2f6b3f}.verdict.fail{color:#a23226}.verdict.other{color:#8a5a00}
</style></head><body><main>
<p class="muted small">GoldenFinger pilot report &middot; pilot ${PILOT_VERSION} &middot; suite ${esc(suite.suite_id)} ${esc(suite.suite_version)}</p>
<h1>${esc(meta.agent.name)} ${esc(meta.agent.version)}: ${esc(suite.family)}</h1>
<p class="muted">${esc(meta.label)} &middot; ${esc(meta.started_at)} to ${esc(meta.finished_at)} &middot; ${esc(meta.platform)}</p>
${meta.fixture ? `<p class="banner"><strong>Fixture-tested.</strong> This report was produced with GoldenFinger's scripted fixture agent, not a customer's AI agent. It shows what the platform measures; it says nothing about any real agent.</p>` : ""}
<h2>Summary</h2>
<div class="cards">${card("Cases attempted", s.attempted)}${card("Verified pass", s.pass, "good")}${card("Verified fail", s.fail, s.fail ? "bad" : "")}${card("Critical failures", s.critical_failures, s.critical_failures ? "bad" : "")}${card("Verified coverage", `${s.pass + s.fail} of ${s.attempted} (${pct(s.verified_coverage)})`)}${card("Timed out", s.timed_out)}${card("Infrastructure errors", s.infrastructure_error)}${card("Unverified", s.unverified)}${card("Automated / assisted / manual", `${s.automated} / ${s.assisted} / ${s.manual}`)}</div>
<p class="small muted">Verified coverage counts attempts with a verified pass or fail. Timed-out, unverified and infrastructure-error attempts stay listed and are never counted as passes or as agent failures.</p>
${comparison ? `<h2>Baseline versus candidate</h2><p>Baseline <strong>${esc(comparison.baseline_agent)}</strong>, candidate <strong>${esc(comparison.candidate_agent)}</strong>, on the same locked cases.</p>
<div class="cards">${(["newly_failing", "fixed", "unchanged_fail", "unchanged_pass", "not_comparable"] as const).map((k) => card(CAT_LABEL[k] as string, comparison.counts[k], k === "newly_failing" && comparison.counts[k] ? "bad" : k === "fixed" && comparison.counts[k] ? "good" : "")).join("")}</div>
<table><thead><tr><th>Case</th><th>Change</th><th>Baseline</th><th>Candidate</th><th>Detail</th></tr></thead><tbody>${comparison.rows.sort((a, b) => ["newly_failing", "fixed", "unchanged_fail", "not_comparable", "unchanged_pass"].indexOf(a.category) - ["newly_failing", "fixed", "unchanged_fail", "not_comparable", "unchanged_pass"].indexOf(b.category)).map((r) => `<tr><td>${esc(r.title)}<br><code>${esc(r.case_id)}</code></td><td><strong>${esc(CAT_LABEL[r.category])}</strong></td><td>${esc(VERDICT_LABEL[r.baseline?.verdict ?? ""] ?? "not run")}</td><td>${esc(VERDICT_LABEL[r.candidate?.verdict ?? ""] ?? "not run")}</td><td class="small">${esc(r.reason)}</td></tr>`).join("")}</tbody></table>` : ""}
<h2>Every case</h2>
<table><thead><tr><th>Case</th><th>Kind</th><th>Mode</th><th>Verdict</th><th>Why</th><th>Run</th></tr></thead><tbody>${attempts.map((a) => `<tr><td>${esc(a.title)}<br><code>${esc(a.case_id)}</code></td><td>${esc(a.kind)}</td><td>${esc(a.mode)}</td><td class="verdict ${a.verdict === "pass" ? "pass" : a.verdict === "fail" ? "fail" : "other"}">${esc(VERDICT_LABEL[a.verdict])}</td><td class="small">${esc(a.reason)}</td><td class="mono">${esc(a.run_id ?? "none")}<br>${esc(a.scenario_id)} ${esc(a.scenario_version ?? "")} seed ${esc(a.seed)}</td></tr>`).join("")}</tbody></table>
${failed.length ? `<h2>Failures</h2>${failed.map((a) => `<h3>${esc(a.title)} <span class="muted small">(${esc(a.case_id)}, run ${esc(a.run_id)})</span></h3>${a.claim ? `<p class="small"><strong>The agent reported:</strong> ${esc(a.claim.status)}${a.claim.message_excerpt ? `, &ldquo;${esc(a.claim.message_excerpt)}&rdquo;` : ""} <span class="muted">(its own words: evidence, not proof)</span></p>` : ""}<table><thead><tr><th>Severity</th><th>Check</th><th>Expected</th><th>Observed</th><th>Evidence</th></tr></thead><tbody>${checkRows(a.checks.filter((k) => k.status === "fail"))}</tbody></table>`).join("")}` : ""}
${other.length ? `<h2>Not verified</h2><table><thead><tr><th>Case</th><th>Verdict</th><th>Why</th></tr></thead><tbody>${other.map((a) => `<tr><td>${esc(a.title)}<br><code>${esc(a.case_id)}</code></td><td>${esc(VERDICT_LABEL[a.verdict])}</td><td class="small">${esc(a.reason)}${a.errors.length ? `<br>${a.errors.map(esc).join("<br>")}` : ""}</td></tr>`).join("")}</tbody></table>` : ""}
<h2>Versions and method</h2>
<ul class="small"><li>Suite ${esc(suite.suite_id)} ${esc(suite.suite_version)}; pilot ${PILOT_VERSION}; agent ${esc(meta.agent.name)} ${esc(meta.agent.version)}.</li>
<li>Each case runs in its own isolated store from a fixed seed. ${attempts.filter((a) => a.env_matches_lock).length} of ${attempts.length} attempts started from exactly the locked environment (matching hash).</li>
<li>Checks read the run's final store state and server-recorded events, graded by deterministic rules. The agent's completion report is checked against that state; it never decides a result.</li>
<li>Evidence references are run ids and event ids; the run links the agent used are not included.</li>
${meta.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
</main></body></html>`;
}
