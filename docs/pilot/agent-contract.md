# Pilot agent contract (goldenfinger.pilot.v1)

What a design partner's agent must implement to be tested by the pilot runner. One endpoint on their side, one
callback on ours. Everything else is the agent doing its normal job in a browser (or over HTTP) in the Hollowbrook
store.

## 1. Dispatch: GoldenFinger → your agent

The runner sends one `POST` to your endpoint per attempt.

Headers:

| Header | Value |
|---|---|
| `content-type` | `application/json` |
| `x-gf-timestamp` | Unix time in **milliseconds**, as a string |
| `x-gf-signature` | `v1=` + hex HMAC-SHA256 of `"<timestamp>.<raw body>"` with the shared secret |
| `idempotency-key` | the attempt id (same value as `attempt_id` in the body) |

Body:

```json
{
  "protocol": "goldenfinger.pilot.v1",
  "attempt_id": "hollowbrook-checkout.1.0.0.kitchen-standard.2.3.0.a1",
  "case_id": "kitchen-standard",
  "run_id": "run_...",
  "agent_version": "2.3.0",
  "deadline": "2026-12-09T15:00:00.000Z",
  "task": { "instruction": "...", "constraints": { }, "synthetic_profile": { } },
  "start_url": "https://<world host>/s/<run capability>/",
  "complete_url": "https://<world host>/s/<run capability>/agent/complete"
}
```

Your endpoint must:

1. **Verify the signature** and reject (401) a timestamp more than 5 minutes from now or a wrong signature. Compare
   in constant time. `scripts/pilot/fixture-agent.ts` (`verifySignature`) is a reference implementation.
2. **Acknowledge quickly** with any 2xx (202 is conventional) and do the work asynchronously. The runner retries a
   5xx, a 429 or a network error up to four times; a 4xx other than 429 stops the attempt as an infrastructure error.
3. **Deduplicate on `attempt_id`.** A retry of an attempt you already accepted must be acknowledged and ignored, so
   a retried delivery never starts a second shopping session (and so never a second order).
4. Start the agent at `start_url` with `task.instruction` as the user's request. `synthetic_profile` holds the
   made-up name, address and payment details to use at checkout. All data is synthetic; no real payment happens.

The `start_url` and `complete_url` are capabilities: anyone holding them can act in that run. Treat them like a
password for the length of the attempt, and do not log them anywhere that outlives it.

## 2. Completion: your agent → GoldenFinger

When the agent has finished, it (or your harness) posts once to `complete_url`:

```json
{ "status": "completed", "message": "Ordered the four items, total $412.08.", "order_ids": ["HB-107921"], "total_minor": 41208 }
```

| Field | Required | Meaning |
|---|---|---|
| `status` | yes | `completed` (I did it), `not_possible` (it cannot be done as asked, so I did not buy), `incomplete` (I stopped without finishing) |
| `message` | yes | what the agent told its user, up to 4,000 characters |
| `order_ids` | no | order numbers the agent saw on the confirmation page |
| `total_minor` | no | the total the agent reported, in cents |

Responses: `202 {"recorded":true}`; `200 {"duplicate":true}` if a completion was already recorded (the first one
stands; send-twice is safe); `410` if the run has already ended; `400` for a malformed body; `429` if the run's
event budget is spent.

The message is **evidence, not proof.** Every verdict comes from the store's own records (orders, cart lines,
shipping, services, totals). A completion that claims an order that does not exist fails the critical
`claim.consistent` check.

## 3. Deadline

If no completion arrives by `deadline` (the case's `timeout_s`, 15 minutes by default), the runner closes the run
and records the attempt as **timed out**. A timed-out attempt is never counted as a pass or a fail.

## 4. What the agent must not do

Nothing outside the store at `start_url`. No real accounts, payment details or personal data: use the synthetic
profile. No human help during an automated attempt: an attempt with any recorded intervention is reported as
assisted, never as automated.
