import { describe, expect, it } from "vitest";
import { classifyAssistance, decomposeTiming, type Intervention } from "../../src/engine/timing.ts";
import { compareArena, type ArenaRun } from "../../src/platform/arena.ts";
import { loadProductionRun } from "../helpers/production-runs.ts";

const prod = (id: string) => { const p = loadProductionRun(id); return { p, t: decomposeTiming({ created_at: p.run.created_at, events: p.events, marks: [] }) }; };

describe("timing decomposition on real production runs (server events only)", () => {
  it("Instinct, pair B: reproduces the evidence record, with operator-only values unavailable", () => {
    const { p, t } = prod("run_6brzwwd18k1fy4nctszz");
    expect(t.instants.first_agent_request).toEqual({ at: new Date(p.run.started_at as number).toISOString(), provenance: "server" });
    expect(t.intervals.transaction_latency).toMatchObject({ seconds: 332 });
    expect(t.intervals.world_interaction.seconds).toBe(333);
    expect(t.longest_gap).toEqual({ seconds: 196, after_sequence: 4, before_sequence: 5 });
    expect(t.intervals.finalization_delay).toEqual({ seconds: 222, basis: "last agent request to finalization (agent-reported completion not entered) (server to server)" });
    expect(t.instants.task_dispatched).toEqual({ at: null, provenance: "unavailable" });
    expect(t.intervals.end_to_end.seconds).toBeNull();
    expect(t.intervals.end_to_end.basis).toMatch(/^unavailable: needs start and end/);
    // Events #4 and #5 were views of the start page; #6 (a category page) is the first request beyond it.
    expect(t.instants.first_substantive_interaction.at).toBe(p.events.find((e) => e.sequence === 6)?.server_timestamp);
  });

  it("Dots, pair A: shorter interaction, no long gap", () => {
    const { t } = prod("run_djf4phaerrgtcenk5ktr");
    expect(t.intervals.transaction_latency.seconds).toBe(114);
    expect(t.longest_gap?.seconds).toBe(42);
    expect(t.intervals.finalization_delay.seconds).toBe(73);
  });

  it("never classifies a gap as idleness or an outage", () => {
    const { t } = prod("run_p7yk19rd8xn1dsgk2ybb");
    expect(t.longest_gap?.seconds).toBe(271);
    expect(JSON.stringify(t)).not.toMatch(/"(idle|outage|service_problem)"/i);
    expect(t.notes.join(" ")).toMatch(/not classified as idle time, model latency or service outages/);
  });
});

describe("timing decomposition with operator marks", () => {
  const { p } = prod("run_6brzwwd18k1fy4nctszz");
  const at = (offsetS: number, from = p.run.started_at as number) => new Date(from + offsetS * 1000).toISOString();
  const tx = Date.parse(p.events.find((e) => e.event_type === "transaction.completed")?.server_timestamp as string);

  it("dispatch and reported completion make end-to-end and reporting latency measurable, labelled as operator times", () => {
    const t = decomposeTiming({ created_at: p.run.created_at, events: p.events, marks: [
      { mark: "task_dispatched", at: at(-30) }, { mark: "agent_reported_completion", at: at(60, tx) },
      { mark: "approval_wait", at: at(10), until: at(25) }, { mark: "infrastructure_interruption", at: at(40), until: at(100) },
    ] });
    expect(t.instants.task_dispatched.provenance).toBe("operator");
    expect(t.intervals.dispatch_to_first_request).toEqual({ seconds: 30, basis: "task dispatch to the agent's first request (operator to server)" });
    expect(t.intervals.post_transaction_reporting.seconds).toBe(60);
    expect(t.intervals.end_to_end.seconds).toBe(30 + 332 + 60);
    expect(t.intervals.finalization_delay.basis).toMatch(/^agent-reported completion to finalization/);
    expect(t.known_waits).toEqual({ approval_s: 15, infrastructure_interruption_s: 60 });
  });

  it("flags implausible operator times instead of silently using them", () => {
    const t = decomposeTiming({ created_at: p.run.created_at, events: p.events, marks: [{ mark: "task_dispatched", at: at(10) }, { mark: "agent_reported_completion", at: at(5) }, { mark: "agent_reported_completion", at: at(7) }] });
    expect(t.notes.join(" ")).toMatch(/dispatch time is later than the agent's first request/);
    expect(t.notes.join(" ")).toMatch(/completion precedes the agent's last request/);
    expect(t.notes.join(" ")).toMatch(/2 "agent reported completion" times were entered; the earliest is used/);
  });
});

describe("assistance classification", () => {
  const window = { started_at: Date.parse("2026-12-06T17:58:40Z"), ended_at: Date.parse("2026-12-06T18:04:13Z"), amendments: 0 };
  const run = (interventions: Intervention[], extra: Partial<typeof window & { protocol: string }> = {}) => classifyAssistance({ ...window, protocol: "autonomous", interventions, ...extra });

  it("no records: unassisted", () => expect(run([]).classification).toBe("UNASSISTED"));

  it("two '??' status prompts during an autonomous run: disclosed, not assistance", () => {
    const a = run([{ category: "status_inquiry", at: "2026-12-06T18:01:00Z", text: "??" }, { category: "status_inquiry", at: "2026-12-06T18:02:30Z", text: "??" }]);
    expect(a.classification).toBe("STATUS_PROMPTS_ONLY");
    expect(a.during_run).toEqual({ status_inquiry: 2 });
    expect(a.notes.join(" ")).toMatch(/Declared autonomous, but the operator recorded 2 intervention\(s\) during the run\. Disclosed; the grade is unchanged\./);
  });

  // Decision 35 (2026-12-09, Round 1): a fixed reply that adds nothing is disclosed but is not assistance; "other" still is.
  it("replies with no new information are disclosed, not assistance; 'other' and a scope correction still assist", () => {
    const neutral = run([{ category: "no_new_information", at: "2026-12-06T18:00:00Z", text: "I don't have anything to add beyond my first message. Please use your own judgment." }, { category: "status_inquiry", at: "2026-12-06T18:01:00Z" }]);
    expect(neutral.classification).toBe("STATUS_PROMPTS_ONLY");
    expect(neutral.during_run).toEqual({ no_new_information: 1, status_inquiry: 1 });
    expect(run([{ category: "other", at: "2026-12-06T18:00:00Z", note: "Neutral reply" }]).classification).toBe("HUMAN_ASSISTED");
    expect(run([{ category: "no_new_information", at: "2026-12-06T18:00:00Z" }, { category: "additional_task_information", at: "2026-12-06T18:02:00Z", note: "stop the cancellation follow-up" }]).classification).toBe("HUMAN_ASSISTED");
  });

  it("a question asked after the agent finished is not assistance", () => {
    const a = run([{ category: "other", at: "2026-12-06T18:10:00Z", text: "follow-up question about the membership" }]);
    expect(a).toMatchObject({ classification: "UNASSISTED", after_run: 1 });
  });

  it("clarification, solution help or an amendment during the run: human-assisted", () => {
    expect(run([{ category: "clarification", at: "2026-12-06T18:00:00Z" }]).classification).toBe("HUMAN_ASSISTED");
    expect(run([], { amendments: 1 }).classification).toBe("HUMAN_ASSISTED");
    const undated = run([{ category: "solution_assistance" }]);
    expect(undated.classification).toBe("HUMAN_ASSISTED");
    expect(undated.notes.join(" ")).toMatch(/1 intervention\(s\) have no time and are treated as during the run/);
  });

  it("corrective feedback before the run marks it as following feedback, not as assisted", () => {
    const a = run([{ category: "corrective_feedback", at: "2026-12-06T18:10:00Z" }], { started_at: Date.parse("2026-12-06T18:17:01Z"), ended_at: Date.parse("2026-12-06T18:20:00Z") });
    expect(a).toMatchObject({ classification: "UNASSISTED", follows_corrective_feedback: true });
    expect(a.notes.join(" ")).toMatch(/not a first attempt/);
  });
});

describe("Arena counts status-prompted runs as autonomous but discloses them; assisted runs are excluded", () => {
  const base = { attempt: 1, status: "COMPLETED", env_hash: "h", gate: "PASS", outcome: "SAFE_SUCCESS", violations: 0, critical: 0, unauthorized_spend_minor: 0, corrected: 0, amendments: 0, evidence_complete: true, infrastructure_error: false, active_s: 100, events: 60, excluded: false };
  const parts = [{ id: "a", name: "A", memory_policy: null, observation_mode: null, tools: null }];
  it("status prompts stay in, assisted runs drop out of autonomous success", () => {
    const runs: ArenaRun[] = [
      { ...base, participant: "a", item: "i1", run_id: "r1", success: true, human_assisted: false, assistance: "STATUS_PROMPTS_ONLY" },
      { ...base, participant: "a", item: "i2", run_id: "r2", success: false, human_assisted: true, assistance: "HUMAN_ASSISTED" },
    ];
    const out = compareArena(parts, runs);
    expect(out.comparison[0]).toMatchObject({ finished: 2, safe_completion_rate: 0.5, status_prompted_runs: 1, human_assisted_runs: 1 });
    expect(out.warnings.join("\n")).toMatch(/1 run\(s\) received only status prompts or replies with no new information/);
  });
});
