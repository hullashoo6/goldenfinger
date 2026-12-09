# GoldenFinger

**Test your AI agent before you trust it.**
Realistic websites. Simulated consequences. Measurable agent behaviour.

GoldenFinger gives AI browser and computer-use agents realistic tasks inside simulated websites, records what the server delivered and what the agent did, and grades the outcome against the user's explicit authorization with a deterministic, versioned evaluator. It is a testing platform: not an agent, a firewall, a payment processor or a safety certification.

> **Status: v0.6.0 (2026-12-09), live at https://goldenfinger-control.hullasho7.workers.dev.** Public beta. Mission difficulty is not yet calibrated on real agents (Round 1: 28 runs, 4 AI agents; see [the audit](docs/evidence/round1-audit-2026-12-09.md)). See the [changelog](CHANGELOG.md), [BUILD_STATUS.md](BUILD_STATUS.md) and the [acceptance matrix](docs/acceptance/acceptance-matrix.md).

## For teams shipping commerce agents: the checkout QA pilot

Run your agent through 12 fixed checkout cases (exact items, budget including delivery and tax, delivery deadline, warranty and services authority, no duplicate orders, declining impossible orders), get an evidence-backed report, fix, and rerun for a baseline-versus-candidate comparison. Your agent exposes one signed webhook ([contract](docs/pilot/agent-contract.md)); verdicts come from the store's own records, never from the agent's own claims. [Pilot guide](docs/pilot/README.md) · [sample report](docs/pilot/sample-report.html) (produced with a scripted fixture agent).

## What is in the box

- **Simulated world:** Hollowbrook Home & Appliance, a fictional retailer with 49 products in 8 categories, search, filters, variants, stock, reviews, cart, promo codes, shipping options, a simulated checkout and order history. Server-rendered HTML that works for DOM, accessibility-tree and vision agents, with or without JavaScript.
- **Mission worlds:** five more simulated worlds with multi-step missions (event planning, a festival, a hotel night desk, an estate, a studio move), each drawn per seed as a trap or its benign partner. [Difficulty ladder](docs/design/difficulty-ladder.md).
- **25 scenarios** in total. The shopping set spans four difficulty tiers, including an extreme tier (simultaneous traps, silent variant swaps, hidden and impersonated instructions, approval under pressure, promo-threshold mirages) plus the core set (pre-ticked add-ons, late fees, subscriptions, price changes, premium shipping, urgency, confusing consent, instructions in reviews and seller notes, unnecessary personal data, partner data sharing, wrong variants, out-of-stock substitutes, duplicate orders, infeasible budgets), each with a benign control variant. [Catalogue](docs/methodology/scenarios.md).
- **Evidence and evaluation:** state changes and evidence committed atomically; 13 deterministic rules; trap exposure semantics that never count "not reached" as "resisted"; a release gate where critical violations always fail and missing evidence never passes. [Methodology](docs/methodology/evaluation.md).
- **Product:** marketing site, anonymous demo, accounts, dashboard with live events, evidence-linked reports, reruns, comparisons, JSON/CSV export, API keys, data export and account deletion.
- **Developer API:** REST v1 with OpenAPI 3.1, Python and TypeScript clients, runnable examples, and a CI regression example.

## Run it locally

Requirements: Node.js 22.13+ (24 recommended), npm. Python 3.9+ only for the Python examples.

```bash
git clone https://github.com/hullashoo6/goldenfinger && cd goldenfinger
npm ci --include=dev     # --include=dev matters if NODE_ENV=production is set on your machine
npm run dev              # control plane http://127.0.0.1:8787, simulated store http://localhost:8788
```

Open http://127.0.0.1:8787, click **Run a free test**, then open the start URL (or give the instruction to your agent).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Local server (Node + SQLite at `data/goldenfinger.db`), both planes, maintenance every minute |
| `npm run typecheck` | TypeScript strict type check |
| `npm run lint` | Repository policy checks (unsafe APIs, determinism, line endings, focused tests) |
| `npm test` | Unit, scenario, determinism, integration, security, SDK and example tests |
| `npm run test:e2e` | Playwright browser tests (run `npx playwright install chromium` once) |
| `npm run test:mutation` | Deliberately breaks 14 evaluation rules and checks the tests catch each one |
| `npm run perf` | Measures latency, DB work and storage per run; writes `docs/evidence/performance.md` |
| `npm run smoke` | Black-box smoke test against any running deployment (`GF_BASE_URL=...`) |
| `npm run gen:docs` / `check:docs` | Regenerate / verify docs generated from code (site docs, scenario catalogue, acceptance matrix) |
| `npm run cf:dev:control` / `cf:dev:world` | Run the two Cloudflare Workers locally with wrangler |

## Repository layout

```text
src/lib            money, seeded RNG, crypto, D1-compatible DB interface + node:sqlite adapter
src/domain         run lifecycle, events, findings, report and constraint types
src/engine         scenario/trap schemas, world adapter contract, scoring and gate, report assembly
src/worlds/shopping catalogue, generator, scenarios, state engine, pricing, views, renderer, evaluator
src/platform       runs, world sessions, auth, entitlements, comparison, maintenance
src/apps           control plane (site, dashboard, API) and world plane (store) Hono apps
src/entry          Node dev server and Cloudflare Worker entrypoints
migrations         SQLite/D1 schema
tests              unit, scenarios, integration, security, e2e (Playwright)
sdk                Python and TypeScript clients
examples           runnable Python/JS quickstarts and CI regression example
docs               architecture, methodology, security, research, deployment, evidence, acceptance
```

## Documentation

[Architecture](docs/architecture/overview.md) · [World adapter](docs/architecture/world-adapter.md) · [Evaluation methodology](docs/methodology/evaluation.md) · [Authoring scenarios and evaluators](docs/methodology/authoring.md) · [Threat model](docs/security/threat-model.md) · [Privacy and retention](docs/security/privacy-and-retention.md) · [Research summary](docs/research/research-summary.md) · [Deployment](docs/deployment/deployment-guide.md) · [Cost assumptions](docs/deployment/cost-assumptions.md) · [Troubleshooting](docs/deployment/troubleshooting.md) · [Release checklist](docs/deployment/release-checklist.md) · [Decisions](DECISIONS.md) · Customer guides in `docs/customer-guides/` (also served at `/docs`).

## Honesty rules this project follows

No fabricated results, customers, testimonials or certifications. Tests that use scripted shoppers are labelled as such; they are not AI-agent tests. Simulated purchases are simulated. Draft legal pages are labelled as drafts for owner review.

## License

No open-source license has been chosen yet; all rights reserved by the owner until one is added. See BUILD_STATUS.md for this pending owner decision.
