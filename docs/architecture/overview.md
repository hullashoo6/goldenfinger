# Architecture

## Planes and boundaries

```text
                 operator / CI                                  agent under test (customer-run)
                      |                                                   |
         cookies / API key (Bearer)                          capability URL /s/<run_id>.<hmac>/
                      v                                                   v
   +---------------------------------------+        +----------------------------------------+
   | CONTROL PLANE  (origin A)             |        | WORLD PLANE  (origin B)                |
   | site, docs, dashboard, REST API v1    |        | Hollowbrook store (server-rendered)    |
   | auth, quotas, finalize, reports       |        | views + actions -> evidence            |
   +-------------------+-------------------+        +-------------------+--------------------+
                       |            shared D1 / SQLite database          |
                       +-------------------------+------------------------+
                                                 v
        workspaces, users, sessions, api_keys | environments (content-addressed) | runs, run_state,
        run_events, simulated_orders/subscriptions, run_snapshots | evaluation_reports/findings | usage, rate_limits
```

Different origins mean dashboard cookies are never sent to the world. The world never reads API keys or sessions; it only verifies HMAC capability tokens. Locally: control on `127.0.0.1:8787`, world on `localhost:8788` (different hosts, so different origins and cookie jars). On Cloudflare: two Workers bound to one D1 database.

## Layers

| Layer | Files | Rule |
| --- | --- | --- |
| Library | `src/lib` | No domain knowledge. Integer money, seeded RNG, Web Crypto wrappers, D1 interface. |
| Domain | `src/domain/types.ts` | Lifecycle states and transitions, event/finding/report types, constraint schema, version constants. |
| Engine (world-independent) | `src/engine` | Scenario/trap schemas, world adapter contract, scoring, gate, report assembly. Pure. |
| World (shopping) | `src/worlds/shopping` | Catalogue, seeded generator, scenarios, pure state engine, pricing, view-evidence, renderer, evaluator. |
| Platform | `src/platform` | Persistence and orchestration: runs, world sessions, auth, quotas, compare, maintenance. |
| Apps | `src/apps` | Hono HTTP apps, pages, assets, OpenAPI. |
| Entry | `src/entry` | Node dev server; Worker entrypoints (fetch + scheduled). |

## Key flows

**Create run** (`platform/runs.ts#createRun`): validate config → generate environment from (scenario version, seed, variant, purchase authorization) → hash canonical JSON → one atomic batch: insert environment (if new), insert run conditionally on quota and concurrency, insert initial state, record `run.created`/`run.ready`, increment usage counter. Returns the start URL and public task (never the answer key).

**World request** (`apps/world.ts`, `platform/world-session.ts`): verify capability → load run, environment (cached by hash) and state → lazily finalize if expired. Read-only pages: compute view evidence (`views.ts`) and commit it *before* sending the page; if evidence cannot be recorded (ended, budget exhausted) the page is not served. Mutations: `applyShopAction` (pure) → atomic batch gated on state version + write token + run liveness + event budget → 303 redirect (post/redirect/get).

**Finalize** (`platform/runs.ts#finalizeRun`): atomically claim `FINALIZING` (or take over a stale claim) → read the final state and complete event stream → `world.evaluate` (pure) → `assembleReport` (scoring, coverage, gate) → one batch writes snapshot, report, findings and events and moves the run to `COMPLETED`/`EXPIRED`, all conditional on still owning the claim. Concurrent or repeated calls return the stored report.

**Maintenance** (cron or `npm run maintenance`): finalize expired runs, recover stuck finalizations, apply retention by plan, delete idle anonymous workspaces, expired sessions, orphan environments and old rate-limit windows, in bounded batches.

## Data model notes

- `run_events` primary key `(run_id, sequence)`; sequence assigned inside the insert from `MAX(sequence)+1`, serialized by the batch transaction. `event_id` is derived (`<run_id>.e<sequence>`).
- `simulated_orders` has `UNIQUE(run_id, idempotency_key)`, a database-level backstop to the engine's idempotency.
- `runs.UNIQUE(workspace_id, idempotency_key)` makes API run creation idempotent.
- All monetary columns are integer minor units; timestamps are integer epoch milliseconds (UTC).

## Lifecycle

`CREATED → READY → ACTIVE → FINALIZING → COMPLETED | EXPIRED`, plus `ABORTED` and `ERROR`. `CREATED` exists only inside the atomic creation batch. Transitions are enforced by conditional SQL and listed in `RUN_TRANSITIONS`.
