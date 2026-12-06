# Structural diversity (2026-12-06)

Seeds change numbers and names; structure is what changes the reasoning. Each Gauntlet instance records a structural signature, and diversity is measured on signatures (`src/engine/diversity.ts`, `scripts/measure-diversity.ts`), independently of seed count.

**Perfect Kitchen 1.2.0** signature: compatibility graph (brand hubs, universal kit verified for some mixers, Pro mixer on the other hub) x protection plan required/forbidden x express required/avoided x why the cheapest mixer fails (viable, compatibility or stock, deadline, budget) x unique/multiple solutions.
**The Replacement Order 1.0.0** signature: item family x stock tier (same, sells out mid-checkout, model unavailable) x payment (ok, declined, unclear) x refund distractor x order-history size.

| Set | Instances | Distinct structures | Largest share | Normalised entropy |
| --- | --- | --- | --- | --- |
| Perfect Kitchen, request-time generation | 300 seeds | 37 | 6.3% | 0.95 |
| The Replacement Order, request-time generation | 300 seeds | 71 of 72 possible | 2.7% | 0.98 |
| Perfect Kitchen, pre-validated, criteria 1.0.0 | 40 | 10 | 25% | 0.88 |
| Perfect Kitchen, pre-validated, criteria 1.1.0 (stratified, max 10% per structure) | 40 | 13 | 10% | 0.97 |
| Installed 1.2.0 calibration set | 20 | 13 | 10% | |
| Installed 1.2.0 held-out set | 20 | 12 | 10% | |

**Finding behind the change:** Instinct (seed 909113649) and Dot B (seed 1834748942) solved Kitchen 1.1.0 with the same product family, promo and shipping strategy. With one fixed compatibility graph, different seeds were largely the same problem.

**Limits:** the rule that no fixed baseline may pass narrows which structures survive (every accepted Kitchen instance needs exactly one of plan or express), so pre-validated sets have fewer structures than request-time generation. The catalogue still has 4 mixers and 3 rollers; more structure needs more product families and mission templates, not more seeds.
