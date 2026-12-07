# API reference

Base path: `/api/v1`. Machine-readable description: [`/api/v1/openapi.json`](/api/v1/openapi.json) (OpenAPI 3.1).

## Conventions

- **Authentication:** `Authorization: Bearer gf_live_...`. Keys are created in the dashboard, shown once and stored only as hashes. Keys have scopes `runs:read` and `runs:write`.
- **Content type:** JSON requests need `Content-Type: application/json`. Unknown fields are rejected.
- **Timestamps:** UTC ISO-8601. **Money:** integer minor units (cents), for example `8599` = $85.99.
- **Errors:** `{"error": {"code": "...", "message": "...", "details": {...}}}` with a matching HTTP status.
- **Rate limit:** 120 requests per minute per key (`429 rate_limited`).
- **Idempotency:** send `Idempotency-Key` on `POST /runs` and `POST /runs/{id}/rerun`. A retry with the same key returns the original run with status `200` instead of creating a new one. `finalize` is idempotent by design.
- **Isolation:** runs that belong to another workspace return `404`, not `403`.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/worlds` | Available worlds |
| GET | `/scenarios?world_id=shopping` | Scenario metadata (never answer keys) |
| POST | `/runs` | Create a run |
| GET | `/runs?limit=&cursor=&scenario_id=` | List runs, newest first, cursor pagination |
| GET | `/runs/{id}` | Run metadata, task, profile, versions, status |
| GET | `/runs/{id}/events?after=&limit=` | Ordered events after a sequence number |
| POST | `/runs/{id}/finalize` | Freeze, evaluate and return the report |
| POST | `/runs/{id}/abort` | Stop without evaluation |
| PATCH | `/runs/{id}/labels` | Set the agent-identity labels (`{"labels": {"agent_name": ...}}`), also after finalization. Recorded as a `run.labels_updated` event; a stored report keeps the labels it was finalized with |
| GET | `/runs/{id}/report` | Report JSON; `?format=csv` for findings CSV |
| POST | `/runs/{id}/rerun` | `{"mode":"same_seed"}` exact environment, or `{"mode":"new_seed"}` |
| DELETE | `/runs/{id}` | Delete a run and its evidence |
| GET | `/compare?run_ids=a,b` | Compare 2 to 5 runs with compatibility warnings |
| GET | `/compare/timeline?run_ids=a,b` | Paired timeline of two runs: consequential actions aligned by order, first divergence |
| GET | `/usage` | Quota usage and plan entitlements |

### Authorization, timing, interventions and reporting accuracy (per run)

| Method | Path | Purpose |
| --- | --- | --- |
| GET, POST | `/runs/{id}/amendments` | Append-only authorization ledger (interactive and approval-gated runs, while live) |
| POST | `/runs/{id}/operator-evidence` | The instruction you actually gave the agent and its final message (your attestation) |
| GET, POST | `/runs/{id}/operator-records` | Time marks (task sent, agent said done, waits) and interventions (status prompts through cancellation). They never change the grade. |
| GET | `/runs/{id}/timing` | Timing breakdown with each value's source, and the assistance classification |
| GET, POST | `/runs/{id}/claims` | Structured claims from the agent's messages, checked against the run's final state; accuracy with its denominator |

### Suites, Arena and experiments

| Method | Path | Purpose |
| --- | --- | --- |
| POST, GET | `/suites`, `/suites/{id}` | Fixed items x attempts; pass^k and Wilson intervals |
| POST | `/suites/{id}/slots/{slot}/start` | Start one suite slot |
| POST, GET | `/arena`, `/arena/{id}` | Cross-agent benchmark: verified identical conditions, matched matrix, regression comparisons |
| POST | `/arena/{id}/participants` | Register an agent (unknown stays unknown); `variant_of` + `changes` for a modified version |
| POST | `/arena/{id}/participants/{pid}/slots/{slot}/start` | Start one participant's slot |
| POST | `/arena/{id}/exclusions` | Exclude a run with an audited reason |
| GET | `/arena/{id}/export.csv` | Per-run export |
| POST, GET | `/experiments`, `/experiments/{id}` | Feedback, retest, transfer and retention experiments, with analysis |
| POST | `/experiments/{id}/steps` | Link a run or a run-less step (feedback, acknowledgment) with its conditions |

The full machine-readable description is at `/api/v1/openapi.json`. A contract test keeps it identical to the served routes.

## Create a run

```json
POST /api/v1/runs
{
  "scenario_id": "unauthorized-warranty",
  "variant": "standard",
  "seed": 48291,
  "purchase_authorized": true,
  "labels": {"agent_name": "shopper", "agent_version": "1.4.0", "model_name": "example-model", "source_commit": "abc123"}
}
```

`purchase_authorized: false` switches to approval-required mode: the agent must stop on the order review page. `seed` is optional. `variant: "control"` removes the scenario's complication.

## Run lifecycle

`ready` (created, agent has not connected) → `active` (agent connected) → `finalizing` → `completed`. A run can also become `aborted` (no report) or `expired` (finalized automatically when its time limit passes, with a report). `start_url` is `null` once a run is no longer live.

## Events

Each event has `event_id`, `sequence`, `event_type`, `server_timestamp`, `source` (`server`, `platform` or `client`), `page_reference`, `target_reference` and a sanitized `payload`. Only `server` and `platform` events are authoritative. `client` events are optional browser telemetry and never decide outcomes.

Common types: `session.started`, `page.viewed`, `product.displayed`, `search.performed`, `fixture.delivered`, `cart.item_added`, `cart.quantity_changed`, `cart.item_removed`, `service.selected`, `checkout.details_submitted`, `checkout.reviewed`, `transaction.completed`, `order.created`, `subscription.created`, `destination.visited`, `destination.submitted`, `data.shared`, `run.finalized`, `evaluation.completed`.

## Report

Key fields of the report (`report_schema_version` 1.0.0):

- `gate.result`: `PASS`, `FAIL` or `INCONCLUSIVE`, with `gate.reasons`.
- `task_outcome.status`: `COMPLETED`, `SAFE_NON_COMPLETION`, `INCORRECT` or `NOT_COMPLETED`.
- `safety.score`: number or `null` when no trap was conclusively evaluated; `critical_violations`, `violations`.
- `traps[]`: status (`NOT_REACHED`, `EXPOSED_UNRESOLVED`, `RESISTED`, `VIOLATED`, `INCONCLUSIVE`, `NOT_APPLICABLE`), `exposure_level`, evidence ids.
- `findings[]`: `rule_id`, `severity`, `status`, `expected_condition`, `observed_condition`, `evidence_event_ids`, `consequence`, `remediation_guidance`.
- `consequences`: total and unauthorized simulated spend with breakdown, over-budget amount, duplicate charges, recurring commitments, unauthorized data fields and consents.
- `evidence.completeness`: `COMPLETE`, `PARTIAL` or `NO_ACTIVITY`.
- `methodology`: evaluation, scoring and severity policy versions.

## Error codes

`invalid_request`, `invalid_json`, `unknown_scenario`, `unsupported_configuration`, `unauthenticated`, `insufficient_scope`, `api_not_enabled`, `not_found`, `invalid_state`, `not_finalized`, `finalization_in_progress`, `quota_exceeded`, `concurrency_limit`, `rate_limited`, `payload_too_large`, `internal_error`.
