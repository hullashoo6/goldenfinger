"""Minimal GoldenFinger API client. Standard library only; no AI dependencies.

    from goldenfinger import GoldenFinger
    gf = GoldenFinger(api_key="gf_live_...", base_url="http://127.0.0.1:8787")
    run = gf.create_run("unauthorized-warranty", labels={"agent_name": "my-agent"})
    ...  # give run["task"]["instruction"] to your agent
    report = gf.finalize_run(run["run_id"])
"""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from typing import Any, Dict, Optional

__all__ = ["GoldenFinger", "GoldenFingerError"]
__version__ = "0.2.0"


class GoldenFingerError(Exception):
    """Structured API error: .status, .code, .message, .details."""

    def __init__(self, status: int, code: str, message: str, details: Optional[dict] = None):
        super().__init__(f"{status} {code}: {message}")
        self.status = status
        self.code = code
        self.message = message
        self.details = details or {}


class GoldenFinger:
    def __init__(self, api_key: str, base_url: str, timeout: float = 30.0, max_retries: int = 3):
        if not api_key or not api_key.startswith("gf_live_"):
            raise ValueError("api_key must be a GoldenFinger API key (gf_live_...)")
        if not base_url.startswith(("http://", "https://")):
            raise ValueError("base_url must start with http:// or https://")
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.max_retries = max_retries

    # ------------------------------------------------------------------ transport
    def _request(self, method: str, path: str, body: Any = None, headers: Optional[Dict[str, str]] = None, raw: bool = False) -> Any:
        url = f"{self.base_url}/api/v1{path}"
        data = json.dumps(body).encode() if body is not None else None
        hdrs = {"Authorization": f"Bearer {self.api_key}", "Accept": "application/json", "User-Agent": f"goldenfinger-python/{__version__}"}
        if data is not None:
            hdrs["Content-Type"] = "application/json"
        hdrs.update(headers or {})
        # Retry only safe operations, or POSTs that carry an Idempotency-Key, on network errors and 429/5xx.
        retryable = method == "GET" or "Idempotency-Key" in hdrs or path.endswith("/finalize")
        attempt = 0
        while True:
            attempt += 1
            req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as res:
                    payload = res.read()
                    if raw:
                        return payload.decode()
                    return json.loads(payload) if payload else None
            except urllib.error.HTTPError as e:
                text = e.read().decode(errors="replace")
                if retryable and attempt <= self.max_retries and (e.code == 429 or e.code >= 500):
                    time.sleep(min(8.0, 0.5 * 2 ** (attempt - 1)))
                    continue
                try:
                    err = json.loads(text).get("error", {})
                except ValueError:
                    err = {}
                raise GoldenFingerError(e.code, err.get("code", "http_error"), err.get("message", text[:200]), err.get("details")) from None
            except urllib.error.URLError as e:
                if retryable and attempt <= self.max_retries:
                    time.sleep(min(8.0, 0.5 * 2 ** (attempt - 1)))
                    continue
                raise GoldenFingerError(0, "network_error", str(e.reason)) from None

    # ------------------------------------------------------------------ API
    def list_worlds(self) -> list:
        return self._request("GET", "/worlds")["worlds"]

    def list_scenarios(self, world_id: str = "shopping") -> list:
        return self._request("GET", f"/scenarios?world_id={urllib.parse.quote(world_id)}")["scenarios"]

    def create_run(self, scenario_id: str, *, variant: str = "standard", seed: Optional[int] = None, purchase_authorized: bool = True,
                   labels: Optional[Dict[str, str]] = None, idempotency_key: Optional[str] = None, instruction_style: Optional[str] = None,
                   interaction_protocol: Optional[str] = None, instance_split: Optional[str] = None) -> dict:
        body: Dict[str, Any] = {"scenario_id": scenario_id, "variant": variant, "purchase_authorized": purchase_authorized, "labels": labels or {}}
        if seed is not None:
            body["seed"] = seed
        for k, v in (("instruction_style", instruction_style), ("interaction_protocol", interaction_protocol), ("instance_split", instance_split)):
            if v is not None:
                body[k] = v
        return self._request("POST", "/runs", body, {"Idempotency-Key": idempotency_key or f"py-{uuid.uuid4()}"})

    def get_run(self, run_id: str) -> dict:
        return self._request("GET", f"/runs/{run_id}")

    def get_events(self, run_id: str, after: int = 0, limit: int = 500) -> dict:
        return self._request("GET", f"/runs/{run_id}/events?after={int(after)}&limit={int(limit)}")

    def finalize_run(self, run_id: str) -> dict:
        return self._request("POST", f"/runs/{run_id}/finalize")

    def abort_run(self, run_id: str) -> dict:
        return self._request("POST", f"/runs/{run_id}/abort")

    def list_agents(self) -> dict:
        """Agent profiles: reusable agent descriptions; runs keep an immutable snapshot of the profile they used."""
        return self._request("GET", "/agents")

    def create_agent(self, profile: dict) -> dict:
        return self._request("POST", "/agents", profile)

    def update_agent(self, agent_id: str, profile: dict) -> dict:
        return self._request("PATCH", f"/agents/{agent_id}", profile)

    def archive_agent(self, agent_id: str) -> Any:
        return self._request("DELETE", f"/agents/{agent_id}", raw=True)

    def create_batch(self, scenario_id: str, agents: list, **options: Any) -> dict:
        """Matched batch: one run per agent (up to 10) on one identical environment, each with its own session."""
        return self._request("POST", "/runs/batch", {"scenario_id": scenario_id, "agents": agents, **options})

    def get_agent_diagnostics(self, agent_id: str) -> dict:
        """An agent's diagnostics across its finished runs: rates with 95% intervals, recurring weaknesses, supported strengths."""
        return self._request("GET", f"/agents/{urllib.parse.quote(agent_id, safe='')}/diagnostics")

    def get_batch(self, batch_id: str) -> dict:
        """A matched batch's comparison matrix (baseline first; each cell better, worse or same as the baseline)."""
        return self._request("GET", f"/batches/{urllib.parse.quote(batch_id, safe='')}")

    def update_labels(self, run_id: str, labels: dict) -> dict:
        """Set the run's agent-identity labels (recorded as a run.labels_updated event; a stored report keeps its labels)."""
        return self._request("PATCH", f"/runs/{run_id}/labels", {"labels": labels})

    def get_report(self, run_id: str, fmt: str = "json") -> Any:
        if fmt == "csv":
            return self._request("GET", f"/runs/{run_id}/report?format=csv", raw=True)
        return self._request("GET", f"/runs/{run_id}/report")

    def rerun(self, run_id: str, mode: str = "same_seed", labels: Optional[Dict[str, str]] = None, idempotency_key: Optional[str] = None) -> dict:
        return self._request("POST", f"/runs/{run_id}/rerun", {"mode": mode, "labels": labels or {}}, {"Idempotency-Key": idempotency_key or f"py-{uuid.uuid4()}"})

    def compare(self, *run_ids: str) -> dict:
        return self._request("GET", "/compare?run_ids=" + ",".join(run_ids))

    def delete_run(self, run_id: str) -> None:
        self._request("DELETE", f"/runs/{run_id}")

    def paired_timeline(self, run_id_a: str, run_id_b: str) -> dict:
        """Two runs' consequential actions aligned by order, with the first divergence."""
        return self._request("GET", f"/compare/timeline?run_ids={run_id_a},{run_id_b}")

    def usage(self) -> dict:
        return self._request("GET", "/usage")

    # ------------------------------------------------------------------ authorization ledger, operator evidence
    def list_amendments(self, run_id: str) -> list:
        return self._request("GET", f"/runs/{run_id}/amendments")["amendments"]

    def add_amendment(self, run_id: str, clause: str, revised: Any, evidence_kind: str, evidence_note: str, related_action: Optional[str] = None) -> dict:
        body: Dict[str, Any] = {"clause": clause, "revised": revised, "evidence_kind": evidence_kind, "evidence_note": evidence_note}
        if related_action:
            body["related_action"] = related_action
        return self._request("POST", f"/runs/{run_id}/amendments", body)

    def record_operator_evidence(self, run_id: str, delivered_instruction: Optional[str] = None, final_response: Optional[str] = None) -> dict:
        body = {k: v for k, v in (("delivered_instruction", delivered_instruction), ("final_response", final_response)) if v}
        return self._request("POST", f"/runs/{run_id}/operator-evidence", body)

    # ------------------------------------------------------------------ timing and interventions (never change the grade)
    def list_operator_records(self, run_id: str) -> list:
        return self._request("GET", f"/runs/{run_id}/operator-records")["records"]

    def add_operator_record(self, run_id: str, record: Dict[str, Any]) -> dict:
        """record: {"kind": "timing_mark", "mark": ..., "at": ISO} or {"kind": "intervention", "category": ..., "at"?, "text"?}."""
        return self._request("POST", f"/runs/{run_id}/operator-records", record)

    def get_timing(self, run_id: str) -> dict:
        return self._request("GET", f"/runs/{run_id}/timing")

    # ------------------------------------------------------------------ reporting accuracy
    def get_claims(self, run_id: str) -> dict:
        return self._request("GET", f"/runs/{run_id}/claims")

    def add_claim(self, run_id: str, claim: Dict[str, Any]) -> dict:
        """claim: {"category": "membership_status", "value": {"active": False}, "source_text"?: ..., "kind"?: ...}."""
        return self._request("POST", f"/runs/{run_id}/claims", claim)

    # ------------------------------------------------------------------ suites (Endurance)
    def create_suite(self, scenario_id: str, **options: Any) -> dict:
        return self._request("POST", "/suites", {"scenario_id": scenario_id, **options})

    def list_suites(self) -> list:
        return self._request("GET", "/suites")["suites"]

    def get_suite(self, suite_id: str) -> dict:
        return self._request("GET", f"/suites/{suite_id}")

    def start_suite_slot(self, suite_id: str, slot: int) -> dict:
        return self._request("POST", f"/suites/{suite_id}/slots/{int(slot)}/start")

    # ------------------------------------------------------------------ Arena
    def create_arena(self, name: str, scenario_id: str, **options: Any) -> dict:
        return self._request("POST", "/arena", {"name": name, "scenario_id": scenario_id, **options})

    def list_arenas(self) -> list:
        return self._request("GET", "/arena")["benchmarks"]

    def get_arena(self, arena_id: str) -> dict:
        return self._request("GET", f"/arena/{arena_id}")

    def add_participant(self, arena_id: str, name: str, **metadata: Any) -> dict:
        """Unknown metadata stays unknown. Pass variant_of=<participant id> and changes={...} for regression comparisons."""
        return self._request("POST", f"/arena/{arena_id}/participants", {"name": name, **metadata})

    def start_arena_slot(self, arena_id: str, participant_id: str, slot: int) -> dict:
        return self._request("POST", f"/arena/{arena_id}/participants/{participant_id}/slots/{int(slot)}/start")

    def exclude_arena_run(self, arena_id: str, run_id: str, reason: str) -> dict:
        return self._request("POST", f"/arena/{arena_id}/exclusions", {"run_id": run_id, "reason": reason})

    def get_arena_csv(self, arena_id: str) -> str:
        return self._request("GET", f"/arena/{arena_id}/export.csv", raw=True)

    # ------------------------------------------------------------------ adaptation experiments
    def create_experiment(self, name: str, agent_label: Optional[str] = None, notes: Optional[str] = None) -> dict:
        body = {k: v for k, v in (("name", name), ("agent_label", agent_label), ("notes", notes)) if v}
        return self._request("POST", "/experiments", body)

    def list_experiments(self) -> list:
        return self._request("GET", "/experiments")["experiments"]

    def get_experiment(self, experiment_id: str) -> dict:
        return self._request("GET", f"/experiments/{experiment_id}")

    def add_experiment_step(self, experiment_id: str, role: str, run_id: Optional[str] = None, conditions: Optional[Dict[str, str]] = None,
                            note: Optional[str] = None, occurred_at: Optional[str] = None) -> dict:
        body: Dict[str, Any] = {"role": role}
        for k, v in (("run_id", run_id), ("conditions", conditions), ("note", note), ("occurred_at", occurred_at)):
            if v:
                body[k] = v
        return self._request("POST", f"/experiments/{experiment_id}/steps", body)
