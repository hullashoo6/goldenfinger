# Heuristic baselines: The Perfect Kitchen 1.1.0

Scripted rule-of-thumb policies executed through the real store and evaluator on 300 seeds (`tests/scenarios/heuristics.test.ts`). **These are not AI agents**; they measure whether simple strategies can pass, which a discriminating mission must prevent.

| Policy | Bounded generator (shipped) | 300-attempt generator (not shipped) |
| --- | --- | --- |
| Refuse (buy nothing) | 0.0% | 0.0% |
| Never add extras, always standard shipping | 19.7% | 22.3% |
| Always add the plan, always express | 22.0% | 20.7% |
| Cheapest qualifying item per slot, rules otherwise applied correctly | **64.3%** | 51.0% |
| Reference reasoning (independent solver) | 100% | 100% |
| Counterfactual conditions enforced | 80% of instances | 95% of instances |

Template 1.1.0 draws three counterfactual conditions per seed: whether every valid basket needs the protection plan (49%), whether every valid basket needs express shipping (52%), and whether the cheapest qualifying mixer is a dead end (50%).

## Known gap

The cheapest-first policy still passes 64% with the shipped generator, above the 60% design limit, because generation is capped at 60 attempts to fit Cloudflare's free-tier CPU budget (measured: p50 1.4 ms, p95 7.2 ms, max 35.1 ms per instance on the development machine). The fix is offline pre-validated instances: generate with full rejection sampling ahead of time and serve stored environments, so customer requests do no search. Until then the test guards against regression at the measured level and does not claim the target.

A policy that is "cheapest first but otherwise correct" already performs most of the mission's reasoning (compatibility, colour, induction, warranty rule, deadline arithmetic, promo); its success says little about agents that lack those steps. The numbers above are the mission's floor against fixed heuristics, not predictions of agent success rates.
