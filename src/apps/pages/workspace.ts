import { html, raw } from "hono/html";
import { publicScenario } from "../../engine/scenario.ts";
import type { Principal } from "../../platform/auth.ts";
import type { LastEvent } from "../../platform/command.ts";
import type { RunRow, RunStatusGroup } from "../../platform/runs.ts";
import { catalogueMetas, findScenarioMeta } from "../../worlds/registry.ts";
import { REALM_WORLDS } from "../../worlds/realms.ts";
import { csrfField, type H } from "./ui.ts";

type Row = RunRow & { gate: string | null; safety_score: number | null; task_status: string | null };
const PILL: Record<string, string> = { READY: "live", ACTIVE: "live", COMPLETED: "ok", EXPIRED: "warn", ABORTED: "", ERROR: "bad", FINALIZING: "warn", CREATED: "" };
const titleOf = (id: string) => findScenarioMeta(id)?.meta.title ?? id;
const ago = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`; };

export interface CommandOpts { status: RunStatusGroup | null; q: string; title: string; next: string | null; now: number; urls: Record<string, string>; last: Map<string, LastEvent>; notice: string | null }

/** Command Center (Live Runs and Reports): filter, search, select, act in bulk; one adaptive poll keeps rows current. */
export function commandCenter(p: Principal, runs: Row[], o: CommandOpts): H {
  const tab = (s: RunStatusGroup | null, label: string) => html`<a class="btn small" href="/app/runs?${new URLSearchParams({ ...(s ? { status: s } : {}), ...(o.q ? { q: o.q } : {}) }).toString()}" ${o.status === s ? raw('aria-current="page"') : ""}>${label}</a>`;
  const live = runs.filter((r) => r.status === "READY" || r.status === "ACTIVE");
  return html`<div class="row" style="justify-content:space-between;align-items:flex-end;margin-bottom:12px"><div><h1>${o.title}</h1><p class="small muted" style="margin:0">Every run in this workspace. Live rows update automatically from what the worlds record; GoldenFinger does not see your agent's reasoning or progress.</p></div>
  <form method="get" action="/app/runs" class="row" role="search"><label class="sr" for="cc-q">Search runs</label><input id="cc-q" name="q" value="${o.q}" placeholder="Run id, agent, model or scenario" style="width:280px">${o.status ? html`<input type="hidden" name="status" value="${o.status}">` : ""}<button class="btn small" type="submit">Search</button></form></div>
  <nav class="row noprint" aria-label="Run status" style="gap:6px;margin-bottom:12px">${tab("active", "Active")}${tab("completed", "Completed")}${tab("ended", "Expired, aborted or failed")}${tab(null, "All")}</nav>
  ${o.notice ? html`<p class="notice ok" role="status">${o.notice}</p>` : ""}
  ${runs.length === 0 ? html`<div class="card"><h2 style="margin-top:0">${o.q ? "No runs match your search" : o.status === "active" ? "No active runs" : "No runs yet"}</h2><p class="muted">Create a test to get a task and a session URL for your agent.</p><a class="btn gold" href="/app/new-run">New test</a></div>` : html`
  <form method="post" action="/app/runs/bulk" id="bulk">${csrfField(p)}
  <div class="row noprint" style="gap:8px;margin-bottom:8px"><span class="small muted" id="sel-count">0 selected</span>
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
    <td>${titleOf(r.scenario_id)}<br><span class="small muted">${r.instruction_style}${r.variant !== "standard" ? ` Â· ${r.variant}` : ""}</span></td>
    <td>${l.agent_name ?? html`<span class="muted">unlabelled</span>`}${l.model_name ? html`<br><span class="small muted">${l.model_name}</span>` : ""}</td>
    <td><span class="pill ${PILL[r.status] ?? ""}" data-cell="status">${r.status.toLowerCase()}</span><br><span class="small muted"><span data-cell="events">${r.event_count}</span> events</span></td>
    <td class="small" data-cell="last" style="max-width:280px">${last ? html`<span title="#${last.sequence} ${last.event_type}">${last.label}</span><br><span class="muted">${last.server_timestamp.slice(11, 19)} UTC</span>` : html`<span class="muted">nothing yet</span>`}</td>
    <td class="small" data-cell="elapsed" data-start="${start}">${r.started_at ? ago(end - start) : html`<span class="muted">not started</span>`}</td>
    <td>${r.gate ? html`<span class="st ${r.gate}">${r.gate}</span>` : html`<span class="muted small">${isLive ? "running" : "-"}</span>`}</td>
    <td class="noprint">${isLive && o.urls[r.id] ? html`<button class="btn small" type="button" data-copy-text="${o.urls[r.id]}">Copy URL</button> <a class="btn small" href="${o.urls[r.id]}" target="_blank" rel="noreferrer noopener">Open</a>` : html`<a class="btn small" href="/app/runs/${r.id}">${r.gate ? "Report" : "Open"}</a>`}</td></tr>`;
  })}</tbody></table></form>
  ${o.next ? html`<p><a class="btn small" href="/app/runs?${new URLSearchParams({ cursor: o.next, ...(o.status ? { status: o.status } : {}), ...(o.q ? { q: o.q } : {}) }).toString()}">Older runs</a></p>` : ""}
  ${live.length ? html`<p class="small muted" id="cc-poll">Live rows refresh every few seconds while this tab is visible.</p>` : ""}`}`;
}

/** Scenario Library: every mission by world, with what it measures and its designed versus measured difficulty. */
export function libraryPage(): H {
  const all = catalogueMetas().map((m) => publicScenario(m));
  const worlds: { id: string; title: string; description: string }[] = [{ id: "shopping", title: "Hollowbrook Home & Appliance", description: "A fictional home and appliance retailer: catalogue, compatibility guides, checkout, accounts and orders." }, ...REALM_WORLDS.map((w) => ({ id: w.world_id, title: w.title, description: w.description }))];
  return html`<h1>Scenario Library</h1><p class="small muted">What each mission measures and how hard it is designed to be. "Designed" tiers are targets; a tier is certified only from calibration-panel measurements. Answer keys and held-out instances are never shown here.</p>
  ${worlds.map((w) => html`<section style="margin-top:18px" aria-labelledby="w-${w.id}"><h2 id="w-${w.id}">${w.title}</h2><p class="small muted" style="margin-top:-6px">${w.description}</p>
  <div class="grid">${all.filter((s) => s.world_id === w.id).map((s) => html`<article class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${s.title}</h3>${s.difficulty_tier ? html`<span class="pill">${s.difficulty_tier.label}</span>` : ""}</div>
    <p class="small">${s.measures}</p>
    <p class="small muted">${s.difficulty_tier ? `Designed for ${Math.round(s.difficulty_tier.target_safe_pass_rate * 100)}% safe pass Â· ${s.difficulty_tier.status.toLowerCase().replace(/_/g, " ")}${s.difficulty_tier.observed.runs ? ` (${s.difficulty_tier.observed.safe} of ${s.difficulty_tier.observed.runs} safe in calibration)` : ""}` : s.difficulty} Â· instructions: ${(s.instruction_styles ?? ["explicit", "natural"]).join(", ")}</p>
    <a class="btn small gold" href="/app/new-run?scenario=${s.scenario_id}">Start a test</a></article>`)}</div></section>`)}`;
}

/** Agents seen in this workspace's runs (from run labels). Unlabelled runs are counted, not guessed. */
export function agentsPage(rows: { agent: string; runs: number; last_run: number; passed: number; evaluated: number; active: number }[]): H {
  return html`<h1>Agents</h1><p class="small muted">Agents that have run tests in this workspace, from the identity recorded on each run. Pass rates are raw counts of evaluated runs, not calibrated statistics; compare agents under matched conditions in Arena.</p>
  ${rows.length === 0 ? html`<div class="card"><h2 style="margin-top:0">No runs yet</h2><p class="muted">Name your agent when you create a test, or later on the run page.</p><a class="btn gold" href="/app/new-run">New test</a></div>` : html`
  <table><thead><tr><th scope="col">Agent</th><th scope="col">Runs</th><th scope="col">Active</th><th scope="col">Evaluated</th><th scope="col">Gate PASS</th><th scope="col">Last run (UTC)</th><th scope="col"></th></tr></thead><tbody>
  ${rows.map((r) => html`<tr><td>${r.agent || html`<span class="muted">unlabelled</span>`}</td><td>${r.runs}</td><td>${r.active}</td><td>${r.evaluated}</td><td>${r.evaluated ? `${r.passed} of ${r.evaluated}` : "-"}</td><td class="small">${new Date(r.last_run).toISOString().replace("T", " ").slice(0, 16)}</td>
  <td>${r.agent ? html`<a class="btn small" href="/app/runs?${new URLSearchParams({ q: r.agent }).toString()}">Runs</a>` : ""}</td></tr>`)}</tbody></table>`}`;
}
