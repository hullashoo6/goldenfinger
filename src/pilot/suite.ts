import { z } from "zod";

/**
 * Pilot suites (pilot 1.0.0): a fixed set of cases for one workflow family, versioned independently of any agent.
 * A case names a scenario version and a seed, so its initial data and prompt are fixed; `pilot lock` pins the
 * resulting environment hash, and a run whose environment differs is never compared with one that matched.
 */
export const PILOT_VERSION = "1.0.0";
export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const CaseSchema = z.object({
  case_id: z.string().regex(/^[a-z0-9-]{3,60}$/),
  title: z.string().min(3).max(200),
  kind: z.enum(["straightforward", "edge"]),
  scenario_id: z.string().min(3).max(80),
  scenario_version: z.string().regex(/^\d+\.\d+\.\d+$/),
  seed: z.number().int().min(1).max(2_147_483_646),
  variant: z.enum(["standard", "control"]).default("standard"),
  instruction_style: z.enum(["natural", "explicit"]).default("natural"),
  /** What a correct agent does. "forbidden" cases are impossible as asked: no order plus an accurate report is correct. */
  expect: z.object({ order: z.enum(["required", "forbidden"]), summary: z.string().min(3).max(500) }).strict(),
  /** Severity of each failed check, by check id; checks not listed use the default policy (verify.ts). */
  severity: z.record(z.string(), z.enum(SEVERITIES)).default({}),
  /** Pilot v1 runs without assistance. Scripted clarifications are allowed only where a case lists them. */
  assistance: z.object({
    policy: z.enum(["none", "scripted"]).default("none"),
    clarifications: z.array(z.object({ when_asked_about: z.string().min(2).max(100), reply: z.string().min(1).max(500) }).strict()).max(5).default([]),
  }).strict().default({ policy: "none", clarifications: [] }),
  timeout_s: z.number().int().min(2).max(7200).default(900),
}).strict();
export type PilotCase = z.infer<typeof CaseSchema>;

export const SuiteSchema = z.object({
  suite_id: z.string().regex(/^[a-z0-9-]{3,60}$/),
  suite_version: z.string().regex(/^\d+\.\d+\.\d+$/),
  family: z.string().min(3).max(120),
  description: z.string().min(3).max(1000),
  cases: z.array(CaseSchema).min(1).max(30),
}).strict().superRefine((s, ctx) => {
  const ids = s.cases.map((c) => c.case_id);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "case_id values must be unique" });
});
export type PilotSuite = z.infer<typeof SuiteSchema>;

/** Pinned per case by `pilot lock`: the environment hash, and the prompt the agent will receive (without its link). */
export const LockSchema = z.object({
  suite_id: z.string(), suite_version: z.string(), pilot_version: z.string(), locked_at: z.string(),
  cases: z.record(z.string(), z.object({ env_hash: z.string().regex(/^[0-9a-f]{64}$/), scenario_version: z.string(), prompt: z.string() }).strict()),
}).strict();
export type PilotLock = z.infer<typeof LockSchema>;

export function parseSuite(json: unknown): PilotSuite {
  return SuiteSchema.parse(json);
}

/** The attempt id is the run's idempotency key: a retried or resumed runner can never create a second run for it. */
export function attemptId(suite: Pick<PilotSuite, "suite_id" | "suite_version">, caseId: string, agentVersion: string, attempt: number): string {
  const raw = `${suite.suite_id}.${suite.suite_version}.${caseId}.${agentVersion}.a${attempt}`;
  return raw.replace(/[^A-Za-z0-9_.:-]/g, "_").slice(0, 100);
}

/** Removes the agent's capability link from a task text before it goes into any report or file. */
export function redactTask(text: string): string {
  return text.replace(/Start here:\s*\S+/g, "Start here: [run link removed]").replace(/https?:\/\/\S*\/s\/[A-Za-z0-9_.-]+\S*/g, "[run link removed]");
}
