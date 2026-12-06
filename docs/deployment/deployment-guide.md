# Deployment guide (Cloudflare Workers + D1)

> Deploying publishes the product and may create billable resources if limits are exceeded or a paid plan is chosen. Do it only when you, the owner, decide to. Nothing in this repository deploys automatically.

## What you need

- A Cloudflare account (Workers Free is sufficient for a beta; see [cost assumptions](cost-assumptions.md)).
- Two hostnames on different origins, for example `goldenfinger.example.com` (control) and `world.goldenfinger-sim.example` (world). Using a *separate registrable domain* for the world is strongest; distinct `*.workers.dev` names also work.
- Node.js 22.13+ and this repository with `npm ci --include=dev`.

## Current state (2026-12-06)

Already done in the owner's account: wrangler is signed in, the D1 database `goldenfinger` exists (id `105564a0-0f17-43bc-bce6-fe24322ad267`, set in both configs) and migration `0001_init.sql` is applied. Remaining: steps 2, 3, the two `wrangler deploy` commands in step 4, and steps 6-7. On first deploy, wrangler prints each worker's `https://<name>.<your-subdomain>.workers.dev` URL; put those into `CONTROL_ORIGIN` / `WORLD_ORIGIN` in both files and deploy both again.

## Steps (from scratch)

```bash
npx wrangler login                                   # opens a browser to authorize wrangler
npx wrangler d1 create goldenfinger                  # prints a database_id
```

1. Put the `database_id` into **both** `wrangler.control.toml` and `wrangler.world.toml`.
2. Set `CONTROL_ORIGIN` and `WORLD_ORIGIN` in both files to your real HTTPS origins (no trailing slash).
3. Create one random secret and set it on both workers:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
npx wrangler secret put WORLD_TOKEN_SECRET -c wrangler.control.toml   # paste the value
npx wrangler secret put WORLD_TOKEN_SECRET -c wrangler.world.toml     # paste the same value
```

4. Apply migrations and deploy (world first, then control):

```bash
npx wrangler d1 migrations apply goldenfinger --remote -c wrangler.control.toml
npx wrangler deploy -c wrangler.world.toml
npx wrangler deploy -c wrangler.control.toml
```

5. Attach custom domains in the Cloudflare dashboard (Workers → your worker → Settings → Domains & Routes) if you are not using `workers.dev`.
6. Verify: `GF_BASE_URL=https://your-control-origin npm run smoke` must print `SMOKE OK`.
7. Check the cron trigger ran (Workers → goldenfinger-control → Logs: a `maintenance` line every 10 minutes).

## GitHub Actions deployment (optional)

`.github/workflows/deploy.yml` deploys only when run manually with the input `DEPLOY`. Add repository secrets `CLOUDFLARE_API_TOKEN` (Workers and D1 edit permissions) and `CLOUDFLARE_ACCOUNT_ID`, and add required reviewers to the `production` environment in repository settings.

## Rotating the world secret

Changing `WORLD_TOKEN_SECRET` invalidates all live start URLs (runs continue to exist and can be finalized from the dashboard). Rotate during low traffic.

## Alternatives

The apps are standard Hono applications. Any Node 22+ host can run `src/entry/node.ts` with a persistent disk for SQLite (single instance only). Other serverless platforms would need a D1-compatible adapter for their database (`src/lib/db.ts`).
