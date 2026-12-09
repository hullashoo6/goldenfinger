/**
 * Pilot runner (pilot 1.0.0). For each case of a suite it creates one isolated run from the case's fixed seed,
 * checks the environment against the lock, sends the task and the run's link to the customer's agent endpoint as a
 * signed webhook, waits for the agent's completion report (or the case's timeout), finalizes the run, reads the
 * report and verifies it. Every step is written to a ledger first, so a restarted runner resumes the same attempt:
 * the attempt id is the run's idempotency key (no second run), and a delivered dispatch is never sent again.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Report } from "../../src/domain/types.ts";
import { attemptId, type PilotCase, type PilotLock, type PilotSuite } from "../../src/pilot/suite.ts";
import { verifyAttempt, type AttemptResult, type AttemptStatus, type Completion } from "../../src/pilot/verify.ts";
import { sign } from "./fixture-agent.ts";

export interface RunnerOptions {
  base: string; apiKey: string; suite: PilotSuite; lock: PilotLock;
  agent: { name: string; version: string; endpoint: string; secret: string };
  outDir: string; attempt?: number; cases?: string[]; pollMs?: number;
  /** Test hook: stop the runner (as if it crashed) right after this step of this case. */
  crashAfter?: { case_id: string; step: "created" | "dispatched" };
  log?: (s: string) => void;
}
type Step = "creating" | "created" | "dispatching" | "dispatched" | "done";
interface LedgerEntry { case_id: string; attempt_id: string; run_id: string | null; step: Step; status?: AttemptStatus; errors: string[]; times: Record<string, string>; deadline?: string; env_hash?: string | null; start_url?: string }
export class SimulatedCrash extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iso = () => new Date().toISOString();

function writeJson(path: string, data: unknown) {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 1));
  renameSync(tmp, path);
}

class Api {
  private readonly base: string;
  private readonly key: string;
  constructor(base: string, key: string) {
    this.base = base;
    this.key = key;
  }
  /**
   * Retries network errors and 5xx four times with backoff. A 429 (the API allows 120 requests a minute per key)
   * waits out the window: Retry-After when sent, otherwise 1, 2, 4, 8, 15, 15, 15 s (about a minute in all).
   */
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any }> {
    let last = "";
    let errors = 0;
    for (let i = 0; i < 8 && errors < 4; i++) {
      try {
        const res = await fetch(`${this.base}/api/v1${path}`, { method, headers: { authorization: `Bearer ${this.key}`, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
        if (res.status === 429) {
          last = `HTTP 429 on ${method} ${path}`;
          const ra = Number(res.headers.get("retry-after"));
          await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra, 60) * 1000 : Math.min(1000 * 2 ** i, 15000));
          continue;
        }
        if (res.status >= 500) { errors++; last = `HTTP ${res.status} on ${method} ${path}`; await sleep(500 * 2 ** errors); continue; }
        return { status: res.status, json: await res.json().catch(() => null) };
      } catch (e) {
        errors++;
        last = `${(e as Error).message} on ${method} ${path}`;
        await sleep(500 * 2 ** errors);
      }
    }
    throw new Error(`GoldenFinger API unavailable: ${last}`);
  }
}

export async function runSuite(o: RunnerOptions): Promise<AttemptResult[]> {
  mkdirSync(join(o.outDir, "results"), { recursive: true });
  const ledgerPath = join(o.outDir, "ledger.json");
  const ledger: Record<string, LedgerEntry> = existsSync(ledgerPath) ? JSON.parse(readFileSync(ledgerPath, "utf8")) : {};
  const save = () => writeJson(ledgerPath, ledger);
  const api = new Api(o.base.replace(/\/$/, ""), o.apiKey);
  const n = o.attempt ?? 1;
  const out: AttemptResult[] = [];
  for (const c of o.suite.cases.filter((x) => !o.cases || o.cases.includes(x.case_id))) {
    const id = attemptId(o.suite, c.case_id, o.agent.version, n);
    const resultPath = join(o.outDir, "results", `${c.case_id}.json`);
    const e: LedgerEntry = ledger[id] ?? { case_id: c.case_id, attempt_id: id, run_id: null, step: "creating", errors: [], times: {} };
    ledger[id] = e;
    if (e.step === "done" && existsSync(resultPath)) { out.push(JSON.parse(readFileSync(resultPath, "utf8"))); continue; }
    o.log?.(`${c.case_id}: ${e.step === "creating" ? "starting" : `resuming from ${e.step}`}`);
    const result = await runCase(o, api, c, e, save);
    writeJson(resultPath, result);
    out.push(result);
  }
  writeJson(join(o.outDir, "attempts.json"), out);
  return out;
}

async function runCase(o: RunnerOptions, api: Api, c: PilotCase, e: LedgerEntry, save: () => void): Promise<AttemptResult> {
  const locked = o.lock.cases[c.case_id]?.env_hash ?? null;
  const fail = (msg: string) => { e.status = "infrastructure_error"; e.errors.push(msg); };
  try {
    // 1. Create the run (idempotent on the attempt id, so a resumed runner gets the same run back).
    if (e.step === "creating" || e.step === "created" || e.step === "dispatching") {
      const r = await api.req("POST", "/runs", { scenario_id: c.scenario_id, seed: c.seed, variant: c.variant, instruction_style: c.instruction_style, labels: { agent_name: o.agent.name, agent_version: o.agent.version, notes: `pilot ${o.suite.suite_id} ${o.suite.suite_version} case ${c.case_id}` } }, { "Idempotency-Key": e.attempt_id });
      if (r.status !== 200 && r.status !== 201) throw new Error(`run creation refused: HTTP ${r.status} ${JSON.stringify(r.json?.error ?? r.json).slice(0, 200)}`);
      e.run_id = r.json.run_id;
      e.env_hash = r.json.environment?.env_hash ?? null;
      e.start_url = r.json.start_url ?? undefined;
      e.times.created ??= iso();
      if (e.step === "creating") e.step = "created";
      save();
      if (o.crashAfter?.case_id === c.case_id && o.crashAfter.step === "created") throw new SimulatedCrash("simulated runner crash after run creation");
      if (e.env_hash !== locked) {
        fail(`environment ${e.env_hash?.slice(0, 12)} differs from the locked ${locked?.slice(0, 12)}: not dispatched`);
        await api.req("POST", `/runs/${e.run_id}/abort`);
        e.step = "done";
        save();
        return finish(o, api, c, e, locked);
      }
      if (!e.start_url) throw new Error("the run has no live link (it has already ended)");
      // 2. Dispatch the signed webhook. Retried only until the endpoint acknowledges; never re-sent after that.
      e.step = "dispatching";
      e.deadline ??= new Date(Date.now() + c.timeout_s * 1000).toISOString();
      save();
      const run = r.json;
      const payload = JSON.stringify({
        protocol: "goldenfinger.pilot.v1", attempt_id: e.attempt_id, case_id: c.case_id, run_id: e.run_id, agent_version: o.agent.version, deadline: e.deadline,
        task: { instruction: run.task.instruction, constraints: run.task.constraints, synthetic_profile: run.synthetic_profile },
        start_url: e.start_url, complete_url: `${e.start_url.replace(/\/?$/, "/")}agent/complete`,
      });
      let acked = false;
      for (let i = 0; i < 4 && !acked; i++) {
        const ts = String(Date.now());
        try {
          const res = await fetch(o.agent.endpoint, { method: "POST", headers: { "content-type": "application/json", "x-gf-timestamp": ts, "x-gf-signature": sign(o.agent.secret, ts, payload), "idempotency-key": e.attempt_id }, body: payload });
          if (res.status >= 200 && res.status < 300) acked = true;
          else if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new Error(`agent endpoint refused the dispatch: HTTP ${res.status}`);
          else { e.errors.push(`dispatch try ${i + 1}: HTTP ${res.status}`); await sleep(300 * 2 ** i); }
        } catch (err) {
          if ((err as Error).message.startsWith("agent endpoint refused")) throw err;
          e.errors.push(`dispatch try ${i + 1}: ${(err as Error).message}`);
          await sleep(300 * 2 ** i);
        }
      }
      if (!acked) throw new Error("the agent endpoint did not acknowledge the dispatch after 4 tries");
      e.step = "dispatched";
      e.times.dispatched = iso();
      save();
      if (o.crashAfter?.case_id === c.case_id && o.crashAfter.step === "dispatched") throw new SimulatedCrash("simulated runner crash after dispatch");
    }
    // 3. Wait for the agent's completion report, the run's end, or the case deadline.
    if (e.step === "dispatched") {
      const deadline = Date.parse(e.deadline as string);
      let after = 0;
      let outcome: AttemptStatus | null = null;
      while (!outcome) {
        const ev = await api.req("GET", `/runs/${e.run_id}/events?after=${after}&limit=500`);
        if (ev.status !== 200) throw new Error(`events unavailable: HTTP ${ev.status}`);
        after = ev.json.next_after ?? after;
        if ((ev.json.events as { event_type: string }[]).some((x) => x.event_type === "agent.completion_reported")) { outcome = "completed"; e.times.reported = iso(); break; }
        if (!["ready", "active"].includes(ev.json.status)) { outcome = "timed_out"; e.errors.push(`the run ended (${ev.json.status}) before the agent reported completion`); break; }
        if (Date.now() > deadline) { outcome = "timed_out"; break; }
        await sleep(o.pollMs ?? 2000);
      }
      e.status = outcome;
      e.step = "done";
      save();
    }
  } catch (err) {
    if (err instanceof SimulatedCrash) throw err;
    fail((err as Error).message);
    e.step = "done";
    save();
  }
  return finish(o, api, c, e, locked);
}

/** Finalize (idempotent), read the report and the evidence, and verify. Failures here are platform failures. */
async function finish(o: RunnerOptions, api: Api, c: PilotCase, e: LedgerEntry, locked: string | null): Promise<AttemptResult> {
  let report: Report | null = null;
  let completion: Completion | null = null;
  let interventions = 0, amendments = 0;
  let labels: Record<string, string> = { pilot_mode: "automated" };
  if (e.run_id) {
    try {
      const view = await api.req("GET", `/runs/${e.run_id}`);
      if (["ready", "active", "finalizing"].includes(view.json?.status)) await api.req("POST", `/runs/${e.run_id}/finalize`);
      const rep = await api.req("GET", `/runs/${e.run_id}/report`);
      if (rep.status === 200) report = rep.json as Report;
      else e.errors.push(`report unavailable: HTTP ${rep.status}`);
      e.times.finalized ??= iso();
      let after = 0;
      for (;;) {
        const ev = await api.req("GET", `/runs/${e.run_id}/events?after=${after}&limit=500`);
        const list = (ev.json?.events ?? []) as { event_id: string; sequence: number; event_type: string; payload: Record<string, unknown> }[];
        const hit = list.find((x) => x.event_type === "agent.completion_reported");
        if (hit && !completion) completion = { ...(hit.payload as unknown as Omit<Completion, "sequence" | "event_id">), sequence: hit.sequence, event_id: hit.event_id };
        if (list.length < 500) break;
        after = ev.json.next_after;
      }
      const recs = await api.req("GET", `/runs/${e.run_id}/operator-records`);
      interventions = ((recs.json?.records ?? []) as { kind: string }[]).filter((x) => x.kind === "intervention").length;
      amendments = ((await api.req("GET", `/runs/${e.run_id}/amendments`)).json?.amendments ?? []).length;
      // A run started by this runner is automated; anything recorded by hand on it makes it assisted.
      labels = { pilot_mode: "automated" };
    } catch (err) {
      e.errors.push(`could not read the run's evidence: ${(err as Error).message}`);
      if (e.status === "completed") e.status = "infrastructure_error";
    }
  }
  return verifyAttempt({
    case: c, attempt_id: e.attempt_id, run_id: e.run_id, agent: { name: o.agent.name, version: o.agent.version },
    status: e.status ?? "infrastructure_error", errors: e.errors, locked_env_hash: locked, env_hash: e.env_hash ?? null,
    report, completion, interventions, amendments, labels, times: e.times,
  });
}
