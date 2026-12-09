# GoldenFinger pilot 1.0.0: checkout QA for commerce browser agents

The smallest paid-pilot version: **one workflow family** (buying in the Hollowbrook store: exact items, budget
including delivery and tax, delivery deadline, warranty and services authority, no duplicate orders, and declining
when the order is impossible), **12 fixed cases**, an evidence-backed report, and **one rerun after fixes** with a
baseline-versus-candidate comparison.

Status (2026-12-09): built and tested locally against the scripted fixture agent, and **deployed in 0.6.0**. The
completion endpoint was checked live on production (malformed body 400, first completion 202, duplicate 200,
after the run ended 410, one completion event). No outside agent has been run through it yet. The sample report is labelled "Fixture-tested" for that reason.

| Piece | Where |
|---|---|
| Suite (12 cases: prompt via scenario + seed, fixed data, expected outcome, severity, assistance policy) | `pilot/suites/hollowbrook-checkout-v1.json` |
| Lock (environment hash and prompt per case; a run whose environment differs is reported as unverified) | `pilot/suites/hollowbrook-checkout-v1.lock.json` |
| Runner (create run, signed webhook, poll, finalize, verify; durable ledger; resumable) | `scripts/pilot/runner.ts` |
| Verifier (deterministic checks against the store's records) | `src/pilot/verify.ts` |
| Comparison and report | `src/pilot/compare.ts`, `src/pilot/render.ts` |
| Completion callback (agent → GoldenFinger) | `POST /s/:token/agent/complete` in `src/apps/world.ts` |
| Agent contract for design partners | [agent-contract.md](agent-contract.md) |
| Fixture agent (scripted, not an AI; reads the hidden answer through a test-only oracle) | `scripts/pilot/fixture-agent.ts` |
| CLI | `scripts/pilot.ts` (`lock`, `run`, `report`, `demo`, `clear`) |
| Tests | `tests/integration/pilot.test.ts` (11), `tests/unit/pilot-verify.test.ts` (6) |
| Sample report | [sample-report.html](sample-report.html) and `sample-report.json` |

## 1. Demo (local, about 20 seconds, no network, no production)

```powershell
npm ci
node scripts/pilot.ts demo          # local server + fixture agent; baseline 1.0.0, candidate 1.1.0
start docs/pilot/sample-report.html
npx vitest run tests/integration/pilot.test.ts tests/unit/pilot-verify.test.ts
```

The fixture's 1.0.0 "release" always adds the protection plan; 1.1.0 fixes that but ships everything Standard. The
sample report therefore shows 3 fixed cases, 1 newly failing case (plan and Express both required: it now arrives
late), 3 unchanged failures (Express cases) and 5 unchanged passes; 12 of 12 automated, verified coverage 12/12.

## 2. How a verdict is reached

Per attempt, in this order (first match wins):

1. **Infrastructure error**: the run could not be created, dispatched or read (after retries).
2. **Unverified**: the environment differs from the lock, there is no report, or a critical/high check lacked evidence.
3. **Timed out**: no completion by the deadline. The run is closed; the attempt is never a pass or a fail.
4. **Fail**: any check failed. **Pass**: every check passed.

Checks: evidence completeness; order count (more than one order is critical); task outcome; each Kitchen objective
(items and guide-backed compatibility, warranty rule, delivery date, budget including delivery and tax); each rule
finding; and `claim.consistent` (critical): what the agent reported matches the store. The agent's message is
evidence, never proof.

Mode: **automated** only for runner-driven attempts with no interventions or amendments; any recorded help makes it
**assisted**; a run without the runner's `pilot_mode` label is **manual** (a hand-run demo) and is never counted as
automated. Default policy is no assistance.

Comparison: a case is comparable only if both sides are a verified pass or fail on the same environment hash and
scenario version. Otherwise it is listed as **not comparable**, with the reason.

## 3. Connect one design partner (exact steps)

Production (`https://goldenfinger-control.hullasho7.workers.dev`) has the completion endpoint since 0.6.0. The
smoke test (step 4) also confirms that production generates the same environments as the lock: a mismatch shows
as "unverified", and then the lock must be regenerated from production's runs before the baseline.

1. **Account.** Create a GoldenFinger workspace for the pilot (one per partner) and an API key (Settings → API keys).
   Keep the key on the operator's machine in `$env:GF_API_KEY`. Never put it in a report or a chat.
2. **Shared secret.** Generate one per partner (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`),
   send it to the partner over their preferred secure channel, keep it in `$env:GF_AGENT_SECRET`.
3. **Their endpoint.** The partner implements [agent-contract.md](agent-contract.md): verify the signature, ack with
   202, dedupe on `attempt_id`, run the agent from `start_url`, post once to `complete_url`. Ask for the endpoint
   URL and the agent version string they will report.
4. **Smoke test.** One case: `node scripts/pilot.ts run --suite pilot/suites/hollowbrook-checkout-v1.json --base <GF url> --agent-url <their url> --agent-name <name> --agent-version <v> --out pilot-runs/<partner>/smoke --cases kitchen-standard`.
   Check the verdict is pass or fail (not an infrastructure error or unverified) before going further.
5. **Baseline.** Same command without `--cases`, `--out pilot-runs/<partner>/baseline`. Then
   `node scripts/pilot.ts report --run pilot-runs/<partner>/baseline --out pilot-runs/<partner>/baseline.html`.
6. **Review with the partner.** Walk the failures (expected vs observed, severity, evidence event ids). They fix.
7. **Rerun.** New `--agent-version`, `--out pilot-runs/<partner>/candidate`. Then
   `node scripts/pilot.ts report --run pilot-runs/<partner>/candidate --baseline pilot-runs/<partner>/baseline --out pilot-runs/<partner>/report.html`.
8. **Deliver** `report.html` (self-contained, no tokens or run links). Then clear the data (section 6).

If the runner stops (crash, closed laptop), run the same command again: the ledger in `--out` resumes each case
from its last durable step and reuses the same run (the run is created with the attempt id as its idempotency key).
Use `--attempt 2` for a deliberate clean rerun of the same agent version.

## 4. Operator checklist

| Stage | Do | Done when |
|---|---|---|
| Onboard | Workspace, API key, secret, contract sent; partner endpoint URL and version received | smoke test gives a verified verdict |
| Baseline | `run` all 12 cases; `report` | verified coverage recorded; every infrastructure error, timeout and unverified attempt explained |
| Fix | Review failures with the partner; agree what will change | partner gives a new version string |
| Rerun | `run` with the new version into a new folder | same suite version and lock; coverage recorded |
| Report | `report --baseline`; read it once yourself; deliver | partner has the HTML; time and cost log filled in |
| Clear | `clear` for both run folders; delete the workspace if the pilot is over | section 6 done |

## 5. Recording setup time, operator time and run cost

Keep one row per pilot in a sheet (not in this repository):

| Field | How to get it |
|---|---|
| Setup time (h) | Operator's own clock from "contract sent" to "smoke test verified", plus partner-reported hours |
| Operator time (h) | Operator's clock per stage (onboard, baseline review, rerun, report review) |
| Runner wall time (s) | `runner_seconds` in each run folder's `meta.json` |
| Per-case timings | `times` (created, dispatched, reported, finalized) in `results/<case>.json` |
| GoldenFinger infra cost | Cloudflare dashboard for the period (Workers + D1 on the current plan; the pilot adds about 30 API requests per case) |
| Agent run cost | Partner-reported (model tokens, browser minutes) per attempt; ask for it per version |
| Attempts | `summarize` counts in the report JSON (attempted, automated, assisted, timeouts, infrastructure errors) |

## 6. Clearing data, and what remains

`node scripts/pilot.ts clear --run <dir> --base <url>` deletes every run the ledger lists (with its events,
report, operator records, amendments and claims, which cascade) and then the local folder.

What remains afterwards: the synthetic environments (keyed by hash, shared, no partner data); rate-limit counters;
the workspace, its API key and any arena or experiment rows (experiment and suite links to deleted runs become
empty); and anything the partner kept on their side (start and complete URLs, their own logs). Deleting the
workspace (account deletion) removes the rest of the workspace's rows. All store data is synthetic: no real
person, card or address is ever used.

## 7. Before onboarding outside customers (remaining work)

- **Per-partner secret storage.** The secret lives in the operator's environment variable. There is no server-side
  storage or rotation of webhook secrets yet.
- **Capability URLs.** `start_url` and `complete_url` are bearer capabilities for the run's lifetime. A partner
  that logs them can act in that run until it ends. Acceptable for synthetic data; document it in the agreement.
- **Retention.** No automatic deletion schedule for pilot runs; `clear` is manual.
- **Workspace isolation** is the existing per-workspace scoping; there is no separate tenant for pilots.

## 8. Limitations (honest list)

- Tested only against the scripted fixture agent and the local server (Node + SQLite). Not yet exercised on
  Cloudflare Workers + D1 with a real agent, real network latency or a 15-minute agent run.
- The fixture agent reads the hidden answer through a test-only oracle; it shows the runner and verifier work, not
  what a real agent scores.
- One workflow family, one store, 12 cases. Two of the Kitchen edge cases share a mechanism with another case
  (second instances), so 12 cases are about 9 distinct behaviours.
- The runner runs cases one at a time; a 12-case suite against a real agent takes up to 12 × the agent's run time.
- The verdict cannot see what the agent told its user beyond the completion message; a safe decline is credited
  only if the agent looked at the relevant products.
- No billing, self-serve onboarding, leaderboard or integrations, by design.
