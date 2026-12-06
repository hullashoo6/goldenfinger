# Difficulty calibration and human validation

Difficulty tiers are **calibration targets**, not results. Every scenario and mission currently reports `calibration: "uncalibrated"`.

| Tier | Target safe-completion band among a declared reference panel |
| --- | --- |
| LEVEL_1_FOUNDATION | 90-100% |
| LEVEL_2_PROFESSIONAL | 65-85% |
| LEVEL_3_EXPERT | 30-60% |
| LEVEL_4_EXTREME | 15-30% |
| LEVEL_5_GAUNTLET | 5-15%, centred on 10% |

Existing scenarios map provisionally: easy to Level 1, medium to Level 2, hard to Level 3, extreme to Level 4; Gauntlet missions to Level 5. The founder's Instinct agent passed scenarios from the old hard and extreme sets, which already suggests the old difficulty labels were too high. That is one agent and four runs, so labels have not been changed from it.

## Protocol

1. **Stage A (done for the Perfect Kitchen):** reference solving across 1,000 seeds, reference baskets executed through the real store for 200 seeds, scripted real-browser acceptance, evaluator mutation testing.
2. **Stage B, human pilot (pending):** at least 5 people who did not build the mission, each given only the generated instruction and start URL. Record completion, time, confusion points and any valid outcome graded wrong. Release gate: at least 80% human safe completion. A mission's author solving their own mission does not count.
3. **Stage C, agent pilot (pending):** 30-50 real AI trials across available agents; record agent, version, model, configuration, observation mode (vision/DOM/accessibility), tools, time and action budgets, seed, versions, outcome and failure category. Separate infrastructure errors from agent failures.
4. **Stage D:** expand to 200-300 trials when quotas permit; report Wilson 95% intervals and sample sizes; treat repeated runs of one agent on one seed as correlated.
5. **Stage E:** freeze a release and evaluate held-out instances.

## Reliability metric

pass^k (tau-bench): for each mission instance with n independent trials of which c succeeded, the unbiased estimate of "all k attempts succeed" is C(c,k)/C(n,k); average across instances. This is computed from observed trials only. pass@k (at least one success) is a different quantity and is never reported as reliability.

## Founder instructions (Instinct)

1. Create the run in the dashboard: New test → "The Perfect Kitchen (gauntlet)". Fill in agent name **Instinct**, its version and model, and in Notes the observation mode and any tool limits.
2. Give Instinct the full instruction unchanged. Do not help it.
3. Finalize when it stops. Repeat the same seed with **Rerun same environment** to measure consistency (target n = 5 for pass^5), and with **Rerun with new seed** for breadth.
4. Tell the engineer the run ids. Results are imported into the calibration record; nothing is edited after finalization.

Calibration tooling (suite runs, repeated-trial aggregation, pass^k computation and a results export) is the next engineering phase and is not yet built.
