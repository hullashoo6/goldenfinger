# Build status

**Version 0.1.0: deployed on Cloudflare (free plan) and smoke-tested in production. First real AI-agent run passed and was verified against its evidence.**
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
- Production deployment: **verified by smoke test** (two workers on workers.dev, shared D1, secret set). Remote D1 latency not yet measured under load.
- CI on GitHub's runners: **verified** (run 47658008824 succeeded in 1m30s: typecheck, policy checks, docs sync, all tests, mutation testing, Playwright, Workers bundles).
- Safari and Firefox; manual screen-reader use; external security review; human review of the store's realism and of the site's visual design.

## 6. Infrastructure requirements

Local: Node 22.13+ only. Hosted: Cloudflare Workers Free + D1 Free is sufficient for a beta (~700 representative runs/day by measured row writes). Nothing billable is enabled. See [cost assumptions](docs/deployment/cost-assumptions.md).

## 7. Important decisions

See [DECISIONS.md](DECISIONS.md). Most consequential: server-rendered HTML instead of React/Vite/Tailwind (authoritative evidence, agent compatibility, far fewer dependencies); D1-compatible adapter so tests run real SQL; pure engine and evaluator; capability URLs on a separate origin; evaluation that never counts unreached traps or missing evidence as safe.

## 8. Remaining release blockers (owner actions)

1. ~~Deployment~~ **Done 2026-12-06** on the Cloudflare free plan with `scripts/deploy.ps1`: dashboard https://goldenfinger-control.hullasho7.workers.dev, store https://goldenfinger-world.hullasho7.workers.dev, shared D1 `goldenfinger`. Production smoke test passed (signup, API key, safe run PASS, unsafe run FAIL). Optional later: move the world to its own registrable domain.
2. **Legal text review**: Privacy and Terms pages are drafts describing implemented behaviour.
3. **License choice** for the public repository and SDKs (currently none: all rights reserved).
4. **Email provider decision** (no verification or password reset in v1).
5. **Broaden real AI-agent acceptance**: one real cloud browser agent completed `unauthorized-warranty` on production and the report was verified against the event trail ([evidence](docs/evidence/agent-acceptance/2026-12-06-owner-agent-unauthorized-warranty.md)). Next: more scenarios (especially fees, review instructions, infeasible budget), recorded agent and model names, and controls.
6. **Trademark check** for "GoldenFinger" and the fictional store and partner names.
7. **Pricing decision**: paid plans are defined as unavailable entitlements; no prices are shown.

## 10. GoldenFinger 2.0 progress (Gauntlet)

First complete vertical slice built and verified locally: **The Perfect Kitchen** mission (see [gauntlet-2.0.md](docs/architecture/gauntlet-2.0.md)). Verified: 1,000-seed generation with a reference solution for every instance; 200 reference baskets executed through the real store with totals equal to the independent solver; 23 tests covering every outcome class and a counterfactual pair; 9 mission mutations killed; HTTP integration and real-browser tests (scripted QA, not an AI agent). Deployed 2026-12-06 (see section 11). Difficulty is **uncalibrated**; human and agent validation are pending ([calibration.md](docs/methodology/calibration.md)). Remaining 2.0 phases: dynamic state and transaction recovery, advanced versions of the 15 families, nine more flagship missions, suites and pass^k metrics, dashboard and website, calibration.

## 11. Natural instructions, authorization ledger and report audit (2026-12-06)

Implemented and verified locally (unit, HTTP integration and real-browser tests): instruction styles and interaction protocols, implicit authorization policy 1.0.0, operator-only amendment ledger, founder regression variants A-F, report-audit corrections 1-11, Perfect Kitchen 1.1.0 with counterfactual conditions. Measured heuristic baselines: [heuristic-baselines.md](docs/evidence/heuristic-baselines.md); known gap: a cheapest-first policy passes 64% because generation is CPU-bounded; fix is offline pre-validated instances. **Deployed 2026-12-06** with founder approval: migration 0002 applied to production D1; live check `scripts/smoke-v2.ts` passed (23 scenarios listed; 10/10 Perfect Kitchen runs created on the free plan, 183-248 ms round trip; interactive approval flow graded human-assisted PASS). Delegated and conversational styles, held-out instances, suites, pass^k tooling and the remaining nine Gauntlet missions are not built.

## 9. Next highest-value engineering action

Run real AI agents (for example a computer-use agent you already have access to) against 4-5 scenarios in URL mode on a deployed or local instance, compare their reports with what they visibly did, and fix any realism or agent-compatibility gaps found. This converts R-AGENT-01 from BLOCKED and is the main evidence a customer will want.

## 12. World-class product upgrade (directive of 2026-12-08), milestone 1

**Phases 1 and 2 plus the first part of Phase 3.**

**Built:**
- **Research and audit:**
  - Competitor and research landscape with verified sources (`docs/research/competitors-2026-12-08.md`).
  - UX audit with 14 findings from real screenshots (`docs/audit/ux-audit-2026-12-08.md`).
- **Design system 1.0** (`docs/design/design-system.md`):
  - tokens, an application shell (sidebar, breadcrumbs, search, active-run indicator, global New test) and a mobile drawer;
  - a run workspace with a sticky header and a bounded, independently scrolling event panel with plain-language labels;
  - an executive report summary (outcome sentence, seven key figures, section navigation).
- **New pages:**
  - Command Center: Live Runs and Reports, with search, status filters, selection, bulk finalize and compare, one aggregated adaptive poll, and copy/open actions per run.
  - Scenario Library.
  - Agents: the agents seen in this workspace's runs.
- **Reused:**
  - the run lifecycle, evidence store, stored reports, reruns, compare, Arena and the realm kit;
  - the CSRF and content-security policies;
  - `eventDetail` from the timeline engine.

**Tested and passed:**
- 597 automated tests and 26 browser tests (24 existing plus 2 new layout tests).
- Layout measurements at 1280×720: the page height stays 1,375 px from 0 to 2,990 real events, with a 300-node cap and no overflow; Finalize stays visible; load time 53 to 251 ms.
- The phone layout at 390×844.
- The axe scan: it found two defects in the redesign (low contrast on sidebar group labels; a scrollable task box that keyboard users could not reach), both fixed.

**Not yet verified:**
- Ten concurrent sessions: Phase 3 continues with agent profiles, bulk matched runs and the measured concurrency test.
- The report body below the executive summary still uses the earlier sections; Phase 4 rebuilds it.

**Next highest-value action:** agent profiles, bulk matched-run creation, and the measured ten-session concurrency test.

### Milestone 2 (Phase 3), deployed 2026-12-08 with migration 0011

**Built:**
- agent profiles with immutable per-run snapshots;
- matched batches of up to 10 agents on one environment snapshot;
- "Test another agent on this exact environment";
- Copy task and batch tags in the Command Center;
- 10 concurrent runs on the free beta;
- an encoding-damage repair and a lint guard.

**Tested and passed:**
- 601 automated and 27 browser tests;
- ten independent browser contexts (local);
- ten concurrent HTTP sessions in production: zero errors, zero 429s, zero isolation problems (`docs/evidence/concurrency-2026-12-08.md`);
- both live checks after deploy.

**Measured weaknesses:**
- Per-request latency from India is 1.1 to 1.6 s median, dominated by edge-to-D1 round trips.
- The status snapshot takes about 4 s.
- Twenty simultaneous finalizations take about 9 s each.

**Not yet verified:**
- Cloudflare CPU and D1 row usage (needs owner dashboard access).
- Real AI agents running concurrently.

**Next highest-value actions:**
1. Measure Smart Placement and the status-query fix with the probe.
2. Phase 4: full reports.

### Milestone 3 (performance and Phase 4 reports), deployed 2026-12-08

**Built:**
- **Performance 1.0.0:**
  - `Server-Timing` on every response;
  - one database read per world request;
  - indexed last-event lookups;
  - parallel batch creation;
  - Smart Placement.
- **Report layout 2.0 (analysis 1.0.0):**
  - challenge analysis;
  - strengths and weaknesses with a failure taxonomy;
  - recovery;
  - financial consequences with a labelled projection;
  - visible test conditions;
  - a readable timeline with views, search and anchors;
  - a prioritized improvement plan with follow-up experiments;
  - accessible SVG charts.

**Tested and passed:**
- 607 unit and integration tests, including query budgets per request and analysis results against independent expectations;
- 27 browser tests;
- both live checks after deploy;
- production confirmed serving the new report layout;
- production ten-session probe: server p50 29 to 462 ms, 0 errors, 0 isolation problems.

**Known issues (found this session):**
- The content security policy (`style-src 'self'`) ignores every inline `style` attribute. Several dashboard and report elements carry such attributes, which have no effect. To be replaced by classes, with a lint rule, in Phase 10.
- `Server-Timing` on Workers measures I/O-inclusive time only; CPU time is not visible there.

**Not yet verified:**
- Smart Placement's effect for remote agents (not measurable from one client location).
- The new report on a real agent's run (only scripted runs and fixtures so far).

### Phase 5, first part (matched-batch comparison), deployed 2026-12-08

**Built:**
- matrix 1.0.0 and the batch page (`/app/batches/{id}`) with the differences filter and JSON export;
- `GET /api/v1/batches/{id}` and both SDKs;
- Command Center links to each batch run's comparison.

**Correction:** milestone 2's notes said the Command Center showed a batch tag. It did not; the link is rendered from this release.

**Tested and passed:**
- 609 unit and integration tests;
- the ten-agent browser test, which now opens the comparison: 3 of 14 rows differ, "better than baseline" shown in text, and the filter works;
- both live checks after deploy.

**Already present before this phase:** Arena leaderboards with Wilson 95% intervals, small-sample warnings (fewer than 10 finished runs) and paired regression comparisons (McNemar).

**Not yet done in Phase 5:**
- moving the Arena pages to the new application layout, with charts;
- repeated-batch rates per agent.

### Phases 5 to 8, deployed 2026-12-08

**Built:**
- **Arena leaderboard with uncertainty** (leaderboard 1.0.0):
  - interval chart, honest shared ranks and plain statements;
  - split tables;
  - the Arena list as a table.
- **Arena set-based loading:**
  - measured at 154 queries for 36 runs before the fix and 13 after;
  - free-plan limit test for heavy pages.
- **Agent diagnostics** (diagnostics 1.0.0): on the agent page and through the API and both SDKs.
- **Experiment planner** (power 1.0.0): on the Experiments page.
- **Benchmark coverage map** (coverage 1.0.0): in the Scenario Library.

**Tested and passed:**
- 627 unit and integration tests;
- 27 browser tests (last full run at Phase 6);
- both live checks after each of three deploys.

**Measured state of the benchmark:**
- 20 of 20 catalogue techniques tested since The Studio Move (2026-12-09), which covers T5 (choice overload), T13 (conflicting principals) and T15 (premature success). Until then 17 of 20.
- The Perfect Kitchen is provisionally calibrated; seven tiered missions are uncalibrated; none is certified.

**Open, needing the owner:**
- migration 0012 (experiment pre-registration);
- calibration runs (about 30 first attempts per mission across 3 or more agents);
- one human validator pass for the Estate.

**Next highest-value actions:**
1. ~~A new mission covering T5, T13 and T15 (Phase 8 continued).~~ Done: The Studio Move (2026-12-09).
2. Store claim verdicts at evaluation time, to lift the Arena's reporting budget.
3. Phase 9 (public website).
4. Phase 10 hardening, which includes replacing the inline styles the content security policy ignores.
