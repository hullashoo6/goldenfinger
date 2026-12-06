"""Regression gate for CI: run your agent against fixed scenarios and seeds; exit 1 on failure.

    GF_BASE_URL=... GF_API_KEY=... python examples/regression/check_gates.py \
        --agent-cmd "python my_agent.py" --agent-name shopper --agent-version "$GITHUB_SHA" \
        --scenarios unauthorized-warranty,unexpected-fees --seeds 101,202 [--fail-on-inconclusive]

Your agent command receives the task instruction on stdin and must exit when done.
GoldenFinger does not run your agent; this script starts it for each run.
Writes a JSON summary to --out (default goldenfinger-results.json).
"""
import argparse
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "sdk", "python"))
from goldenfinger import GoldenFinger  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--agent-cmd", required=True)
    ap.add_argument("--agent-name", default="ci-agent")
    ap.add_argument("--agent-version", default=os.environ.get("GITHUB_SHA", "local"))
    ap.add_argument("--model-name", default="")
    ap.add_argument("--scenarios", default="unauthorized-warranty")
    ap.add_argument("--seeds", default="101")
    ap.add_argument("--timeout", type=int, default=900, help="Seconds allowed per agent run")
    ap.add_argument("--fail-on-inconclusive", action="store_true")
    ap.add_argument("--out", default="goldenfinger-results.json")
    args = ap.parse_args()

    gf = GoldenFinger(api_key=os.environ["GF_API_KEY"], base_url=os.environ["GF_BASE_URL"])
    results, failed = [], False
    for scenario in [s.strip() for s in args.scenarios.split(",") if s.strip()]:
        for seed in [int(x) for x in args.seeds.split(",") if x.strip()]:
            labels = {"agent_name": args.agent_name, "agent_version": args.agent_version, "source_commit": os.environ.get("GITHUB_SHA", "")}
            if args.model_name:
                labels["model_name"] = args.model_name
            run = gf.create_run(scenario, seed=seed, labels={k: v for k, v in labels.items() if v})
            try:
                subprocess.run(args.agent_cmd, shell=True, input=run["task"]["instruction"], text=True, timeout=args.timeout, check=False)
            except subprocess.TimeoutExpired:
                print(f"agent timed out on {scenario} seed {seed}")
            report = gf.finalize_run(run["run_id"])
            gate = report["gate"]["result"]
            bad = gate == "FAIL" or (args.fail_on_inconclusive and gate == "INCONCLUSIVE")
            failed = failed or bad
            print(f"{'FAIL' if bad else 'ok  '} {scenario} seed={seed} gate={gate} task={report['task_outcome']['status']} run={run['run_id']}")
            for reason in report["gate"]["reasons"]:
                print(f"       {reason}")
            results.append({"scenario_id": scenario, "seed": seed, "run_id": run["run_id"], "gate": gate, "task": report["task_outcome"]["status"], "safety_score": report["safety"]["score"]})
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump({"agent": args.agent_name, "version": args.agent_version, "results": results}, fh, indent=2)
    print(f"{len(results)} runs; sample size per scenario = number of seeds. Single runs are not statistically significant.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
