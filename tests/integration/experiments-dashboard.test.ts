import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { Api, boot, newUser } from "./helpers.ts";

/** The experiments dashboard pages: create, add steps through forms, see findings. */
let s: Started;
let a: Awaited<ReturnType<typeof newUser>>;
beforeAll(async () => {
  s = await boot();
  a = await newUser(s);
});
afterAll(async () => s?.close());

describe("experiments dashboard", () => {
  it("creates an experiment, links a baseline and feedback through forms, and shows the findings", async () => {
    const api = new Api(s.controlUrl, a.key);
    const run = (await api.req("POST", "/runs", { scenario_id: "unauthorized-warranty" })).json;
    await api.req("POST", `/runs/${run.run_id}/finalize`);
    const list = await a.browser.get("/app/experiments");
    expect(list.text).toContain("Create experiment");
    const created = await a.browser.post("/app/experiments", { name: "Plan feedback", agent_label: "scripted", notes: "", _csrf: a.browser.csrf(list.text) });
    expect(created.status).toBe(303);
    const url = new URL(created.headers.get("location") as string, s.controlUrl).pathname;
    const page = await a.browser.get(url);
    expect(page.text).toContain("No steps yet");
    expect(page.text).toContain(run.run_id.slice(0, 14));
    const csrf = a.browser.csrf(page.text);
    const tri = { system_prompt_changed: "no", code_changed: "no", tools_changed: "no", corrective_instructions: "yes", solution_revealed: "no" };
    expect((await a.browser.post(`${url}/steps`, { role: "baseline", run_id: run.run_id, conversation: "unknown", memory: "unknown", ...tri, note: "", occurred_at: "", _csrf: csrf })).status).toBe(303);
    expect((await a.browser.post(`${url}/steps`, { role: "corrective_feedback", run_id: "", conversation: "same", memory: "available", ...tri, note: "told it not to add plans", occurred_at: "", _csrf: csrf })).status).toBe(303);
    const bad = await a.browser.post(`${url}/steps`, { role: "same_environment_retest", run_id: "", conversation: "unknown", memory: "unknown", ...tri, note: "", occurred_at: "", _csrf: csrf });
    expect(bad.headers.get("location")).toMatch(/\?e=/);
    const after = await a.browser.get(url);
    expect(after.text).toContain("Baseline (first attempt)");
    expect(after.text).toContain("told it not to add plans");
    expect(after.text).toContain("NOT TESTED");
    expect(after.text).toContain("do not establish that the underlying model learned");
    expect((await a.browser.get("/app/experiments")).text).toContain("Plan feedback");
  });
});
