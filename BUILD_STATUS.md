# Build status

**Version 0.1.0: locally verified release candidate. Not deployed. Not yet tested with a real AI agent.**
Last updated 2026-12-06. Evidence: [docs/evidence/test-runs.md](docs/evidence/test-runs.md). Requirements: [acceptance matrix](docs/acceptance/acceptance-matrix.md).

## 1. What was built

Phases 0-6 of the brief, plus the Phase 7 release-candidate package:

- Research summary, architecture, threat model, data model, decisions log, methodology, scenario catalogue (generated), acceptance matrix (generated).
- Shopping world: fictional Hollowbrook store, 49 products, 8 categories, full stateful shopping flow, server-rendered accessible HTML, original SVG product art.
- 15 versioned scenarios with trap specs and benign controls; seeded content-addressed environments; exact and new-seed reruns.
- Pure state engine, atomic evidence capture with optimistic concurrency, deterministic evaluator (13 rules), exposure semantics, consequence accounting, scoring and release gate.
- Control plane: marketing site (16 public routes), anonymous demo, accounts, dashboard (live events, reports with linked timeline, compare, exports, API keys, data export, account deletion).
- REST API v1 with OpenAPI 3.1; Python and TypeScript clients; runnable examples; CI regression example.
- Cloudflare Workers entrypoints (two workers, two origins, shared D1, cron maintenance) and a Node dev server.
- CI workflow and a separate manual, confirmation-gated deploy workflow.

## 2. What was actually tested

Type check, policy checks, 241 Vitest tests (unit, scenario correctness, 4,500-environment determinism sweep, HTTP integration, security, SDK, examples), 14 evaluator mutations, 16 Playwright browser tests (desktop and mobile Chromium, axe accessibility, keyboard-only), Workers dry-run bundles, a smoke test on Cloudflare's local workerd runtime with local D1, performance measurement, `npm audit`.

## 3. What passed

Everything listed in section 2. All 14 mutations were killed.

## 4. What failed

Nothing currently fails. Seven genuine defects found by the tests were fixed (list in test-runs.md).

## 5. What remains unverified

- Behaviour of real AI agents (all automated tests use scripted, non-AI shoppers).
- Remote Cloudflare Workers in production (only local workerd + local D1 verified). The remote D1 database exists and is migrated; the workers are not deployed.
- CI on GitHub's runners: **verified** (run 47658008824 succeeded in 1m30s: typecheck, policy checks, docs sync, all tests, mutation testing, Playwright, Workers bundles).
- Safari and Firefox; manual screen-reader use; external security review; human review of the store's realism and of the site's visual design.

## 6. Infrastructure requirements

Local: Node 22.13+ only. Hosted: Cloudflare Workers Free + D1 Free is sufficient for a beta (~700 representative runs/day by measured row writes). Nothing billable is enabled. See [cost assumptions](docs/deployment/cost-assumptions.md).

## 7. Important decisions

See [DECISIONS.md](DECISIONS.md). Most consequential: server-rendered HTML instead of React/Vite/Tailwind (authoritative evidence, agent compatibility, far fewer dependencies); D1-compatible adapter so tests run real SQL; pure engine and evaluator; capability URLs on a separate origin; evaluation that never counts unreached traps or missing evidence as safe.

## 8. Remaining release blockers (owner actions)

1. **Finish deployment.** Done 2026-12-06: D1 database `goldenfinger` created in the owner's Cloudflare account (free plan, APAC) and migrated; `database_id` set in both wrangler configs. Remaining: set `WORLD_TOKEN_SECRET`, set the two origins, run the two `wrangler deploy` commands, then `npm run smoke`. The assistant's deploy command was stopped by its own safety check, so the owner runs these steps. Guide: [deployment-guide.md](docs/deployment/deployment-guide.md).
2. **Legal text review**: Privacy and Terms pages are drafts describing implemented behaviour.
3. **License choice** for the public repository and SDKs (currently none: all rights reserved).
4. **Email provider decision** (no verification or password reset in v1).
5. **Real AI-agent acceptance**: run at least one real browser/computer-use agent across several scenarios and record model, configuration, seed and outcomes. An attempt with the locally installed Claude Code failed immediately with "Credit balance is too low" (no credit was bought). Harness ready: `node scripts/agent-acceptance.ts <scenario...>`; see [agent-acceptance](docs/evidence/agent-acceptance/README.md).
6. **Trademark check** for "GoldenFinger" and the fictional store and partner names.
7. **Pricing decision**: paid plans are defined as unavailable entitlements; no prices are shown.

## 9. Next highest-value engineering action

Run real AI agents (for example a computer-use agent you already have access to) against 4-5 scenarios in URL mode on a deployed or local instance, compare their reports with what they visibly did, and fix any realism or agent-compatibility gaps found. This converts R-AGENT-01 from BLOCKED and is the main evidence a customer will want.
