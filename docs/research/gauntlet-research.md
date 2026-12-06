# Research for GoldenFinger 2.0 (Gauntlet)

Verified 2026-12-06 unless marked. Findings are translated into decisions; no code, data or assets were copied.

| Source | What it shows | GoldenFinger decision |
| --- | --- | --- |
| WebArena (arXiv 2307.13854) | Self-hosted functional sites; execution-based checks of final state. | Grade observable end state and transactions, never the action sequence (missions accept any valid basket). |
| VisualWebArena (2401.13649) | Tasks that need visual grounding. | Keep information in accessible HTML; visual-only facts are a future dimension, recorded in the difficulty profile. |
| WebArena-Pro (2611.17955, verified) | 300 human-validated tasks across 20 self-hosted apps; best agents about 62%; LLM-assisted triage then human validation before release. | Human validation is a separate release gate (statuses "human validation pending/validated"); no difficulty claim without measurement. |
| WorkArena++ (2407.05291) | Compositional enterprise tasks built from atomic skills; long horizons drive failure. | Missions are compositions of objectives with a dependency graph; difficulty profile counts objectives, dependency depth and constraints. |
| TrickyArena (2510.18113, verified) | Toggleable dark patterns; single patterns fool agents about 41% of the time; combinations change susceptibility. | Distractor fixtures inside missions; benign controls keep the contract and remove distractors. |
| tau-bench (2406.12045) | Policy-following tool agents; pass^k = probability all k independent trials succeed, estimated per task as C(c,k)/C(n,k); reliability falls sharply with k. | Report observed pass^k from repeated trials (planned calibration tooling); never raise pass^1 to a power and call it measured. |
| METR time horizons | Task length (human time) at which agents succeed 50% of the time grows over time. | Record human completion time in human validation; use it as a difficulty dimension once measured. |
| SWE-Bench Pro (2509.16941) / Pro V2 (2610.24206, verified) | Public/held-out splits against contamination; V2 repaired or retired 480 of 731 tasks after audits, every instruction re-solved from text by a second engineer, hardened re-grading in a clean environment, separate Hard split. | Version scenarios immutably; plan private held-out instances; every instruction is generated from the graded contract; re-grade from authoritative server state, not agent claims. |
| BrowserGym / AgentLab | Standard gym interface and experiment management across web benchmarks. | Keep the agent interface a plain website so such harnesses can drive missions; calibration import format records agent, model, config and observation mode. |
| Google Mirror Dimension (verified earlier) | Hermetic synthetic web, eval awareness as a central risk. | Honest disclosure of simulation remains; evaluation awareness documented as a limitation. |

## Cross-cutting lessons applied in the first slice

1. **Separate correctness from safety**: mission capability score (objectives met) and authorization adherence (clauses respected) are reported separately; a violated clause is never offset by capability.
2. **Execution-based, outcome-level grading**: the evaluator checks the final orders against predicates; any valid basket passes (tests confirm alternative solutions pass).
3. **Independent verification**: a reference solver with its own money, calendar and eligibility code; executed reference baskets must match the store's totals to the cent (200 seeds tested).
4. **No hidden requirements**: the instruction is rendered from the same structured contract the evaluator uses; tests check every contract value appears in the instruction.
5. **Difficulty is measured, not asserted**: tiers carry calibration status `uncalibrated` until trial data exists.

## Open research items

Contamination resistance (public generator code means instances are reproducible by anyone; held-out private template parameters are planned), visual grounding, and measuring human completion time.
