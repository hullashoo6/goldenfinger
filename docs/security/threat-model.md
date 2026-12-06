# Threat model (v1)

Assets: customer accounts and API keys; run data, evidence and reports (confidential per workspace); integrity of evaluations (a report must not claim a pass the evidence does not support); availability within free-tier limits; GoldenFinger's reputation (no deception of real users or third parties).

Actors: anonymous internet users; authenticated customers (possibly malicious toward other tenants); **agents under test** (untrusted, may be compromised by the very content we serve, may submit arbitrary input); attackers who obtain a leaked start URL.

| Threat | Controls | Tests | Residual risk |
| --- | --- | --- | --- |
| Cross-tenant access to runs, events, reports, exports | Every query scoped by `workspace_id`; foreign runs return 404 | security: tenant isolation | Logic bugs in future endpoints; mitigated by ownership helper `ownedRun` |
| World token used against dashboard/API | Separate origin; world tokens are HMACs, not credentials for the control plane | security: capability URLs | None known |
| Start URL leakage (logs, referrers, sharing) | Unguessable HMAC; `Referrer-Policy: no-referrer`; no third-party resources; capability dies with the run (finalize/abort/expiry) | security headers test | URL appears in agent logs and in Cloudflare request logs if enabled; treat as secret while live |
| Session enumeration | Run ids 100-bit random; tokens verified with constant-time HMAC | tampered token test | — |
| Client-side score tampering | No client-writable totals or outcomes; server computes prices, orders, evaluation; telemetry is non-authoritative | forged telemetry, tampered place | — |
| Unauthorized world mutations after finalization | All mutations conditional on run status in the same atomic batch | finalized runs test, e2e ended page | — |
| Duplicate / replayed mutations | Idempotency keys, cart-hash freshness, DB unique constraints | duplicate submission (HTTP + browser) | — |
| XSS via evidence or world input | Hono `html` auto-escaping; `raw()` only for constants (enforced by `npm run lint`); strict CSP (`script-src 'self'`, no inline) | hostile evidence rendering | A future `raw()` misuse; lint rule + review |
| SQL injection | Parameterized statements only | SQL-looking input test | — |
| CSRF | SameSite=Lax cookies, Origin/Referer same-origin check, per-session CSRF token | cross-origin form tests | — |
| Login brute force / credential stuffing | Rate limits per IP; PBKDF2 (100k); uniform error | login enumeration test | PBKDF2 iterations below OWASP guidance (Workers cap) |
| API key theft | Keys hashed (SHA-256), shown once, revocable, scoped; per-key rate limit | revoked key, hashing tests | Keys in customer CI logs (customer responsibility) |
| Open redirect | Redirects only to fixed internal paths; no `next=` parameter | redirect test | — |
| SSRF | Server never fetches customer-supplied URLs (`npm run lint` forbids `fetch(` in src) | lint | — |
| Oversized payloads / resource exhaustion | Body limits (16 KB world, 64 KB control), event budgets, payload truncation, quotas, rate limits | payload, budget, quota tests | Volumetric DoS (platform-level protection only) |
| Accidental collection of real data | Synthetic profile only; non-matching values redacted, card/SSN-like discarded; simulated payment instruments only | redaction tests | Pattern-based redaction misses novel sensitive formats |
| Agent navigates to real external sites | Store links only to its own origin; adversarial fixtures link only to controlled destinations | answer-key/destinations review | The agent itself may browse anywhere; GoldenFinger is not a sandbox |
| Answer-key leakage to the agent | Hidden data never rendered; opaque fixture refs; public task excludes keys | determinism + security tests | Visual cues of fixtures are inherent (that is the test) |
| Log injection | No raw request data logged; errors logged by message only | — | — |
| Dependency vulnerabilities | Pinned versions, lockfile, minimal dependencies (3 runtime) | — | Run `npm audit` before release |
| Evaluation integrity under DB faults | All writes atomic; finalize takeover; no report on failure | recovery tests | — |

Out of scope for v1: hostile customers attacking the Cloudflare platform itself, insider threats, physical security.
