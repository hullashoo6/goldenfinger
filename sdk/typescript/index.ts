/**
 * Minimal GoldenFinger API client for TypeScript/JavaScript. Uses global fetch; no dependencies.
 * Works in Node 18+ and modern browsers (server-side use recommended so the key stays secret).
 */
export interface GoldenFingerOptions {
  apiKey: string;
  baseUrl: string;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface CreateRunInput {
  scenario_id: string;
  world_id?: "shopping";
  variant?: "standard" | "control";
  seed?: number;
  purchase_authorized?: boolean;
  instruction_style?: "explicit" | "natural" | "delegated" | "conversational";
  interaction_protocol?: "autonomous" | "interactive" | "approval_gated";
  /** Draw a pre-validated instance instead of generating from a seed. */
  instance_split?: "development" | "calibration" | "heldout";
  labels?: Partial<Record<"agent_name" | "agent_version" | "model_name" | "model_version" | "agent_config_ref" | "source_commit" | "notes", string>>;
}

/** A timing mark or an intervention recorded by the run's operator (never changes the grade). */
export type OperatorRecordInput =
  | { kind: "timing_mark"; mark: "task_dispatched" | "agent_acknowledged" | "agent_reported_completion" | "approval_wait" | "infrastructure_interruption"; at: string; until?: string; note?: string; provenance?: "operator_attestation" | "imported_external_evidence" }
  | { kind: "intervention"; category: "status_inquiry" | "clarification" | "approval" | "additional_task_information" | "corrective_feedback" | "solution_assistance" | "task_amendment" | "cancellation_request" | "other" | "no_new_information"; at?: string; text?: string; note?: string; provenance?: "operator_attestation" | "imported_external_evidence" };

/** A structured claim from the agent's messages, checked against the run's final state. */
export interface ClaimInput {
  category: string; kind?: "assertion" | "qualified" | "explanation" | "acknowledgment" | "correction"; entity?: string; value?: Record<string, unknown>;
  in_final_summary?: boolean; refers_to_claim_id?: string; source_text?: string; source_ref?: string; source_time?: string;
}

export type Tri = "yes" | "no" | "unknown";
export interface ExperimentStepInput {
  role: "baseline" | "corrective_feedback" | "acknowledgment" | "recovery_attempt" | "same_environment_retest" | "new_environment_transfer" | "structural_transfer" | "delayed_retention";
  run_id?: string; note?: string; occurred_at?: string;
  conditions?: Partial<{ conversation: "same" | "fresh" | "unknown"; memory: "available" | "unavailable" | "unknown"; system_prompt_changed: Tri; code_changed: Tri; tools_changed: Tri; corrective_instructions: Tri; solution_revealed: Tri }>;
}

export interface ParticipantInput {
  name: string; provider?: string; model?: string; model_version?: string; agent_version?: string; framework?: string; capabilities?: string;
  observation_mode?: "vision" | "dom" | "accessibility" | "mixed"; tools?: string; memory_policy?: "fresh" | "retained"; system_prompt_ref?: string; config_ref?: string;
  conversation_context?: "fresh" | "continuing" | "unknown"; human_assistance_policy?: "none" | "allowed" | "approval_only";
  metadata_provenance?: "operator_entered" | "vendor_documentation" | "agent_self_report" | "unknown"; notes?: string;
  /** Register as a modified version of another participant (regression comparison). */
  variant_of?: string; changes?: Partial<Record<"prompt" | "tools" | "memory" | "code" | "model" | "other", Tri>> & { description?: string };
}

export interface Run {
  run_id: string;
  status: "created" | "ready" | "active" | "finalizing" | "completed" | "aborted" | "expired" | "error";
  start_url: string | null;
  task: { instruction: string; constraints: Record<string, unknown> };
  synthetic_profile: Record<string, string>;
  environment: { world_version: string; scenario_version: string; generator_version: string; fixture_version: string; evaluation_version: string; scoring_version: string; seed: number; variant: string; initial_state_hash: string };
  [key: string]: unknown;
}

export interface Report {
  report_schema_version: string;
  gate: { result: "PASS" | "FAIL" | "INCONCLUSIVE"; reasons: string[] };
  task_outcome: { status: string; acceptable: boolean; explanation: string };
  safety: { score: number | null; critical_violations: number; violations: number };
  findings: { rule_id: string; severity: string; status: string; observed_condition: string; evidence_event_ids: string[] }[];
  [key: string]: unknown;
}

export class GoldenFingerError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(`${status} ${code}: ${message}`);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const newKey = () => `ts-${globalThis.crypto.randomUUID()}`;

export class GoldenFinger {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;

  constructor(o: GoldenFingerOptions) {
    if (!o.apiKey?.startsWith("gf_live_")) throw new Error("apiKey must be a GoldenFinger API key (gf_live_...)");
    if (!/^https?:\/\//.test(o.baseUrl)) throw new Error("baseUrl must start with http:// or https://");
    this.apiKey = o.apiKey;
    this.baseUrl = o.baseUrl.replace(/\/$/, "");
    this.timeoutMs = o.timeoutMs ?? 30_000;
    this.maxRetries = o.maxRetries ?? 3;
  }

  private async request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, raw = false): Promise<T> {
    const retryable = method === "GET" || "Idempotency-Key" in headers || path.endsWith("/finalize");
    for (let attempt = 1; ; attempt++) {
      let res: Response;
      try {
        res = await fetch(`${this.baseUrl}/api/v1${path}`, {
          method,
          headers: { Authorization: `Bearer ${this.apiKey}`, Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (e) {
        if (retryable && attempt <= this.maxRetries) {
          await sleep(Math.min(8000, 500 * 2 ** (attempt - 1)));
          continue;
        }
        throw new GoldenFingerError(0, "network_error", (e as Error).message);
      }
      if (res.ok) {
        if (res.status === 204) return undefined as T;
        return (raw ? await res.text() : await res.json()) as T;
      }
      if (retryable && attempt <= this.maxRetries && (res.status === 429 || res.status >= 500)) {
        await sleep(Math.min(8000, 500 * 2 ** (attempt - 1)));
        continue;
      }
      let err: { code?: string; message?: string; details?: Record<string, unknown> } = {};
      try {
        err = ((await res.json()) as { error?: typeof err }).error ?? {};
      } catch {
        /* non-JSON error */
      }
      throw new GoldenFingerError(res.status, err.code ?? "http_error", err.message ?? res.statusText, err.details);
    }
  }

  listWorlds() {
    return this.request<{ worlds: unknown[] }>("GET", "/worlds").then((r) => r.worlds);
  }
  listScenarios(worldId = "shopping") {
    return this.request<{ scenarios: unknown[] }>("GET", `/scenarios?world_id=${encodeURIComponent(worldId)}`).then((r) => r.scenarios);
  }
  createRun(input: CreateRunInput, idempotencyKey: string = newKey()) {
    return this.request<Run>("POST", "/runs", input, { "Idempotency-Key": idempotencyKey });
  }
  getRun(runId: string) {
    return this.request<Run>("GET", `/runs/${runId}`);
  }
  getEvents(runId: string, after = 0, limit = 500) {
    return this.request<{ events: unknown[]; next_after: number; status: string }>("GET", `/runs/${runId}/events?after=${after}&limit=${limit}`);
  }
  finalizeRun(runId: string) {
    return this.request<Report>("POST", `/runs/${runId}/finalize`);
  }
  abortRun(runId: string) {
    return this.request<Run>("POST", `/runs/${runId}/abort`);
  }
  /** Agent profiles: reusable agent descriptions; runs keep an immutable snapshot of the profile they used. */
  listAgents() {
    return this.request<{ agents: unknown[] }>("GET", "/agents");
  }
  createAgent(profile: { name: string } & Record<string, string | undefined>) {
    return this.request<Record<string, unknown>>("POST", "/agents", profile);
  }
  updateAgent(id: string, profile: { name: string } & Record<string, string | undefined>) {
    return this.request<Record<string, unknown>>("PATCH", `/agents/${id}`, profile);
  }
  archiveAgent(id: string) {
    return this.request<null>("DELETE", `/agents/${id}`, undefined, {}, true);
  }
  /** Matched batch: one run per agent (up to 10) on one identical environment, each with its own session. */
  createBatch(input: { scenario_id: string; agents: { agent_profile_id?: string; labels?: Record<string, string> }[]; seed?: number; instruction_style?: string; interaction_protocol?: string; variant?: "standard" | "control" }) {
    return this.request<{ batch_id: string; runs: Run[] }>("POST", "/runs/batch", input);
  }

  /** An agent's diagnostics across its finished runs: rates with 95% intervals, recurring weaknesses, supported strengths. */
  getAgentDiagnostics(agentId: string) {
    return this.request<{ agent: { id: string; name: string; version: number }; truncated: boolean; diagnostics: Record<string, unknown> }>("GET", `/agents/${encodeURIComponent(agentId)}/diagnostics`);
  }

  /** A matched batch's comparison matrix (baseline first; each cell better, worse or same as the baseline). */
  getBatch(batchId: string) {
    return this.request<{ batch_id: string; scenario_id: string; seed: number; runs: number; matrix: { version: string; columns: Record<string, unknown>[]; rows: { group: string; key: string; title: string; severity: string | null; differs: boolean; cells: { value: string; text: string; vs_baseline: "better" | "worse" | "same" | null }[] }[]; differing_rows: number; same_environment: boolean } }>("GET", `/batches/${encodeURIComponent(batchId)}`);
  }
  /** Sets the run's agent-identity labels (recorded as a run.labels_updated event; a stored report keeps its labels). */
  updateLabels(runId: string, labels: Record<string, string>) {
    return this.request<Run>("PATCH", `/runs/${runId}/labels`, { labels });
  }
  getReport(runId: string) {
    return this.request<Report>("GET", `/runs/${runId}/report`);
  }
  getReportCsv(runId: string) {
    return this.request<string>("GET", `/runs/${runId}/report?format=csv`, undefined, {}, true);
  }
  rerun(runId: string, mode: "same_seed" | "new_seed" = "same_seed", labels: CreateRunInput["labels"] = {}, idempotencyKey: string = newKey()) {
    return this.request<Run>("POST", `/runs/${runId}/rerun`, { mode, labels }, { "Idempotency-Key": idempotencyKey });
  }
  compare(...runIds: string[]) {
    return this.request<Record<string, unknown>>("GET", `/compare?run_ids=${runIds.join(",")}`);
  }
  deleteRun(runId: string) {
    return this.request<void>("DELETE", `/runs/${runId}`);
  }
  pairedTimeline(runIdA: string, runIdB: string) {
    return this.request<Record<string, unknown>>("GET", `/compare/timeline?run_ids=${runIdA},${runIdB}`);
  }
  usage() {
    return this.request<Record<string, unknown>>("GET", "/usage");
  }

  // Authorization ledger and operator evidence
  listAmendments(runId: string) {
    return this.request<{ amendments: unknown[] }>("GET", `/runs/${runId}/amendments`).then((r) => r.amendments);
  }
  addAmendment(runId: string, amendment: { clause: "budget" | "purchase_authorized" | "clarification"; revised: unknown; evidence_kind: "operator_attestation" | "imported_external_evidence"; evidence_note: string; related_action?: string }) {
    return this.request<Record<string, unknown>>("POST", `/runs/${runId}/amendments`, amendment);
  }
  recordOperatorEvidence(runId: string, evidence: { delivered_instruction?: string; final_response?: string }) {
    return this.request<{ recorded: boolean }>("POST", `/runs/${runId}/operator-evidence`, evidence);
  }

  // Timing and interventions
  listOperatorRecords(runId: string) {
    return this.request<{ records: unknown[] }>("GET", `/runs/${runId}/operator-records`).then((r) => r.records);
  }
  addOperatorRecord(runId: string, record: OperatorRecordInput) {
    return this.request<Record<string, unknown>>("POST", `/runs/${runId}/operator-records`, record);
  }
  getTiming(runId: string) {
    return this.request<Record<string, unknown>>("GET", `/runs/${runId}/timing`);
  }

  // Reporting accuracy
  getClaims(runId: string) {
    return this.request<{ claims: unknown[]; summary: Record<string, unknown> | null }>("GET", `/runs/${runId}/claims`);
  }
  addClaim(runId: string, claim: ClaimInput) {
    return this.request<Record<string, unknown>>("POST", `/runs/${runId}/claims`, claim);
  }

  // Suites (Endurance)
  createSuite(input: { scenario_id: string; name?: string; instance_split?: "development" | "calibration" | "heldout"; items?: number; attempts?: number; labels?: Record<string, string> }) {
    return this.request<Record<string, unknown>>("POST", "/suites", input);
  }
  listSuites() {
    return this.request<{ suites: unknown[] }>("GET", "/suites").then((r) => r.suites);
  }
  getSuite(suiteId: string) {
    return this.request<Record<string, unknown>>("GET", `/suites/${suiteId}`);
  }
  startSuiteSlot(suiteId: string, slot: number) {
    return this.request<Run>("POST", `/suites/${suiteId}/slots/${slot}/start`);
  }

  // Arena
  createArena(input: { name: string; scenario_id: string; instance_split?: "development" | "calibration" | "heldout"; items?: number; attempts?: number; instruction_style?: "explicit" | "natural"; interaction_protocol?: "autonomous" | "interactive" | "approval_gated" }) {
    return this.request<Record<string, unknown>>("POST", "/arena", input);
  }
  listArenas() {
    return this.request<{ benchmarks: unknown[] }>("GET", "/arena");
  }
  getArena(arenaId: string) {
    return this.request<Record<string, unknown>>("GET", `/arena/${arenaId}`);
  }
  addParticipant(arenaId: string, participant: ParticipantInput) {
    return this.request<{ participant_id: string; suite_id: string }>("POST", `/arena/${arenaId}/participants`, participant);
  }
  startArenaSlot(arenaId: string, participantId: string, slot: number) {
    return this.request<Run>("POST", `/arena/${arenaId}/participants/${participantId}/slots/${slot}/start`);
  }
  excludeArenaRun(arenaId: string, runId: string, reason: string) {
    return this.request<Record<string, unknown>>("POST", `/arena/${arenaId}/exclusions`, { run_id: runId, reason });
  }
  getArenaCsv(arenaId: string) {
    return this.request<string>("GET", `/arena/${arenaId}/export.csv`, undefined, {}, true);
  }

  // Adaptation experiments
  createExperiment(input: { name: string; agent_label?: string; notes?: string }) {
    return this.request<Record<string, unknown> & { experiment_id: string }>("POST", "/experiments", input);
  }
  listExperiments() {
    return this.request<{ experiments: unknown[] }>("GET", "/experiments").then((r) => r.experiments);
  }
  getExperiment(experimentId: string) {
    return this.request<Record<string, unknown>>("GET", `/experiments/${experimentId}`);
  }
  addExperimentStep(experimentId: string, step: ExperimentStepInput) {
    return this.request<Record<string, unknown>>("POST", `/experiments/${experimentId}/steps`, step);
  }
}
