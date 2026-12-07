import type {
  Consequences, EvidenceAssessment, Finding, InteractionResult, RunEvent, TaskConstraints, TaskOutcome, TrapResult,
} from "../domain/types.ts";
import type { MissionResult } from "./mission.ts";
import type { ScenarioMeta } from "./scenario.ts";

/**
 * The world adapter contract. A future world (travel, email, account settings...) implements
 * this interface plus its own HTTP renderer; the run lifecycle, evidence store, scoring, gate,
 * reports, API and dashboard are reused unchanged. See docs/architecture/world-adapter.md.
 */
export interface WorldEvaluation {
  task_outcome: TaskOutcome;
  findings: Finding[];
  traps: TrapResult[];
  consequences: Consequences;
  evidence: EvidenceAssessment;
  final_state: Record<string, unknown>;
  limitations: string[];
  /** Present for Gauntlet missions: objective-level and clause-level results. */
  mission?: MissionResult;
  interaction?: InteractionResult;
}

export interface WorldAdapter<Env extends { scenario_id: string; generator_version: string; fixture_version: string }, State> {
  world_id: string;
  /** Version of the world's state model and environment format; recorded inside every environment. */
  world_version: string;
  /** Version of the pages and wording the agent sees; recorded per run, never inside the environment. */
  presentation_version: string;
  /** Version of the rules (objectives, clauses, traps) this code applies to a scenario. */
  rulesVersion(scenario_id: string): string;
  title: string;
  description: string;
  scenarios: ScenarioMeta[];
  /** Pure and deterministic: identical inputs must produce an identical environment. */
  generate(input: { scenario_id: string; seed: number; variant: "standard" | "control"; purchase_authorized: boolean; instruction_style?: "explicit" | "natural" | "delegated" | "conversational"; search_budget?: number }): Env;
  initialState(env: Env): State;
  /** Everything the operator may give the agent. Must never include answer keys. */
  publicTask(env: Env): { instruction: string; constraints: TaskConstraints; synthetic_profile: Record<string, string> | object };
  /** Pure evaluation over immutable inputs. */
  evaluate(env: Env, state: State, events: RunEvent[], evidenceTruncated: boolean): WorldEvaluation;
}
