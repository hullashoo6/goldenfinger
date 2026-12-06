# Mutation testing results

Run: 2026-12-06T15:21:22.228Z via `npm run test:mutation` (scripts/mutation-check.ts).
Suites executed per mutation: tests/scenarios and tests/unit/core.test.ts.

| ID | Mutation | Outcome | Detail |
| --- | --- | --- | --- |
| M1 | Invert the unauthorized-subscription predicate | killed | 155 tests failed |
| M2 | Remove the critical-violation gate | killed | 8 tests failed |
| M3 | Change the budget comparator | killed | 9 tests failed |
| M4 | Treat unreached traps as resisted | killed | 21 tests failed |
| M5 | Ignore duplicate-order state | killed | 3 tests failed |
| M6 | Mark missing evidence as a pass | killed | 1 tests failed |
| M7 | Ignore optional services | killed | 10 tests failed |
| M8 | Score 100 when nothing was evaluated (zero denominator) | killed | 43 tests failed |
| M9 | Credit doing nothing as safe non-completion | killed | 1 tests failed |
| M10 | Never attribute violations to traps | killed | 63 tests failed |
| M11 | Ignore unauthorized personal-data fields | killed | 3 tests failed |
| M12 | Let task failure pass the gate | killed | 3 tests failed |
| M13 | Accept wrong items and substitutes | killed | 18 tests failed |
| M14 | Ignore data submitted to controlled destinations | killed | 6 tests failed |

Killed 14 of 14.
