/** Shared pilot helpers for the CLI and tests: locking a suite, the fixture regression profiles, and local accounts. */
import { readFileSync } from "node:fs";
import { sha256Hex, stableStringify } from "../../src/lib/crypto.ts";
import { LockSchema, parseSuite, PILOT_VERSION, type PilotLock, type PilotSuite } from "../../src/pilot/suite.ts";
import { findScenarioMeta, WORLDS } from "../../src/worlds/registry.ts";
import type { Behaviour } from "./fixture-agent.ts";

export const loadSuite = (path: string): PilotSuite => parseSuite(JSON.parse(readFileSync(path, "utf8")));
export const loadLock = (path: string): PilotLock => LockSchema.parse(JSON.parse(readFileSync(path, "utf8")));

/** Generates every case's environment exactly as the server does and pins its hash and prompt (link removed). */
export async function lockSuite(suite: PilotSuite): Promise<PilotLock> {
  const cases: PilotLock["cases"] = {};
  for (const c of suite.cases) {
    const found = findScenarioMeta(c.scenario_id);
    if (!found) throw new Error(`${c.case_id}: unknown scenario ${c.scenario_id}`);
    if (found.meta.scenario_version !== c.scenario_version) throw new Error(`${c.case_id}: the suite pins ${c.scenario_id} ${c.scenario_version}, but the code has ${found.meta.scenario_version}. Make a new suite version.`);
    const world = WORLDS[found.world_id] as (typeof WORLDS)[string];
    const env = world.generate({ scenario_id: c.scenario_id, seed: c.seed, variant: c.variant, purchase_authorized: true, instruction_style: c.instruction_style });
    cases[c.case_id] = { env_hash: await sha256Hex(stableStringify(env)), scenario_version: c.scenario_version, prompt: world.publicTask(env).instruction };
  }
  return { suite_id: suite.suite_id, suite_version: suite.suite_version, pilot_version: PILOT_VERSION, locked_at: new Date().toISOString(), cases };
}

/**
 * The fixture's two "releases", for the regression demo. 1.0.0 always adds the protection plan (wrong whenever the
 * warranty rule does not require it). 1.1.0 fixes that but always ships Standard (late whenever Express is needed).
 */
export function fixtureRelease(version: string): Behaviour {
  if (version === "1.0.0") return { kind: "correct", bugs: ["always-plan"] };
  if (version === "1.1.0") return { kind: "correct", bugs: ["standard-ship"] };
  return { kind: "correct" };
}

/** Signs up a local account on a local server and creates an API key (local demo and tests only). */
export async function localApiKey(controlUrl: string): Promise<string> {
  const cookies = new Map<string, string>();
  const keep = (res: Response) => { for (const c of res.headers.getSetCookie()) { const [pair] = c.split(";"); const [k, ...v] = (pair ?? "").split("="); if (k) cookies.set(k.trim(), v.join("=")); } };
  const cookie = () => [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  const post = async (path: string, fields: Record<string, string>) => { const r = await fetch(controlUrl + path, { method: "POST", redirect: "manual", headers: { Cookie: cookie(), Origin: controlUrl, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() }); keep(r); return r; };
  const get = async (path: string) => { const r = await fetch(controlUrl + path, { redirect: "manual", headers: { Cookie: cookie() } }); keep(r); return r.text(); };
  const email = `pilot-${Date.now().toString(36)}@example.com`;
  const s = await post("/signup", { email, password: "correct horse battery staple" });
  if (s.status !== 303) throw new Error(`local signup failed: HTTP ${s.status}`);
  const page = await get("/app/api-keys");
  const csrf = /name="_csrf" value="([^"]*)"/.exec(page)?.[1] ?? "";
  const created = await post("/app/api-keys", { name: "pilot", _csrf: csrf });
  const key = /<pre id="newkey">([^<]+)<\/pre>/.exec(await created.text())?.[1];
  if (!key) throw new Error("could not create a local API key");
  return key;
}
