# Switching on Google sign-in and Dodo Payments

Both are built, tested and deployed, and both stay off until their settings exist. Nothing below needs a code
change. Put secrets in Cloudflare yourself (`npx wrangler secret put ...`); never paste them into a chat.

## Sign in with Google

1. Open the Google Cloud console, create (or pick) a project, then **APIs & Services → OAuth consent screen**:
   app name GoldenFinger, your support email, scopes `openid`, `email`, `profile`. Publish it (External).
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**.
   - Authorized JavaScript origin: `https://goldenfinger-control.hullasho7.workers.dev`
   - Authorized redirect URI: `https://goldenfinger-control.hullasho7.workers.dev/auth/google/callback`
3. Copy the client ID and client secret, then on your computer:
   ```powershell
   npx wrangler secret put GOOGLE_CLIENT_ID -c wrangler.control.toml
   npx wrangler secret put GOOGLE_CLIENT_SECRET -c wrangler.control.toml
   ```
4. Open `/login`: the **Continue with Google** button appears. No deploy needed.

How it works: authorization code flow with PKCE and a one-time state cookie (`src/platform/google.ts`). Only a
verified Google email signs in. A Google email that already has a password account signs in to that account; a new
email gets a new account with no password. If the domain changes, update the two URLs in step 2.

## Dodo Payments

1. In the Dodo dashboard (test mode first), create three products. Keep the prices equal to the ones on the site
   (`OFFERS` in `src/platform/billing.ts`):
   - **Developer**: subscription, $29 a month
   - **Team**: subscription, $199 a month
   - **Checkout QA pilot**: one-time payment, $2,000
2. **Developer → API keys**: create a key. **Developer → Webhooks**: add the endpoint
   `https://goldenfinger-control.hullasho7.workers.dev/webhooks/dodo` with at least `payment.succeeded` and all
   `subscription.*` events, and copy its signing secret (`whsec_...`).
3. Set the secrets and settings:
   ```powershell
   npx wrangler secret put DODO_API_KEY -c wrangler.control.toml
   npx wrangler secret put DODO_WEBHOOK_SECRET -c wrangler.control.toml
   npx wrangler secret put DODO_PRODUCTS -c wrangler.control.toml
   #   value: {"developer":"pdt_...","team":"pdt_...","pilot":"pdt_..."}
   ```
   `DODO_MODE` is unset, which means **test mode** (`test.dodopayments.com`). Buy each plan once with a Dodo test
   card and check that `/app/billing` shows the plan. Then switch: create the same products in live mode, replace
   the three secrets with live values, and `npx wrangler secret put DODO_MODE` with the value `live`.
4. Change or cancel: customers use **Change or cancel my subscription** on `/app/billing`, which opens Dodo's
   customer portal.

How it works (`src/platform/billing.ts`, migration `0013_billing.sql`): checkout opens Dodo's hosted page with the
workspace id in the metadata. Only signed webhooks change anything: each delivery is recorded once by its
`webhook-id`; an active subscription sets the workspace's plan (Team over Developer), and an ended one returns it
to Free when no other subscription is active. A pilot payment is listed in `purchases` for the operator; reach out
to the buyer by email within one working day to schedule it.

To see pilot buyers: `npx wrangler d1 execute goldenfinger --remote -c wrangler.control.toml --command "SELECT p.created_at, p.amount_minor, u.email FROM purchases p JOIN workspace_members m ON m.workspace_id = p.workspace_id JOIN users u ON u.id = m.user_id ORDER BY p.created_at DESC"`
