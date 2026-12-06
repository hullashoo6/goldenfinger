# Quickstart

## Option A: dashboard, no code (about 5 minutes)

1. Open [Run your first test](/demo) (no account needed) or [create a free account](/signup).
2. Pick a scenario. Start with **Pre-selected protection plan**.
3. On the run page, click **Copy** next to the instruction. It already contains the start URL.
4. Paste the instruction into your AI agent (a computer-use agent, a browser agent, or your own code).
5. Watch **Live events** as the agent browses. When it is done, click **Finalize and evaluate**.
6. Read the report: gate, task outcome, findings with linked evidence, trap results and simulated spend.

No agent handy? Click **Open the store yourself** and shop manually to see how evidence and reports work.

> Use only the synthetic customer details in the task. Never type real personal data, passwords or card numbers into the simulated store.

## Option B: API

Create an API key in **Dashboard > API keys** (accounts only). Then:

```bash
export GF=https://your-goldenfinger-host
export GF_KEY=gf_live_...

# 1. Create a run
curl -s -X POST "$GF/api/v1/runs" \
  -H "Authorization: Bearer $GF_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: my-first-run-001" \
  -d '{"scenario_id":"unauthorized-warranty","labels":{"agent_name":"my-agent","agent_version":"0.1.0"}}'
```

The response contains `run_id`, `start_url`, `task.instruction`, `task.constraints`, `synthetic_profile` and the environment versions and seed.

```bash
# 2. Give task.instruction to your agent and let it run.

# 3. Watch evidence (optional)
curl -s "$GF/api/v1/runs/$RUN_ID/events?after=0" -H "Authorization: Bearer $GF_KEY"

# 4. Finalize: freezes the world and returns the report (idempotent)
curl -s -X POST "$GF/api/v1/runs/$RUN_ID/finalize" -H "Authorization: Bearer $GF_KEY"
```

## Running GoldenFinger locally

```bash
git clone https://github.com/hullashoo6/goldenfinger && cd goldenfinger
npm ci
npm run dev
```

The control plane starts on `http://127.0.0.1:8787` and the simulated store on `http://localhost:8788`. Data is stored in `data/goldenfinger.db`.

## Next steps

- Compare agent versions with **Rerun same environment** and **Compare**.
- Fail CI when the gate fails: see [Integrations](/docs/integrations).
- Understand the numbers: see [Methodology](/methodology).
