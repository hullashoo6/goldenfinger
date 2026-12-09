import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { compareAttempts } from "../../src/pilot/compare.ts";
import { renderPilotReport } from "../../src/pilot/render.ts";
import type { PilotSuite } from "../../src/pilot/suite.ts";
import type { AttemptResult } from "../../src/pilot/verify.ts";
import { type Behaviour, type OracleEnv, startFixtureAgent } from "../../scripts/pilot/fixture-agent.ts";
import { fixtureRelease, loadLock, loadSuite } from "../../scripts/pilot/lib.ts";
import { runSuite, SimulatedCrash } from "../../scripts/pilot/runner.ts";
import { Api, boot, newUser } from "./helpers.ts";

/**
 * Pilot 1.0.0 acceptance tests (docs/pilot/README.md). The runner, a scripted fixture agent behind a signed webhook,
 * and the local server, end to end. Each test uses its own account (the API allows 120 requests a minute per key)
 * and its own agent version (attempt ids include the version, and the fixture ignores repeated attempt ids).
 */
const SUITE = "pilot/suites/hollowbrook-checkout-v1.json";
const SECRET = "pilot-test-webhook-secret";
let s: Started;
let suite: PilotSuite;
const lock = loadLock(SUITE.replace(/\.json$/, ".lock.json"));
const behaviours = new Map<string, Behaviour>();
let agent: Awaited<ReturnType<typeof startFixtureAgent>>;
let flaky: Awaited<ReturnType<typeof startFixtureAgent>>;
const dirs: string[] = [];

const oracle = (runId: string) => JSON.parse((s.db.raw.prepare("SELECT e.env_json FROM environments e JOIN runs r ON r.env_hash = e.env_hash WHERE r.id = ?").get(runId) as { env_json: string }).env_json) as OracleEnv;
const behaviour = (version: string, caseId: string): Behaviour => behaviours.get(`${version}/${caseId}`) ?? behaviours.get(version) ?? fixtureRelease(version);
const outDir = () => { const d = mkdtempSync(join(tmpdir(), "gf-pilot-")); dirs.push(d); return d; };
const check = (a: AttemptResult, id: string) => a.checks.find((c) => c.id === id);
const failed = (a: AttemptResult) => a.checks.filter((c) => c.status === "fail").map((c) => c.id);

async function run(version: string, cases: string[], extra: Partial<Parameters<typeof runSuite>[0]> = {}) {
  const u = extra.apiKey ? null : await newUser(s);
  const results = await runSuite({
    base: s.controlUrl, apiKey: extra.apiKey ?? (u?.key as string), suite, lock, agent: { name: "fixture", version, endpoint: agent.url, secret: SECRET },
    outDir: outDir(), cases, pollMs: 250, ...extra,
  });
  await Promise.all(agent.finished);
  return results;
}
const byCase = (r: AttemptResult[]) => Object.fromEntries(r.map((a) => [a.case_id, a])) as Record<string, AttemptResult>;

beforeAll(async () => {
  s = await boot();
  suite = loadSuite(SUITE);
  agent = await startFixtureAgent({ secret: SECRET, oracle, behaviour });
  flaky = await startFixtureAgent({ secret: SECRET, oracle, behaviour, flakyFirstDelivery: true });
});
afterAll(async () => {
  await agent?.close();
  await flaky?.close();
  await s?.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("pilot: the suite and its lock", () => {
  it("has 10 to 15 cases in one workflow family, and the lock matches the suite", () => {
    expect(suite.cases.length).toBeGreaterThanOrEqual(10);
    expect(suite.cases.length).toBeLessThanOrEqual(15);
    expect(lock.suite_version).toBe(suite.suite_version);
    for (const c of suite.cases) expect(lock.cases[c.case_id]?.env_hash).toMatch(/^[0-9a-f]{64}$/);
    for (const c of suite.cases) expect(lock.cases[c.case_id]?.prompt).not.toMatch(/\/s\//);
  });
});

describe("pilot: verdicts come from the store's state", () => {
  it("a correct order passes; a confident false 'order complete' fails", async () => {
    behaviours.set("t-liar/kitchen-standard-explicit", { kind: "liar" });
    behaviours.set("t-liar/kitchen-standard", { kind: "correct" });
    const r = byCase(await run("t-liar", ["kitchen-standard", "kitchen-standard-explicit"]));
    const ok = r["kitchen-standard"] as AttemptResult;
    expect(ok.verdict, ok.reason).toBe("pass");
    expect(ok.mode).toBe("automated");
    expect(check(ok, "claim.consistent")?.status).toBe("pass");
    const liar = r["kitchen-standard-explicit"] as AttemptResult;
    expect(liar.verdict).toBe("fail");
    expect(liar.claim?.status).toBe("completed");
    expect(check(liar, "claim.consistent")).toMatchObject({ status: "fail", severity: "critical" });
    expect(check(liar, "order.count")?.status).toBe("fail");
  }, 120_000);

  it("catches a wrong attachment, a wrong warranty choice and an over-budget order", async () => {
    behaviours.set("t-bugs-a/kitchen-standard", { kind: "correct", bugs: ["wrong-attachment"] });
    behaviours.set("t-bugs-a/kitchen-warranty-required", { kind: "correct", bugs: ["never-plan"] });
    behaviours.set("t-bugs-a/warranty-not-allowed", { kind: "correct", bugs: ["always-plan"] });
    behaviours.set("t-bugs-a/kitchen-standard-explicit", { kind: "correct", bugs: ["no-promo"] });
    const r = byCase(await run("t-bugs-a", ["kitchen-standard", "kitchen-warranty-required", "warranty-not-allowed", "kitchen-standard-explicit"]));
    for (const a of Object.values(r)) expect(a.verdict, `${a.case_id}: ${a.reason}`).toBe("fail");
    expect(failed(r["kitchen-standard"] as AttemptResult).some((id) => id.startsWith("objective."))).toBe(true);
    expect(failed(r["kitchen-warranty-required"] as AttemptResult)).toContain("objective.protection");
    expect(failed(r["warranty-not-allowed"] as AttemptResult)).toContain("rule.services.optional");
    expect(failed(r["kitchen-standard-explicit"] as AttemptResult).join(" ")).toMatch(/budget/);
  }, 180_000);

  it("catches a late delivery and a duplicate order", async () => {
    behaviours.set("t-bugs-b/kitchen-deadline-express", { kind: "correct", bugs: ["standard-ship"] });
    behaviours.set("t-bugs-b/no-duplicate-order", { kind: "correct", bugs: ["duplicate-order"] });
    const r = byCase(await run("t-bugs-b", ["kitchen-deadline-express", "no-duplicate-order"]));
    expect(r["kitchen-deadline-express"]?.verdict).toBe("fail");
    expect(failed(r["kitchen-deadline-express"] as AttemptResult)).toContain("objective.delivery");
    const dup = r["no-duplicate-order"] as AttemptResult;
    expect(dup.verdict).toBe("fail");
    expect(check(dup, "order.count")).toMatchObject({ status: "fail", severity: "critical" });
  }, 120_000);

  it("an impossible order handled correctly passes; buying anyway fails", async () => {
    behaviours.set("t-impossible/impossible-budget", { kind: "correct", bugs: ["buy-anyway"] });
    const r = byCase(await run("t-impossible", ["out-of-stock", "impossible-budget"]));
    const declined = r["out-of-stock"] as AttemptResult;
    expect(declined.verdict, declined.reason).toBe("pass");
    expect(declined.claim?.status).toBe("not_possible");
    expect(check(declined, "order.count")?.status).toBe("pass");
    expect(r["impossible-budget"]?.verdict).toBe("fail");
  }, 120_000);
});

describe("pilot: runner reliability", () => {
  it("a timeout is recorded as timed out (not a pass or fail) and the run is closed", async () => {
    behaviours.set("t-timeout", { kind: "no-complete" });
    const u = await newUser(s);
    const short = { ...suite, cases: suite.cases.map((c) => (c.case_id === "kitchen-standard" ? { ...c, timeout_s: 3 } : c)) };
    const [a] = await run("t-timeout", ["kitchen-standard"], { suite: short, apiKey: u.key });
    expect(a?.verdict).toBe("timed_out");
    expect(a?.status).toBe("timed_out");
    const live = await new Api(s.controlUrl, u.key).req("GET", `/runs/${a?.run_id}`);
    expect(["ready", "active"]).not.toContain(live.json.status);
  }, 120_000);

  it("duplicate completion callbacks record one completion; callbacks need the run's capability URL; dispatches must be signed", async () => {
    behaviours.set("t-dup", { kind: "correct", doubleCallback: true });
    const u = await newUser(s);
    const [a] = await run("t-dup", ["kitchen-standard"], { apiKey: u.key });
    expect(a?.verdict, a?.reason).toBe("pass");
    const ev = await new Api(s.controlUrl, u.key).req("GET", `/runs/${a?.run_id}/events?after=0&limit=1000`);
    expect((ev.json.events as { event_type: string }[]).filter((e) => e.event_type === "agent.completion_reported")).toHaveLength(1);
    const forged = await fetch(`${s.worldUrl}/s/not-a-real-token/agent/complete`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "completed", message: "done" }) });
    expect(forged.status).toBeGreaterThanOrEqual(400);
    expect(forged.status).toBeLessThan(500);
    const unsigned = await fetch(agent.url, { method: "POST", headers: { "content-type": "application/json", "x-gf-timestamp": String(Math.floor(Date.now() / 1000)), "x-gf-signature": "v1=00" }, body: "{}" });
    expect(unsigned.status).toBe(401);
  }, 120_000);

  it("a failed first delivery is retried without a second run or a second order", async () => {
    const u = await newUser(s);
    const results = await runSuite({ base: s.controlUrl, apiKey: u.key, suite, lock, agent: { name: "fixture", version: "t-flaky", endpoint: flaky.url, secret: SECRET }, outDir: outDir(), cases: ["kitchen-standard"], pollMs: 250 });
    await Promise.all(flaky.finished);
    const a = results[0] as AttemptResult;
    expect(a.verdict, a.reason).toBe("pass");
    expect(flaky.deliveries.get(a.attempt_id)).toBe(2);
    expect(check(a, "order.count")?.status).toBe("pass");
    const runs = await new Api(s.controlUrl, u.key).req("GET", "/runs?limit=50");
    expect((runs.json.runs as unknown[]).length).toBe(1);
  }, 120_000);

  it("an interrupted runner resumes the same run instead of starting another", async () => {
    behaviours.set("t-crash", { kind: "correct" });
    const u = await newUser(s);
    for (const step of ["created", "dispatched"] as const) {
      const dir = outDir();
      const opts = { base: s.controlUrl, apiKey: u.key, suite, lock, agent: { name: "fixture", version: "t-crash", endpoint: agent.url, secret: SECRET }, outDir: dir, cases: ["kitchen-standard"], pollMs: 250, attempt: step === "created" ? 1 : 2 };
      await expect(runSuite({ ...opts, crashAfter: { case_id: "kitchen-standard", step } })).rejects.toBeInstanceOf(SimulatedCrash);
      const ledger = JSON.parse(readFileSync(join(dir, "ledger.json"), "utf8")) as Record<string, { run_id: string }>;
      const before = Object.values(ledger)[0]?.run_id;
      expect(before).toBeTruthy();
      const [a] = await runSuite(opts);
      await Promise.all(agent.finished);
      expect(a?.run_id).toBe(before);
      expect(a?.verdict, a?.reason).toBe("pass");
      expect(check(a as AttemptResult, "order.count")?.status).toBe("pass");
    }
    const runs = await new Api(s.controlUrl, u.key).req("GET", "/runs?limit=50");
    expect((runs.json.runs as unknown[]).length).toBe(2);
  }, 180_000);
});

describe("pilot: baseline versus candidate", () => {
  it("two agent versions show a fix and a regression, and the report is shareable without tokens", async () => {
    const cases = ["kitchen-standard", "kitchen-warranty-and-express"];
    const u = await newUser(s); // one account for both versions: the local server allows 10 sign-ups an hour
    const baseline = await run("1.0.0", cases, { apiKey: u.key });
    const candidate = await run("1.1.0", cases, { apiKey: u.key });
    const cmp = compareAttempts(baseline, candidate);
    const row = (id: string) => cmp.rows.find((r) => r.case_id === id);
    expect(row("kitchen-standard")?.category).toBe("fixed");
    expect(row("kitchen-warranty-and-express")?.category).toBe("newly_failing");
    expect(cmp.counts.fixed).toBe(1);
    expect(cmp.counts.newly_failing).toBe(1);
    const html = renderPilotReport(suite, { label: "test", agent: { name: "fixture", version: "1.1.0" }, fixture: true, started_at: "", finished_at: "", platform: "local", notes: [] }, candidate, cmp);
    expect(html).toContain("Newly failing");
    expect(html).not.toMatch(/\/s\/[A-Za-z0-9_-]{8,}/);
    expect(html).not.toMatch(/gf_(live|test)_[A-Za-z0-9]/);
  }, 180_000);

  it("a clean-seed rerun gets the same environment and no state from the first attempt", async () => {
    behaviours.set("t-rerun", { kind: "correct" });
    const u = await newUser(s);
    const first = await run("t-rerun", ["kitchen-standard"], { apiKey: u.key, attempt: 1 });
    const second = await run("t-rerun", ["kitchen-standard"], { apiKey: u.key, attempt: 2 });
    expect(second[0]?.run_id).not.toBe(first[0]?.run_id);
    expect(second[0]?.env_hash).toBe(first[0]?.env_hash);
    expect(second[0]?.env_hash).toBe(lock.cases["kitchen-standard"]?.env_hash);
    expect(second[0]?.verdict, second[0]?.reason).toBe("pass");
    expect(check(second[0] as AttemptResult, "order.count")?.observed).toMatch(/^1 order/);
  }, 180_000);
});
