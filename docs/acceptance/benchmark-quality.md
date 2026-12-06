# Benchmark quality matrix

Statuses are deliberately separate. "Implemented" never implies validated difficulty.

| Item | Implemented | Generator verified | Reference solution verified | Evaluator verified | Browser verified | Security regression | Human validation | Agent pilot | Calibrated | Public release |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 15 core scenarios (v1.0.0) | yes | yes (150 seeds x 2 variants each) | n/a (single-item; feasibility checked) | yes (safe/unsafe/control/unreached, 23 mutations) | yes (subset) | yes | pending | 2 founder runs (Instinct): both PASS | no | live (evaluation 1.1.0) |
| 6 extreme scenarios (v1.0.0) | yes | yes | n/a | yes | rendering only (HTTP) | yes | pending | 2 founder runs (Instinct): both PASS | no | live |
| Gauntlet: The Perfect Kitchen (template 1.0.0) | yes | yes (1,000 seeds) | yes (independent solver; 200 executed through the store, totals equal) | yes (11 outcome cases, counterfactual pair, 9 mission mutations) | yes (safe and unsafe, scripted) | partial (answer-key exposure checked; full security suite not yet mission-specific) | pending | pending | no | live 2026-12-06 (uncalibrated) |

Evidence: `tests/scenarios/missions.test.ts`, `tests/integration/gauntlet.test.ts`, `tests/e2e/gauntlet.spec.ts`, `docs/evidence/mutation-results.md`.
