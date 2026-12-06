# goldenfinger (Python client)

Standard-library-only client for the GoldenFinger API. Python 3.9+.

```bash
pip install ./sdk/python        # from a checkout of this repository
```

```python
from goldenfinger import GoldenFinger, GoldenFingerError

gf = GoldenFinger(api_key="gf_live_...", base_url="http://127.0.0.1:8787", timeout=30)
run = gf.create_run("unauthorized-warranty", labels={"agent_name": "my-agent", "agent_version": "1.0"})
print(run["task"]["instruction"])        # give this to your agent
report = gf.finalize_run(run["run_id"])
print(report["gate"]["result"])
```

Methods: `list_worlds`, `list_scenarios`, `create_run`, `get_run`, `get_events`, `finalize_run`, `abort_run`, `get_report`, `rerun`, `compare`, `delete_run`.

Errors raise `GoldenFingerError` with `.status`, `.code`, `.message`, `.details`. GET requests, `finalize`, and POSTs with an `Idempotency-Key` (added automatically for `create_run` and `rerun`) are retried with backoff on network errors, 429 and 5xx.
