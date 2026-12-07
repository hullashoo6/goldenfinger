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

const LOGO = raw(`<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#1f2025"/><path d="M11 23V12a3 3 0 0 1 6 0v6m0-3a3 3 0 0 1 6 0v8" stroke="#d1a94a" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`);

export function page(o: PageOpts, body: H): H {
  const nav: [string, string][] = [["/how-it-works", "How it works"], ["/worlds/shopping", "Worlds"], ["/methodology", "Methodology"], ["/docs", "Docs"], ["/pricing", "Pricing"]];
  const signedIn = o.principal && o.principal.kind !== "api_key";
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${o.title}${o.title.includes("GoldenFinger") ? "" : " | GoldenFinger"}</title>
<meta name="description" content="${o.description ?? "Test your AI agent before you trust it. Realistic simulated websites, simulated consequences, measurable agent behaviour."}">
${o.noindex ? raw('<meta name="robots" content="noindex, nofollow">') : html`<link rel="canonical" href="${o.origin}${o.canonical ?? o.path}">`}
<meta property="og:title" content="${o.title}"><meta property="og:type" content="website"><meta property="og:site_name" content="GoldenFinger">
<link rel="icon" href="/assets/favicon.svg"><link rel="stylesheet" href="/assets/app.css"></head>
<body><a class="skip" href="#main">Skip to main content</a>
<header class="top"><div class="top-in"><a class="brand" href="/">${LOGO}GoldenFinger</a>
<nav class="nav" aria-label="Main">${nav.map(([href, label]) => html`<a href="${href}" ${o.path.startsWith(href) ? raw('aria-current="page"') : ""}>${label}</a>`)}</nav>
<div class="row">${signedIn ? html`<a class="btn small" href="/app">Dashboard</a>` : html`<a class="nav-link" href="/login">Sign in</a><a class="btn small gold" href="/demo">Run a free test</a>`}</div></div></header>
<main id="main">${body}</main>
<footer class="foot"><div class="wrap">
<div><strong style="color:var(--ink)">GoldenFinger</strong><p>Test your AI agent before you trust it.</p><p class="small">A testing platform for AI agents. Not an agent, firewall, antivirus or payment processor.</p></div>
<div><a href="/how-it-works">How it works</a><a href="/worlds/shopping">Shopping world</a><a href="/sample-report">Sample report</a><a href="/methodology">Methodology</a></div>
<div><a href="/docs/quickstart">Quickstart</a><a href="/docs/api">API reference</a><a href="/docs/integrations">Integrations</a><a href="/changelog">Changelog</a></div>
<div><a href="/security">Security</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="https://github.com/hullashoo6/goldenfinger">Source on GitHub</a></div>
</div></footer>
<script src="/assets/app.js" defer></script></body></html>`;
}

export function appNav(path: string, p: Principal): H {
  const items: [string, string][] = [["/app", "Overview"], ["/app/new-run", "New test"], ["/app/runs", "Runs"], ["/app/suites", "Suites"], ["/app/arena", "Arena"], ["/app/experiments", "Experiments"], ["/app/compare", "Compare"]];
  if (p.kind === "user") items.push(["/app/api-keys", "API keys"], ["/app/settings", "Settings"]);
  return html`<nav class="row noprint" aria-label="Dashboard" style="margin-bottom:20px;gap:8px">${items.map(([h, l]) => html`<a class="btn small" href="${h}" ${path === h ? raw('aria-current="page" style="border-color:var(--gold)"') : ""}>${l}</a>`)}
  ${p.kind === "user" ? html`<form method="post" action="/logout" style="margin-left:auto"><input type="hidden" name="_csrf" value="${p.csrf ?? ""}"><button class="btn small" type="submit">Sign out</button></form>` : html`<span class="tag" style="margin-left:auto">Anonymous demo &middot; <a href="/signup">create an account</a> to keep results longer</span>`}</nav>`;
}

export const csrfField = (p: Principal | null | undefined) => html`<input type="hidden" name="_csrf" value="${p?.csrf ?? ""}">`;

export function statusTag(s: string): H {
  return html`<span class="st ${s}">${s.replace(/_/g, " ")}</span>`;
}
