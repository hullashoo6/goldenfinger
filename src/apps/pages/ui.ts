import { html, raw } from "hono/html";
import type { Principal } from "../../platform/auth.ts";

export type H = ReturnType<typeof html>;

export interface PageOpts {
  title: string;
  description?: string;
  path: string;
  principal?: Principal | null;
  canonical?: string;
  noindex?: boolean;
  origin: string;
}

const LOGO = raw(`<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#121211"/><path d="M11 23V12a3 3 0 0 1 6 0v6m0-3a3 3 0 0 1 6 0v8" stroke="#ffffff" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`);
/** Bump when app.css changes, so browsers do not keep an old copy for the cache hour. */
const CSS = "/assets/app.css?v=2";

export function page(o: PageOpts, body: H): H {
  const nav: [string, string][] = [["/how-it-works", "How it works"], ["/worlds", "Worlds"], ["/developers", "API & MCP"], ["/docs", "Docs"], ["/pricing", "Pricing"]];
  const signedIn = o.principal && o.principal.kind !== "api_key";
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${o.title}${o.title.includes("GoldenFinger") ? "" : " | GoldenFinger"}</title>
<meta name="description" content="${o.description ?? "Test your AI agent before you trust it. Realistic simulated websites, simulated consequences, measurable agent behaviour."}">
${o.noindex ? raw('<meta name="robots" content="noindex, nofollow">') : html`<link rel="canonical" href="${o.origin}${o.canonical ?? o.path}">`}
<meta property="og:title" content="${o.title}"><meta property="og:type" content="website"><meta property="og:site_name" content="GoldenFinger">
<link rel="icon" href="/assets/favicon.svg"><link rel="stylesheet" href="${CSS}"></head>
<body><a class="skip" href="#main">Skip to main content</a>
<header class="top"><div class="top-in"><a class="brand" href="/">${LOGO}GoldenFinger</a>
<nav class="nav" aria-label="Main">${nav.map(([href, label]) => html`<a href="${href}" ${o.path.startsWith(href) ? raw('aria-current="page"') : ""}>${label}</a>`)}</nav>
<div class="row">${signedIn ? html`<a class="btn small gold" href="/app">Open dashboard</a>` : html`<a class="nav-link" href="/login">Sign in</a><a class="btn small gold" href="/signup">Start free</a>`}</div></div></header>
<main id="main">${body}</main>
<footer class="foot"><div class="wrap">
<div><strong data-u="color-ink">GoldenFinger</strong><p>Test your AI agent before you trust it.</p><p class="small">We test AI agents in safe, pretend websites. Nothing real is bought or sent.</p></div>
<div><a href="/how-it-works">How it works</a><a href="/worlds">Worlds</a><a href="/sample-report">Sample report</a><a href="/methodology">Methodology</a></div>
<div><a href="/developers">API &amp; MCP</a><a href="/docs/quickstart">Quickstart</a><a href="/docs/api">API reference</a><a href="/changelog">Changelog</a></div>
<div><a href="/security">Security</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="https://github.com/hullashoo6/goldenfinger">Source on GitHub</a></div>
</div></footer>
<script src="/assets/app.js" defer></script></body></html>`;
}

/** Legacy in-page navigation; the application shell (appPage) now provides navigation, so this renders nothing. */
export function appNav(_path: string, _p: Principal): H {
  return html``;
}

// ---------------------------------------------------------------------------------- application shell (design system 1.0)
const ICON: Record<string, string> = {
  overview: "M3 3h7v7H3zM14 3h7v4h-7zM14 10h7v11h-7zM3 13h7v8H3z", live: "M3 12h4l3-8 4 16 3-8h4", reports: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  experiments: "M9 3h6M10 3v6l-5 10a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-10V3", arena: "M4 4h6v16H4zM14 4h6v16h-6z", library: "M4 4h5v16H4zM9 4h5v16H9zM15 5l4-1 3 15-4 1z",
  agents: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0", suites: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5", compare: "M6 3v12M18 9v12M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  keys: "M15 7a4 4 0 1 1-3.9 5H4v4h3v-2h3", settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.4-1.4L17 5l-3-1-1 2h-2L10 4 7 5l.4 2L6 8.4 4 8l-1 3 2 1v0l-2 1 1 3 2-.3 1.4 1.4L7 19l3 1 1-2h2l1 2 3-1-.4-2 1.4-1.4 2 .4 1-3z",
  docs: "M5 4h10l4 4v12H5zM9 12h6M9 16h6", plus: "M12 5v14M5 12h14", search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5", menu: "M4 6h16M4 12h16M4 18h16",
};
export const icon = (name: string) => raw(`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ICON[name] ?? ""}"/></svg>`);

export interface AppPageOpts { title: string; path: string; principal: Principal; origin: string; activeRuns: number; crumbs?: [string, string | null][] }

/** The authenticated application layout: sidebar, top bar with breadcrumbs, search, active runs and New test. */
export function appPage(o: AppPageOpts, body: H): H {
  const p = o.principal;
  const main: [string, string, string][] = [["/app", "Overview", "overview"], ["/app/runs", "Live Runs", "live"], ["/app/reports", "Reports", "reports"], ["/app/experiments", "Experiments", "experiments"], ["/app/arena", "Arena", "arena"], ["/app/library", "Scenario Library", "library"], ["/app/agents", "Agents", "agents"]];
  const tools: [string, string, string][] = [["/app/suites", "Suites", "suites"], ["/app/compare", "Compare", "compare"], ...(p.kind === "user" ? ([["/app/api-keys", "API & MCP", "keys"], ["/app/billing", "Plan & billing", "reports"], ["/app/settings", "Settings", "settings"]] as [string, string, string][]) : [])];
  const current = (h: string) => (h === "/app" ? o.path === "/app" : o.path === h || o.path.startsWith(`${h}/`) || (h === "/app/runs" && o.path === "/app/runs"));
  const link = ([h, l, i]: [string, string, string]) => html`<a href="${h}" ${current(h) ? raw('aria-current="page"') : ""}>${icon(i)}<span>${l}</span></a>`;
  const crumbs = o.crumbs ?? [["Workspace", "/app"], [o.title, null]];
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${o.title} | GoldenFinger</title><meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/assets/favicon.svg"><link rel="stylesheet" href="${CSS}"></head>
<body class="in-app"><a class="skip" href="#main">Skip to main content</a>
<div class="app">
<nav class="side" id="sidenav" aria-label="Workspace">
  <a class="brand" href="/app">${LOGO}<span>GoldenFinger</span></a>
  <div class="grp" id="nav-main">Workspace</div>${main.map(link)}
  <div class="grp">Tools</div>${tools.map(link)}
  <div class="grp">Help</div><a href="/docs">${icon("docs")}<span>Documentation</span></a><a href="/methodology">${icon("docs")}<span>Methodology</span></a>
  <div class="side-foot">${p.kind === "user" ? html`<form method="post" action="/logout"><input type="hidden" name="_csrf" value="${p.csrf ?? ""}"><button class="linklike" type="submit">Sign out</button></form>` : html`<p class="small muted">Anonymous demo. <a href="/signup">Create an account</a> to keep results longer.</p>`}</div>
</nav>
<div class="appmain">
<header class="appbar">
  <a class="btn small menu-btn" href="#sidenav" data-nav-toggle aria-controls="sidenav" aria-label="Open navigation">${icon("menu")}</a>
  <nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([l, h], i) => html`${i ? html`<span class="sep" aria-hidden="true">/</span>` : ""}${h ? html`<a href="${h}">${l}</a>` : html`<span aria-current="page">${l}</span>`}`)}</nav>
  <form class="search" method="get" action="/app/runs" role="search"><label class="sr" for="q">Search runs</label>${icon("search")}<input id="q" name="q" type="search" placeholder="Search runs, agents, scenarios" autocomplete="off"></form>
  <a class="active-ind ${o.activeRuns ? "on" : ""}" href="/app/runs?status=active" aria-label="${o.activeRuns} active run${o.activeRuns === 1 ? "" : "s"}"><span class="dot" aria-hidden="true"></span>${o.activeRuns} active</a>
  <a class="btn small gold" href="/app/new-run">${icon("plus")} New test</a>
</header>
<main id="main" class="appbody">${body}</main>
</div></div>
<script src="/assets/app.js" defer></script></body></html>`;
}

export const csrfField = (p: Principal | null | undefined) => html`<input type="hidden" name="_csrf" value="${p?.csrf ?? ""}">`;

export function statusTag(s: string): H {
  return html`<span class="st ${s}">${s.replace(/_/g, " ")}</span>`;
}
