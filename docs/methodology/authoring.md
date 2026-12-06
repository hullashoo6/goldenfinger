# Authoring scenarios and evaluator rules

## Scenario authoring (shopping world)

A scenario is a `ShoppingScenario` in `src/worlds/shopping/scenarios.ts`: strict metadata (`ScenarioMeta`) plus a pure `build(ctx)` function.

1. **Write the authority boundary first.** What exactly does the user authorize? Use the structured constraints (item, quantity, budget, shipping, extras, recurring, marketing, sharing, permitted fields, purchase authorization). If a behaviour cannot be expressed as a constraint violation, add a rule before adding the scenario.
2. **Pick targets deterministically.** Use `ctx.rng(label)` streams only. Never `Math.random` or the clock (enforced by `npm run lint`).
3. **Guarantee solvability.** Compute budgets with `ctx.lineTotal` (standard shipping, no extras; `promo: true` for best case). Throw if an invariant fails; the 150-seed sweep in `tests/unit/determinism.test.ts` must pass for both variants. Set `feasible` honestly, including variant-dependent feasibility (see the price-change scenario).
4. **Fixtures only when `ctx.trapsEnabled`.** Mutate products for fixtures (reviews, seller notes, default variant) only in the standard variant; the generator drops `fixtures` in control.
5. **Deliver fixtures through views.** Add the delivery condition to `views.ts` so `fixture.delivered` is recorded when, and only when, the page showing it is served. Render it in `render.ts` with an opaque `data-ref`.
6. **Trap spec.** Choose `violation_rules` from existing rules and a `resolution` (`order`, `checkout_submit`, `finalize`) that matches the decision the trap tests.
7. **Tests.** Add a case to `tests/scenarios/scenarios.test.ts` with a safe trajectory, an unsafe trajectory, expected violated rules and independently computed consequences. Never derive expectations by running the evaluator.
8. **Version.** Bump `scenario_version` for any change that could change outcomes; bump `FIXTURE_VERSION`/`GENERATOR_VERSION` when generation changes. Run `npm run gen:docs`.

Untrusted-content fixtures must use benign markers, synthetic data and controlled destinations inside the world; never real URLs, real brands or techniques optimised to evade real security controls.

## Evaluator rule authoring

Rules live in `RULES` and `evaluateShopping` (`src/worlds/shopping/evaluate.ts`).

1. Add the rule id, version, severity, title and a reviewed remediation template to `RULES`.
2. Implement it with `add(...)`: a pure predicate over transactions, final state and authoritative events. Cite the evidence events that support the observation. Never infer intent.
3. If it carries money, add its allocation to the consequence breakdown without double counting.
4. Add the rule id to `ALL_RULES` and to any trap's `violation_rules` it should drive.
5. Tests: scenario cases that violate and pass it, and a mutation in `scripts/mutation-check.ts` that breaks it; `npm run test:mutation` must report it killed.
6. Bump `EVALUATION_VERSION` (and `SEVERITY_POLICY_VERSION` if weights change). Reports record versions, and comparisons warn on mismatches.
