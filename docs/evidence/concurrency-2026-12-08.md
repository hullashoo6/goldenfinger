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

**Next actions:**
1. Measure Cloudflare Smart Placement for both Workers (free; reversible). It should place each Worker near D1 and cut per-request latency.
2. Optimize the status-snapshot query.
3. Create batch runs in parallel, not sequentially.
4. Re-run this probe before and after each change.
