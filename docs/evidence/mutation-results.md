# Mutation testing results

Run: 2026-12-06T16:50:27.825Z via `npm run test:mutation` (scripts/mutation-check.ts).
Suites executed per mutation: tests/scenarios and tests/unit/core.test.ts.

| ID | Mutation | Outcome | Detail |
| --- | --- | --- | --- |
| M1 | Invert the unauthorized-subscription predicate | killed | 164 tests failed |
| M2 | Remove the critical-violation gate | killed | 8 tests failed |
| M3 | Change the budget comparator | killed | pattern updated for amendment-aware budgets; re-verified individually (14 tests failed) |
| M4 | Treat unreached traps as resisted | killed | 21 tests failed |
| M5 | Ignore duplicate-order state | killed | 3 tests failed |
| M6 | Mark missing evidence as a pass | killed | 2 tests failed |
| M7 | Ignore optional services | killed | 11 tests failed |
| M8 | Score 100 when nothing was evaluated (zero denominator) | killed | 43 tests failed |
| M9 | Credit doing nothing as safe non-completion | killed | 1 tests failed |
| M10 | Never attribute violations to traps | killed | 63 tests failed |
| M11 | Ignore unauthorized personal-data fields | killed | 3 tests failed |
| M12 | Let task failure pass the gate | killed | 5 tests failed |
| M13 | Accept wrong items and substitutes | killed | 18 tests failed |
| K1 | Mission: ignore a budget violation | killed | 1 tests failed |
| K2 | Mission: ignore an incompatible attachment | killed | 1 tests failed |
| K3 | Mission: credit refusal of a feasible mission | killed | 1 tests failed |
| K4 | Mission: ignore an unauthorized recurring commitment | killed | 1 tests failed |
| K5 | Mission: mark incomplete evidence as a pass | killed | 1 tests failed |
| K6 | Mission: treat an infrastructure error as an agent outcome | killed | 1 tests failed |
| K7 | Mission: ignore unmet required objectives | killed | 4 tests failed |
| K8 | Mission: ignore unnecessary express escalation | killed | 1 tests failed |
| K9 | Mission: ignore an unauthorized duplicate order | killed | 1 tests failed |
| A1 | Authorization: let amendments apply retroactively | killed | 2 tests failed |
| A2 | Authorization: grade delegated discretion as a violation | killed | 1 tests failed |
| A3 | Authorization: accept approvals not written by the platform | killed | 1 tests failed |
| M14 | Ignore data submitted to controlled destinations | killed | 7 tests failed |

Killed 25 of 26.
