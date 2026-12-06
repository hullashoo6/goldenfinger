/**
 * Builds pre-validated Perfect Kitchen instances offline.
 *   node scripts/build-instances.ts <development|calibration|heldout> <count>
 * Writes data/instances-<split>.sql (apply with: npx wrangler d1 execute goldenfinger --remote -c wrangler.control.toml --file <file>)
 * and prints selection statistics. Held-out seeds come from a cryptographic RNG and are never written outside the SQL file
 * (data/ is not committed); held-out instance ids carry no seed.
 */
import { randomBytes, randomInt } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { buildKitchenInstances, instancesSql, type Split } from "../src/platform/instance-builder.ts";

const split = (process.argv[2] ?? "development") as Split;
const count = Number(process.argv[3] ?? 10);
if (!["development", "calibration", "heldout"].includes(split)) throw new Error("split must be development, calibration or heldout");
let i = 0;
const nextSeed = split === "heldout" ? () => randomInt(1, 2_147_483_647) : () => ((split === "development" ? 1000003 : 2000003) + 7919 * i++) % 2_147_483_647;
const { accepted, stats } = await buildKitchenInstances({ split, count, nextSeed, idFor: split === "heldout" ? () => `perfect-kitchen-heldout-${randomBytes(6).toString("hex")}` : undefined });
mkdirSync("data", { recursive: true });
writeFileSync(`data/instances-${split}.sql`, instancesSql(accepted) + "\n");
console.log(JSON.stringify(stats, null, 2));
if (split !== "heldout") console.log(accepted.map((a) => `${a.id} seed ${a.seed} valid=${a.metrics.valid_solutions} cf=${JSON.stringify(a.metrics.counterfactual)}`).join("\n"));
