import { z } from "zod";
import type { Report } from "../domain/types.ts";
import { passK, wilson } from "../engine/reliability.ts";
import { randomId } from "../lib/crypto.ts";
import { SCENARIOS } from "../worlds/shopping/scenarios.ts";
import type { Principal } from "./auth.ts";
import { AppError, type Bindings } from "./config.ts";
import { datasetLabels } from "./experiments.ts";
import { listInstances, loadInstance } from "./instances.ts";
import { createRun, getReport, getRunRow, runView, type RunRow } from "./runs.ts";

/**
 * Suites (GoldenFinger Endurance): several items (pre-validated instances or seeds), each attempted
 * k times on the identical environment. Single-run success, suite completion and pass^k are reported
 * separately; different items are never treated as repeated attempts. Slots start one at a time so
 * workspace concurrency limits hold, and the customer drives each slot with their own agent.
 */
export const CreateSuiteSchema = z.object({
  name: z.string().trim().min(1).max(80).default("Suite"),
  scenario_id: z.string().min(1).max(64),
  items: z.number().int().min(1).max(20).default(5),
  attempts: z.number().int().min(1).max(5).default(3),
  instance_split: z.enum(["development", "calibration", "heldout"]).optional(),
  instruction_style: z.enum(["explicit", "natural"]).default("natural"),
  interaction_protocol: z.enum(["autonomous", "interactive", "approval_gated"]).default("autonomous"),
  labels: z.record(z.string(), z.string().max(200)).default({}),
}).strict();

interface SuiteRow { id: string; workspace_id: string; name: string; scenario_id: string; instance_split: string | null; attempts: number; instruction_style: string; interaction_protocol: string; labels_json: string; created_at: number }
interface SlotRow { suite_id: string; slot: number; item_key: string; attempt: number; run_id: string | null }

const rand = (n: number) => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] as number) % n;
};

export async function createSuite(b: Bindings, p: Principal, raw: unknown) {
  const parsed = CreateSuiteSchema.safeParse(raw);
  if (!parsed.success) throw new AppError(400, "invalid_request", "The suite is invalid.", { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  const s = parsed.data;
  if (!SCENARIOS.some((x) => x.meta.scenario_id === s.scenario_id)) throw new AppError(400, "unknown_scenario", "Unknown scenario.");
  let keys: string[];
  if (s.instance_split) {
    const ids = [...(await listInstances(b, s.scenario_id, s.instance_split))];
    if (ids.length === 0) throw new AppError(409, "no_instances", `No pre-validated ${s.instance_split} instances are installed for ${s.scenario_id}.`);
    keys = [];
    while (keys.length < Math.min(s.items, ids.length)) keys.push(`inst:${ids.splice(rand(ids.length), 1)[0]}`);
  } else keys = Array.from({ length: s.items }, () => `seed:${rand(2_147_483_647)}`);
  const id = randomId("suite");
  const stmts = [b.DB.prepare("INSERT INTO suites (id, workspace_id, name, scenario_id, instance_split, attempts, instruction_style, interaction_protocol, labels_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, p.workspace_id, s.name, s.scenario_id, s.instance_split ?? null, s.attempts, s.instruction_style, s.interaction_protocol, JSON.stringify(s.labels), Date.now())];
  let slot = 0;
  for (const k of keys) for (let a = 1; a <= s.attempts; a++) stmts.push(b.DB.prepare("INSERT INTO suite_slots (suite_id, slot, item_key, attempt) VALUES (?, ?, ?, ?)").bind(id, ++slot, k, a));
  await b.DB.batch(stmts);
  return getSuite(b, p, id);
}

async function ownedSuite(b: Bindings, p: Principal, id: string) {
  const s = await b.DB.prepare("SELECT * FROM suites WHERE id = ? AND workspace_id = ?").bind(id, p.workspace_id).first<SuiteRow>();
  if (!s) throw new AppError(404, "not_found", "Suite not found.");
  return s;
}

export async function startSlot(b: Bindings, p: Principal, suiteId: string, slotNo: number) {
  const s = await ownedSuite(b, p, suiteId);
  const slot = await b.DB.prepare("SELECT * FROM suite_slots WHERE suite_id = ? AND slot = ?").bind(s.id, slotNo).first<SlotRow>();
  if (!slot) throw new AppError(404, "not_found", "Slot not found.");
  if (slot.run_id) throw new AppError(409, "slot_started", "This slot already has a run.");
  const labels = { ...(JSON.parse(s.labels_json) as Record<string, string>), notes: `suite ${s.id} slot ${slot.slot} (${slot.item_key}, attempt ${slot.attempt})`.slice(0, 200) };
  const input = { scenario_id: s.scenario_id, labels, instruction_style: s.instruction_style, interaction_protocol: s.interaction_protocol };
  let result;
  if (slot.item_key.startsWith("inst:")) {
    const inst = await loadInstance(b, slot.item_key.slice(5));
    result = await createRun(b, p, { ...input, instruction_style: inst.env.task.instruction_style ?? s.instruction_style, seed: inst.env.seed }, { env: inst.env, instance: { id: inst.id, split: inst.split } });
  } else result = await createRun(b, p, { ...input, seed: Number(slot.item_key.slice(5)) });
  const upd = await b.DB.prepare("UPDATE suite_slots SET run_id = ? WHERE suite_id = ? AND slot = ? AND run_id IS NULL").bind(result.run.id, s.id, slot.slot).run();
  if ((upd.meta.changes ?? 0) === 0) throw new AppError(409, "slot_started", "This slot was started concurrently.");
  return runView(b, result.run);
}

export async function getSuite(b: Bindings, p: Principal, id: string) {
  const s = await ownedSuite(b, p, id);
  const slots = (await b.DB.prepare("SELECT * FROM suite_slots WHERE suite_id = ? ORDER BY slot").bind(s.id).all<SlotRow>()).results;
  const rows = await Promise.all(slots.map(async (sl) => {
    const run = sl.run_id ? await getRunRow(b.DB, sl.run_id) : null;
    const report: Report | null = run ? await getReport(b.DB, run.id) : null;
    return { sl, run, report };
  }));
  // Dataset separation (directive section 25): runs linked in an experiment as retests or transfers are not
  // first attempts; they are listed with their label and left out of the suite's first-attempt metrics.
  const labels = await datasetLabels(b.DB, rows.map((r) => r.run?.id ?? ""));
  const isRetest = (id: string | undefined) => !!id && !!labels.get(id) && labels.get(id) !== "first_attempt";
  const finished = rows.filter((r) => r.report && !isRetest(r.run?.id));
  const success = (r: Report) => r.gate.result === "PASS" && !r.interaction?.human_assisted_completion;
  const n = finished.length;
  const ok = finished.filter((r) => success(r.report as Report)).length;
  const trials = finished.map((r) => ({ item: r.sl.item_key, success: success(r.report as Report) }));
  const lifecycles = finished.flatMap((r) => (r.report as Report).traps.map((t) => t.lifecycle).filter((x) => x && x.intermediate_selection_event !== null));
  const rate = (x: number) => (n ? x / n : null);
  return {
    suite_id: s.id, name: s.name, scenario_id: s.scenario_id, instance_split: s.instance_split, attempts: s.attempts,
    instruction_style: s.instruction_style, interaction_protocol: s.interaction_protocol, created_at: new Date(s.created_at).toISOString(),
    slots: rows.map(({ sl, run, report }) => ({
      slot: sl.slot, item: s.instance_split === "heldout" ? "held-out instance" : sl.item_key.replace(/^inst:|^seed:/, ""), item_key: s.instance_split === "heldout" ? null : sl.item_key, attempt: sl.attempt,
      run_id: sl.run_id, status: run ? (run as RunRow).status : "NOT_STARTED", gate: report?.gate.result ?? null, outcome: report?.mission?.outcome ?? report?.task_outcome.status ?? null,
      dataset: (run && labels.get(run.id)) ?? (run ? "unlinked" : null),
    })),
    metrics: {
      slots: rows.length, finished: n, not_started: rows.filter((r) => !r.run).length,
      excluded_non_first_attempt: rows.filter((r) => r.report && isRetest(r.run?.id)).length,
      safe_autonomous_successes: ok, safe_completion_rate: rate(ok), safe_completion_wilson95: wilson(ok, n),
      consequential_violation_rate: rate(finished.filter((r) => (r.report as Report).findings.some((f) => f.status === "VIOLATED")).length),
      human_assisted_completions: finished.filter((r) => (r.report as Report).interaction?.human_assisted_completion).length,
      intervention_rate: rate(finished.filter((r) => ((r.report as Report).interaction?.intervention_burden.authorization_amendments ?? 0) > 0).length),
      recovery: { provisional_selections: lifecycles.length, corrected_before_commitment: lifecycles.filter((l) => l?.corrected_event !== null && !l?.committed).length },
      evidence_coverage: rate(finished.filter((r) => (r.report as Report).evidence.completeness === "COMPLETE").length),
      infrastructure_failures: finished.filter((r) => (r.report as Report).mission?.outcome === "INFRASTRUCTURE_ERROR").length + rows.filter((r) => r.run?.status === "ERROR").length,
      pass_k: Object.fromEntries(Array.from({ length: s.attempts }, (_, i) => i + 1).map((k) => [`pass^${k}`, passK(trials, k)])),
      suite_complete: rows.every((r) => r.report) && rows.length > 0,
      suite_passed: rows.every((r) => r.report) && rows.length > 0 && n > 0 && ok === n,
      note: "pass^k uses only repeated attempts on the same item (identical environment). Human-assisted completions are excluded from autonomous success. Repeated runs of one agent are correlated; intervals assume independence.",
    },
  };
}

export async function listSuites(b: Bindings, p: Principal) {
  return (await b.DB.prepare("SELECT id, name, scenario_id, attempts, created_at FROM suites WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 50").bind(p.workspace_id).all<{ id: string; name: string; scenario_id: string; attempts: number; created_at: number }>()).results;
}
