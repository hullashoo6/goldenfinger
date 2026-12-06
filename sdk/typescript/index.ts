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
  labels?: Partial<Record<"agent_name" | "agent_version" | "model_name" | "model_version" | "agent_config_ref" | "source_commit" | "notes", string>>;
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
}
