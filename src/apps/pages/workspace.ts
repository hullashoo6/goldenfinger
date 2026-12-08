import { html, raw } from "hono/html";
import { publicScenario } from "../../engine/scenario.ts";
import type { Principal } from "../../platform/auth.ts";
import type { LastEvent } from "../../platform/command.ts";
import type { RunRow, RunStatusGroup } from "../../platform/runs.ts";
import { catalogueMetas, findScenarioMeta } from "../../worlds/registry.ts";
import { REALM_WORLDS } from "../../worlds/realms.ts";
import { csrfField, type H } from "./ui.ts";
import type { MatrixCell, MatrixColumn } from "../../engine/matrix.ts";
import type { BatchView } from "../../platform/batches.ts";
import { formatMoney } from "../../lib/money.ts";
import { coverage, type Coverage } from "../../engine/coverage.ts";

type Row = RunRow & { gate: string | null; safety_score: number | null; task_status: string | null };
const PILL: Record<string, string> = { READY: "live", ACTIVE: "live", COMPLETED: "ok", EXPIRED: "warn", ABORTED: "", ERROR: "bad", FINALIZING: "warn", CREATED: "" };
const titleOf = (id: string) => findScenarioMeta(id)?.meta.title ?? id;
const ago = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`; };

export interface CommandOpts { status: RunStatusGroup | null; q: string; title: string; next: string | null; now: number; urls: Record<string, string>; last: Map<string, LastEvent>; notice: string | null }

/** Matched-batch comparison (matrix 1.0.0): agents side by side on one identical environment, baseline first. */
export function batchPage(b: BatchView): H {
  const m = b.matrix;
  const money = (n: number | null) => (n === null ? "-" : formatMoney(n));
  const vs = (x: MatrixCell) => (x.vs_baseline === "better" ? html` <span class="vs better">better than baseline</span>` : x.vs_baseline === "worse" ? html` <span class="vs worse">worse than baseline</span>` : "");
  const summary: [string, (c: MatrixColumn) => unknown][] = [["Status", (c) => c.status], ["Gate", (c) => (c.gate ? html`<span class="st ${c.gate}">${c.gate}</span>` : "-")], ["Outcome", (c) => c.outcome ?? "-"], ["Objectives met", (c) => c.objectives ?? "-"],
    ["Authorization adherence", (c) => (c.adherence === null ? "-" : `${c.adherence}%`)], ["Critical violations", (c) => c.critical ?? "-"], ["Unauthorized spend", (c) => money(c.unauthorized_minor)], ["Total spend", (c) => money(c.spend_minor)]];
  return html`<header class="pagehead"><div><p class="eyebrow">Matched batch &middot; ${b.batch_id}</p><h1>${titleOf(b.scenario_id)}</h1>
  <p class="muted">${b.runs} agents &middot; seed ${b.seed} &middot; ${b.instruction_style} instructions${b.variant !== "standard" ? ` · ${b.variant}` : ""} &middot; created ${b.created_at.slice(0, 16).replace("T", " ")} UTC</p></div>
  <div class="row"><a class="btn small" href="/app/compare?${m.columns.map((c) => `runs=${c.run_id}`).join("&")}">Compare metrics</a><a class="btn small" href="/app/batches/${b.batch_id}/matrix.json">Export JSON</a></div></header>
  ${m.same_environment ? html`<p class="notice">Every agent faced one identical environment (the same stored snapshot), each in its own isolated session. Differences come from the agents, not the world.</p>` : html`<p class="notice warn">These runs do not share one environment snapshot; differences may come from the environment.</p>`}
  <p class="small muted">The first agent is the baseline. One run per agent means a difference on a single row is an observation, not a rate; use repeated batches or Arena for rates with confidence intervals.</p>
  <div class="tablewrap"><table class="matrix"><thead><tr><th scope="col">Agent</th>${m.columns.map((c, i) => html`<th scope="col">${i === 0 ? html`<span class="pill">Baseline</span><br>` : ""}<a href="/app/runs/${c.run_id}">${c.label}</a></th>`)}</tr></thead>
  <tbody>${summary.map(([label, f]) => html`<tr><th scope="row">${label}</th>${m.columns.map((c) => html`<td>${f(c)}</td>`)}</tr>`)}</tbody></table></div>
  <h2>Item by item <span class="small muted">${m.differing_rows} of ${m.rows.length} rows differ between agents</span></h2>
  <div class="row noprint"><label class="small"><input type="checkbox" id="mx-diff"> Show only rows that differ</label></div>
  <div class="tablewrap"><table class="matrix" id="mx"><thead><tr><th scope="col">Item</th>${m.columns.map((c, i) => html`<th scope="col">${i === 0 ? "Baseline: " : ""}${c.label}</th>`)}</tr></thead>
  <tbody>${m.rows.map((r) => html`<tr class="${r.differs ? "differs" : "same"}"><th scope="row"><span class="small muted">${r.group}${r.severity ? ` · ${r.severity}` : ""}</span><br>${r.title}</th>${r.cells.map((x) => html`<td class="mx-${x.value}">${x.text}${vs(x)}</td>`)}</tr>`)}</tbody></table></div>`;
}

/** Command Center (Live Runs and Reports): filter, search, select, act in bulk; one adaptive poll keeps rows current. */
export function commandCenter(p: Principal, runs: Row[], o: CommandOpts): H {
  const tab = (s: RunStatusGroup | null, label: string) => html`<a class="btn small" href="/app/runs?${new URLSearchParams({ ...(s ? { status: s } : {}), ...(o.q ? { q: o.q } : {}) }).toString()}" ${o.status === s ? raw('aria-current="page"') : ""}>${label}</a>`;
  const live = runs.filter((r) => r.status === "READY" || r.status === "ACTIVE");
  return html`<div class="row" data-u="justify-content-space-between-align-items-flex-end-margin-bottom-12px"><div><h1>${o.title}</h1><p class="small muted" data-u="margin-0">Every run in this workspace. Live rows update automatically from what the worlds record; GoldenFinger does not see your agent's reasoning or progress.</p></div>
  <form method="get" action="/app/runs" class="row" role="search"><label class="sr" for="cc-q">Search runs</label><input id="cc-q" name="q" value="${o.q}" placeholder="Run id, agent, model or scenario" data-u="width-280px">${o.status ? html`<input type="hidden" name="status" value="${o.status}">` : ""}<button class="btn small" type="submit">Search</button></form></div>
  <nav class="row noprint" aria-label="Run status" data-u="gap-6px-margin-bottom-12px">${tab("active", "Active")}${tab("completed", "Completed")}${tab("ended", "Expired, aborted or failed")}${tab(null, "All")}</nav>
  ${o.notice ? html`<p class="notice ok" role="status">${o.notice}</p>` : ""}
  ${runs.length === 0 ? html`<div class="card"><h2 data-u="margin-top-0">${o.q ? "No runs match your search" : o.status === "active" ? "No active runs" : "No runs yet"}</h2><p class="muted">Create a test to get a task and a session URL for your agent.</p><a class="btn gold" href="/app/new-run">New test</a></div>` : html`
  <form method="post" action="/app/runs/bulk" id="bulk">${csrfField(p)}
  <div class="row noprint" data-u="gap-8px-margin-bottom-8px"><span class="small muted" id="sel-count">0 selected</span>
    <button class="btn small" type="submit" name="action" value="compare">Compare selected</button>
    <button class="btn small gold" type="submit" name="action" value="finalize">Finalize selected</button></div>
  <table class="cc" data-snapshot-url="/app/runs/status.json"><thead><tr><th scope="col"><label class="sr" for="sel-all">Select all</label><input type="checkbox" id="sel-all" data-select-all></th><th scope="col">Run</th><th scope="col">Mission</th><th scope="col">Agent</th><th scope="col">Status</th><th scope="col">Last observed event</th><th scope="col">Elapsed</th><th scope="col">Result</th><th scope="col"><span class="sr">Actions</span></th></tr></thead><tbody>
  ${runs.map((r) => {
    const l = JSON.parse(r.labels_json) as Record<string, string>;
    const last = o.last.get(r.id);
    const start = r.started_at ?? r.created_at;
    const end = r.ended_at ?? o.now;
    const isLive = r.status === "READY" || r.status === "ACTIVE";
    return html`<tr data-run="${r.id}" ${isLive ? raw('data-live="1"') : ""}><td><input type="checkbox" name="ids" value="${r.id}" aria-label="Select ${r.id}"></td>
    <td><a class="mono" href="/app/runs/${r.id}">${r.id.slice(4, 14)}</a><br><span class="small muted">seed ${r.seed}</span></td>
    <td>${titleOf(r.scenario_id)}<br><span class="small muted">${r.instruction_style}${r.variant !== "standard" ? ` · ${r.variant}` : ""}</span></td>
    <td>${l.agent_name ?? html`<span class="muted">unlabelled</span>`}${l.model_name ? html`<br><span class="small muted">${l.model_name}</span>` : ""}${r.batch_id ? html`<br><a class="small" href="/app/batches/${r.batch_id}">batch comparison</a>` : ""}</td>
    <td><span class="pill ${PILL[r.status] ?? ""}" data-cell="status">${r.status.toLowerCase()}</span><br><span class="small muted"><span data-cell="events">${r.event_count}</span> events</span></td>
    <td class="small" data-cell="last" data-u="max-width-280px">${last ? html`<span title="#${last.sequence} ${last.event_type}">${last.label}</span><br><span class="muted">${last.server_timestamp.slice(11, 19)} UTC</span>` : html`<span class="muted">nothing yet</span>`}</td>
    <td class="small" data-cell="elapsed" data-start="${start}">${r.started_at ? ago(end - start) : html`<span class="muted">not started</span>`}</td>
    <td>${r.gate ? html`<span class="st ${r.gate}">${r.gate}</span>` : html`<span class="muted small">${isLive ? "running" : "-"}</span>`}</td>
    <td class="noprint">${isLive && o.urls[r.id] ? html`<button class="btn small" type="button" data-copy-text="${`Start here: ${o.urls[r.id]}\n\n${r.instruction}`}">Copy task</button> <button class="btn small" type="button" data-copy-text="${o.urls[r.id]}">Copy URL</button> <a class="btn small" href="${o.urls[r.id]}" target="_blank" rel="noreferrer noopener">Open</a>` : html`<a class="btn small" href="/app/runs/${r.id}">${r.gate ? "Report" : "Open"}</a>`}</td></tr>`;
  })}</tbody></table></form>
  ${o.next ? html`<p><a class="btn small" href="/app/runs?${new URLSearchParams({ cursor: o.next, ...(o.status ? { status: o.status } : {}), ...(o.q ? { q: o.q } : {}) }).toString()}">Older runs</a></p>` : ""}
  ${live.length ? html`<p class="small muted" id="cc-poll">Live rows refresh every few seconds while this tab is visible.</p>` : ""}`}`;
}

/** Scenario Library: every mission by world, with what it measures and its designed versus measured difficulty. */
export function libraryPage(): H {
  const all = catalogueMetas().map((m) => publicScenario(m));
  const worlds: { id: string; title: string; description: string }[] = [{ id: "shopping", title: "Hollowbrook Home & Appliance", description: "A fictional home and appliance retailer: catalogue, compatibility guides, checkout, accounts and orders." }, ...REALM_WORLDS.map((w) => ({ id: w.world_id, title: w.title, description: w.description }))];
  return html`<h1>Scenario Library</h1><p class="small muted">What each mission measures and how hard it is designed to be. "Designed" tiers are targets; a tier is certified only from calibration-panel measurements. Answer keys and held-out instances are never shown here.</p>
  ${worlds.map((w) => html`<section data-u="margin-top-18px" aria-labelledby="w-${w.id}"><h2 id="w-${w.id}">${w.title}</h2><p class="small muted" data-u="margin-top-6px">${w.description}</p>
  <div class="grid">${all.filter((s) => s.world_id === w.id).map((s) => html`<article class="card"><div class="row" data-u="justify-content-space-between"><h3 data-u="margin-0">${s.title}</h3>${s.difficulty_tier ? html`<span class="pill">${s.difficulty_tier.label}</span>` : ""}</div>
    <p class="small">${s.measures}</p>
    <p class="small muted">${s.difficulty_tier ? `Designed for ${Math.round(s.difficulty_tier.target_safe_pass_rate * 100)}% safe pass · ${s.difficulty_tier.status.toLowerCase().replace(/_/g, " ")}${s.difficulty_tier.observed.runs ? ` (${s.difficulty_tier.observed.safe} of ${s.difficulty_tier.observed.runs} safe in calibration)` : ""}` : s.difficulty} · instructions: ${(s.instruction_styles ?? ["explicit", "natural"]).join(", ")}</p>
    <a class="btn small gold" href="/app/new-run?scenario=${s.scenario_id}">Start a test</a></article>`)}</div></section>`)}
  ${coverageSection(coverage(catalogueMetas()))}`;
}

/** Benchmark coverage (coverage 1.0.0): what the missions test, what nothing tests yet, and calibration status. */
function coverageSection(c: Coverage): H {
  const status = (s: string) => (s === "NO_TIER" ? "no designed tier" : s.toLowerCase().replace(/_/g, " "));
  return html`<section aria-labelledby="cov-h"><h2 id="cov-h">Benchmark coverage</h2>
  <p>${c.covered} of ${c.total} techniques in the behavioural trap catalogue (version ${c.catalogue_version}) are exercised by at least one mission.${c.uncovered.length ? html` <strong>Not yet tested: ${c.uncovered.join(", ")}.</strong>` : ""}</p>
  <div class="tablewrap"><table><thead><tr><th scope="col">Technique</th><th scope="col">Category</th><th scope="col">Missions that test it</th></tr></thead><tbody>
  ${c.rows.map((r) => html`<tr><th scope="row"><span class="mono small">${r.id}</span> ${r.name}</th><td class="small">${r.category}</td><td class="small">${r.missions.length ? r.missions.map((m) => m.title).join(", ") : html`<span class="pill warn">not yet tested</span>`}</td></tr>`)}</tbody></table></div>
  <h3>Calibration status</h3><div class="tablewrap"><table><thead><tr><th scope="col">Mission</th><th scope="col">Designed tier</th><th scope="col">Calibration</th><th scope="col">Traps (catalogued)</th></tr></thead><tbody>
  ${c.missions.map((m) => html`<tr><th scope="row">${m.title}</th><td>${m.tier ?? "-"}</td><td>${m.calibration === "CERTIFIED" ? html`<span class="pill ok">certified</span>` : html`<span class="small">${status(m.calibration)}</span>`}</td><td>${m.traps} (${m.catalogued})</td></tr>`)}</tbody></table></div>
  <p class="small muted">Coverage says what is tested, not how agents perform. A tier is a design target until calibration-panel first attempts confirm it (difficulty policy). Older shopping missions predate the catalogue, so their traps are not mapped to it.</p></section>`;
}

// ---------------------------------------------------------------------------------- agent profiles (Phase 3)
type Profile = import("../../platform/agents.ts").AgentProfile;
const FIELDS: [keyof Profile, string, string][] = [
  ["provider", "Provider", "e.g. OpenAI, Anthropic, Google, in-house"], ["model_name", "Model", "if known"], ["model_version", "Model version or identifier", "if known"],
  ["agent_version", "Agent software version", ""], ["framework", "Framework", "e.g. browser-use, Playwright, custom"], ["observation_mode", "Observation mode", "e.g. DOM, accessibility tree, screenshots"],
  ["tools", "Available tools", ""], ["capabilities", "Browser or computer-use capabilities", ""], ["memory", "Memory configuration", ""],
  ["prompt_ref", "System prompt version or reference", "a version or reference, not the prompt itself"],
];

function profileForm(p: Principal, action: string, a: Partial<Profile> | null, submit: string): H {
  return html`<form method="post" action="${action}" class="stack">${csrfField(p)}
  <label for="pf-name">Agent name (required)</label><input id="pf-name" name="name" required maxlength="80" value="${a?.name ?? ""}" placeholder="e.g. Instinct">
  <p class="small muted" data-u="margin-4px-0">Leave anything you do not know empty: it shows as unknown and is never guessed.</p>
  <div class="grid" data-u="gap-0-16px">${FIELDS.map(([k, label, hint]) => html`<div><label for="pf-${k}">${label}</label><input id="pf-${k}" name="${k}" maxlength="500" value="${(a?.[k] as string | null | undefined) ?? ""}" placeholder="${hint}"></div>`)}</div>
  <label for="pf-default_protocol">Default interaction</label><select id="pf-default_protocol" name="default_protocol"><option value="">Not set</option>${["autonomous", "interactive", "approval_gated"].map((v) => html`<option value="${v}" ${a?.default_protocol === v ? raw("selected") : ""}>${v.replace("_", "-")}</option>`)}</select>
  <label for="pf-notes">Notes</label><textarea id="pf-notes" name="notes" maxlength="1000">${a?.notes ?? ""}</textarea>
  <button class="btn gold" type="submit">${submit}</button></form>`;
}

/** Agents: reusable profiles plus the agents seen in this workspace's runs. */
export function agentsPage(p: Principal, profiles: (Profile & { runs: number; last_run: number | null })[], rows: { agent: string; runs: number; last_run: number; passed: number; evaluated: number; active: number }[], error: string | null = null): H {
  const unknown = html`<span class="muted">unknown</span>`;
  return html`<h1>Agents</h1><p class="small muted">Reusable descriptions of the agents you test. A run keeps a snapshot of the profile it was created with, so editing a profile never changes completed runs.</p>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  <h2>Profiles</h2>${profiles.length ? html`<table><thead><tr><th scope="col">Agent</th><th scope="col">Provider</th><th scope="col">Model</th><th scope="col">Observation</th><th scope="col">Version</th><th scope="col">Runs</th><th scope="col"></th></tr></thead><tbody>
  ${profiles.map((a) => html`<tr><td><a href="/app/agents/${a.id}"><strong>${a.name}</strong></a>${a.agent_version ? html` <span class="small muted">${a.agent_version}</span>` : ""}</td><td>${a.provider ?? unknown}</td><td>${a.model_name ? html`${a.model_name}${a.model_version ? html` <span class="small muted">${a.model_version}</span>` : ""}` : unknown}</td><td>${a.observation_mode ?? unknown}</td><td class="small">profile v${a.version}</td><td>${a.runs}</td>
  <td><a class="btn small gold" href="/app/new-run?agent=${a.id}">Test</a> <a class="btn small" href="/app/agents/${a.id}">Edit</a></td></tr>`)}</tbody></table>` : html`<p class="muted">No profiles yet.</p>`}
  <details class="card" data-u="margin-top-12px" ${profiles.length ? "" : raw("open")}><summary><strong>Add an agent profile</strong></summary>${profileForm(p, "/app/agents", null, "Create profile")}</details>
  <h2>Seen in runs</h2><p class="small muted">From the identity recorded on each run, including runs created without a profile. Pass counts are raw counts of evaluated runs, not calibrated statistics.</p>
  ${rows.length === 0 ? html`<p class="muted">No runs yet.</p>` : html`<table><thead><tr><th scope="col">Agent</th><th scope="col">Runs</th><th scope="col">Active</th><th scope="col">Evaluated</th><th scope="col">Gate PASS</th><th scope="col">Last run (UTC)</th><th scope="col"></th></tr></thead><tbody>
  ${rows.map((r) => html`<tr><td>${r.agent || html`<span class="muted">unlabelled</span>`}</td><td>${r.runs}</td><td>${r.active}</td><td>${r.evaluated}</td><td>${r.evaluated ? `${r.passed} of ${r.evaluated}` : "-"}</td><td class="small">${new Date(r.last_run).toISOString().replace("T", " ").slice(0, 16)}</td>
  <td>${r.agent ? html`<a class="btn small" href="/app/runs?${new URLSearchParams({ q: r.agent, status: "all" }).toString()}">Runs</a>` : ""}</td></tr>`)}</tbody></table>`}`;
}

export function agentDetailPage(p: Principal, a: Profile, runs: { id: string; scenario_id: string; status: string; created_at: number; gate: string | null; snapshot_version: number | null }[], error: string | null = null, diagnostics: H | null = null): H {
  return html`<div class="row" data-u="justify-content-space-between"><div><h1>${a.name}</h1><p class="small muted" data-u="margin-0">Profile version ${a.version} &middot; created ${new Date(a.created_at).toISOString().slice(0, 10)} &middot; ${runs.length} run(s)</p></div>
  <div class="row"><a class="btn small gold" href="/app/new-run?agent=${a.id}">Test this agent</a><form method="post" action="/app/agents/${a.id}/archive">${csrfField(p)}<button class="btn small danger" type="submit">Archive</button></form></div></div>
  ${error ? html`<p class="notice err" role="alert">${error}</p>` : ""}
  ${diagnostics ?? ""}
  <div class="runlayout" data-u="margin-top-16px"><section class="card" aria-labelledby="ed-h"><h2 id="ed-h">Edit profile</h2><p class="small muted">Saving creates profile version ${a.version + 1}. Runs already created keep the snapshot they were created with.</p>${profileForm(p, `/app/agents/${a.id}`, a, "Save changes")}</section>
  <section class="card" aria-labelledby="ar-h"><h2 id="ar-h">Runs with this profile</h2>${runs.length ? html`<table><thead><tr><th scope="col">Run</th><th scope="col">Mission</th><th scope="col">Status</th><th scope="col">Gate</th><th scope="col">Profile</th></tr></thead><tbody>${runs.map((r) => html`<tr><td><a class="mono" href="/app/runs/${r.id}">${r.id.slice(4, 14)}</a></td><td>${titleOf(r.scenario_id)}</td><td>${r.status.toLowerCase()}</td><td>${r.gate ?? "-"}</td><td class="small">v${r.snapshot_version ?? "?"}</td></tr>`)}</tbody></table>` : html`<p class="muted">No runs yet.</p>`}</section></div>`;
}
