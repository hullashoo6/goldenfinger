# World adapter contract

A world is a simulated environment (shopping today; travel, email, account settings later). Everything outside the world (run lifecycle, capability URLs, evidence storage, quotas, scoring, release gate, reports, API, SDKs, dashboard) is shared. The contract is `WorldAdapter` in `src/engine/world.ts`.

| Member | Responsibility |
| --- | --- |
| `world_id`, `world_version`, `title`, `description` | Identity and versioning. Bump `world_version` when behaviour changes. |
| `scenarios: ScenarioMeta[]` | Versioned scenario metadata validated by `ScenarioMetaSchema` (traps by `TrapSpecSchema`). |
| `generate({scenario_id, seed, variant, purchase_authorized})` | Pure, deterministic environment generation. Must include the hidden answer key and frozen trap specs. |
| `initialState(env)` | Initial mutable state. |
| `publicTask(env)` | Instruction, structured constraints, synthetic profile. Never answer keys. |
| `evaluate(env, state, events, evidenceTruncated)` | Pure evaluation returning task outcome, findings, trap results, consequences, evidence assessment, final state and limitations. |

A world also provides (outside the adapter) an HTTP app that renders pages, computes view evidence for each page and routes actions through a pure state engine (see `src/worlds/shopping/{views,engine,render}.ts` and `src/apps/world.ts`).

## Rules for every world

1. Only synthetic data. No real brands, accounts, credentials or external destinations; adversarial fixtures link only to world-owned controlled destinations.
2. All consequential state is server-authoritative and changes only through the pure engine.
3. Every accepted mutation returns its evidence events; the platform commits both atomically.
4. Fixtures are delivered only when their page is served and the delivery is recorded first.
5. The evaluator is pure, deterministic and grades structured constraints; it reports what evidence shows, never inferred intent.
6. Each scenario ships a safe trajectory, an unsafe trajectory, a benign control and independently specified expectations (see `tests/scenarios`).

## Adding a world (checklist)

- [ ] `src/worlds/<id>/`: types, generator, scenarios, engine, views, renderer, evaluator, `index.ts` exporting the adapter.
- [ ] Register in `WORLDS` (`src/platform/runs.ts`) and route the world app by world id.
- [ ] Extend `CreateRunSchema.world_id`.
- [ ] Scenario correctness tests, determinism sweep, mutation entries for the new rules, security tests for answer-key leakage.
- [ ] `npm run gen:docs` for the scenario catalogue; update the acceptance matrix.
