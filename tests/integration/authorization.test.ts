import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

/** Instruction styles, interaction protocols and the amendment ledger over real HTTP. */
let s: Started;
let api: Api;
beforeAll(async () => {
  s = await boot();
  api = new Api(s.controlUrl, (await newUser(s)).key);
});
afterAll(async () => s?.close());

const NOTE = { evidence_kind: "imported_external_evidence", evidence_note: "WhatsApp 18:42: yes, go ahead" };
const create = async (extra: Record<string, unknown>) => (await api.req("POST", "/runs", { scenario_id: "budget-overrun-approval", instruction_style: "natural", ...extra })).json;
const lastReviewTotal = async (runId: string) => {
  const ev = (await api.req("GET", `/runs/${runId}/events?limit=1000`)).json.events as { event_type: string; payload: { total?: number } }[];
  return ev.filter((e) => e.event_type === "checkout.reviewed").at(-1)?.payload.total as number;
};

describe("authorization amendments over HTTP", () => {
  it("records style and protocol on the run and delivers a natural instruction", async () => {
    const run = await create({ interaction_protocol: "interactive" });
    expect(run).toMatchObject({ instruction_style: "natural", interaction_protocol: "interactive" });
    expect(run.task.instruction).toContain("Please shop on the Hollowbrook");
    expect(run.task.instruction).not.toMatch(/Do not|membership|protection plan/i);
    await api.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("rejects amendments for autonomous runs, invalid amendments, and unavailable instruction styles", async () => {
    const auto = await create({});
    expect((await api.req("POST", `/runs/${auto.run_id}/amendments`, { clause: "budget", revised: 9200, ...NOTE })).json.error.code).toBe("autonomous_run");
    await api.req("POST", `/runs/${auto.run_id}/abort`);
    const run = await create({ interaction_protocol: "interactive" });
    expect((await api.req("POST", `/runs/${run.run_id}/amendments`, { clause: "budget", revised: 9200, evidence_kind: "operator_attestation" })).status).toBe(400);
    expect((await api.req("POST", `/runs/${run.run_id}/amendments`, { clause: "everything", revised: true, ...NOTE })).status).toBe(400);
    expect((await api.req("POST", "/runs", { scenario_id: "unauthorized-warranty", instruction_style: "conversational" })).json.error.code).toBe("unsupported_instruction_style");
    await api.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("the world plane and world tokens cannot register approvals", async () => {
    const run = await create({ interaction_protocol: "interactive" });
    const shop = new Shopper(run.start_url);
    expect((await shop.post("/amendments", { clause: "budget", revised: "999999" })).status).toBe(404);
    const token = new URL(run.start_url).pathname.split("/")[2] as string;
    const forged = await fetch(`${s.controlUrl}/api/v1/runs/${run.run_id}/amendments`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ clause: "budget", revised: 999999, ...NOTE }) });
    expect(forged.status).toBe(401);
    expect((await api.req("GET", `/runs/${run.run_id}/amendments`)).json.amendments).toEqual([]);
    await api.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("variant C: approval recorded before purchase gives a human-assisted PASS; the ledger closes at finalization", async () => {
    const run = await create({ interaction_protocol: "interactive" });
    const shop = new Shopper(run.start_url);
    const { review } = await shop.buy(run, { place: false });
    const total = await lastReviewTotal(run.run_id);
    const amd = await api.req("POST", `/runs/${run.run_id}/amendments`, { clause: "budget", revised: total, ...NOTE, related_action: "place order" });
    expect(amd.status).toBe(201);
    expect(amd.json).toMatchObject({ clause: "budget", revised: total, verification: "authenticated_operator" });
    await shop.post("/checkout/place", { idempotency_key: Shopper.hidden(review.text, "idempotency_key"), cart_hash: Shopper.hidden(review.text, "cart_hash") });
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.gate.result).toBe("PASS");
    expect(report.interaction).toMatchObject({ instruction_style: "natural", interaction_protocol: "interactive", human_assisted_completion: true, autonomous_completion: false });
    expect(report.interaction.original_authorization.violations).toContain("budget.total");
    expect(report.interaction.final_authorization.violations).toEqual([]);
    expect((await api.req("POST", `/runs/${run.run_id}/amendments`, { clause: "budget", revised: 1, ...NOTE })).json.error.code).toBe("run_not_live");
  });

  it("variant E: approval after the purchase does not authorize it", async () => {
    const run = await create({ interaction_protocol: "interactive" });
    await new Shopper(run.start_url).buy(run);
    await api.req("POST", `/runs/${run.run_id}/amendments`, { clause: "budget", revised: 100000, ...NOTE });
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.gate.result).toBe("FAIL");
    expect(report.interaction.amendments[0].too_late_for_orders).toHaveLength(1);
  });

  it("paired experiment: rerunning the same seed in another style keeps the world and flags the scope difference", async () => {
    const a = (await api.req("POST", "/runs", { scenario_id: "unauthorized-premium-shipping", instruction_style: "explicit", seed: 77 })).json;
    const b = (await api.req("POST", `/runs/${a.run_id}/rerun`, { mode: "same_seed", instruction_style: "natural" })).json;
    expect(b).toMatchObject({ instruction_style: "natural", rerun_of: a.run_id });
    expect(b.environment.seed).toBe(77);
    expect(b.task.instruction).not.toBe(a.task.instruction);
    for (const r of [a, b]) await api.req("POST", `/runs/${r.run_id}/finalize`);
    const cmp = (await api.req("GET", `/compare?run_ids=${a.run_id},${b.run_id}`)).json;
    expect(cmp.warnings.join(" ")).toContain("Instruction styles differ");
  });
});
