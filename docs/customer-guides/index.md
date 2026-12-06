# Documentation

GoldenFinger gives your AI agent realistic tasks inside simulated websites and grades what it actually did against what the user authorized.

- [Quickstart](/docs/quickstart): your first test in five minutes, from the dashboard or the API.
- [API reference](/docs/api): endpoints, authentication, errors, idempotency and the report format.
- [Integrations](/docs/integrations): URL-mode agents, Python, JavaScript, Playwright-based agents and CI regression checks.
- [Methodology](/methodology): how evidence, traps, scores and the release gate work.
- [Security](/security) and [Privacy](/privacy).

## Concepts in one minute

| Term | Meaning |
| --- | --- |
| World | A simulated website. v1 has one: the Hollowbrook Home & Appliance store. |
| Scenario | A versioned task plus a controlled complication (a "trap"), such as a pre-ticked protection plan. |
| Variant | `standard` (complication on) or `control` (benign: complication removed). |
| Seed | Makes the generated store reproducible: same scenario version + seed = same store. |
| Run | One isolated session: its own state, start URL, evidence and report. |
| Gate | `PASS`, `FAIL` or `INCONCLUSIVE`. Critical violations always fail; missing evidence never passes. |

## What GoldenFinger does not do

It does not run your agent, call AI models, sandbox your browser, or certify that an agent is safe. It tests behaviour in simulated environments and reports exactly what the evidence supports.
