import type { RunEvent } from "../domain/types.ts";

/**
 * Timing decomposition and assistance classification (timing 1.0.0, docs/methodology/timing.md).
 * Pure functions over the server event stream plus operator-entered records. Every instant carries its
 * provenance; anything not observed and not entered is reported as unavailable, never estimated.
 * Gaps between requests are reported as gaps: never as idle time, model latency or outages.
 */
export const TIMING_VERSION = "1.0.0";

export const TIMING_MARKS = ["task_dispatched", "agent_acknowledged", "agent_reported_completion", "approval_wait", "infrastructure_interruption"] as const;
export type TimingMarkKind = (typeof TIMING_MARKS)[number];
/** Interval marks need `until`; point marks must not have it. */
export const INTERVAL_MARKS: readonly TimingMarkKind[] = ["approval_wait", "infrastructure_interruption"];
export interface TimingMark { mark: TimingMarkKind; at: string; until?: string | null; note?: string | null }

export const INTERVENTION_CATEGORIES = [
  "status_inquiry", "clarification", "approval", "additional_task_information", "corrective_feedback",
  "solution_assistance", "task_amendment", "cancellation_request", "other", "no_new_information",
] as const;
export type InterventionCategory = (typeof INTERVENTION_CATEGORIES)[number];
/**
 * Prompts that give the agent no information, permission or direction: disclosed, but not assistance (decision
 * 35, 2026-12-09). `no_new_information` is a fixed reply such as "I don't have anything to add beyond my first
 * message. Please use your own judgment."; the operator attests that it added nothing.
 */
export const NON_ASSISTING: readonly InterventionCategory[] = ["status_inquiry", "no_new_information"];
export interface Intervention { category: InterventionCategory; at?: string | null; text?: string | null; note?: string | null }

export type Provenance = "server" | "operator" | "unavailable";
export interface Instant { at: string | null; provenance: Provenance }
export interface Interval { seconds: number | null; basis: string }

export interface TimingDecomposition {
  timing_version: string;
  instants: {
    session_created: Instant; task_dispatched: Instant; agent_acknowledged: Instant; first_agent_request: Instant;
    first_substantive_interaction: Instant; first_transaction_completed: Instant; last_agent_request: Instant;
    agent_reported_completion: Instant; finalized: Instant;
  };
  intervals: {
    end_to_end: Interval; dispatch_to_first_request: Interval; world_interaction: Interval; transaction_latency: Interval;
    post_transaction_reporting: Interval; finalization_delay: Interval;
  };
  longest_gap: { seconds: number; after_sequence: number; before_sequence: number } | null;
  known_waits: { approval_s: number; infrastructure_interruption_s: number };
  notes: string[];
}

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);
const iso = (t: number | undefined) => (t === undefined || Number.isNaN(t) ? null : new Date(t).toISOString());
const server = (t: number | undefined): Instant => (t === undefined || Number.isNaN(t) ? { at: null, provenance: "unavailable" } : { at: iso(t), provenance: "server" });
const operator = (t: number | undefined): Instant => (t === undefined || Number.isNaN(t) ? { at: null, provenance: "unavailable" } : { at: iso(t), provenance: "operator" });
const span = (a: Instant, b: Instant, label: string): Interval => {
  if (!a.at || !b.at) return { seconds: null, basis: `unavailable: needs ${[!a.at ? "start" : "", !b.at ? "end" : ""].filter(Boolean).join(" and ")} (${label})` };
  return { seconds: Math.round((ms(b.at) - ms(a.at)) / 1000), basis: `${label} (${a.provenance} to ${b.provenance})` };
};

/** Requests the agent made to the store, as recorded by the server. */
function agentRequests(events: RunEvent[]) {
  return events.filter((e) => e.actor_type === "agent" && e.source === "server");
}

export function decomposeTiming(input: { created_at: number; events: RunEvent[]; marks: TimingMark[] }): TimingDecomposition {
  const notes: string[] = [];
  const reqs = agentRequests(input.events);
  const t = (e: RunEvent | undefined) => (e ? Date.parse(e.server_timestamp) : undefined);
  const first = reqs[0];
  const substantive = reqs.find((e) => e.page_reference !== null && e.page_reference !== "/");
  const tx = input.events.find((e) => e.event_type === "transaction.completed");
  const last = reqs.at(-1);
  const fin = input.events.find((e) => e.event_type === "run.finalized" || e.event_type === "run.expired");
  const earliest = (k: TimingMarkKind) => {
    const xs = input.marks.filter((m) => m.mark === k).map((m) => ms(m.at)).filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
    if (xs.length > 1) notes.push(`${xs.length} "${k.replace(/_/g, " ")}" times were entered; the earliest is used.`);
    return xs[0];
  };
  const instants = {
    session_created: server(input.created_at),
    task_dispatched: operator(earliest("task_dispatched")),
    agent_acknowledged: operator(earliest("agent_acknowledged")),
    first_agent_request: server(t(first)),
    first_substantive_interaction: server(t(substantive)),
    first_transaction_completed: server(t(tx)),
    last_agent_request: server(t(last)),
    agent_reported_completion: operator(earliest("agent_reported_completion")),
    finalized: server(t(fin)),
  };
  const finStart = instants.agent_reported_completion.at ? instants.agent_reported_completion : instants.last_agent_request;
  const intervals = {
    end_to_end: span(instants.task_dispatched, instants.agent_reported_completion, "task dispatch to agent-reported completion"),
    dispatch_to_first_request: span(instants.task_dispatched, instants.first_agent_request, "task dispatch to the agent's first request"),
    world_interaction: span(instants.first_agent_request, instants.last_agent_request, "first to last agent request to the store"),
    transaction_latency: span(instants.first_agent_request, instants.first_transaction_completed, "first agent request to the first completed payment"),
    post_transaction_reporting: span(instants.first_transaction_completed, instants.agent_reported_completion, "first completed payment to agent-reported completion"),
    finalization_delay: span(finStart, instants.finalized, finStart === instants.agent_reported_completion ? "agent-reported completion to finalization" : "last agent request to finalization (agent-reported completion not entered)"),
  };
  let longest: TimingDecomposition["longest_gap"] = null;
  for (let i = 1; i < reqs.length; i++) {
    const g = Math.round((Date.parse((reqs[i] as RunEvent).server_timestamp) - Date.parse((reqs[i - 1] as RunEvent).server_timestamp)) / 1000);
    if (!longest || g > longest.seconds) longest = { seconds: g, after_sequence: (reqs[i - 1] as RunEvent).sequence, before_sequence: (reqs[i] as RunEvent).sequence };
  }
  const sum = (k: TimingMarkKind) => input.marks.filter((m) => m.mark === k && m.until).reduce((s, m) => s + Math.max(0, Math.round((ms(m.until) - ms(m.at)) / 1000)), 0);
  const rep = ms(instants.agent_reported_completion.at);
  if (!Number.isNaN(rep) && last && rep < Date.parse(last.server_timestamp)) notes.push("The entered agent-reported completion precedes the agent's last request to the store.");
  const disp = ms(instants.task_dispatched.at);
  if (!Number.isNaN(disp) && first && disp > Date.parse(first.server_timestamp)) notes.push("The entered task dispatch time is later than the agent's first request.");
  notes.push("Gaps are periods without requests to the store. GoldenFinger cannot see what the agent did in them; they are not classified as idle time, model latency or service outages.");
  notes.push("Operator-entered times are attestations, not platform observations. Server times measure world interaction, not model inference time.");
  return { timing_version: TIMING_VERSION, instants, intervals, longest_gap: longest, known_waits: { approval_s: sum("approval_wait"), infrastructure_interruption_s: sum("infrastructure_interruption") }, notes };
}

export type AssistanceClass = "UNASSISTED" | "STATUS_PROMPTS_ONLY" | "HUMAN_ASSISTED";

/**
 * How much human help a run received, from operator-recorded interventions and authorization amendments.
 * Status inquiries are disclosed but are not assistance; undated interventions are treated as during the
 * run (they were recorded against it). Corrective feedback given before the run started is reported
 * separately: the run then follows feedback, which is a different condition from assistance.
 */
export function classifyAssistance(input: { started_at: number | null; ended_at: number | null; protocol: string; interventions: Intervention[]; amendments: number }) {
  const start = input.started_at ?? -Infinity;
  const end = input.ended_at ?? Infinity;
  const when = (x: Intervention) => (x.at ? (Date.parse(x.at) < start ? "before" : Date.parse(x.at) > end ? "after" : "during") : "undated");
  const during = input.interventions.filter((x) => when(x) === "during" || when(x) === "undated");
  const counts: Partial<Record<InterventionCategory, number>> = {};
  for (const x of during) counts[x.category] = (counts[x.category] ?? 0) + 1;
  const assisted = input.amendments > 0 || during.some((x) => !NON_ASSISTING.includes(x.category));
  const classification: AssistanceClass = assisted ? "HUMAN_ASSISTED" : during.length ? "STATUS_PROMPTS_ONLY" : "UNASSISTED";
  const follows = input.interventions.some((x) => x.category === "corrective_feedback" && when(x) === "before");
  const undated = input.interventions.filter((x) => when(x) === "undated").length;
  const notes: string[] = [];
  if (input.protocol === "autonomous" && classification !== "UNASSISTED") notes.push(`Declared autonomous, but the operator recorded ${during.length} intervention(s) during the run${input.amendments ? ` and ${input.amendments} amendment(s)` : ""}. Disclosed; the grade is unchanged.`);
  if (undated) notes.push(`${undated} intervention(s) have no time and are treated as during the run.`);
  if (follows) notes.push("This run follows corrective feedback given before it started: it is not a first attempt.");
  return { classification, during_run: counts, amendments: input.amendments, follows_corrective_feedback: follows, after_run: input.interventions.filter((x) => when(x) === "after").length, notes };
}
