import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { boot, newUser } from "./helpers.ts";

/** Experiment planner (power 1.0.0) on the Experiments page: textbook numbers and the plan's run allowance. */
let s: Started;
beforeAll(async () => { s = await boot(); });
afterAll(async () => s?.close());

describe("experiment planner", () => {
  it("50% vs 70% at 80% power: 93 runs per agent, which the free plan spreads over two months", async () => {
    const u = await newUser(s);
    const page = await u.browser.get("/app/experiments?baseline=50&target=70&power=80");
    expect(page.status).toBe(200);
    expect(page.text).toContain("93 runs per agent");
    expect(page.text).toContain("(186 for two agents)");
    expect(page.text).toMatch(/Your plan allows 100 runs per month: this design needs 2 months of runs/);
    expect(page.text).toContain("none: too few runs");
  });

  it("invalid input falls back to defaults and equal rates are refused", async () => {
    const u = await newUser(s);
    expect((await u.browser.get("/app/experiments?baseline=abc&target=500")).text).toContain("to detect 60% versus 80%");
    expect((await u.browser.get("/app/experiments?baseline=70&target=70")).text).toContain("Choose two different rates.");
  });
});
