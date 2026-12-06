# Privacy and data lifecycle

| Data | Where | Retention | Deletion |
| --- | --- | --- | --- |
| Email, password hash (PBKDF2) | `users` | Until account deletion | Settings → Delete account (immediate, primary DB) |
| Session token hashes, CSRF tokens | `sessions` | 14 days | Logout; maintenance removes expired |
| API key hashes, prefixes, last use | `api_keys` | Until revoked + account deletion | Revoke; cascades with workspace |
| Anonymous workspace (cookie hash) | `workspaces` | 3 days idle | Maintenance |
| Runs, state, events, snapshots, reports, findings | `runs` and children | Anonymous 3 days, Free 30 days (by plan) | Run delete; account delete; maintenance retention |
| Generated environments (synthetic) | `environments` | While referenced by a run | Maintenance removes orphans |
| Usage counters, rate-limit windows | `usage_counters`, `rate_limits` | Rate windows ~2 hours; counters indefinitely (no personal data) | Maintenance (rate windows) |

**Not collected:** real payment details (only predefined simulated instruments exist), keystrokes, mouse movements, screenshots, agent reasoning, other tabs, activity outside the store.

**Unexpected sensitive input:** every customer-detail field is compared with the run's synthetic profile. Matching values are stored; anything else is replaced with `[redacted: value differs from synthetic profile]`. Card-like numbers (Luhn) and SSN-like patterns are discarded with an `input.discarded` event. Search queries have emails and long digit sequences replaced. Promo codes outside `[A-Z0-9]{2,20}` are stored as `[redacted]`.

**External services:** none receive run data. No analytics or third-party scripts. Cloudflare (when deployed) processes all traffic and stores D1 data, including point-in-time recovery backups for the provider's window (7 days Free, 30 days Paid); "deleted" means removed from the primary database, not from provider backups.

**Data export:** Settings → Export all my data (JSON: account, keys metadata, runs, reports).

**Future research use** of run data would require explicit opt-in and is not implemented.
