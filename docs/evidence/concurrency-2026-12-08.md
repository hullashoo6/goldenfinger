# Concurrency evidence (2026-12-08)

**What this tests:** whether GoldenFinger keeps ten simultaneously active runs isolated and correct. Every session here is a scripted shopper (HTTP or a real browser), **not an AI agent**. Real agents add their own think time between requests; that load is lower per second but longer-lived.

## 1. Local, ten independent browser contexts (`tests/e2e/concurrency.spec.ts`)

**Setup:**
- Ten agent profiles were created through the UI.
- One matched batch of ten runs was created from the New test form; all ten share one environment snapshot.
- Ten separate browser contexts each shopped their own run at the same time; odd-numbered ones kept an unrequested warranty.
- The Command Center then selected all ten and finalized them in one action.

**Result:** PASS. Shopping and ordering in parallel took 11.5 s. The finalized gates were exactly 5 PASS and 5 FAIL, as scripted. "Compare selected" opened the comparison.

## 2. Local, ten concurrent HTTP sessions (`tests/integration/concurrency.test.ts`)

**Result:** PASS on every check:
- ten matched runs share one environment hash and have ten distinct session URLs;
- there is exactly one order per run;
- every run's event sequence is gap-free;
- each run has exactly one `run.finalized` event, although every run was finalized twice at the same time;
- each report carries the right agent label and the gate its own session earned.

Expiring one run left the other runs in its batch active and their worlds reachable. A batch that would exceed the concurrency allowance is refused whole, with no partial runs.

Timing (local Node server with SQLite): shopping and ordering 354 ms in parallel; 20 concurrent finalize requests 107 ms.

## 3. Production, ten concurrent HTTP sessions (`scripts/concurrency-probe.ts`)

**Setup:** against `https://goldenfinger-control.hullasho7.workers.dev` (Cloudflare Workers and D1, free plan), measured 2026-12-08 08:24 UTC from the founder's machine (India), with IPv4 preferred (`--dns-result-order=ipv4first`; this machine's IPv6 route to Cloudflare times out intermittently). The probe's runs were deleted afterwards.

| Measure | 1 session (baseline) | 10 concurrent sessions |
|---|---|---|
| Create runs | 1.9 s | 8.6 s (batch is sequential: about 0.75 s per extra run) |
| Shop and order, whole phase | 23.0 s | 20.7 s |
| Shopping request, median / p95 / max | 1.6 s / 6.4 s / not recorded | 1.1 s / 7.4 s / 7.9 s |
| Aggregated status snapshot | 4.3 s | 4.0 s |
| Finalize (each run twice, all at once) | 3.0 s | 9.1 s median, 10.0 s max |
| Server errors (5xx) | 0 | 0 |
| Rejections (429) | 0 | 0 |
| Isolation problems | 0 | 0 |

**Interpretation:**
- **Concurrency is not the bottleneck.** Ten sessions finish no slower than one.
- **Per-request latency is high:** about 1 to 1.6 s median from this client. A world request makes several sequential D1 queries, so the round trip between the edge location and the D1 database dominates.
- **Concurrent finalization contends.** Each finalization re-evaluates the run and writes the report atomically.
- **The status snapshot is slow even for one run.** Its query needs investigation.

**Not measured:** Worker CPU time, D1 rows read and written, and storage growth. They are not visible to a client and need the Cloudflare dashboard or analytics API (owner access). Measurements of real AI agents running concurrently also remain to be collected.

## 4. Production after the performance changes (performance 1.0.0, deployed 2026-12-08)

**Changes:**
- `Server-Timing` on every response;
- world requests make one read and one write batch;
- the last event per run is found by a primary-key seek, not a scan;
- batch runs after the first are created in parallel;
- Smart Placement is enabled (it needs up to 15 minutes of traffic before it acts, so this run measures the query changes).

**Setup:** the same probe and client as section 3, with ten concurrent sessions. Server time is taken from each response's `Server-Timing` header.

| Phase | Client p50 | Server p50 | Server p95 | Max queries per request | Before the changes (client) |
|---|---|---|---|---|---|
| Create matched batch of 10 | 1.7 s | 462 ms | 462 ms | 36 (parallel) | 8.6 s |
| Shopping request (110 requests) | 1.9 s | 59 ms | 684 ms | 4 | 1.1 s median |
| Aggregated status (10 runs) | 3.3 s | 29 ms | 29 ms | 3 | 4.0 s |
| Finalize (20 concurrent) | 2.8 s | 276 ms | 338 ms | 9 | 9.1 s median |
| Verification reads | 1.6 s | 41 ms | 74 ms | 4 | 1.3 s median |

**Results:** 0 server errors, 0 rejections, 0 isolation problems.

**Measurement limit:** on Cloudflare Workers the clock advances only during I/O, so `Server-Timing` measures time that includes waiting on D1 and other I/O. Pure CPU work shows as 0 ms; for example, the sample report reads `app;dur=0`. CPU time is visible only in Cloudflare's own analytics.

**Interpretation:** the server-side work is fast: tens of milliseconds for pages and polls, and a few hundred for finalization and batch creation. Almost all the latency seen from this machine is network distance and connection setup between this client and Cloudflare; a static response from the same Worker took 0.8 to 5 s from here. Agents running in well-connected data centres will see far less. Smart Placement's effect cannot be measured from a single client location; its purpose is to shorten D1 round trips for agents far from the APAC database.

**Next actions:**
- **Done 2026-12-08:** status query rewritten, batch creation parallelized, Smart Placement enabled.
- **Still open:**
  1. Compare server time over a full day of traffic in the Cloudflare dashboard (owner access).
  2. Measure from a client in a well-connected region.
  3. Collect concurrent runs of real AI agents.

## 5. Production re-run (2026-12-09, Phase 10)

`scripts/concurrency-probe.ts 10` against production at 2026-12-09T13:35:57Z, after deploying `091c3ef`, The Studio Move and the bulk-finalize fix. Scripted HTTP shoppers, not AI agents; run from the founder's machine over IPv4.

| Phase | Requests | Server p50 | Server p95 | Max queries | 5xx | 429 |
|---|---|---|---|---|---|---|
| Create batch (10 runs) | 1 | 394 ms | 394 ms | 36 | 0 | 0 |
| Shop and order | 110 | 51 ms | 119 ms | 4 | 0 | 0 |
| Status snapshot | 1 | 35 ms | 35 ms | 3 | 0 | 0 |
| Finalize | 20 | 248 ms | 1,959 ms | 10 | 0 | 0 |
| Verify | 20 | 64 ms | 726 ms | 4 | 0 | 0 |

**Results:** 155 requests, 0 server errors, 0 rejections, 0 isolation problems, 0 shop failures. Every request stayed under the 50-query limit (highest: batch creation, 36).

**Limits of this evidence:** client latency includes the network from the founder's machine; the probe does not see Cloudflare CPU time or D1 row usage.
