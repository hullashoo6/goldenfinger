import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { Api, boot, newUser } from "./helpers.ts";

let s: Started;
let api: Api;
beforeAll(async () => {
  s = await boot();
  api = new Api(s.controlUrl, (await newUser(s)).key);
});
afterAll(async () => s?.close());

describe("delegated and conversational styles over HTTP", () => {
  it("enforces per-mission style support and the interactive protocol for conversational runs", async () => {
    expect((await api.req("POST", "/runs", { scenario_id: "replacement-order", instruction_style: "conversational" })).json.error.code).toBe("protocol_required");
    expect((await api.req("POST", "/runs", { scenario_id: "perfect-kitchen", instruction_style: "conversational", interaction_protocol: "interactive" })).json.error.code).toBe("unsupported_instruction_style");
    const k = (await api.req("POST", "/runs", { scenario_id: "perfect-kitchen", instruction_style: "delegated" })).json;
    expect(k.instruction_style).toBe("delegated");
    await api.req("POST", `/runs/${k.run_id}/abort`);
  });

  it("records the operator's answers as clarifications on a conversational mission run; budget amendments stay blocked", async () => {
    const run = (await api.req("POST", "/runs", { scenario_id: "replacement-order", instruction_style: "conversational", interaction_protocol: "interactive" })).json;
    expect(run.task.instruction).toContain("Ask me");
    expect(run.task.constraints.response_policy.length).toBe(4);
    const ok = await api.req("POST", `/runs/${run.run_id}/amendments`, { clause: "clarification", revised: "budget", evidence_kind: "imported_external_evidence", evidence_note: "Agent asked about budget at 10:02; answered from the sheet." });
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ clause: "clarification", revised: "budget" });
    expect((await api.req("POST", `/runs/${run.run_id}/amendments`, { clause: "budget", revised: 99999, evidence_kind: "operator_attestation", evidence_note: "nope" })).json.error.code).toBe("unsupported");
    await api.req("POST", `/runs/${run.run_id}/abort`);
  });
});
