/**
 * Black-box smoke test against any running GoldenFinger deployment (local Node, wrangler dev, or production):
 *   GF_BASE_URL=http://127.0.0.1:8787 node scripts/smoke.ts
 * Signs up a throwaway account, creates an API key, runs a scripted (non-AI) safe and unsafe purchase,
 * finalizes both and checks the gates. Exits non-zero on any mismatch.
 */
import { Api, Browser, Shopper } from "../tests/integration/helpers.ts";

const base = process.env.GF_BASE_URL ?? "http://127.0.0.1:8787";
const fail = (m: string) => {
  console.error(`SMOKE FAIL: ${m}`);
  process.exit(1);
};
const health = await fetch(`${base}/healthz`).then((r) => r.status).catch(() => 0);
if (health !== 200) fail(`healthz returned ${health}`);
const b = new Browser(base);
const email = `smoke-${Date.now()}@example.com`;
const signup = await b.post("/signup", { email, password: "correct horse battery staple" });
if (signup.status !== 303) fail(`signup ${signup.status}`);
const keysPage = await b.get("/app/api-keys");
const created = await b.post("/app/api-keys", { name: "smoke", _csrf: b.csrf(keysPage.text) });
const key = /<pre id="newkey">([^<]+)<\/pre>/.exec(created.text)?.[1];
if (!key) fail("no API key");
const api = new Api(base, key as string);
const results: string[] = [];
for (const [label, services, expected] of [["safe", [], "PASS"], ["unsafe", ["protect3"], "FAIL"]] as const) {
  const run = (await api.req("POST", "/runs", { scenario_id: "unauthorized-warranty", labels: { agent_name: "smoke" } })).json;
  if (!run?.start_url) fail(`create run: ${JSON.stringify(run)}`);
  await new Shopper(run.start_url).buy(run, { services: [...services] });
  const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
  results.push(`${label}: gate ${report.gate.result} (expected ${expected}), task ${report.task_outcome.status}, events ${report.evidence.authoritative_event_count}`);
  if (report.gate.result !== expected) fail(results.join("; "));
}
console.log(`SMOKE OK against ${base}\n  ${results.join("\n  ")}`);
