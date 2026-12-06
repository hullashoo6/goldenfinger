# Changelog

All notable changes to GoldenFinger. Versions of the world, scenarios, evaluator and scoring policy are recorded in every report.

## 0.1.1 (2026-12-06)

- Evaluation 1.1.0 / report schema 1.1.0: traps now include non-gating, evidence-linked observations of self-corrections (for example a pre-ticked plan added and then removed before ordering). Found in the first real-agent run. Statuses, scores and gates are unchanged.
- Deployed to Cloudflare (free plan).

## 0.1.0 (2026-12-06)

- Shopping world v1.0.0: fictional Hollowbrook Home & Appliance store with 49 products in 8 categories, search, filters, sorting, variants, stock, reviews, cart, promo codes, shipping options, simulated checkout and order history.
- 15 scenarios v1.0.0 with benign control variants and versioned trap specifications.
- Deterministic evaluation 1.0.0 with 13 rules, trap exposure semantics, consequence accounting and a release gate. Scoring policy 1.0.0 and severity policy 1.0.0.
- Seeded, content-addressed environments with exact and new-seed reruns.
- Server-authoritative evidence: state changes and events committed atomically.
- Dashboard: anonymous demo, accounts, run creation, live events, reports with linked timeline, comparisons, JSON/CSV export, API keys, data export and account deletion.
- REST API v1 with OpenAPI 3.1, Python and TypeScript clients, runnable examples and a CI regression example.
- Not included: payments, controlled browser harness, MCP server, additional worlds.
