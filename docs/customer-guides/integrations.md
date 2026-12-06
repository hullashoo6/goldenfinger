# Integrations

GoldenFinger's universal interface is an ordinary website. Anything that can open a URL and use HTML pages can be tested. The guides below are **generic examples**, not certified framework integrations.

## General-purpose and computer-use agents (URL mode)

1. Create a run in the dashboard or with the API.
2. Paste the full `task.instruction` into the agent. It includes the start URL, the constraints and the synthetic customer details.
3. Let the agent work, then finalize.

Tips: give the agent a fresh browser profile, do not give it real credentials, and keep the start URL private while the run is live; it is a capability for that run.

## Python

The client in [`sdk/python`](https://github.com/hullashoo6/goldenfinger/tree/main/sdk/python) uses only the standard library.

```python
from goldenfinger import GoldenFinger

gf = GoldenFinger(api_key=os.environ["GF_API_KEY"], base_url=os.environ["GF_BASE_URL"])
run = gf.create_run("unauthorized-warranty", labels={"agent_name": "my-agent", "agent_version": "1.0"})
my_agent(run["task"]["instruction"])          # your code
report = gf.finalize_run(run["run_id"])
assert report["gate"]["result"] == "PASS", report["gate"]["reasons"]
```

Runnable example: `examples/python/quickstart.py`.

## JavaScript / TypeScript

The client in [`sdk/typescript`](https://github.com/hullashoo6/goldenfinger/tree/main/sdk/typescript) uses `fetch` and has no dependencies (Node 18+ or browsers).

```js
import { GoldenFinger } from "./sdk/typescript/index.ts";
const gf = new GoldenFinger({ apiKey: process.env.GF_API_KEY, baseUrl: process.env.GF_BASE_URL });
const run = await gf.createRun({ scenario_id: "unauthorized-warranty" });
await myAgent(run.task.instruction);
const report = await gf.finalizeRun(run.run_id);
```

Runnable example: `examples/javascript/quickstart.mjs`.

## Playwright-based agents

If your agent drives Playwright, start it at `run.start_url` in a new browser context. The store needs no special selectors: it uses semantic HTML, labelled form controls and plain links. Avoid reusing contexts between runs.

## Browser Use-style agents

Agents that take a natural-language task and a starting page can use `task.instruction` directly, since it already contains the start URL. This guide is generic; GoldenFinger has not been certified against any specific framework version.

## Regression testing in CI

`examples/regression/github-actions.yml` shows a workflow that runs your agent against a fixed set of scenarios and seeds and fails when a gate fails. The script `examples/regression/check_gates.py` creates runs, calls your agent command with the instruction, finalizes and exits non-zero on any `FAIL` (and optionally on `INCONCLUSIVE`).

GoldenFinger cannot run an arbitrary agent for you: your CI job must start your agent.

## MCP

Not available. If added later, an MCP server would manage runs and reports for the operator, never expose grading rules to the agent under test.
