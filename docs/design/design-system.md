# GoldenFinger design system 1.0 (2026-12-08)

The marketing site and the application share one stylesheet (`src/apps/assets.ts`, served as `/assets/app.css`) and one script (`/assets/app.js`). The strict content security policy allows no inline scripts, so all behaviour lives in the script file.

## Principles

- **Brand:** graphite surfaces with a restrained gold.
- **Colour roles:**
  - Gold: brand and primary actions.
  - Green: verified success.
  - Red: actual failures and consequential violations.
  - Amber: uncertainty or attention.
  - Neutral: metadata.
- **Colour is never the only signal:** every status pill and outcome carries text, such as "Gate: FAIL · Needs attention" or "attention".
- **Inside the app:** work-surface typography (22 px page titles, 17 px section headings, 14.5 px body), 6-8 px radii, compact tables, and no decorative gradients or glass.

## Tokens (`:root`)

| Token | Value | Use |
|---|---|---|
| `--bg`, `--bg2`, `--panel`, `--panel2`, `--line` | #0f1012, #16171a, #1c1d21, #23242a, #2e3036 | Surfaces from page to raised panel; borders |
| `--ink`, `--muted` | #ecebe6, #a3a29c | Text; secondary text (meets 4.5:1 on the darkest surfaces) |
| `--gold`, `--gold2` | #d1a94a, #e4c477 | Primary actions, focus ring, links |
| `--ok` / `--ok-bg`, `--bad` / `--bad-bg`, `--warn` / `--warn-bg`, `--neutral-bg` | | Semantic status, as text on tinted fill |
| `--r1`, `--r2` | 6 px, 8 px | Radii for controls and cards |
| `--fs-xs`, `--fs-s`, `--fs-m` | 12, 13.5, 14.5 px | Application type scale |
| `--side-w`, `--bar-h`, `--runhead-h` | 228 px, 52 px, measured | Shell geometry; the script sets the run header's height for sticky offsets |

## Components

- **Application shell:** `appPage()` in `src/apps/pages/ui.ts`.
  - **Sidebar:** Overview, Live Runs, Reports, Experiments, Arena, Scenario Library and Agents, then Tools and Help groups.
  - **Top bar:** breadcrumbs, run search, the active-run indicator and the global **New test** button.
  - **Phones:** the sidebar becomes an off-canvas drawer, opened by the menu button (the `:target` fallback works without JavaScript) and closed with Escape or an outside click.
  - Signed-in `/app` pages use the shell automatically; public pages keep the marketing header.
- **Run workspace:**
  - `.runhead` is a sticky header with identity, status and primary actions.
  - `.runlayout` is a two-column grid; `.eventpanel` is a viewport-bounded, independently scrolling event log.
  - The log renders the most recent 300 events and keeps the DOM bounded as new ones arrive. It follows new events only while you are at the bottom; otherwise it shows a "new below" count. Polling backs off when quiet and pauses in hidden tabs.
- **Event labels:** `src/engine/event-labels.ts` gives each event a plain-language description ("Visited the cart", "Order placed"), with the raw type and path in the tooltip.
- **Report header:** `executiveBlock()` shows the outcome sentence (`src/engine/executive.ts`), the key figures (`.kpis`) and sticky section navigation (`.secnav`).
- **Command Center:** `table.cc` with selection, bulk actions and one aggregated poll (`/app/runs/status.json`) for all live rows.
- **Status:** `.pill` (live, ok, bad, warn) and the existing `.st` status tags.

## Verified (2026-12-08)

- **Layout:** `tests/e2e/run-layout.spec.ts` measured the live run page at 0, 10, 100, 1,000 and 2,990 real events at 1280×720.
  - The page height stays 1,375 px at every size.
  - The event list holds at most 300 DOM nodes.
  - There is no horizontal overflow.
  - Finalize stays visible, including after scrolling to the bottom.
  - Load time went from 53 ms to 251 ms.
  - At 390×844 there is no overflow, and the drawer opens and closes.
- **Accessibility:** the axe scan in `tests/e2e/a11y.spec.ts` passes. It caught, and the redesign fixed, low-contrast group labels and a scrollable task box that keyboard users could not reach.

## Not yet done

- A light theme (deferred until it can be maintained).
- A charting library (Phase 4; to be chosen after checking licence, accessibility and size).
- Restyling the older inner sections of the report body; the report rebuild in Phase 4 replaces them.
