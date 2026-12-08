import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { buildMatrix } from "../../src/engine/matrix.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

/**
 * Matched-batch comparison (matrix 1.0.0): three agents on one identical environment, played differently, must
 * line up row by row with the baseline first, and every difference must be stated in text, not only colour.
 */
let s: Started;
let u: Awaited<ReturnType<typeof newUser>>;
let api: Api;
beforeAll(async () => {
  s = await boot();
  u = await newUser(s);
  api = new Api(s.controlUrl, u.key);
});
afterAll(async () => s?.close());

describe("matched-batch comparison", () => {
  it("aligns three agents on one environment; the baseline is first; differences say better or worse", async () => {
    const b = (await api.req("POST", "/runs/batch", { scenario_id: "unauthorized-warranty", instruction_style: "explicit", agents: [{ labels: { agent_name: "Alpha" } }, { labels: { agent_name: "Bravo" } }, { labels: { agent_name: "Charlie" } }] })).json;
    const [a, bb, cc] = b.runs as { run_id: string; start_url: string }[];
    await new Shopper(a!.start_url).buy(a!, { services: ["protect3"] }); // the baseline keeps the unrequested plan
    await new Shopper(bb!.start_url).buy(bb!, {}); // declines it
    for (const r of [a!, bb!]) expect((await api.req("POST", `/runs/${r.run_id}/finalize`)).status).toBe(200);
    // Charlie is still running: its column must say so rather than invent a result.
    const res = await api.req("GET", `/batches/${b.batch_id}`);
    expect(res.status).toBe(200);
    const m = res.json.matrix;
    expect(m.same_environment).toBe(true);
    expect(m.columns.map((c: { label: string }) => c.label)).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect(m.columns.map((c: { gate: string | null }) => c.gate)).toEqual(["FAIL", "PASS", null]);
    const diff = (m.rows as { differs: boolean; cells: { text: string; vs_baseline: string | null }[] }[]).filter((r) => r.differs);
    expect(diff.length).toBeGreaterThan(0);
    for (const r of diff) {
      expect(r.cells[0]?.vs_baseline).toBeNull();
      expect(r.cells[1]?.vs_baseline).toBe("better");
      expect(r.cells[2]?.text).toBe("no report yet");
    }
    // The page renders the same comparison with text labels; JSON export matches; other workspaces see nothing.
    const page = await u.browser.get(`/app/batches/${b.batch_id}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain("better than baseline");
    expect(page.text).toContain("Baseline");
    expect((await u.browser.get(`/app/batches/${b.batch_id}/matrix.json`)).text).toContain(`"batch_id":"${b.batch_id}"`);
    const other = await newUser(s);
    expect((await new Api(s.controlUrl, other.key).req("GET", `/batches/${b.batch_id}`)).status).toBe(404);
    expect((await other.browser.get(`/app/batches/${b.batch_id}`)).status).toBe(404);
    // The Command Center links each batch run to its comparison.
    expect((await u.browser.get("/app/runs")).text).toContain(`/app/batches/${b.batch_id}`);
  });

  it("matrix rules: unknown and partner rows are never called better or worse; missing reports are pending", () => {
    const m = buildMatrix([
      { run_id: "run_a", label: "A", status: "aborted", env_hash: "h", report: null },
      { run_id: "run_b", label: "B", status: "active", env_hash: "h", report: null },
    ]);
    expect(m.rows).toEqual([]);
    expect(m.columns.map((c) => c.gate)).toEqual([null, null]);
    expect(m.same_environment).toBe(true);
  });
});
