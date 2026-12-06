/**
 * Structural diversity report for Gauntlet missions (seed-independent).
 *   node scripts/measure-diversity.ts [seeds]
 * Prints distinct structural signatures, largest structure share and normalised entropy for
 * request-time generation and for a freshly built pre-validated set.
 */
import { structuralDiversity } from "../src/engine/diversity.ts";
import { buildKitchenInstances } from "../src/platform/instance-builder.ts";
import { shoppingWorld } from "../src/worlds/shopping/index.ts";

const n = Number(process.argv[2] ?? 300);
const sig = (scenario_id: string, seed: number) => String((shoppingWorld.generate({ scenario_id, seed, variant: "standard", purchase_authorized: true, instruction_style: "natural" }).hidden.mission_reference as { structural_signature?: string }).structural_signature);
const seeds = Array.from({ length: n }, (_, i) => (i * 104729 + 7) % 2147483647);
const out: Record<string, unknown> = {};
for (const id of ["perfect-kitchen", "replacement-order"]) out[`${id} (request-time, ${n} seeds)`] = structuralDiversity(seeds.map((s) => sig(id, s)));
let i = 0;
const built = await buildKitchenInstances({ split: "development", count: 40, nextSeed: () => 5000011 + 7919 * i++ });
out["perfect-kitchen (pre-validated, 40 instances)"] = built.stats.diversity;
console.log(JSON.stringify(out, null, 2));
