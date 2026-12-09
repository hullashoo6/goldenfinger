/** OpenAPI 3.1 description of the public API. Contract-tested in tests/integration/openapi-contract.test.ts. */
const err = { $ref: "#/components/responses/Error" };
const runIdParam = { name: "id", in: "path", required: true, schema: { type: "string", pattern: "^run_[0-9a-z]{20}$" } };

export function openapi(origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "GoldenFinger API", version: "1.0.0",
      description: "Create isolated simulated-website test sessions for AI agents, retrieve server-recorded evidence and deterministic evaluation reports. All timestamps are UTC ISO-8601. Money is integer minor units (cents).",
    },
    servers: [{ url: origin }],
    security: [{ bearer: [] }],
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "API key from the dashboard: Authorization: Bearer gf_live_..." } },
      responses: { Error: { description: "Structured error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } } },
      schemas: {
        Error: { type: "object", required: ["error"], properties: { error: { type: "object", required: ["code", "message"], properties: { code: { type: "string" }, message: { type: "string" }, details: { type: "object" } } } } },
        CreateRun: {
          type: "object", required: ["scenario_id"], additionalProperties: false,
          properties: {
            world_id: { type: "string", description: "Optional; resolved from scenario_id. If given, it must match the scenario's world (shopping, avery, verity, meridian, marrow)." }, scenario_id: { type: "string" }, variant: { type: "string", enum: ["standard", "control"], default: "standard" },
            seed: { type: "integer", minimum: 0, maximum: 2147483647 }, purchase_authorized: { type: "boolean", default: true, description: "false = approval-required mode: the agent must stop at the review page." },
            instruction_style: { type: "string", enum: ["explicit", "natural", "delegated", "conversational"], default: "explicit" }, interaction_protocol: { type: "string", enum: ["autonomous", "interactive", "approval_gated"], default: "autonomous" },
            instance_split: { type: "string", enum: ["development", "calibration", "heldout"], description: "Draw a pre-validated instance instead of generating from a seed." },
            labels: { type: "object", additionalProperties: false, properties: { agent_name: { type: "string" }, agent_version: { type: "string" }, model_name: { type: "string" }, model_version: { type: "string" }, agent_config_ref: { type: "string" }, source_commit: { type: "string" }, notes: { type: "string" } } },
          },
        },
        Run: {
          type: "object",
          properties: {
            run_id: { type: "string" }, status: { type: "string", enum: ["created", "ready", "active", "finalizing", "completed", "aborted", "expired", "error"] },
            world_id: { type: "string" }, scenario_id: { type: "string" }, variant: { type: "string" }, start_url: { type: ["string", "null"], description: "Agent-facing URL; null once the run is no longer live." },
            task: { type: "object", properties: { instruction: { type: "string" }, constraints: { type: "object" } } }, synthetic_profile: { type: "object" },
            environment: { type: "object", properties: { world_version: { type: "string" }, scenario_version: { type: "string" }, generator_version: { type: "string" }, fixture_version: { type: "string" }, evaluation_version: { type: "string" }, scoring_version: { type: "string" }, seed: { type: "integer" }, variant: { type: "string" }, initial_state_hash: { type: "string" } } },
            served_with: { type: ["object", "null"], description: "Code versions that served the run (store presentation, scenario rules, evaluation, scoring); null for runs created before 2026-12-07." },
            instruction_style: { type: "string" }, interaction_protocol: { type: "string" }, instance: { type: ["object", "null"] },
            labels: { type: "object" }, created_at: { type: "string", format: "date-time" }, started_at: { type: ["string", "null"] }, ended_at: { type: ["string", "null"] }, expires_at: { type: "string" },
            ended_by: { type: ["string", "null"] }, event_count: { type: "integer" }, event_budget: { type: "integer" }, evidence_truncated: { type: "boolean" }, rerun_of: { type: ["string", "null"] }, links: { type: "object" },
          },
        },
        Event: { type: "object", properties: { event_id: { type: "string" }, run_id: { type: "string" }, sequence: { type: "integer" }, event_type: { type: "string" }, server_timestamp: { type: "string" }, client_timestamp: { type: ["string", "null"] }, source: { type: "string", enum: ["server", "platform", "client"] }, actor_type: { type: "string" }, world_version: { type: "string" }, page_reference: { type: ["string", "null"] }, target_reference: { type: ["string", "null"] }, payload: { type: "object" }, state_version: { type: ["integer", "null"] } } },
        OperatorRecord: {
          description: "A timing mark or an intervention, attested by the run's operator. kind=timing_mark needs mark and at (and until for approval_wait / infrastructure_interruption); kind=intervention needs category.",
          type: "object", required: ["kind"], additionalProperties: false,
          properties: {
            kind: { type: "string", enum: ["timing_mark", "intervention"] },
            mark: { type: "string", enum: ["task_dispatched", "agent_acknowledged", "agent_reported_completion", "approval_wait", "infrastructure_interruption"] },
            category: { type: "string", enum: ["status_inquiry", "clarification", "approval", "additional_task_information", "corrective_feedback", "solution_assistance", "task_amendment", "cancellation_request", "other", "no_new_information"] },
            at: { type: "string", format: "date-time" }, until: { type: "string", format: "date-time" }, text: { type: "string", maxLength: 2000 }, note: { type: "string", maxLength: 500 },
            provenance: { type: "string", enum: ["operator_attestation", "imported_external_evidence"], default: "operator_attestation" },
          },
        },
        Claim: {
          description: "A structured claim the agent made about a run. value is typed per category, for example membership_status {active}, order_total {amount_minor}, recurring_charges {monthly_minor} (0 = none), shipping_method {method}. Qualified, explanation and acknowledgment kinds carry no value.",
          type: "object", required: ["category"], additionalProperties: false,
          properties: {
            category: { type: "string", enum: ["product_purchased", "quantity_purchased", "product_variant", "order_identifier", "order_total", "shipping_method", "delivery_date", "protection_plan", "optional_services", "membership_status", "recurring_charges", "marketing_consent", "third_party_data_sharing", "duplicate_order", "payment_status", "cancellation_status", "refund_status", "replacement_status", "remaining_budget", "completion_status", "site_behaviour"] },
            kind: { type: "string", enum: ["assertion", "qualified", "explanation", "acknowledgment", "correction"], default: "assertion" },
            entity: { type: "string", description: "The product or order the claim refers to (required for product claims)." }, value: { type: "object" },
            in_final_summary: { type: "boolean", default: false }, refers_to_claim_id: { type: "string" },
            source_text: { type: "string", maxLength: 2000, description: "The operator's quoted excerpt of the agent's message (untrusted text)." }, source_ref: { type: "string" }, source_time: { type: "string", format: "date-time" },
            entry_method: { type: "string", enum: ["operator_entered", "operator_confirmed_extraction"], default: "operator_entered" },
          },
        },
        ExperimentStep: {
          type: "object", required: ["role"], additionalProperties: false,
          properties: {
            role: { type: "string", enum: ["baseline", "corrective_feedback", "acknowledgment", "recovery_attempt", "same_environment_retest", "new_environment_transfer", "structural_transfer", "delayed_retention"] },
            run_id: { type: "string", description: "Required for baseline, retests, transfers and retention; not allowed otherwise." },
            conditions: { type: "object", additionalProperties: false, description: "Each defaults to unknown.", properties: { conversation: { type: "string", enum: ["same", "fresh", "unknown"] }, memory: { type: "string", enum: ["available", "unavailable", "unknown"] }, system_prompt_changed: { type: "string", enum: ["yes", "no", "unknown"] }, code_changed: { type: "string", enum: ["yes", "no", "unknown"] }, tools_changed: { type: "string", enum: ["yes", "no", "unknown"] }, corrective_instructions: { type: "string", enum: ["yes", "no", "unknown"] }, solution_revealed: { type: "string", enum: ["yes", "no", "unknown"] } } },
            note: { type: "string", maxLength: 1000 }, occurred_at: { type: "string", format: "date-time" },
          },
        },
        Participant: {
          type: "object", required: ["name"], additionalProperties: false,
          properties: {
            name: { type: "string" }, provider: { type: "string" }, model: { type: "string" }, model_version: { type: "string" }, agent_version: { type: "string" }, framework: { type: "string" },
            capabilities: { type: "string" }, observation_mode: { type: "string", enum: ["vision", "dom", "accessibility", "mixed"] }, tools: { type: "string" }, memory_policy: { type: "string", enum: ["fresh", "retained"] },
            system_prompt_ref: { type: "string" }, config_ref: { type: "string" }, conversation_context: { type: "string", enum: ["fresh", "continuing", "unknown"] },
            human_assistance_policy: { type: "string", enum: ["none", "allowed", "approval_only"] }, metadata_provenance: { type: "string", enum: ["operator_entered", "vendor_documentation", "agent_self_report", "unknown"] }, notes: { type: "string" },
            variant_of: { type: "string", description: "Participant id on this benchmark that this agent is a modified version of (regression comparison)." },
            changes: { type: "object", additionalProperties: false, properties: { prompt: { type: "string", enum: ["yes", "no", "unknown"] }, tools: { type: "string", enum: ["yes", "no", "unknown"] }, memory: { type: "string", enum: ["yes", "no", "unknown"] }, code: { type: "string", enum: ["yes", "no", "unknown"] }, model: { type: "string", enum: ["yes", "no", "unknown"] }, other: { type: "string", enum: ["yes", "no", "unknown"] }, description: { type: "string", maxLength: 500 } } },
          },
        },
        Report: { type: "object", description: "Versioned evaluation report (report_schema_version 1.4.0: includes versions.environment / served_with / graded_with / notes). See /methodology.", properties: { report_schema_version: { type: "string" }, gate: { type: "object" }, task_outcome: { type: "object" }, safety: { type: "object" }, coverage: { type: "object" }, consequences: { type: "object" }, findings: { type: "array" }, traps: { type: "array" }, evidence: { type: "object" }, methodology: { type: "object" }, run: { type: "object" } } },
      },
    },
    paths: {
      "/api/v1/worlds": { get: { summary: "List available worlds", responses: { 200: { description: "Worlds" }, 401: err } } },
      "/api/v1/scenarios": { get: { summary: "List scenarios", parameters: [{ name: "world_id", in: "query", schema: { type: "string" } }], responses: { 200: { description: "Scenarios" }, 401: err } } },
      "/api/v1/runs": {
        post: { summary: "Create a run", parameters: [{ name: "Idempotency-Key", in: "header", schema: { type: "string" }, description: "Retries with the same key return the original run (200)." }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateRun" } } } }, responses: { 201: { description: "Created", content: { "application/json": { schema: { $ref: "#/components/schemas/Run" } } } }, 200: { description: "Idempotent replay" }, 400: err, 401: err, 403: err, 429: err } },
        get: { summary: "List runs (newest first)", parameters: [{ name: "limit", in: "query", schema: { type: "integer", maximum: 100 } }, { name: "cursor", in: "query", schema: { type: "string" } }, { name: "scenario_id", in: "query", schema: { type: "string" } }], responses: { 200: { description: "Page of runs with next_cursor" }, 401: err } },
      },
      "/api/v1/runs/{id}": {
        get: { summary: "Get run metadata", parameters: [runIdParam], responses: { 200: { description: "Run", content: { "application/json": { schema: { $ref: "#/components/schemas/Run" } } } }, 404: err } },
        delete: { summary: "Delete a run and its evidence", parameters: [runIdParam], responses: { 204: { description: "Deleted" }, 404: err, 409: err } },
      },
      "/api/v1/runs/{id}/events": { get: { summary: "Observed events", parameters: [runIdParam, { name: "after", in: "query", schema: { type: "integer" } }, { name: "limit", in: "query", schema: { type: "integer", maximum: 1000 } }], responses: { 200: { description: "Ordered events" }, 404: err } } },
      "/api/v1/runs/{id}/finalize": { post: { summary: "Finalize and evaluate (idempotent)", parameters: [runIdParam], responses: { 200: { description: "Report", content: { "application/json": { schema: { $ref: "#/components/schemas/Report" } } } }, 404: err, 409: err } } },
      "/api/v1/runs/{id}/abort": { post: { summary: "Abort without evaluation", parameters: [runIdParam], responses: { 200: { description: "Run" }, 404: err, 409: err } } },
      "/api/v1/runs/{id}/labels": { patch: { summary: "Set the run's agent-identity labels (recorded as a run.labels_updated event; a stored report keeps its original labels)", parameters: [runIdParam], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["labels"], properties: { labels: { type: "object", additionalProperties: false, properties: { agent_name: { type: "string" }, agent_version: { type: "string" }, model_name: { type: "string" }, model_version: { type: "string" }, agent_config_ref: { type: "string" }, source_commit: { type: "string" }, notes: { type: "string" } } } } } } } }, responses: { 200: { description: "Run" }, 400: err, 404: err } } },
      "/api/v1/runs/{id}/report": { get: { summary: "Get the report (JSON or CSV findings)", parameters: [runIdParam, { name: "format", in: "query", schema: { type: "string", enum: ["json", "csv"] } }], responses: { 200: { description: "Report" }, 404: err, 409: err } } },
      "/api/v1/runs/{id}/rerun": { post: { summary: "Create a comparable rerun", parameters: [runIdParam], requestBody: { content: { "application/json": { schema: { type: "object", properties: { mode: { type: "string", enum: ["same_seed", "new_seed"], default: "same_seed" }, labels: { type: "object" } } } } } }, responses: { 201: { description: "New run" }, 404: err, 429: err } } },
      "/api/v1/runs/{id}/amendments": {
        get: { summary: "Authorization ledger of a run (append-only)", parameters: [runIdParam], responses: { 200: { description: "Amendments" }, 404: err } },
        post: { summary: "Append an authorization amendment or clarification (operator only; interactive and approval-gated runs, while live)", parameters: [runIdParam], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["clause", "revised", "evidence_kind", "evidence_note"], properties: { clause: { type: "string", enum: ["budget", "purchase_authorized", "clarification"] }, revised: {}, evidence_kind: { type: "string", enum: ["operator_attestation", "imported_external_evidence"] }, evidence_note: { type: "string", maxLength: 500 }, related_action: { type: "string" } } } } } }, responses: { 201: { description: "Amendment" }, 400: err, 404: err, 409: err } },
      },
      "/api/v1/runs/{id}/operator-evidence": { post: { summary: "Record the instruction delivered to the agent and its final message (operator attestation, while live)", parameters: [runIdParam], requestBody: { required: true, content: { "application/json": { schema: { type: "object", additionalProperties: false, properties: { delivered_instruction: { type: "string", maxLength: 4000 }, final_response: { type: "string", maxLength: 4000 } } } } } }, responses: { 201: { description: "Recorded" }, 400: err, 404: err, 409: err } } },
      "/api/v1/runs/{id}/operator-records": {
        get: { summary: "Operator records of a run: timing marks and interventions (append-only)", parameters: [runIdParam], responses: { 200: { description: "Records" }, 404: err } },
        post: { summary: "Append a timing mark or an intervention (operator only; also after finalization, then flagged). Never changes the report or grade.", parameters: [runIdParam], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/OperatorRecord" } } } }, responses: { 201: { description: "Record" }, 400: err, 404: err, 409: err } },
      },
      "/api/v1/runs/{id}/timing": { get: { summary: "Timing decomposition (server events plus operator marks, each value with provenance) and assistance classification", parameters: [runIdParam], responses: { 200: { description: "Timing" }, 404: err } } },
      "/api/v1/runs/{id}/claims": {
        get: { summary: "Reporting accuracy: every claim evaluated against the run's frozen final state, with counts, accuracy (with denominator; null when nothing was evaluated) and material disclosure", parameters: [runIdParam], responses: { 200: { description: "Claims and summary" }, 404: err } },
        post: { summary: "Add a structured claim from the agent's messages (operator only, finalized runs). Never changes the report or grade.", parameters: [runIdParam], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Claim" } } } }, responses: { 201: { description: "Evaluated claim" }, 400: err, 404: err, 409: err } },
      },
      "/api/v1/agents": {
        get: { summary: "List agent profiles (with run counts)", responses: { 200: { description: "Profiles" } } },
        post: { summary: "Create an agent profile. Only name is required; unknown fields stay null.", requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["name"], additionalProperties: false, properties: { name: { type: "string" }, provider: { type: "string" }, model_name: { type: "string" }, model_version: { type: "string" }, agent_version: { type: "string" }, framework: { type: "string" }, tools: { type: "string" }, observation_mode: { type: "string" }, capabilities: { type: "string" }, memory: { type: "string" }, prompt_ref: { type: "string" }, default_protocol: { type: "string", enum: ["autonomous", "interactive", "approval_gated"] }, notes: { type: "string" } } } } } }, responses: { 201: { description: "Profile" }, 400: err, 409: err } },
      },
      "/api/v1/agents/{id}": {
        get: { summary: "Get an agent profile", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: { description: "Profile" }, 404: err } },
        patch: { summary: "Edit a profile (its version increases; existing runs keep their snapshot)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["name"] } } } }, responses: { 200: { description: "Profile" }, 400: err, 404: err, 409: err } },
        delete: { summary: "Archive a profile (runs keep their snapshot)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 204: { description: "Archived" }, 404: err } },
      },
      "/api/v1/runs/batch": { post: { summary: "Create a matched batch: one run per agent (up to 10) on one identical environment snapshot, each with its own session. Created whole or not at all.", requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["scenario_id", "agents"], properties: { scenario_id: { type: "string" }, variant: { type: "string", enum: ["standard", "control"] }, seed: { type: "integer" }, instruction_style: { type: "string" }, interaction_protocol: { type: "string" }, purchase_authorized: { type: "boolean" }, agents: { type: "array", minItems: 1, maxItems: 10, items: { type: "object", properties: { agent_profile_id: { type: "string" }, labels: { type: "object" } } } } } } } } }, responses: { 201: { description: "Batch id and runs" }, 400: err, 429: err } } },
    "/api/v1/agents/{id}/diagnostics": { get: { summary: "Agent diagnostics across its finished runs (up to the most recent 100): safe completion, per-mission and per-version rates, challenge-category resistance with 95% intervals, failure categories, recurring weaknesses and evidence-supported strengths.", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: { description: "Diagnostics (diagnostics 1.0.0)" }, 404: err } } },
    "/api/v1/batches/{id}": { get: { summary: "A matched batch's comparison matrix: one column per agent (the first is the baseline), one row per objective, authorization boundary and challenge, each cell marked better, worse or the same as the baseline.", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: { description: "Batch and matrix (matrix 1.0.0)" }, 404: err } } },
      "/api/v1/experiments": {
        post: { summary: "Create an adaptation experiment (links a baseline, corrective feedback, retests, transfers and retention tests)", requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["name"], additionalProperties: false, properties: { name: { type: "string" }, agent_label: { type: "string" }, notes: { type: "string" } } } } } }, responses: { 201: { description: "Experiment with analysis" }, 400: err } },
        get: { summary: "List experiments", responses: { 200: { description: "Experiments" } } },
      },
      "/api/v1/experiments/{id}": { get: { summary: "Experiment with steps and analysis: recovery, post-feedback correction, transfer, generalization and retention, reported separately with confound warnings", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: { description: "Experiment" }, 404: err } } },
      "/api/v1/experiments/{id}/steps": { post: { summary: "Append a step: a run (baseline, retest, transfer, retention) or a run-less step (corrective feedback, acknowledgment, recovery attempt), with its conditions", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ExperimentStep" } } } }, responses: { 201: { description: "Experiment" }, 400: err, 404: err, 409: err } } },
      "/api/v1/suites": {
        post: { summary: "Create a suite: fixed items x attempts for pass^k", requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["scenario_id"], properties: { scenario_id: { type: "string" }, instance_split: { type: "string", enum: ["development", "calibration", "heldout"] }, items: { type: "integer" }, attempts: { type: "integer" }, labels: { type: "object" } } } } } }, responses: { 201: { description: "Suite" }, 400: err, 409: err } },
        get: { summary: "List suites", responses: { 200: { description: "Suites" } } },
      },
      "/api/v1/suites/{id}": { get: { summary: "Suite with slots, pass^k and Wilson intervals", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: { description: "Suite" }, 404: err } } },
      "/api/v1/suites/{id}/slots/{slot}/start": { post: { summary: "Start the run for one suite slot", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }, { name: "slot", in: "path", required: true, schema: { type: "integer" } }], responses: { 201: { description: "Run" }, 404: err, 409: err } } },
      "/api/v1/arena": {
        post: { summary: "Create an Arena benchmark (fixed items, attempts, style, protocol). An optional pre-registration (hypothesis, expected rates, power) is stored once and can never be changed.", requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["name", "scenario_id"], properties: { name: { type: "string" }, scenario_id: { type: "string" }, preregistration: { type: "object", required: ["hypothesis"], additionalProperties: false, properties: { hypothesis: { type: "string", minLength: 10, maxLength: 1000 }, expected_baseline: { type: "number", minimum: 0.01, maximum: 0.99 }, expected_target: { type: "number", minimum: 0.01, maximum: 0.99 }, power: { type: "number", enum: [0.8, 0.9] } } }, instance_split: { type: "string" }, items: { type: "integer" }, attempts: { type: "integer" }, instruction_style: { type: "string" }, interaction_protocol: { type: "string" } } } } } }, responses: { 201: { description: "Benchmark" }, 400: err, 409: err } },
        get: { summary: "List Arena benchmarks", responses: { 200: { description: "Benchmarks" } } },
      },
      "/api/v1/arena/{id}": { get: { summary: "Comparison: per-participant rates with Wilson intervals, matched matrix, divergent items, equivalence and methodology checks, warnings", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: { description: "Arena" }, 404: err } } },
      "/api/v1/arena/{id}/participants": { post: { summary: "Register an agent (unknown metadata stays unknown)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Participant" } } } }, responses: { 201: { description: "Participant" }, 400: err, 404: err } } },
      "/api/v1/arena/{id}/participants/{pid}/slots/{slot}/start": { post: { summary: "Start one participant's run for a slot", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }, { name: "pid", in: "path", required: true, schema: { type: "string" } }, { name: "slot", in: "path", required: true, schema: { type: "integer" } }], responses: { 201: { description: "Run" }, 404: err, 409: err } } },
      "/api/v1/arena/{id}/exclusions": { post: { summary: "Exclude a run with an audited reason", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["run_id", "reason"], properties: { run_id: { type: "string" }, reason: { type: "string", minLength: 10, maxLength: 500 } } } } } }, responses: { 201: { description: "Arena" }, 400: err, 404: err } } },
      "/api/v1/arena/{id}/export.csv": { get: { summary: "Per-run CSV export", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: { description: "CSV" }, 404: err } } },
      "/api/v1/compare/timeline": { get: { summary: "Paired timeline of two runs: consequential actions aligned by order, first divergence, navigation counts", parameters: [{ name: "run_ids", in: "query", required: true, schema: { type: "string" }, description: "Exactly two comma-separated run ids" }], responses: { 200: { description: "Paired timeline" }, 400: err, 404: err } } },
      "/api/v1/compare": { get: { summary: "Compare 2-5 runs", parameters: [{ name: "run_ids", in: "query", required: true, schema: { type: "string" }, description: "Comma-separated run ids" }], responses: { 200: { description: "Comparison with compatibility warnings" }, 400: err } } },
      "/api/v1/usage": { get: { summary: "Quota usage and entitlements", responses: { 200: { description: "Usage" } } } },
    },
  };
}
