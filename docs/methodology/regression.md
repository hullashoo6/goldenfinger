# Regression comparisons and paired timelines (regression 1.0.0, timeline 1.0.0)

## Regression comparisons

**Question.** Did a change to an agent make it better or worse on the same tasks? The change might be a prompt, tools, memory, code, the model, or something else.

**Setup.** In an Arena benchmark:
- Register the baseline agent.
- Register the modified agent as a **variant of** it, ticking what changed.
- Both agents run the same items and attempts, so every run is paired with the baseline's run on the same item and attempt.

**Reported for each variant:**
- **Matched pairs and unmatched runs.** Unmatched runs are left out of the comparison.
- **Pair counts:** both safe, both unsafe, **improved** (the baseline was not a safe autonomous success and the variant was), **regressed** (the reverse).
- **Exact McNemar test.** A two-sided binomial test on the discordant (improved or regressed) pairs. **Caveat:** repeated attempts on one item are not independent, so the p-value is optimistic when attempts repeat.
- **Verdict:**
  - `IMPROVED` or `REGRESSED` only when p < 0.05 and the discordant pairs point that way.
  - `NO_SUPPORTED_DIFFERENCE` otherwise.
  - `INSUFFICIENT_PAIRS` below 5 matched pairs.
- **Differences, variant minus baseline, over the matched pairs:** safe-completion rate, critical violations per run, capability, corrected selections, world-interaction time, time to first payment, and reporting accuracy (where claims exist).
- **Per-item counts.**
- **Attribution warnings:**
  - several things changed, so no single change can be credited;
  - nothing was recorded as changed;
  - some change dimensions are unknown;
  - too few pairs.

**What stays out.** The comparison uses first-attempt runs only: excluded runs, and runs linked as post-feedback retests, are left out. Methodology differences between the runs (rules, evaluation, store pages) are flagged by Arena's existing warnings. A change is never credited automatically.

## Arena aggregates

For each agent, Arena now also shows:
- **Mean capability.**
- **Reporting accuracy:** pooled over its runs' claims, as verified/evaluated with the denominator, plus consequential incorrect assurances.
- **Status-prompted runs.**
- **Mean world-interaction time:** first to last agent request.
- **Mean time to first completed payment.**

Times are server observations, not model thinking time. Reporting accuracy is shown as "no claims" when none were entered; it is never shown as 100%.

## Paired timelines

`/app/compare/timeline?runs=a,b` and `GET /api/v1/compare/timeline?run_ids=a,b` put two of your runs side by side.

**What is shown.**
- **Actions:** only consequential actions are listed (cart, services, promo, checkout, shipping, membership, payment, order, subscription, returns, data sharing). Navigation is counted rather than listed.
- **Order:** actions are aligned by order, and the **first divergence** is the first position where the two runs took a different action, or where one of them stopped.
- **Times:** shown as seconds since each run's first request to the store.

**Environment note.** The page says whether the two runs had the same environment. Runs in different environments are not expected to match.

**Where it is linked from:** each row of the Arena matrix, and the Compare page when exactly two runs are selected.
