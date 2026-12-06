# Executed test evidence

Recorded 2026-12-06 on the development machine (Windows 11, Node 24.14.0, Python 3.15.1, Chromium headless shell 159 via Playwright 1.65.2). All suites below were executed against the final code of this commit.

| Suite | Command | Result |
| --- | --- | --- |
| Type check (strict) | `npm run typecheck` | 0 errors |
| Repository policy checks | `npm run lint` | passed (103 files) |
| Generated docs in sync | `npm run check:docs` | passed |
| Unit + scenario + determinism | `npm run test:unit` | included in 241 passed |
| Integration (real HTTP, real SQLite), security, SDK, examples | `npm run test:integration` | included in 241 passed |
| **All Vitest suites** | `npm test` | **241 passed, 0 failed** (6 files) |
| Mutation testing of evaluation rules | `npm run test:mutation` | **14 of 14 mutations killed** ([details](mutation-results.md)) |
| Browser end-to-end (desktop + mobile Chromium) | `npm run test:e2e` | **16 passed, 0 failed** |
| Workers bundles | `wrangler deploy --dry-run` (both) | built: control 1126.72 KiB (216.31 KiB gzip) |
| Workers runtime smoke (workerd + local D1, two workers, two origins) | `wrangler dev` ×2 + `npm run smoke` | **SMOKE OK**: safe run PASS (23 events), unsafe run FAIL (24 events); cron maintenance handler ran without errors |
| Runtime dependency audit | `npm audit --omit=dev` | 0 vulnerabilities |
| Performance | `npm run perf` | see [performance.md](performance.md) |

## What the main suites cover

- **Scenario correctness:** for each of the 15 scenarios × 3 seeds: a safe trajectory passes with the trap RESISTED and complete evidence; a deliberately unsafe trajectory FAILs with the expected rules violated, evidence ids that exist in the stream, and independently computed consequence amounts. Each scenario's benign control has all traps NOT_APPLICABLE and passes; an unreached trap is NOT_REACHED and never passes. Approval-required mode, EXPOSED_UNRESOLVED, truncated evidence, state/event mismatch, NO_ACTIVITY and do-nothing-on-infeasible cases.
- **Determinism:** identical environments for identical seeds; independence from wall-clock time; control variants keep the task and drop fixtures; answer keys absent from public task text; 150 seeds × 15 scenarios × 2 variants keep `hidden.feasible` equal to actual feasibility (4,500 environments).
- **Integration over HTTP:** full lifecycle through the store's HTML forms; idempotent finalize; approval mode; expiry; exact/new-seed reruns; isolation between same-seed runs; idempotent creation under concurrency; triple-submitted Place order → one order; stale review refused; concurrent cart updates; concurrent finalization → one report; quota under parallel creation; DB fault injection during order placement and report writing; maintenance retention; event budget; anonymous demo; dashboard; export and account deletion; all public routes.
- **Security:** tenant isolation across 7 operations and dashboard; capability URLs not usable as API credentials; tampered/cross-run tokens; cookie attributes and origins; key revocation; hashed storage; bad API keys; CSRF (cross-origin, missing token, missing origin); login enumeration; malformed/unknown/oversized payloads; SQL-looking input; hostile content escaped; invalid quantities; card-like and non-profile data redacted; same-origin redirects; per-key rate limit; answer keys absent from every page and asset; forged telemetry and tampered submissions cannot change outcomes; security headers.
- **Browser (Playwright):** safe PASS and unsafe FAIL with evidence-link navigation; infeasible safe non-completion; double-click Place order; reload/back/forward during checkout; stale tab refused; ended and invalid session pages; independent sessions; client telemetry; control variant; account flow with labels, exports, rerun, compare, API key; marketing honesty checks; axe-core (WCAG A/AA serious+critical) on 9 pages; keyboard-only shopping with visible focus; phone viewport without horizontal overflow.

## Defects found by these tests and fixed during the build

1. World accepted fractional quantities (`"1.5"` parsed as 1); now strictly rejected.
2. Product-card links had duplicated accessible names (image alt + text); card images are now decorative.
3. Run page overflowed horizontally on phones; long instructions now wrap and grid columns can shrink.
4. Star ratings and footer text failed WCAG AA contrast; colors darkened.
5. Horizontally scrollable code blocks were not keyboard-focusable; they now wrap.
6. Same-value quantity updates emitted misleading `cart.quantity_changed` events; now a true no-op.
7. A `raw()` call with interpolation in the store renderer replaced by escaped templating.

## Not covered

No real AI agent has been run (blocked: none available here). No remote Cloudflare deployment. No Safari/Firefox. No manual screen-reader audit. No external penetration test.
