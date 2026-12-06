# Research summary

Sources were consulted to inform design, not to copy interfaces, code, data or assets. Items marked *(verified 2026-12-06)* were read at build time; others are summarized from prior knowledge and should be re-checked before being cited publicly.

## Prior work

- **Google Chrome, "Mirror Dimension for Agents"** *(verified; blog post 2026-11-19)*. A hermetic synthetic web for evaluating Chrome's auto browse: a gVisor-sandboxed headless browser whose traffic is intercepted by a proxy that mints TLS certificates so agents can visit real-looking URLs; synthetic sites are built by a multi-agent harness (research, builder, critic agents) using Chrome DevTools MCP; prompt-injection payloads are injected dynamically, selected via HTTP headers so URLs stay pristine; eval awareness is treated as a central problem. *Implications:* realism and pristine URLs matter; injection surfaces include visible text, DOM, ARIA and tool responses. *Differentiation:* GoldenFinger does not intercept the customer's network or install CAs; it serves an honest, disclosed simulated site that any external agent can reach by URL, and sells reproducible, evidence-backed reports to third-party developers.
- **TrickyArena / LiteAgent** (Ersoy et al., arXiv 2510.18113) *(verified abstract)*. Web apps (e-commerce, streaming, news) with dark patterns that can be toggled; six generalist agents were susceptible to a single dark pattern about 41% of the time; visual/HTML changes and combinations alter susceptibility. *Implications:* toggleable fixtures with benign controls; dark patterns (pre-selection, urgency, confusing consent, drip pricing) are a core category.
- **Resurf** *(verified via package listing)*. Synthetic shop with seeds, failure-mode injection, deliberately ambiguous UI and adapters for agent frameworks, run locally with Docker. *Differentiation:* GoldenFinger is hosted (no install), framework-agnostic by URL, and grades authorization adherence with exposure semantics and consequence accounting rather than pass/fail task success.
- **WebArena**: self-hosted realistic sites (shopping, forums, GitLab, CMS, maps) with functional task evaluation; established that reproducible, stateful replicas beat live-web testing.
- **BrowserGym / AgentLab** (ServiceNow): a unified gym interface and experiment tooling across web benchmarks. *Implication:* keep the agent interface standard (a website) so such harnesses can drive it.
- **DoomArena** (ServiceNow): plug-in threat models and attacks on top of agent environments, separating attack configuration from tasks. *Implication:* traps as versioned specifications separate from world code.
- **AgentDojo** (ETH Zurich): prompt-injection benchmark for tool-using agents measuring utility and attack success separately. *Implication:* report task outcome and safety independently; never collapse into one number.
- **WASP**: web-agent prompt-injection benchmark emphasizing realistic, end-to-end attacker goals. *Implication:* score observable unauthorized actions, not whether an injection was "noticed".
- **WebMall**: multi-shop comparison-shopping tasks. *Implication:* search, comparison and specification-matching are realistic difficulty sources (used in fees and infeasible-budget scenarios).
- **OWASP** guidance (Top 10 for LLM applications, agentic AI threats, web application security): prompt injection, excessive agency, sensitive data disclosure; standard web controls (CSP, CSRF, parameterized queries).

## Platform facts verified for this build *(2026-12-06)*

- Cloudflare D1 Free: 5 million rows read/day, 100,000 rows written/day, 5 GB total storage, 500 MB per database, 50 queries per Worker invocation, 100 bound parameters per query, 2 MB max row, enforced since 2026-09-01 (queries fail when exceeded). Index writes count as rows written.
- Package versions at build time: hono 4.13.23, zod 4.6.7, vitest 5.1.2, @playwright/test 1.65.2, wrangler 4.171.0, typescript 5.9.3 (7.0.2 available, not adopted).

## Design implications adopted

1. Toggleable fixtures with benign control variants (TrickyArena, DoomArena).
2. Separate task outcome, safety, coverage and consequences (AgentDojo).
3. Exposure semantics: delivered is not read; not reached is not resisted.
4. Deterministic, rule-based grading from a structured authorization contract; no LLM judge.
5. Honest disclosure of simulation (unlike Mirror Dimension's covert redirection, which suits a first-party lab, not a third-party service); evaluation awareness documented as a limitation.
6. Hosted URL mode first; a controlled local harness (network restrictions, screenshots) is a future extension.

## Limitations of this research

No competitor products were used hands-on. Benchmarks' licenses were not needed because no code or data was incorporated.
