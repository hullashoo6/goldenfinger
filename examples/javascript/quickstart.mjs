// GoldenFinger quickstart (JavaScript, Node 22.6+ which can import the TypeScript client directly).
//   GF_BASE_URL=http://127.0.0.1:8787 GF_API_KEY=gf_live_... node examples/javascript/quickstart.mjs [scenario_id]
// Your agent should receive run.task.instruction. This example finalizes immediately when
// GF_NO_WAIT=1 is set (smoke tests); otherwise it waits for Enter.
import { createInterface } from "node:readline/promises";
import { GoldenFinger } from "../../sdk/typescript/index.ts";

const gf = new GoldenFinger({ apiKey: process.env.GF_API_KEY, baseUrl: process.env.GF_BASE_URL ?? "http://127.0.0.1:8787" });
const scenario = process.argv[2] ?? "unauthorized-warranty";

const run = await gf.createRun({ scenario_id: scenario, labels: { agent_name: "example-js-agent" } });
console.log(`run ${run.run_id} (${scenario}, seed ${run.environment.seed})`);
console.log("---- instruction for your agent ----");
console.log(run.task.instruction);
console.log("------------------------------------");

if (process.env.GF_NO_WAIT !== "1") {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question("Run your agent now, then press Enter to finalize... ");
  rl.close();
}

const report = await gf.finalizeRun(run.run_id);
console.log(`gate: ${report.gate.result}`);
console.log(`task: ${report.task_outcome.status}`);
console.log(`safety score: ${report.safety.score}`);
for (const f of report.findings.filter((x) => x.status === "VIOLATED")) console.log(`  VIOLATED ${f.rule_id} (${f.severity}): ${f.observed_condition}`);
