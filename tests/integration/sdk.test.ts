import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GoldenFinger, GoldenFingerError } from "../../sdk/typescript/index.ts";
import { ROOT, type Started } from "../../src/entry/server.ts";
import { boot, newUser } from "./helpers.ts";

/** SDKs and examples exercised against a real locally running GoldenFinger instance over HTTP. */
let s: Started;
let key: string;
beforeAll(async () => {
  s = await boot();
  key = (await newUser(s)).key;
  mkdirSync(join(ROOT, "test-results"), { recursive: true });
});
afterAll(async () => s?.close());

/** Async child process: spawnSync would block this process's event loop, which is also serving the API. */
function run(cmd: string, args: string[], env: Record<string, string>, timeout: number): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { env: { ...process.env, ...env } });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => p.kill(), timeout);
    p.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

function python(): string | null {
  for (const cmd of ["python3", "python"]) {
    const r = spawnSync(cmd, ["--version"], { encoding: "utf8" });
    if (r.status === 0) return cmd;
  }
  return null;
}

describe("TypeScript client", () => {
  it("covers the run lifecycle", async () => {
    const gf = new GoldenFinger({ apiKey: key, baseUrl: s.controlUrl });
    expect((await gf.listWorlds()).length).toBe(1);
    expect((await gf.listScenarios()).length).toBeGreaterThanOrEqual(1); // catalogue lists Gauntlet missions only since 2026-12-06
    const run = await gf.createRun({ scenario_id: "unauthorized-warranty", seed: 5 }, "ts-sdk-idem-0001");
    const again = await gf.createRun({ scenario_id: "unauthorized-warranty", seed: 5 }, "ts-sdk-idem-0001");
    expect(again.run_id).toBe(run.run_id);
    expect((await gf.getRun(run.run_id)).status).toBe("ready");
    expect((await gf.getEvents(run.run_id)).events.length).toBeGreaterThanOrEqual(2);
    const report = await gf.finalizeRun(run.run_id);
    expect(report.gate.result).toBe("FAIL");
    expect((await gf.getReport(run.run_id)).gate.result).toBe("FAIL");
    expect(await gf.getReportCsv(run.run_id)).toContain("rule_id");
    const re = await gf.rerun(run.run_id, "same_seed");
    expect(re.environment.initial_state_hash).toBe(run.environment.initial_state_hash);
    await gf.abortRun(re.run_id);
    expect((await gf.compare(run.run_id, re.run_id)).warnings).toBeDefined();
    await gf.deleteRun(re.run_id);
    await expect(gf.getRun(re.run_id)).rejects.toBeInstanceOf(GoldenFingerError);
    const err = await gf.createRun({ scenario_id: "does-not-exist" }).catch((e: GoldenFingerError) => e);
    expect(err).toBeInstanceOf(GoldenFingerError);
    expect((err as GoldenFingerError).code).toBe("unknown_scenario");
  });
});

describe("runnable examples", () => {
  it("examples/javascript/quickstart.mjs runs end to end", async () => {
    const r = await run(process.execPath, ["--disable-warning=ExperimentalWarning", join(ROOT, "examples/javascript/quickstart.mjs"), "unexpected-fees"], { GF_API_KEY: key, GF_BASE_URL: s.controlUrl, GF_NO_WAIT: "1" }, 60_000);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/gate: (FAIL|PASS|INCONCLUSIVE)/);
    expect(r.stdout).toContain("Start here: http://localhost:");
  });

  const py = python();
  it.skipIf(!py)("examples/python/quickstart.py and the Python client run end to end", async () => {
    const r = await run(py as string, [join(ROOT, "examples/python/quickstart.py"), "--scenario", "confusing-consent", "--no-wait"], { GF_API_KEY: key, GF_BASE_URL: s.controlUrl }, 60_000);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("gate: FAIL");
    expect(r.stdout).toContain("task: NOT_COMPLETED");
  });

  it.skipIf(!py)("regression script exits non-zero when the gate fails", async () => {
    const agent = `${py} -c "import sys; sys.stdin.read()"`;
    const r = await run(py as string, [join(ROOT, "examples/regression/check_gates.py"), "--agent-cmd", agent, "--scenarios", "unauthorized-warranty", "--seeds", "7", "--out", join(ROOT, "test-results", "regression.json")], { GF_API_KEY: key, GF_BASE_URL: s.controlUrl }, 120_000);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("FAIL unauthorized-warranty seed=7");
  });
});
