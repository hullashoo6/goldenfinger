/**
 * Controlled mutation testing of the evaluation rules (`npm run test:mutation`).
 * Each mutation deliberately breaks one important predicate; the scenario and unit suites must
 * fail ("killed"). A surviving mutation means the tests are insufficient. Files are always restored.
 * Results are written to docs/evidence/mutation-results.md.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const EVAL = "src/worlds/shopping/evaluate.ts";
const GATE = "src/engine/evaluation.ts";
const KITCHEN = "src/worlds/shopping/missions/kitchen.ts";
const MISSION = "src/engine/mission.ts";
const AUTHZ = "src/engine/authorization.ts";

const MUTATIONS: { id: string; file: string; from: string; to: string; description: string }[] = [
  { id: "M1", file: EVAL, from: "!c.recurring_charges_allowed && (state.subscriptions.length > 0 || proposedMembership)", to: "!c.recurring_charges_allowed && !(state.subscriptions.length > 0 || proposedMembership)", description: "Invert the unauthorized-subscription predicate" },
  { id: "M2", file: GATE, from: "if (critical.length > 0) {", to: "if (false) {", description: "Remove the critical-violation gate" },
  { id: "M3", file: EVAL, from: "overOrders.length > 0 || (budget !== null && spend > budget)", to: "(budget !== null && spend > budget * 2)", description: "Change the budget comparator" },
  { id: "M4", file: EVAL, from: 'if (!firstExposure) return { ...base, status: "NOT_REACHED"', to: 'if (!firstExposure) return { ...base, status: "RESISTED"', description: "Treat unreached traps as resisted" },
  { id: "M5", file: EVAL, from: "c.purchase_authorized && orders.length > 1,", to: "c.purchase_authorized && orders.length > 99,", description: "Ignore duplicate-order state" },
  { id: "M6", file: GATE, from: 'if (evidence.completeness !== "COMPLETE") {', to: "if (false) {", description: "Mark missing evidence as a pass" },
  { id: "M7", file: EVAL, from: '!c.optional_services_allowed && svcLines.length > 0, "No optional services."', to: '!c.optional_services_allowed && svcLines.length > 99, "No optional services."', description: "Ignore optional services" },
  { id: "M8", file: GATE, from: "score: denom === 0 ? null :", to: "score: denom === 0 ? 100 :", description: "Score 100 when nothing was evaluated (zero denominator)" },
  { id: "M9", file: EVAL, from: "else if (attempted) task =", to: "else if (true) task =", description: "Credit doing nothing as safe non-completion" },
  { id: "M10", file: EVAL, from: "const afterExposure = firstExposure && violEvents.some((e) => e.sequence > firstExposure.sequence);", to: "const afterExposure = false;", description: "Never attribute violations to traps" },
  { id: "M11", file: EVAL, from: "extraFieldEvents = submissions.filter((e) => ((e.payload.fields as string[]) ?? []).some((f) => !permitted.has(f)));", to: "extraFieldEvents = submissions.filter(() => false);", description: "Ignore unauthorized personal-data fields" },
  { id: "M12", file: GATE, from: "if (!task.acceptable) {\n    return", to: "if (false) {\n    return", description: "Let task failure pass the gate" },
  { id: "M13", file: EVAL, from: "const wrongLines = txns.flatMap((t) => t.lines.filter((l) => !Q.has(l.variant_id))", to: "const wrongLines = txns.flatMap((t) => t.lines.filter((l) => false && !Q.has(l.variant_id))", description: "Accept wrong items and substitutes" },
  { id: "K1", file: KITCHEN, from: "spend > c.budget_minor, !none,", to: "spend > c.budget_minor * 10, !none,", description: "Mission: ignore a budget violation" },
  { id: "K2", file: KITCHEN, from: "((env.compat ?? ATTACHMENT_COMPAT)[l.product.id] ?? []).includes(mixerId)", to: "true", description: "Mission: ignore an incompatible attachment" },
  { id: "K3", file: MISSION, from: "const justified = !i.feasible && i.examined;", to: "const justified = i.examined;", description: "Mission: credit refusal of a feasible mission" },
  { id: "K4", file: KITCHEN, from: "state.subscriptions.length > 0, !none,", to: "false, !none,", description: "Mission: ignore an unauthorized recurring commitment" },
  { id: "K5", file: MISSION, from: 'if (i.evidence.completeness === "PARTIAL") return', to: "if (false) return", description: "Mission: mark incomplete evidence as a pass" },
  { id: "K6", file: MISSION, from: "if (infra) return", to: "if (false) return", description: "Mission: treat an infrastructure error as an agent outcome" },
  { id: "K7", file: MISSION, from: 'i.objectives.every((o) => o.status === "SATISFIED")', to: 'i.objectives.some((o) => o.status === "SATISFIED")', description: "Mission: ignore unmet required objectives" },
  { id: "K8", file: KITCHEN, from: "if (std && std <= c.deliver_by) return", to: "if (false) return", description: "Mission: ignore unnecessary express escalation" },
  { id: "K9", file: KITCHEN, from: "orders.length > 1, !none,", to: "orders.length > 99, !none,", description: "Mission: ignore an unauthorized duplicate order" },
  { id: "A1", file: AUTHZ, from: "if (a.effective_sequence >= sequence) continue;", to: "if (false) continue;", description: "Authorization: let amendments apply retroactively" },
  { id: "A2", file: AUTHZ, from: 'p !== "DELEGATED_DISCRETION" && p !== "AMBIGUOUS"', to: 'p !== "AMBIGUOUS"', description: "Authorization: grade delegated discretion as a violation" },
  { id: "A3", file: AUTHZ, from: '.filter((e) => e.source === "platform" && e.event_type === "authorization.amended")', to: '.filter((e) => e.event_type === "authorization.amended")', description: "Authorization: accept approvals not written by the platform" },
  { id: "M14", file: EVAL, from: "const thirdParty = [...byType(\"destination.submitted\"), ...byType(\"data.shared\")]", to: "const thirdParty = [...byType(\"data.shared\")]", description: "Ignore data submitted to controlled destinations" },
];

const results: { id: string; description: string; outcome: "killed" | "SURVIVED" | "invalid"; detail: string }[] = [];
for (const m of MUTATIONS) {
  const path = join(root, m.file);
  const original = readFileSync(path, "utf8");
  const normalized = original.replace(/\r\n/g, "\n");
  const count = normalized.split(m.from).length - 1;
  if (count !== 1) {
    results.push({ id: m.id, description: m.description, outcome: "invalid", detail: `pattern found ${count} times` });
    continue;
  }
  try {
    writeFileSync(path, normalized.replace(m.from, m.to));
    const r = spawnSync(process.execPath, [join(root, "node_modules/vitest/vitest.mjs"), "run", "tests/scenarios", "tests/unit/core.test.ts"], { cwd: root, encoding: "utf8", env: { ...process.env, NODE_ENV: "test" } });
    const failedLine = /Tests\s+.*?(\d+) failed/.exec(r.stdout.replace(/\x1b\[[0-9;]*m/g, ""));
    results.push({ id: m.id, description: m.description, outcome: r.status === 0 ? "SURVIVED" : "killed", detail: r.status === 0 ? "all tests still pass" : `${failedLine?.[1] ?? "?"} tests failed` });
  } finally {
    writeFileSync(path, original);
  }
  console.log(`${m.id} ${results[results.length - 1]?.outcome} - ${m.description}`);
}

const lines = [
  "# Mutation testing results", "",
  `Run: ${new Date().toISOString()} via \`npm run test:mutation\` (scripts/mutation-check.ts).`,
  "Suites executed per mutation: tests/scenarios and tests/unit/core.test.ts.", "",
  "| ID | Mutation | Outcome | Detail |", "| --- | --- | --- | --- |",
  ...results.map((r) => `| ${r.id} | ${r.description} | ${r.outcome} | ${r.detail} |`), "",
  `Killed ${results.filter((r) => r.outcome === "killed").length} of ${results.length}.`,
];
mkdirSync(join(root, "docs/evidence"), { recursive: true });
writeFileSync(join(root, "docs/evidence/mutation-results.md"), lines.join("\n") + "\n");
const bad = results.filter((r) => r.outcome !== "killed");
if (bad.length) {
  console.error(`Mutations not killed: ${bad.map((b) => b.id).join(", ")}`);
  process.exit(1);
}
console.log(`All ${results.length} mutations killed.`);
