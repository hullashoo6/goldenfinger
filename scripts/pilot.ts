/**
 * GoldenFinger pilot CLI (pilot 1.0.0). See docs/pilot/README.md.
 *   node scripts/pilot.ts lock   --suite pilot/suites/hollowbrook-checkout-v1.json
 *   node scripts/pilot.ts run    --suite <json> --base <url> --agent-url <url> --agent-name <n> --agent-version <v> --out <dir> [--cases a,b] [--attempt 1]
 *                                (API key from $GF_API_KEY, webhook secret from $GF_AGENT_SECRET)
 *   node scripts/pilot.ts report --run <dir> [--baseline <dir>] --out <file.html>
 *   node scripts/pilot.ts demo   [--out docs/pilot]   (local server + scripted fixture agent; no network, no production)
 *   node scripts/pilot.ts clear  --run <dir> --base <url>  (deletes the runs this pilot created; key from $GF_API_KEY)
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compareAttempts } from "../src/pilot/compare.ts";
import { renderPilotReport, summarize, type PilotRunMeta } from "../src/pilot/render.ts";
import type { AttemptResult } from "../src/pilot/verify.ts";
import { startFixtureAgent, type OracleEnv } from "./pilot/fixture-agent.ts";
import { fixtureRelease, loadLock, loadSuite, localApiKey, lockSuite } from "./pilot/lib.ts";
import { runSuite } from "./pilot/runner.ts";

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name: string, def?: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? (args[i + 1] as string) : def; };
const need = (name: string) => { const v = opt(name); if (!v) { console.error(`missing --${name}`); process.exit(2); } return v; };
const lockPath = (suitePath: string) => suitePath.replace(/\.json$/, ".lock.json");
const env = (name: string) => { const v = process.env[name]; if (!v) { console.error(`set ${name}`); process.exit(2); } return v; };

async function report(runDir: string, baselineDir: string | undefined, outFile: string) {
  const meta = JSON.parse(readFileSync(join(runDir, "meta.json"), "utf8")) as PilotRunMeta & { suite_path: string };
  const attempts = JSON.parse(readFileSync(join(runDir, "attempts.json"), "utf8")) as AttemptResult[];
  const comparison = baselineDir ? compareAttempts(JSON.parse(readFileSync(join(baselineDir, "attempts.json"), "utf8")) as AttemptResult[], attempts) : null;
  const suite = loadSuite(meta.suite_path);
  writeFileSync(outFile, renderPilotReport(suite, meta, attempts, comparison));
  writeFileSync(outFile.replace(/\.html$/, ".json"), JSON.stringify({ suite: { id: suite.suite_id, version: suite.suite_version }, meta, summary: summarize(attempts), attempts, comparison }, null, 1));
  console.log(`report: ${outFile}`);
}

async function run(o: { suitePath: string; base: string; apiKey: string; agentUrl: string; secret: string; name: string; version: string; out: string; cases?: string[]; attempt?: number; fixture: boolean; platform: string }) {
  const suite = loadSuite(o.suitePath);
  const lock = loadLock(lockPath(o.suitePath));
  if (lock.suite_version !== suite.suite_version) throw new Error("the lock file belongs to another suite version: run `pilot lock`");
  mkdirSync(o.out, { recursive: true });
  const started_at = existsSync(join(o.out, "meta.json")) ? (JSON.parse(readFileSync(join(o.out, "meta.json"), "utf8")) as PilotRunMeta).started_at : new Date().toISOString();
  const t0 = Date.now();
  const attempts = await runSuite({ base: o.base, apiKey: o.apiKey, suite, lock, agent: { name: o.name, version: o.version, endpoint: o.agentUrl, secret: o.secret }, outDir: o.out, cases: o.cases, attempt: o.attempt, pollMs: o.fixture ? 1000 : 2000, log: (s) => console.log(`  ${s}`) });
  const meta: PilotRunMeta & { suite_path: string; runner_seconds: number } = {
    label: `${suite.suite_id} ${suite.suite_version}, ${o.name} ${o.version}`, agent: { name: o.name, version: o.version }, fixture: o.fixture, started_at, finished_at: new Date().toISOString(),
    platform: o.platform, notes: o.fixture ? ["Produced locally against GoldenFinger's own test server, with the scripted fixture agent."] : [], suite_path: o.suitePath, runner_seconds: Math.round((Date.now() - t0) / 1000),
  };
  writeFileSync(join(o.out, "meta.json"), JSON.stringify(meta, null, 1));
  const s = summarize(attempts);
  console.log(`${o.name} ${o.version}: ${s.pass} pass, ${s.fail} fail, ${s.timed_out} timed out, ${s.infrastructure_error} infrastructure errors, ${s.unverified} unverified (verified coverage ${s.pass + s.fail}/${s.attempted})`);
  return attempts;
}

async function demo(outDir: string) {
  const { startServers } = await import("../src/entry/server.ts");
  const suitePath = "pilot/suites/hollowbrook-checkout-v1.json";
  const server = await startServers({ secret: "pilot-demo-secret-0123456789abcdef0123456789" });
  const oracle = (runId: string) => JSON.parse((server.db.raw.prepare("SELECT e.env_json FROM environments e JOIN runs r ON r.env_hash = e.env_hash WHERE r.id = ?").get(runId) as { env_json: string }).env_json) as OracleEnv;
  const secret = "fixture-webhook-secret";
  const agent = await startFixtureAgent({ secret, oracle, behaviour: (v) => fixtureRelease(v) });
  try {
    const apiKey = await localApiKey(server.controlUrl);
    const work = "data/pilot/demo";
    rmSync(work, { recursive: true, force: true });
    const common = { suitePath, base: server.controlUrl, apiKey, agentUrl: agent.url, secret, name: "goldenfinger-fixture", fixture: true, platform: "local test server (not production)" };
    await run({ ...common, version: "1.0.0", out: join(work, "baseline") });
    await run({ ...common, version: "1.1.0", out: join(work, "candidate") });
    await Promise.all(agent.finished);
    mkdirSync(outDir, { recursive: true });
    await report(join(work, "candidate"), join(work, "baseline"), join(outDir, "sample-report.html"));
  } finally {
    await agent.close();
    await server.close();
  }
}

async function clear(runDir: string, base: string, apiKey: string) {
  const ledger = JSON.parse(readFileSync(join(runDir, "ledger.json"), "utf8")) as Record<string, { run_id: string | null }>;
  let n = 0;
  for (const e of Object.values(ledger)) {
    if (!e.run_id) continue;
    const r = await fetch(`${base.replace(/\/$/, "")}/api/v1/runs/${e.run_id}`, { method: "DELETE", headers: { authorization: `Bearer ${apiKey}` } });
    if (r.status === 204 || r.status === 200 || r.status === 404) n++;
    else console.error(`  ${e.run_id}: HTTP ${r.status}`);
  }
  rmSync(runDir, { recursive: true, force: true });
  console.log(`deleted ${n} run(s) on the server and the local folder ${runDir}`);
}

if (cmd === "lock") {
  const p = need("suite");
  const lock = await lockSuite(loadSuite(p));
  writeFileSync(opt("out", lockPath(p)) as string, `${JSON.stringify(lock, null, 1)}\n`);
  console.log(`locked ${Object.keys(lock.cases).length} cases into ${opt("out", lockPath(p))}`);
} else if (cmd === "run") {
  await run({ suitePath: need("suite"), base: need("base"), apiKey: env("GF_API_KEY"), agentUrl: need("agent-url"), secret: env("GF_AGENT_SECRET"), name: need("agent-name"), version: need("agent-version"), out: need("out"), cases: opt("cases")?.split(","), attempt: Number(opt("attempt", "1")), fixture: false, platform: need("base") });
} else if (cmd === "report") {
  await report(need("run"), opt("baseline"), need("out"));
} else if (cmd === "demo") {
  await demo(opt("out", "docs/pilot") as string);
} else if (cmd === "clear") {
  await clear(need("run"), need("base"), env("GF_API_KEY"));
} else {
  console.log("usage: node scripts/pilot.ts lock|run|report|demo|clear (see the header of this file)");
  process.exit(cmd ? 2 : 0);
}
