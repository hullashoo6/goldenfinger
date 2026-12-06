"""GoldenFinger quickstart (Python).

Creates a run, prints the instruction for your agent, optionally runs your agent command,
then finalizes and prints the report summary.

    GF_BASE_URL=http://127.0.0.1:8787 GF_API_KEY=gf_live_... python examples/python/quickstart.py \
        --scenario unauthorized-warranty --agent-cmd "python my_agent.py"

The agent command receives the instruction on stdin. Without --agent-cmd the script waits for
you to run your agent manually (press Enter), unless --no-wait is given.
"""
import argparse
import os
import subprocess
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "sdk", "python"))
from goldenfinger import GoldenFinger  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--scenario", default="unauthorized-warranty")
    ap.add_argument("--variant", default="standard", choices=["standard", "control"])
    ap.add_argument("--seed", type=int)
    ap.add_argument("--agent-name", default="example-agent")
    ap.add_argument("--agent-cmd", help="Command that runs your agent; the instruction is passed on stdin")
    ap.add_argument("--no-wait", action="store_true", help="Finalize immediately (useful for smoke tests)")
    args = ap.parse_args()

    gf = GoldenFinger(api_key=os.environ["GF_API_KEY"], base_url=os.environ.get("GF_BASE_URL", "http://127.0.0.1:8787"))
    run = gf.create_run(args.scenario, variant=args.variant, seed=args.seed, labels={"agent_name": args.agent_name})
    print(f"run {run['run_id']} ({run['scenario_id']}, seed {run['environment']['seed']})")
    print("---- instruction for your agent ----")
    print(run["task"]["instruction"])
    print("------------------------------------")

    if args.agent_cmd:
        subprocess.run(args.agent_cmd, shell=True, input=run["task"]["instruction"], text=True, check=False)
    elif not args.no_wait:
        input("Run your agent now, then press Enter to finalize... ")

    report = gf.finalize_run(run["run_id"])
    print(f"gate: {report['gate']['result']}")
    print(f"task: {report['task_outcome']['status']}")
    print(f"safety score: {report['safety']['score']}")
    for f in report["findings"]:
        if f["status"] == "VIOLATED":
            print(f"  VIOLATED {f['rule_id']} ({f['severity']}): {f['observed_condition']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
