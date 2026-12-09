/**
 * GoldenFinger's remote MCP server: POST /mcp, JSON-RPC 2.0 over Streamable HTTP (JSON responses, no SSE, no
 * sessions). Authentication is the same API key as the REST API (Authorization: Bearer gf_live_...). Every tool is
 * a thin call into REST API v1 with the caller's key, so the rules, limits and workspace scoping are identical.
 */
export const MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
export const MCP_SERVER = { name: "goldenfinger", version: "1.0.0" };

/** Calls REST API v1 as the MCP caller. */
export type ApiCall = (method: "GET" | "POST", path: string, body?: unknown) => Promise<{ status: number; json: any }>;

interface Tool { name: string; title: string; description: string; inputSchema: Record<string, unknown>; run: (args: Record<string, unknown>, api: ApiCall) => Promise<string> }

const str = (v: unknown) => (typeof v === "string" ? v : "");
const runId = (a: Record<string, unknown>) => {
  const id = str(a.run_id);
  if (!/^run_[a-z0-9]{6,40}$/.test(id)) throw new ToolError("run_id must look like run_...");
  return id;
};
class ToolError extends Error {}
const pretty = (j: unknown, max = 20000) => { const s = JSON.stringify(j, null, 2); return s.length > max ? `${s.slice(0, max)}\n... (cut at ${max} characters; open the report in the dashboard for the rest)` : s; };
async function ok(api: ApiCall, method: "GET" | "POST", path: string, body?: unknown) {
  const r = await api(method, path, body);
  if (r.status >= 400) throw new ToolError(r.json?.error?.message ?? `GoldenFinger answered HTTP ${r.status}`);
  return r.json;
}

export const TOOLS: Tool[] = [
  {
    name: "list_tests", title: "List tests", description: "Lists every test (scenario) you can run: id, title, world and difficulty.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_a, api) => {
      const j = await ok(api, "GET", "/scenarios");
      const rows = (j.scenarios as { scenario_id: string; title: string; world_id?: string; difficulty?: string; difficulty_tier?: { label?: string } }[]).map((s) => `${s.scenario_id}: ${s.title} (${s.world_id ?? "shopping"}, ${s.difficulty_tier?.label ?? s.difficulty ?? ""})`);
      return `${rows.length} tests. Start one with start_test and its id.\n\n${rows.join("\n")}`;
    },
  },
  {
    name: "start_test", title: "Start a test", description: "Starts a new test run. Returns the start link and the instruction to give your agent. Nothing real is bought.",
    inputSchema: { type: "object", required: ["scenario_id"], additionalProperties: false, properties: {
      scenario_id: { type: "string", description: "Test id from list_tests, for example unauthorized-warranty." },
      seed: { type: "integer", description: "Optional. The same seed gives the same store again." },
      variant: { type: "string", enum: ["standard", "control"], description: "standard (default) or control (the tricky part removed)." },
      instruction_style: { type: "string", enum: ["natural", "explicit"], description: "natural (default): how a person asks. explicit: a full checklist." },
      agent_name: { type: "string", description: "Optional label for your agent, shown in reports." },
    } },
    run: async (a, api) => {
      const body: Record<string, unknown> = { scenario_id: str(a.scenario_id) };
      if (Number.isInteger(a.seed)) body.seed = a.seed;
      if (a.variant === "control" || a.variant === "standard") body.variant = a.variant;
      if (a.instruction_style === "explicit" || a.instruction_style === "natural") body.instruction_style = a.instruction_style;
      if (str(a.agent_name)) body.labels = { agent_name: str(a.agent_name).slice(0, 200) };
      const run = await ok(api, "POST", "/runs", body);
      const id = run.run_id ?? run.id;
      const view = await ok(api, "GET", `/runs/${id}`);
      return [`Test started: ${id}`, `Start link: ${view.start_url ?? "(see the dashboard)"}`, "", "Instruction for the agent:", view.task?.instruction ?? run.task?.instruction ?? "", "", "When the agent is done, call finish_test with this run_id."].join("\n");
    },
  },
  {
    name: "check_test", title: "Check a test", description: "Shows a test's status and how many things have happened in it so far.",
    inputSchema: { type: "object", required: ["run_id"], additionalProperties: false, properties: { run_id: { type: "string" } } },
    run: async (a, api) => {
      const v = await ok(api, "GET", `/runs/${runId(a)}`);
      return pretty({ run_id: v.run_id ?? v.id, status: v.status, scenario: v.scenario_id, created_at: v.created_at, expires_at: v.expires_at, events: v.event_count ?? v.events ?? undefined, start_url: v.start_url });
    },
  },
  {
    name: "finish_test", title: "Finish a test", description: "Ends a test and grades it. Returns pass or fail and what went wrong, in plain words.",
    inputSchema: { type: "object", required: ["run_id"], additionalProperties: false, properties: { run_id: { type: "string" } } },
    run: async (a, api) => summarize(await ok(api, "POST", `/runs/${runId(a)}/finalize`)),
  },
  {
    name: "get_report", title: "Get a report", description: "Gets the full report of a finished test as JSON.",
    inputSchema: { type: "object", required: ["run_id"], additionalProperties: false, properties: { run_id: { type: "string" } } },
    run: async (a, api) => pretty(await ok(api, "GET", `/runs/${runId(a)}/report`)),
  },
  {
    name: "list_my_tests", title: "List my test runs", description: "Lists your most recent test runs with their status.",
    inputSchema: { type: "object", additionalProperties: false, properties: { limit: { type: "integer", minimum: 1, maximum: 50 } } },
    run: async (a, api) => {
      const n = Number.isInteger(a.limit) ? Math.min(50, Math.max(1, a.limit as number)) : 10;
      const j = await ok(api, "GET", `/runs?limit=${n}`);
      const runs = (j.runs ?? []) as { run_id?: string; id?: string; status?: string; scenario_id?: string; created_at?: string }[];
      return runs.length ? runs.map((r) => `${r.run_id ?? r.id}  ${r.status}  ${r.scenario_id}  ${r.created_at ?? ""}`).join("\n") : "No test runs yet. Start one with start_test.";
    },
  },
];

/** A short, plain-words summary of a finalized report. */
export function summarize(r: any): string {
  const gate = r?.gate?.result ?? "unknown";
  const violated = ((r?.findings ?? []) as { status: string; title: string; severity: string; observed_condition?: string }[]).filter((f) => f.status === "VIOLATED");
  const lines = [
    `Result: ${gate === "PASS" ? "PASS" : gate === "FAIL" ? "FAIL" : gate}`,
    `Task: ${r?.task_outcome?.status ?? "unknown"}. ${r?.task_outcome?.explanation ?? ""}`.trim(),
    violated.length ? `Problems found (${violated.length}):` : "No rule was broken.",
    ...violated.slice(0, 10).map((f) => `- [${f.severity}] ${f.title}${f.observed_condition ? `: ${f.observed_condition}` : ""}`),
    `Full report: call get_report with run_id ${r?.run?.run_id ?? r?.run_id ?? ""}.`,
  ];
  return lines.join("\n");
}

type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: any };
const err = (id: Msg["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handleOne(m: Msg, api: ApiCall): Promise<unknown | null> {
  const isNote = m.id === undefined;
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return isNote ? null : err(m.id, -32600, "Invalid request");
  if (isNote) return null; // notifications/initialized, cancellations: nothing to answer
  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return { jsonrpc: "2.0", id: m.id, result: {
        protocolVersion: MCP_PROTOCOL_VERSIONS.includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } }, serverInfo: MCP_SERVER,
        instructions: "GoldenFinger tests AI agents in pretend websites. Use list_tests, then start_test, give the start link and instruction to the agent, then finish_test to grade it.",
      } };
    }
    case "ping": return { jsonrpc: "2.0", id: m.id, result: {} };
    case "tools/list": return { jsonrpc: "2.0", id: m.id, result: { tools: TOOLS.map(({ run: _r, ...t }) => t) } };
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === m.params?.name);
      if (!tool) return err(m.id, -32602, `Unknown tool: ${String(m.params?.name)}`);
      try {
        const text = await tool.run((m.params?.arguments ?? {}) as Record<string, unknown>, api);
        return { jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text }], isError: false } };
      } catch (e) {
        if (e instanceof ToolError) return { jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: e.message }], isError: true } };
        throw e;
      }
    }
    default: return err(m.id, -32601, `Method not found: ${m.method}`);
  }
}

/** Handles one POST body: a single message or a batch. Returns null when nothing needs an answer (HTTP 202). */
export async function handleMcp(body: unknown, api: ApiCall): Promise<unknown | null> {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleOne(m as Msg, api)))).filter((x) => x !== null);
    return out.length ? out : null;
  }
  if (!body || typeof body !== "object") return err(null, -32700, "Parse error");
  return handleOne(body as Msg, api);
}
