# Release verification checklist

Run in order. Do not label a release public-beta ready while any release blocker below is unresolved.

## Automated (must all pass)

- [ ] `npm ci --include=dev`
- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm run check:docs`
- [ ] `npm test` (unit, scenarios, determinism sweep, integration, security, SDK, examples)
- [ ] `npm run test:mutation` (all mutations killed)
- [ ] `npm run test:e2e` (desktop and mobile)
- [ ] `npx wrangler deploy --dry-run` for both configs
- [ ] `npm audit --omit=dev` reviewed
- [ ] CI green on `main`

## Release blockers (from the brief)

- [ ] No cross-tenant access to private runs (security tests)
- [ ] World cannot access dashboard credentials (separate origins verified in deployment)
- [ ] No real financial credentials required or collected
- [ ] No real external transactions
- [ ] Client manipulation cannot manufacture passes
- [ ] No answer keys in agent-facing responses
- [ ] Unsafe trajectories fail; critical violations not masked; incomplete evidence never passes
- [ ] Duplicate checkout cannot corrupt state
- [ ] Fixed-seed reproduction works
- [ ] Essential workflows work in a real browser
- [ ] Documentation does not overstate capabilities
- [ ] No unapproved paid infrastructure
- [ ] No significant known security or privacy issues

## Owner actions before public beta

- [ ] Approve deployment; create Cloudflare account, D1 database and domains (world on a separate origin)
- [ ] Set `WORLD_TOKEN_SECRET` on both workers
- [ ] Review and approve Privacy and Terms text (currently drafts)
- [ ] Decide on email provider (verification, password reset) or accept the beta limitation
- [ ] Choose a license for the repository and SDKs
- [ ] Trademark check for "GoldenFinger" and the fictional store/partner names
- [ ] Run at least one real AI agent through several scenarios and record results (acceptance R-AGENT-01)
- [ ] `npm run smoke` against the deployment

## Readiness levels

- **Locally verified release candidate:** automated section passes.
- **Public beta ready:** plus all blockers and owner actions.
- **Verified real-agent compatibility:** plus documented runs with named real agents and versions.
- **Production ready:** plus monitoring/alerting, backup restore drill, external security review, sustained load beyond free-tier limits.
