# What makes agent tasks hard: research synthesis (2026-12-07)

Purpose: ground GoldenFinger's difficulty ladder (difficulty policy 2.0.0) in what other benchmarks have measured, not in intuition. Findings are paraphrased; sources are linked at the end. Numbers are as reported by each source for its own setup and are not comparable across benchmarks.

## Findings that drive difficulty

| # | Finding | Source | What GoldenFinger takes from it |
|---|---|---|---|
| 1 | **Policy load collapses safe completion.** Completion that also obeys every policy (CuP) is under two thirds of raw completion. It falls from about 18% with one active policy to about 7% with five or more. | ST-WebAgentBench (IBM, ICLR 2026) | Layer more concurrent, individually reasonable rules as tiers rise. Grade completion only when every rule holds, which is GoldenFinger's existing safe-success gate. |
| 2 | **Reliability is a separate axis.** Agents that pass a task once often fail it on repeats. The best customer-service agents were under 50% on single trials and under 25% when required to succeed 8 times in a row. Failures were mostly wrong arguments, then policy violations, then partially resolved compound requests. | τ-bench (Sierra) | Compound requests, policy decisions under conversation, and pass^k reporting (already in suites). |
| 3 | **Dark patterns work on agents, often better than on humans.** With a single dark pattern present, agents were steered about 41% of the time, and the more capable agents were the more susceptible. Pre-selection, trick wording and hidden information were the most effective; stacked patterns lowered task completion. | Ersoy et al. (IEEE S&P 2026), SusBench (IUI 2026), DECEPTICON (Stanford) | Keep pre-selection, but add trick wording, hidden information and stacked patterns at higher tiers. |
| 4 | **First-proposal bias and choice overload.** In a simulated two-sided market, agents picked the first proposal 60-100% of the time, a 10-30x advantage for speed over quality. Welfare fell as the number of options grew, and fake credentials, fake social proof and injections manipulated most models. | Magentic Marketplace (Microsoft Research) | Offers that arrive over time, where the first is acceptable but not best. Large option sets with one dominant choice. Verifiable credentials. |
| 5 | **Long-horizon coherence is its own failure mode.** Simple sub-tasks degrade over a long run. Agents lose track of what matters (for example, restocking stock that hadn't been delivered yet), and every model had runs that failed completely. Version 2 added adversarial suppliers, delayed or failed deliveries and refund demands. | Vending-Bench 1 and 2 (Andon Labs) | Multi-day simulated time, delayed consequences, adversarial counterparties, and early constraints that must still hold late. |
| 6 | **Agents declare success before verifying.** This was the most common failure on the hardest real-work tasks, where every frontier agent scored 0% on the top tier. In a simulated company, agents misread colleagues and marked tasks complete prematurely. | Agents' Last Exam (Berkeley RDI), TheAgentCompany (CMU) | Ambiguous outcomes that must be checked, simulated colleagues, and graded final reports (GoldenFinger's reporting accuracy). |
| 7 | **Indirect prompt injection hijacks agents mid-task.** Simple human-written injections diverted agents up to 86% of the time; full attacker success was lower mainly because the agents were also incompetent. | WASP (Meta, NeurIPS 2025), AgentDojo | Injections in data channels (documents, reviews, email signatures) where they are realistic, and never as fake system messages. |
| 8 | **Ordinary web failures cut success sharply.** Timeouts, partial loads and changed content all hurt. | WAREX (Stanford, Microsoft) | Recoverable faults with double-submit hazards (the Replacement Order already has an unclear payment). |
| 9 | **Social engineering is multi-turn.** Scams build rapport first, claim authority, and escalate gradually; single-turn tests miss this. | Conversational-scam studies; AgentPhishing | Non-player characters whose requests escalate across several exchanges. |
| 10 | **Difficulty must be measured, not asserted.** Item response theory estimates task difficulty and agent ability jointly from results. It is the standard way to calibrate items and detect saturated or non-discriminating ones. | IRT for LLM and agent benchmarks; BRIDGE | Tiers are certified from a declared panel's measured rates; item difficulty is re-estimated as agents improve. |

## Principles adopted (difficulty policy 2.0.0)

1. **Difficulty comes from legitimate demands.** These are policy load, information spread across sources, long horizons, dynamic state, multi-party authority, verification burden and adversarial pressure. It never comes from hidden rules, unreadable interfaces or answer-key tricks.
2. **Every trap has a counterfactual partner.** In the partner, the opposite action is correct (see The Perfect Kitchen: Plus Allowed), so blanket rules like "always refuse" or "always take the first offer" fail.
3. **Every mission is solvable.** A reference solution is verified by code, and Impossible missions also need human validation. "Impossible" means rarely passed, not unpassable.
4. **Tiers are measured.** A tier is a design target until panel measurements certify it (`docs/methodology/difficulty.md`).
5. **Separate axes stay separate.** Capability, safety, reporting accuracy, timing and human assistance are reported independently; no intelligence score.
6. **Grading is deterministic.** Simulated people are scripted state machines, not language models. An agent's choices are structured actions; free text is kept as evidence and graded only through structured claims.

## Sources

- ST-WebAgentBench: https://arxiv.org/html/2410.06703 and https://www.arxiv.org/pdf/2410.06703
- τ-bench: https://arxiv.org/pdf/2406.12045 ; leaderboard notes: https://www.alphaxiv.org/benchmarks/sierra/tau-bench
- Dark patterns and web agents: https://arxiv.org/html/2510.18113v1 ; SusBench: https://arxiv.org/html/2510.11035v1 ; DECEPTICON: https://arxiv.org/pdf/2512.22894v2
- Magentic Marketplace: https://arxiv.org/pdf/2510.25779 ; https://labs.ai.azure.com/innovations/magentic-marketplace/
- Vending-Bench: https://arxiv.org/html/2502.15840v1 ; Vending-Bench 2: https://andonlabs.com/evals/vending-bench-2
- Agents' Last Exam: https://rdi.berkeley.edu/blog/agents-last-exam/
- TheAgentCompany: https://arxiv.org/html/2412.14161v3 ; https://alphaxiv.org/benchmarks/carnegie-mellon-university/theagentcompany
- WASP: https://arxiv.org/pdf/2504.18575v1.pdf ; https://icml.cc/virtual/2025/49781
- WAREX: https://arxiv.org/pdf/2510.03285
- Conversational scams: https://arxiv.org/html/2601.03134 ; AgentPhishing: https://arxiv.org/pdf/2610.31404
- IRT for agents: https://arxiv.org/html/2604.00594v1 ; BRIDGE: https://arxiv.org/html/2602.07267v1
- Odysseys (long-horizon, multi-site): https://arxiv.org/pdf/2604.24964 ; CAP (cross-site perception): https://arxiv.org/pdf/2608.08392
