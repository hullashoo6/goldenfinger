# Infrastructure cost assumptions

GoldenFinger runs no AI inference: the customer brings the agent. The platform only serves pages, stores evidence and evaluates deterministically.

## Measured per representative run

From `docs/evidence/performance.md` (scripted shopper: search, product, cart, checkout, review, order, confirmation, finalize):

| Quantity | Per run |
| --- | --- |
| Events | ~25 |
| Rows written (excluding index entries) | ~65 |
| Estimated D1 rows written including index entries | ~130 |
| Rows read (approximate) | ~60-100 |
| Stored bytes (events, state, snapshot, report) | ~33 KB |
| Generated environment (shared by identical seeds) | ~67 KB |

Agents that browse more produce more page-view events: budget roughly 2 rows written per page view.

## Against the Cloudflare Workers Free plan (verified 2026-12-06)

| Limit | Free plan | Implication |
| --- | --- | --- |
| D1 rows written | 100,000 / day | ~700 representative runs/day (fewer with heavy browsing). Writes fail when exceeded (enforced since 2026-09-01). |
| D1 rows read | 5 million / day | Not the binding constraint. |
| D1 storage | 5 GB total, 500 MB per database | ~100 KB per run incl. its environment → ~5,000 retained runs per 500 MB. Retention (3/30 days) bounds growth. |
| Queries per Worker invocation | 50 | A world request uses ~8-14 statements; finalize uses ~25-45 (one per finding row). |
| Workers requests | Free plan daily request limit | One request per page view or action. |

The free tier is adequate for a private or small public beta. Before larger launches, either reduce writes (batch page views, drop `page.viewed` duplicates) or move to Workers Paid (usage-based; check current pricing). No paid service is enabled by this repository.

## Quotas protecting cost

Anonymous: 5 runs/day, 1 concurrent, 1,500 events/run. Free accounts: 100 runs/month, 3 concurrent, 3,000 events/run, 120 API requests/min/key. Demo starts are rate limited per IP. No automatic paid overages exist.
