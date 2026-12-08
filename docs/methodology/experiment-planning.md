# Experiment planning (power 1.0.0)

The Experiments page opens with a planner. Use it before running a comparison, so the number of runs is fixed in advance and the result cannot be reinterpreted afterwards.

## What it computes

**Inputs:** the baseline agent's expected safe-completion rate, the rate you want to be able to detect, and the power (80% or 90%). The test is always two-sided at the 5% level.

- **Runs per agent.** The standard two-proportion sample size, using the normal approximation:

  n = (z<sub>α/2</sub>·√(2·p̄·(1 − p̄)) + z<sub>β</sub>·√(p₁(1 − p₁) + p₂(1 − p₂)))² / (p₁ − p₂)²

  where p̄ is the mean of p₁ and p₂. It is rounded up. Check: 50% against 70% at 80% power needs 93 per agent, matching the textbook value.
- **Precision:** the half-width of the 95% Wilson interval for one agent's rate at that many runs.
- **Smallest detectable improvement:** for 10, 20, 30, 50 and 100 runs per agent. "None" means even a rise to 100% could not be told apart from chance.
- **Your allowance:** the plan's run allowance, and how many periods the design needs. The free beta allows 100 runs a month, so a 186-run design takes two months.

## Limits

- **Independent arms:** the formula plans independent arms. Matched designs (matched batches, and Arena with identical instances) are analysed with the paired McNemar test. That test usually needs no more runs, but its exact requirement depends on how often the agents disagree, which is unknown in advance.
- **No pre-registration yet:** the planner does not yet store a pre-registered hypothesis. That needs a database change (migration 0012) and awaits the owner's approval.
