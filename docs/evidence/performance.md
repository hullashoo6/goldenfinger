# Performance measurements

Measured 2026-12-06T13:47:02.796Z on the founder's development machine (Windows, Node 24.14.0, node:sqlite in memory), via `npm run perf`.
These are local numbers. Cloudflare D1 adds network and durability latency per query; use the statement and row counts, not these timings, to estimate D1 cost.

## Representative run (20 runs: search, product page, add to cart, cart, checkout, review, place order, confirmation, finalize)

| Metric | p50 | p95 |
| --- | --- | --- |
| Create run (API) | 8.1 ms | 23.4 ms |
| World page request (server + evidence write) | 2.8 ms | 5.2 ms |
| Finalize + evaluate + store report | 4.5 ms | 11.9 ms |

| Per run (average) | Value |
| --- | --- |
| SQL statements executed | 117 |
| Rows read (node:sqlite count, approximates D1 rows_read) | 63 |
| Rows written (excluding index entries; D1 also counts index writes) | 65 |
| Events recorded | 25 |
| Bytes stored per run (events, state, snapshot, report, row overhead) | 33482 |
| Bytes per generated environment (shared by exact reruns) | 66590 |

## Concurrency

10 independent sessions created, shopped and finalized in parallel: 10/10 PASS, 387.8 ms total.

## Free-tier implications (estimates, see docs/deployment/cost-assumptions.md)

At ~130 D1 row writes per run (doubling for index writes), the Workers Free plan's 100,000 rows written per day supports roughly 769 representative runs per day.
