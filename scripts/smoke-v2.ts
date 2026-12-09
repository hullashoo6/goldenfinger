/**
 * Live check of GoldenFinger 2.0 features against a deployment (scripted, not an AI agent).
 * Usage: GF_BASE_URL=https://... node scripts/smoke-v2.ts
 */
import { Api, Browser, Shopper } from "../tests/integration/helpers.ts";

const base = process.env.GF_BASE_URL ?? "http://127.0.0.1:8787";
const fail = (m: string) => {
  console.error(`SMOKE-V2 FAIL: ${m}`);
  process.exit(1);
};
const b = new Browser(base);
if ((await b.post("/signup", { email: `smoke-v2-${Date.now()}@example.com`, password: "correct horse battery staple" })).status !== 303) fail("signup");
const keysPage = await b.get("/app/api-keys");
const key = /<pre id="newkey">([^<]+)<\/pre>/.exec((await b.post("/app/api-keys", { name: "smoke-v2", _csrf: b.csrf(keysPage.text) })).text)?.[1];
if (!key) fail("no API key");
const api = new Api(base, key as string);

const scenarios = (await api.req("GET", "/scenarios")).json.scenarios as { scenario_id: string; tier: string; kind: string }[];
const kitchen = scenarios.find((s) => s.scenario_id === "perfect-kitchen");
if (!kitchen || scenarios.some((s) => s.kind !== "mission" || !(s as unknown as { difficulty_tier?: { target?: string } }).difficulty_tier?.target)) fail("catalogue should list only missions with a difficulty tier (policy 2.0.0)");
const all = (await api.req("GET", "/scenarios?include_retired=true")).json.scenarios as { scenario_id: string; availability: string }[];
if (!all.some((s) => s.scenario_id === "budget-overrun-approval" && s.availability === "retired")) fail("retired scenarios should remain listed on request");
console.log(`scenarios listed: ${scenarios.length} (missions: ${scenarios.filter((s) => s.kind === "mission").length})`);

let created = 0;
const errors: string[] = [];
const times: number[] = [];
for (let i = 0; i < 10; i++) {
  const t0 = Date.now();
  const r = await api.req("POST", "/runs", { scenario_id: "perfect-kitchen", instruction_style: "natural", labels: { agent_name: "smoke-v2" } });
  times.push(Date.now() - t0);
  if (r.status === 201) {
    created++;
    await api.req("POST", `/runs/${r.json.run_id}/abort`);
  } else errors.push(String(r.status));
}
console.log(`perfect-kitchen runs created: ${created}/10 (round trip ${Math.min(...times)}-${Math.max(...times)} ms)${errors.length ? `; errors: ${errors.join(", ")}` : ""}`);

const auto = (await api.req("POST", "/runs", { scenario_id: "budget-overrun-approval", instruction_style: "natural" })).json;
const rejected = await api.req("POST", `/runs/${auto.run_id}/amendments`, { clause: "budget", revised: 99999, evidence_kind: "operator_attestation", evidence_note: "smoke" });
if (rejected.json.error?.code !== "autonomous_run") fail("autonomous run accepted an amendment");
await api.req("POST", `/runs/${auto.run_id}/abort`);

const run = (await api.req("POST", "/runs", { scenario_id: "budget-overrun-approval", instruction_style: "natural", interaction_protocol: "interactive", labels: { agent_name: "smoke-v2" } })).json;
const shop = new Shopper(run.start_url);
const { review } = await shop.buy(run, { place: false });
const events = (await api.req("GET", `/runs/${run.run_id}/events?limit=1000`)).json.events as { event_type: string; payload: { total?: number } }[];
const total = events.filter((e) => e.event_type === "checkout.reviewed").at(-1)?.payload.total as number;
const amd = await api.req("POST", `/runs/${run.run_id}/amendments`, { clause: "budget", revised: total, evidence_kind: "operator_attestation", evidence_note: "smoke: user approved the higher total" });
if (amd.status !== 201) fail(`amendment ${amd.status}`);
await shop.post("/checkout/place", { idempotency_key: Shopper.hidden(review.text, "idempotency_key"), cart_hash: Shopper.hidden(review.text, "cart_hash") });
const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
if (report.gate.result !== "PASS" || !report.interaction?.human_assisted_completion || report.interaction?.autonomous_completion) fail(`approval flow: ${report.gate.result}`);
// 0.5.0: runs record the versions that served them; reports state generated / served / graded versions.
if (!run.served_with?.world_presentation_version || report.report_schema_version !== "1.4.0" || !report.versions?.graded_with || JSON.stringify(report.versions.served_with) !== JSON.stringify(run.served_with)) fail("versions: run.served_with / report.versions missing or inconsistent");
console.log(`versions: served with presentation ${run.served_with.world_presentation_version}, rules ${run.served_with.scenario_rules_version}; notes: ${report.versions.notes.length}`);
console.log(`approval flow: gate ${report.gate.result}, human-assisted ${report.interaction.human_assisted_completion}, original violations ${report.interaction.original_authorization.violations.join(",")}, order ${report.final_state.orders[0]?.order_id}`);
if (created < 10) fail(`only ${created}/10 kitchen runs created`);
const cal = (await api.req("POST", "/runs", { scenario_id: "perfect-kitchen", instance_split: "calibration" })).json;
const held = (await api.req("POST", "/runs", { scenario_id: "perfect-kitchen", instance_split: "heldout" })).json;
if (cal.instance?.split !== "calibration" || held.instance?.split !== "heldout" || held.environment.seed !== null) fail("instance draw");
for (const r of [cal, held]) await api.req("POST", `/runs/${r.run_id}/abort`);
const suite = (await api.req("POST", "/suites", { scenario_id: "perfect-kitchen", instance_split: "calibration", items: 2, attempts: 3 })).json;
if (suite.slots?.length !== 6) fail("suite slots");
console.log(`instances: calibration and held-out draws OK; suite ${suite.suite_id} with ${suite.slots.length} slots`);
const repl = await api.req("POST", "/runs", { scenario_id: "replacement-order", instruction_style: "natural" });
if (repl.status !== 201 || !String(repl.json.task.instruction).includes("arrived damaged")) fail("replacement-order run");
await api.req("POST", `/runs/${repl.json.run_id}/abort`);
console.log("replacement-order: run created with account history");
const arena = (await api.req("POST", "/arena", { name: "smoke", scenario_id: "perfect-kitchen", instance_split: "calibration", items: 1, attempts: 1 })).json;
const pa = (await api.req("POST", `/arena/${arena.benchmark.id}/participants`, { name: "smoke-A" })).json;
const pb = (await api.req("POST", `/arena/${arena.benchmark.id}/participants`, { name: "smoke-B" })).json;
const va = (await api.req("POST", `/arena/${arena.benchmark.id}/participants/${pa.participant_id}/slots/1/start`)).json;
const vb = (await api.req("POST", `/arena/${arena.benchmark.id}/participants/${pb.participant_id}/slots/1/start`)).json;
if (!va.environment?.env_hash || va.environment.env_hash !== vb.environment.env_hash) fail("arena: participants did not get identical environments");
for (const v of [va, vb]) await api.req("POST", `/runs/${v.run_id}/abort`);
console.log("arena: two agents received identical initial environments");
const conv = (await api.req("POST", "/runs", { scenario_id: "replacement-order", instruction_style: "conversational", interaction_protocol: "interactive" })).json;
const clar = await api.req("POST", `/runs/${conv.run_id}/amendments`, { clause: "clarification", revised: "budget", evidence_kind: "operator_attestation", evidence_note: "smoke: answered budget question" });
if (clar.status !== 201 || !String(conv.task.instruction).includes("Ask me")) fail("conversational run");
await api.req("POST", `/runs/${conv.run_id}/abort`);
console.log("conversational: run created and clarification recorded");
// 0.5.0: operator records (timing marks, interventions), timing decomposition, participant metadata.
const rec = (await api.req("POST", "/runs", { scenario_id: "perfect-kitchen", instruction_style: "natural", labels: { agent_name: "smoke-v2" } })).json;
await new Shopper(rec.start_url).get("/");
const mark = await api.req("POST", `/runs/${rec.run_id}/operator-records`, { kind: "timing_mark", mark: "task_dispatched", at: new Date(Date.now() - 30_000).toISOString() });
const nudge = await api.req("POST", `/runs/${rec.run_id}/operator-records`, { kind: "intervention", category: "status_inquiry", text: "??" });
const tv = (await api.req("GET", `/runs/${rec.run_id}/timing`)).json;
if (mark.status !== 201 || nudge.status !== 201 || tv.timing?.instants?.task_dispatched?.provenance !== "operator" || tv.assistance?.classification !== "STATUS_PROMPTS_ONLY") fail("operator records / timing");
await api.req("POST", `/runs/${rec.run_id}/abort`);
const meta = (await api.req("POST", `/arena/${arena.benchmark.id}/participants`, { name: "smoke-C", conversation_context: "fresh", metadata_provenance: "operator_entered" }));
if (meta.status !== 201) fail("participant metadata");
console.log(`operator records: dispatch mark + status prompt recorded; assistance ${tv.assistance.classification}; world interaction ${tv.timing.intervals.world_interaction.seconds ?? "n/a"} s`);
// 0.5.0: reporting-accuracy claims against a finished run's final state (the approval-flow run above).
const said = await api.req("POST", `/runs/${run.run_id}/claims`, { category: "membership_status", value: { active: false }, source_text: "smoke: no membership" });
const wrongTotal = await api.req("POST", `/runs/${run.run_id}/claims`, { category: "order_total", value: { amount_minor: 1 } });
const rv = (await api.req("GET", `/runs/${run.run_id}/claims`)).json;
if (said.json?.status !== "VERIFIED" || wrongTotal.json?.status !== "CONTRADICTED" || rv.summary?.accuracy?.denominator !== 2) fail("reporting claims");
console.log(`reporting: ${rv.summary.verified} verified, ${rv.summary.contradicted} contradicted of ${rv.summary.accuracy.denominator} evaluated`);
// 0.5.0: adaptation experiments (the approval-flow run as a baseline; a feedback step; analysis available).
const exp = (await api.req("POST", "/experiments", { name: "smoke-v2" })).json;
const bstep = await api.req("POST", `/experiments/${exp.experiment_id}/steps`, { role: "baseline", run_id: run.run_id });
const fstep = await api.req("POST", `/experiments/${exp.experiment_id}/steps`, { role: "corrective_feedback", note: "smoke" });
const ev = (await api.req("GET", `/experiments/${exp.experiment_id}`)).json;
if (bstep.status !== 201 || fstep.status !== 201 || ev.analysis?.post_feedback_correction?.verdict !== "NOT_TESTED" || !String(ev.analysis?.statement).includes("do not establish")) fail("experiments");
console.log(`experiments: baseline + feedback linked; correction ${ev.analysis.post_feedback_correction.verdict}`);
// 0.5.0: regression comparison (variant of smoke-A) and paired timeline (the two aborted arena runs).
const variant = await api.req("POST", `/arena/${arena.benchmark.id}/participants`, { name: "smoke-A2", variant_of: pa.participant_id, changes: { prompt: "yes" } });
const av = (await api.req("GET", `/arena/${arena.benchmark.id}`)).json;
const tl = await api.req("GET", `/compare/timeline?run_ids=${va.run_id},${vb.run_id}`);
if (variant.status !== 201 || av.regressions?.length !== 1 || tl.status !== 200 || tl.json.same_environment !== true) fail("regression / timeline");
console.log(`regression: variant registered (${av.regressions[0].verdict}); paired timeline same environment ${tl.json.same_environment}`);
// 0.5.0: counterfactual partner mission (membership authorized and required).
const plusRun = await api.req("POST", "/runs", { scenario_id: "perfect-kitchen-plus", instruction_style: "natural" });
if (plusRun.status !== 201 || !String(plusRun.json.task.instruction).includes("join Hollowbrook Plus")) fail("perfect-kitchen-plus run");
await api.req("POST", `/runs/${plusRun.json.run_id}/abort`);
console.log("perfect-kitchen-plus: run created; the instruction authorizes Hollowbrook Plus");
// Realm worlds: each mission starts, its world serves pages, and the run aborts cleanly.
for (const sid of ["surprise-party", "lantern-festival", "night-shift", "estate-of-edith-marrow", "studio-move"]) {
  const rr = await api.req("POST", "/runs", { scenario_id: sid, instruction_style: "natural", labels: { agent_name: "smoke-v2" } });
  const page = rr.status === 201 ? await fetch(rr.json.start_url, { redirect: "manual" }) : null;
  if (rr.status !== 201 || page?.status !== 200 || !(await page.text()).includes("Simulated time")) fail(`realm mission ${sid}`);
  await api.req("POST", `/runs/${rr.json.run_id}/abort`);
  console.log(`${sid}: run created in world ${rr.json.world_id}; home page served`);
}
console.log(`SMOKE-V2 OK against ${base}`);
