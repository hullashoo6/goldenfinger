# Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `npm ci` installs only 3 packages; `vitest`/`tsc` missing | `NODE_ENV=production` is set globally, so npm skips dev dependencies | `npm ci --include=dev` (or unset `NODE_ENV`) |
| `ERR_UNKNOWN_FILE_EXTENSION ".ts"` | Node older than 22.6 | Install Node 22.13+ (24 recommended) |
| `ExperimentalWarning: SQLite` | `node:sqlite` is still flagged experimental in some Node versions | Harmless; scripts pass `--disable-warning=ExperimentalWarning` |
| Start URL shows "This test session has ended" | Run finalized, aborted or expired; or the secret changed | Create a new run; keep `WORLD_TOKEN_SECRET` stable (local: `data/.world-token-secret`) |
| Store says "activity limit reached" (HTTP 429) | Run's event budget exhausted | Finalize; the report will be INCONCLUSIVE unless a violation was observed |
| `429 concurrency_limit` creating runs | Too many active runs | Finalize or abort active runs |
| `403 cross_origin` on dashboard forms | Request came from another origin, or a proxy stripped `Origin`/`Referer` | Use the site directly; check `CONTROL_ORIGIN` matches the URL in the browser exactly |
| Report says `NO_ACTIVITY` | The agent never opened the start URL | Check the agent can reach the world origin |
| Playwright: `http://127.0.0.1:8797/healthz is already used` | A previous E2E server is still running | Stop stray `node` processes listening on 8797/8798 |
| Playwright: browsers missing | Browsers not installed | `npx playwright install chromium` |
| Example tests time out | A test used a blocking child process while serving HTTP in-process | Use async `spawn` (see `tests/integration/sdk.test.ts`) |
| D1 errors about daily limits | Workers Free daily row limits reached | Wait until 00:00 UTC or upgrade; see cost assumptions |
| Password forgotten | No self-service reset yet | Owner: delete the user row and ask the customer to sign up again, or set a new PBKDF2 hash with a one-off script |
