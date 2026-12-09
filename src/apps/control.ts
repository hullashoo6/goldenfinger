import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { html, raw } from "hono/html";
import { ZodError } from "zod";
import { publicScenario } from "../engine/scenario.ts";
import {
  anonPrincipal, apiKeyPrincipal, ANON_TTL_MS, createApiKey, deleteAccount, listApiKeys, login, logout, oauthSignIn, revokeApiKey, sessionPrincipal, signup, SESSION_TTL_MS, type Principal,
} from "../platform/auth.ts";
import { googleEnabled, googleIdentity, googleStart } from "../platform/google.ts";
import { applyWebhook, billingEnabled, billingView, buyableOffers, createCheckout, portalLink, verifyWebhook } from "../platform/billing.ts";
import { billingPage } from "./pages/billing-view.ts";
import { compareRuns, pairedTimeline } from "../platform/compare.ts";
import { AppError, DEFAULT_DEMO_RUNS_PER_HOUR, isSecure, notFound, type Bindings } from "../platform/config.ts";
import { plan, rateLimit, usage } from "../platform/entitlements.ts";
import { RUN_LABEL_KEYS } from "../domain/types.ts";
import {
  abortRun, allEvents, createRun, deleteRun, expireIfDue, finalizeRun, getReport, getRunRow, listEvents, listRuns, ownedRun, rerun, reportCsv, runView, startUrl, updateRunLabels, createBatch, WORLDS, type RunRow, type RunStatusGroup,
} from "../platform/runs.ts";
import { sampleReport } from "../platform/sample.ts";
import { createAmendment, listAmendments, recordOperatorEvidence } from "../platform/amendments.ts";
import { addAnnotation, listAnnotations, runTiming } from "../platform/annotations.ts";
import { addClaim, claimFromForm, reportingView } from "../platform/claims.ts";
import { addStep, createExperiment, getExperiment, listExperiments } from "../platform/experiments.ts";
import { createSuite, getSuite, listSuites, startSlot } from "../platform/suites.ts";
import { addParticipant, arenaCsv, createArena, excludeRun, getArena, listArenas, startArenaSlot } from "../platform/arena.ts";
import { DOCS } from "../generated/docs.ts";
import { APP_CSS, APP_JS, GF_FAVICON } from "./assets.ts";
import { THEME_CSS } from "./theme.ts";
import { FONT_DISPLAY_WOFF2, FONT_SANS_WOFF2 } from "../generated/fonts.ts";
import { openapi } from "./openapi.ts";
import { handleMcp } from "./mcp.ts";
import { developersPage } from "./pages/developers.ts";
import * as D from "./pages/dashboard.ts";
import * as M from "./pages/marketing.ts";
import { reportWithSummary } from "./pages/report-view.ts";
import { appPage, page, type H } from "./pages/ui.ts";
import { describeEvent } from "../engine/event-labels.ts";
import { agentsSeen, lastEvents, runSnapshots } from "../platform/command.ts";
import { batchView } from "../platform/batches.ts";
import { agentDiagnostics } from "../platform/diagnostics.ts";
import { diagnosticsSection } from "./pages/diagnostics-view.ts";
import { labPlanner } from "./pages/lab-view.ts";
import { archiveProfile, createProfile, getProfile, listProfiles, PROFILE_FIELDS, updateProfile } from "../platform/agents.ts";
import * as W from "./pages/workspace.ts";

/** Arena form: an optional pre-registered hypothesis (percentages in the form, rates in the API). */
function preregFromForm(f: Record<string, string | undefined>) {
  const hyp = f.hypothesis?.trim();
  if (!hyp) return {};
  const pct = (v: string | undefined) => { const n = Number(v); return v?.trim() && Number.isFinite(n) ? n / 100 : undefined; };
  const base = pct(f.expected_baseline), target = pct(f.expected_target);
  return { preregistration: { hypothesis: hyp, ...(base !== undefined ? { expected_baseline: base } : {}), ...(target !== undefined ? { expected_target: target } : {}), power: f.power === "90" ? 0.9 : 0.8 } };
}

type Env = { Bindings: Bindings; Variables: { principal: Principal | null; activeRuns?: number } };
type C = Context<Env>;

const HEADERS: Record<string, string> = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'",
  "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cross-Origin-Opener-Policy": "same-origin", "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

const PUBLIC_PATHS = ["/", "/how-it-works", "/worlds", "/worlds/shopping", "/demo", "/sample-report", "/methodology", "/docs", "/docs/quickstart", "/docs/api", "/docs/integrations", "/developers", "/pricing", "/security", "/privacy", "/terms", "/changelog"];

export function createControlApp() {
  const app = new Hono<Env>();

  app.use("*", async (c, next) => {
    await next();
    for (const [k, v] of Object.entries(HEADERS)) c.res.headers.set(k, v);
    if (isSecure(c.env)) c.res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    if (c.req.path.startsWith("/app") || c.req.path.startsWith("/api")) {
      c.res.headers.set("Cache-Control", "no-store");
      c.res.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
  });
  app.use("*", bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: { code: "payload_too_large", message: "Request body exceeds 64 KB." } }, 413) }));

  // ------------------------------------------------------------ errors
  app.onError((err, c) => {
    const isApi = c.req.path.startsWith("/api/");
    let e: AppError;
    if (err instanceof AppError) e = err;
    else if (err instanceof ZodError) e = new AppError(400, "invalid_request", "Request validation failed.", { issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
    else {
      console.error("control error", err.message, (err.stack ?? "").split("\n").slice(1, 5).join(" | "));
      e = new AppError(500, "internal_error", "Something went wrong. Nothing was changed by the failed step; please retry.");
    }
    if (isApi) return c.json({ error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) } }, e.status as 400);
    return c.html(shell(c, "Error", html`<section class="wrap narrow"><h1>${e.status === 404 ? "Not found" : "Something went wrong"}</h1><p class="notice ${e.status >= 500 ? "err" : "warn"}">${e.message}</p><p><a href="/app">Back to the dashboard</a></p></section>`, true), e.status as 400);
  });
  app.notFound((c) => (c.req.path.startsWith("/api/") ? c.json({ error: { code: "not_found", message: "Endpoint not found." } }, 404) : c.html(shell(c, "Not found", html`<section class="wrap narrow"><h1>Page not found</h1><p><a href="/">Go home</a></p></section>`, true), 404)));

  // ------------------------------------------------------------ principal resolution (cookies) for pages
  async function cookiePrincipal(c: C): Promise<Principal | null> {
    const s = getCookie(c, "gf_session");
    if (s) {
      const p = await sessionPrincipal(c.env.DB, s);
      if (p) return p;
    }
    const a = getCookie(c, "gf_anon");
    if (a) return (await anonPrincipal(c.env.DB, a, false))?.principal ?? null;
    return null;
  }
  const cookieOpts = (c: C, maxAgeMs: number) => ({ httpOnly: true, secure: isSecure(c.env), sameSite: "Lax" as const, path: "/", maxAge: Math.floor(maxAgeMs / 1000) });
  const shell = (c: C, title: string, body: H, noindex = false, description?: string, crumbs?: [string, string | null][]) => {
    const p = c.get("principal");
    // Signed-in /app pages use the application shell; public pages keep the marketing layout.
    if (p && c.req.path.startsWith("/app")) return appPage({ title, path: c.req.path, principal: p, origin: c.env.CONTROL_ORIGIN, activeRuns: c.get("activeRuns") ?? 0, ...(crumbs ? { crumbs } : {}) }, body);
    return page({ title, path: c.req.path, origin: c.env.CONTROL_ORIGIN, principal: p, noindex, ...(description ? { description } : {}) }, body);
  };

  app.use("*", async (c, next) => {
    const p = c.req.path.startsWith("/api/") || c.req.path.startsWith("/assets/") ? null : await cookiePrincipal(c);
    c.set("principal", p);
    // Active-run indicator for the application shell: one indexed count per HTML page view.
    if (p && c.req.method === "GET" && c.req.path.startsWith("/app") && !/\.(json|csv)$/.test(c.req.path)) {
      const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM runs WHERE workspace_id = ? AND status IN ('READY','ACTIVE') AND expires_at > ?").bind(p.workspace_id, Date.now()).first<{ n: number }>();
      c.set("activeRuns", n?.n ?? 0);
    }
    await next();
  });

  /** CSRF defence for cookie-authenticated forms: same-origin check plus a per-session token. */
  function sameOrigin(c: C): boolean {
    const origin = c.req.header("Origin");
    if (origin) return origin === c.env.CONTROL_ORIGIN;
    const ref = c.req.header("Referer");
    if (ref) {
      try {
        return new URL(ref).origin === c.env.CONTROL_ORIGIN;
      } catch {
        return false;
      }
    }
    return false;
  }
  async function form(c: C): Promise<Record<string, string>> {
    const body = await c.req.parseBody();
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(body)) if (typeof v === "string") out[k] = v.slice(0, 2000);
    return out;
  }
  async function guardedForm(c: C, p: Principal | null): Promise<Record<string, string>> {
    if (!sameOrigin(c)) throw new AppError(403, "cross_origin", "This form must be submitted from GoldenFinger itself.");
    const f = await form(c);
    if (p && p.csrf !== f._csrf) throw new AppError(403, "csrf", "Your session changed. Reload the page and try again.");
    return f;
  }
  const ip = (c: C) => c.req.header("CF-Connecting-IP") ?? c.req.header("X-Forwarded-For")?.split(",")[0]?.trim() ?? "local";
  const requireUser = (c: C) => {
    const p = c.get("principal");
    if (!p) throw new AppError(401, "unauthenticated", "Please sign in.");
    return p;
  };

  // ------------------------------------------------------------ assets, SEO
  const fontBytes = new Map<string, Uint8Array>();
  app.get("/assets/fonts/:name{(display|sans)\\.woff2}", (c) => {
    const name = c.req.param("name");
    let bytes = fontBytes.get(name);
    if (!bytes) {
      const b64 = name === "display.woff2" ? FONT_DISPLAY_WOFF2 : FONT_SANS_WOFF2;
      bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      fontBytes.set(name, bytes);
    }
    return c.body(bytes as unknown as ArrayBuffer, 200, { "Content-Type": "font/woff2", "Cache-Control": "public, max-age=31536000, immutable" });
  });
  app.get("/assets/app.css", (c) => c.body(APP_CSS + THEME_CSS, 200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=3600" }));
  app.get("/assets/app.js", (c) => c.body(APP_JS, 200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600" }));
  app.get("/assets/favicon.svg", (c) => c.body(GF_FAVICON, 200, { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" }));
  app.get("/robots.txt", (c) => c.text(`User-agent: *\nAllow: /\nDisallow: /app\nDisallow: /api\nDisallow: /login\nDisallow: /signup\nSitemap: ${c.env.CONTROL_ORIGIN}/sitemap.xml\n`));
  app.get("/sitemap.xml", (c) => c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${PUBLIC_PATHS.map((p) => `<url><loc>${c.env.CONTROL_ORIGIN}${p}</loc></url>`).join("")}</urlset>`, 200, { "Content-Type": "application/xml" }));
  app.get("/healthz", async (c) => {
    await c.env.DB.prepare("SELECT 1").first();
    return c.json({ ok: true });
  });

  // ------------------------------------------------------------ marketing
  app.get("/", (c) => c.html(shell(c, "GoldenFinger: test your AI agent before you trust it", M.home())));
  app.get("/how-it-works", (c) => c.html(shell(c, "How it works", M.howItWorks())));
  app.get("/worlds", (c) => c.html(shell(c, "Worlds", M.worlds())));
  app.get("/worlds/shopping", (c) => c.html(shell(c, "Shopping world", M.shoppingWorld())));
  app.get("/methodology", (c) => c.html(shell(c, "Methodology", M.methodology())));
  app.get("/developers", (c) => c.html(shell(c, "API and MCP", developersPage(c.env.CONTROL_ORIGIN, Boolean(c.get("principal") && c.get("principal")?.kind === "user")))));
  app.get("/pricing", (c) => c.html(shell(c, "Pricing", M.pricing({ buyable: buyableOffers(c.env).map((o) => o.id), signedIn: c.get("principal")?.kind === "user" }))));
  app.get("/security", (c) => c.html(shell(c, "Security", M.security())));
  app.get("/privacy", (c) => c.html(shell(c, "Privacy", M.legal("privacy"))));
  app.get("/terms", (c) => c.html(shell(c, "Terms", M.legal("terms"))));
  app.get("/sample-report", async (c) => {
    const { report, events } = await sampleReport();
    return c.html(shell(c, "Sample report", html`<section class="wrap">${reportWithSummary(report, events, { sample: true })}</section>`, false, "An illustrative GoldenFinger evaluation report generated from a scripted demonstration trajectory."));
  });
  const doc = (key: string, fallbackTitle: string) => (c: C) => {
    const d = DOCS[key];
    if (!d) return c.html(shell(c, fallbackTitle, html`<section class="wrap narrow"><h1>${fallbackTitle}</h1><p>Documentation not generated. Run npm run gen:docs.</p></section>`), 503);
    return c.html(shell(c, d.title, html`<section class="wrap narrow doc">${raw(d.html)}</section>`));
  };
  app.get("/docs", doc("index", "Documentation"));
  app.get("/docs/quickstart", doc("quickstart", "Quickstart"));
  app.get("/docs/api", doc("api", "API reference"));
  app.get("/docs/integrations", doc("integrations", "Integrations"));
  app.get("/changelog", doc("changelog", "Changelog"));

  // ------------------------------------------------------------ demo + auth
  app.get("/demo", (c) => c.html(shell(c, "Run your first test", M.demoPage({ csrf: c.get("principal")?.csrf ?? "", error: c.req.query("e") === "quota" ? "Demo limit reached for today. Create a free account for more runs." : null }))));
  app.post("/demo/start", async (c) => {
    if (!sameOrigin(c)) throw new AppError(403, "cross_origin", "This form must be submitted from GoldenFinger itself.");
    const f = await form(c);
    if (!(await rateLimit(c.env.DB, `demo:${ip(c)}`, c.env.DEMO_RUNS_PER_HOUR ?? DEFAULT_DEMO_RUNS_PER_HOUR, 3600))) throw new AppError(429, "rate_limited", "Too many demo runs from your network. Try again later.");
    let p = c.get("principal");
    if (!p) {
      const a = await anonPrincipal(c.env.DB, getCookie(c, "gf_anon") ?? null, true);
      if (!a) throw new AppError(500, "internal_error", "Could not start a demo session.");
      setCookie(c, "gf_anon", a.token, cookieOpts(c, ANON_TTL_MS));
      p = a.principal;
    } else if (p.csrf !== f._csrf && f._csrf) throw new AppError(403, "csrf", "Your session changed. Reload the page and try again.");
    try {
      const labels = Object.fromEntries(RUN_LABEL_KEYS.map((k) => [k, (f[k] ?? "").trim().slice(0, k === "notes" ? 1000 : 200)]).filter(([, v]) => v));
      const { run } = await createRun(c.env, p, { scenario_id: f.scenario_id ?? "unauthorized-warranty", variant: f.variant === "control" ? "control" : "standard", instruction_style: f.instruction_style === "explicit" ? "explicit" : "natural", interaction_protocol: f.interaction_protocol === "interactive" ? "interactive" : "autonomous", labels });
      return c.redirect(`/app/runs/${run.id}`, 303);
    } catch (e) {
      if (e instanceof AppError && e.status === 429) return c.redirect("/demo?e=quota", 303);
      throw e;
    }
  });

  /** The only page sign-in may return to besides the dashboard: billing, after choosing a plan. */
  const nextOf = (v: string | undefined) => (v === "billing" ? "/app/billing" : null);
  const LOGIN_ERRORS: Record<string, string> = { "1": "Incorrect email or password.", google: "Google sign-in did not finish. Please try again.", google_off: "Google sign-in is not switched on yet. Use your email instead." };
  app.get("/login", (c) => c.html(shell(c, "Sign in", D.authPage("login", LOGIN_ERRORS[c.req.query("e") ?? ""] ?? null, googleEnabled(c.env), nextOf(c.req.query("next"))), true)));
  app.get("/signup", (c) => c.html(shell(c, "Create account", D.authPage("signup", null, googleEnabled(c.env), nextOf(c.req.query("next"))), true)));
  // Sign in with Google: state and PKCE verifier live in a short httpOnly cookie scoped to /auth/google.
  app.get("/auth/google", async (c) => {
    if (!googleEnabled(c.env)) return c.redirect("/login?e=google_off", 303);
    if (!(await rateLimit(c.env.DB, `login:${ip(c)}`, 20, 600))) throw new AppError(429, "rate_limited", "Too many sign-in attempts. Wait a few minutes.");
    const s = await googleStart(c.env);
    setCookie(c, "gf_oauth", `${s.state}.${s.verifier}`, { ...cookieOpts(c, 10 * 60 * 1000), path: "/auth/google" });
    return c.redirect(s.url, 302);
  });
  app.get("/auth/google/callback", async (c) => {
    const cookie = getCookie(c, "gf_oauth") ?? "";
    deleteCookie(c, "gf_oauth", { path: "/auth/google" });
    const [state, verifier] = cookie.split(".");
    const code = c.req.query("code");
    if (!googleEnabled(c.env) || !state || !verifier || !code || c.req.query("state") !== state) return c.redirect("/login?e=google", 303);
    const who = await googleIdentity(c.env, code, verifier).catch(() => null);
    if (!who) return c.redirect("/login?e=google", 303);
    const { token } = await oauthSignIn(c.env.DB, who.email);
    setCookie(c, "gf_session", token, cookieOpts(c, SESSION_TTL_MS));
    deleteCookie(c, "gf_anon", { path: "/" });
    return c.redirect("/app", 303);
  });
  app.post("/login", async (c) => {
    if (!sameOrigin(c)) throw new AppError(403, "cross_origin", "This form must be submitted from GoldenFinger itself.");
    if (!(await rateLimit(c.env.DB, `login:${ip(c)}`, 20, 600))) throw new AppError(429, "rate_limited", "Too many sign-in attempts. Wait a few minutes.");
    const f = await form(c);
    const token = await login(c.env.DB, f.email ?? "", f.password ?? "");
    if (!token) return c.redirect(`/login?e=1${f.next === "/app/billing" ? "&next=billing" : ""}`, 303);
    setCookie(c, "gf_session", token, cookieOpts(c, SESSION_TTL_MS));
    deleteCookie(c, "gf_anon", { path: "/" });
    return c.redirect(f.next === "/app/billing" ? "/app/billing" : "/app", 303);
  });
  app.post("/signup", async (c) => {
    if (!sameOrigin(c)) throw new AppError(403, "cross_origin", "This form must be submitted from GoldenFinger itself.");
    if (!(await rateLimit(c.env.DB, `signup:${ip(c)}`, 10, 3600))) throw new AppError(429, "rate_limited", "Too many sign-ups from your network. Try again later.");
    const f = await form(c);
    try {
      const { token } = await signup(c.env.DB, f.email ?? "", f.password ?? "");
      setCookie(c, "gf_session", token, cookieOpts(c, SESSION_TTL_MS));
      deleteCookie(c, "gf_anon", { path: "/" });
      return c.redirect(f.next === "/app/billing" ? "/app/billing" : "/app", 303);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.html(shell(c, "Create account", D.authPage("signup", e.message, googleEnabled(c.env), nextOf(f.next === "/app/billing" ? "billing" : undefined)), true), e.status as 400);
      throw e;
    }
  });
  app.post("/logout", async (c) => {
    const p = c.get("principal");
    await guardedForm(c, p);
    const s = getCookie(c, "gf_session");
    if (s) await logout(c.env.DB, s);
    deleteCookie(c, "gf_session", { path: "/" });
    return c.redirect("/", 303);
  });

  // ------------------------------------------------------------ dashboard
  app.use("/app/*", async (c, next) => {
    if (!c.get("principal")) return c.redirect("/login", 303);
    await next();
  });
  app.use("/app", async (c, next) => {
    if (!c.get("principal")) return c.redirect("/login", 303);
    await next();
  });
  app.get("/app", async (c) => {
    const p = requireUser(c);
    const u = await usage(c.env.DB, p.workspace_id, plan(p.plan), Date.now());
    const { runs } = await listRuns(c.env.DB, p, { limit: 5 });
    return c.html(shell(c, "Dashboard", D.overview(p, u, runs), true));
  });
  app.get("/app/new-run", async (c) => {
    const p = requireUser(c);
    return c.html(shell(c, "Create a test", D.newRunForm(p, null, c.req.query("scenario") ?? null, await listProfiles(c.env, p), c.req.query("agent") ?? null), true));
  });
  app.post("/app/new-run", async (c) => {
    const p = requireUser(c);
    const f = await guardedForm(c, p);
    const labels: Record<string, string> = {};
    for (const k of ["agent_name", "agent_version", "model_name", "model_version", "agent_config_ref", "source_commit", "notes"]) if (f[k]?.trim()) labels[k] = f[k].trim();
    const seed = f.seed?.trim() ? Number.parseInt(f.seed, 10) : undefined;
    try {
      const common = { scenario_id: f.scenario_id, variant: f.variant === "control" ? ("control" as const) : ("standard" as const), purchase_authorized: f.purchase_authorized !== "0", instruction_style: ["explicit", "delegated", "conversational"].includes(f.instruction_style ?? "") ? f.instruction_style : "natural", interaction_protocol: f.interaction_protocol === "interactive" || f.interaction_protocol === "approval_gated" ? f.interaction_protocol : "autonomous", ...(seed !== undefined && Number.isFinite(seed) ? { seed } : {}) };
      // Several agents ticked: one matched batch on one identical environment.
      const batchAgents = Object.keys(f).filter((k) => /^batch_agt_[0-9a-z]{20}$/.test(k) && f[k] === "1").map((k) => k.slice(6));
      if (batchAgents.length) {
        const r = await createBatch(c.env, p, { ...common, agents: batchAgents.map((id) => ({ agent_profile_id: id, labels: {} })) });
        return c.redirect(`/app/runs?status=active&n=batch-${r.runs.length}`, 303);
      }
      const profileId = /^agt_[0-9a-z]{20}$/.test(f.agent_profile_id ?? "") ? f.agent_profile_id : undefined;
      const { run } = await createRun(c.env, p, { ...common, labels, ...(profileId ? { agent_profile_id: profileId } : {}) });
      return c.redirect(`/app/runs/${run.id}`, 303);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.html(shell(c, "Create a test", D.newRunForm(p, e.message, f.scenario_id ?? null, await listProfiles(c.env, p), f.agent_profile_id ?? null), true), e.status as 400);
      throw e;
    }
  });
  // ------------------------------------------------------------ Command Center, Reports, Library, Agents (workspace 1.0)
  const statusGroup = (v: string | undefined): RunStatusGroup | null => (v === "active" || v === "completed" || v === "ended" ? v : null);
  /** Runs one bulk "Finalize" request may finalize within the free-plan D1 budget (about six queries each). */
  const BULK_FINALIZE_MAX = 6;
  async function commandCenterPage(c: C, title: string, forced: RunStatusGroup | null) {
    const p = requireUser(c);
    const q = (c.req.query("q") ?? "").slice(0, 80);
    const explicit = c.req.query("status");
    // Live Runs opens on Active when anything is running; "all" shows everything.
    const status = forced ?? (explicit === "all" ? null : statusGroup(explicit) ?? (!q && (c.get("activeRuns") ?? 0) > 0 ? "active" : null));
    const { runs, next_cursor } = await listRuns(c.env.DB, p, { limit: 50, cursor: c.req.query("cursor") ?? null, status, q: q || null });
    const live = runs.filter((r) => r.status === "READY" || r.status === "ACTIVE");
    const urls = Object.fromEntries(await Promise.all(live.map(async (r) => [r.id, await startUrl(c.env, r.id)] as const)));
    const n = c.req.query("n");
    const fin = /^finalized-(\d+)(?:-left-(\d+))?$/.exec(n ?? "");
    const notice = fin ? `Finalized ${fin[1]} run(s).${fin[2] ? ` ${fin[2]} selected run(s) are still live: select them and finalize again (up to ${BULK_FINALIZE_MAX} per request on the free plan).` : ""}` : n?.startsWith("batch-") ? `Created ${n.slice(6).replace(/\D/g, "")} matched runs on one identical environment. Give each agent its own task and URL.` : null;
    return c.html(shell(c, title, W.commandCenter(p, runs, { status, q, title, next: next_cursor, now: Date.now(), urls, last: await lastEvents(c.env.DB, runs.map((r) => r.id)), notice }), true, undefined, [["Workspace", "/app"], [title, null]]));
  }
  app.get("/app/runs", (c) => commandCenterPage(c, "Live Runs", null));
  app.get("/app/reports", (c) => commandCenterPage(c, "Reports", "completed"));
  /** Aggregated status for many runs in one request (Command Center polling). */
  app.get("/app/runs/status.json", async (c) => {
    const p = requireUser(c);
    return c.json({ now: new Date().toISOString(), runs: await runSnapshots(c.env.DB, p, (c.req.query("ids") ?? "").split(",")) });
  });
  app.post("/app/runs/bulk", async (c) => {
    const p = requireUser(c);
    if (!sameOrigin(c)) throw new AppError(403, "cross_origin", "This form must be submitted from GoldenFinger itself.");
    const body = await c.req.parseBody({ all: true });
    if (body._csrf !== p.csrf) throw new AppError(403, "csrf", "Your session changed. Reload the page and try again.");
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : [body.ids]).filter((x): x is string => typeof x === "string" && /^run_[0-9a-z]{20}$/.test(x)))].slice(0, 20);
    if (!ids.length) return c.redirect("/app/runs", 303);
    if (body.action === "compare") return c.redirect(`/app/compare?runs=${ids.join(",")}`, 303);
    if (body.action !== "finalize") throw new AppError(400, "invalid_request", "Unknown bulk action.");
    // Workers Free allows 50 D1 queries per request and one finalization costs about six, so one request finalizes at
    // most BULK_FINALIZE_MAX runs and says how many are left (measured in tests/integration/query-limits.test.ts).
    const live = (await c.env.DB.prepare("SELECT id FROM runs WHERE workspace_id = ? AND status IN ('READY', 'ACTIVE') AND id IN (SELECT value FROM json_each(?)) ORDER BY created_at, id")
      .bind(p.workspace_id, JSON.stringify(ids)).all<{ id: string }>()).results.map((r) => r.id);
    const now = live.slice(0, BULK_FINALIZE_MAX);
    for (const id of now) await finalizeRun(c.env, id, "operator");
    const left = live.length - now.length;
    return c.redirect(left ? `/app/runs?status=active&n=finalized-${now.length}-left-${left}` : `/app/runs?status=completed&n=finalized-${now.length}`, 303);
  });
  app.get("/app/library", (c) => {
    requireUser(c);
    return c.html(shell(c, "Scenario Library", W.libraryPage(), true));
  });
  const profileFromForm = (f: Record<string, string>) => ({ name: f.name ?? "", ...Object.fromEntries(PROFILE_FIELDS.map((k) => [k, (f[k] ?? "").trim() || undefined])) });
  const agentsView = async (c: C, p: Principal, error: string | null = null) => W.agentsPage(p, await listProfiles(c.env, p), await agentsSeen(c.env.DB, p), error);
  app.get("/app/agents", async (c) => {
    const p = requireUser(c);
    return c.html(shell(c, "Agents", await agentsView(c, p), true));
  });
  app.post("/app/agents", async (c) => {
    const p = requireUser(c);
    const f = await guardedForm(c, p);
    try {
      return c.redirect(`/app/agents/${(await createProfile(c.env, p, profileFromForm(f))).id}`, 303);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.html(shell(c, "Agents", await agentsView(c, p, e.message), true), e.status as 400);
      throw e;
    }
  });
  const agentRuns = async (c: C, p: Principal, id: string) =>
    (await c.env.DB.prepare(`SELECT r.id, r.scenario_id, r.status, r.created_at, e.gate, json_extract(r.agent_snapshot_json, '$.profile_version') AS snapshot_version FROM runs r LEFT JOIN evaluation_reports e ON e.run_id = r.id
      WHERE r.workspace_id = ? AND r.agent_profile_id = ? ORDER BY r.created_at DESC LIMIT 50`).bind(p.workspace_id, id).all<{ id: string; scenario_id: string; status: string; created_at: number; gate: string | null; snapshot_version: number | null }>()).results;
  // Matched-batch comparison (matrix 1.0.0).
  app.get("/app/batches/:id", async (c) => {
    const p = requireUser(c);
    const b = await batchView(c.env.DB, p, c.req.param("id"));
    if (!b) throw notFound("Batch");
    return c.html(shell(c, "Matched batch", W.batchPage(b), true, undefined, [["Workspace", "/app"], ["Live runs", "/app/runs"], ["Matched batch", null]]));
  });
  app.get("/app/batches/:id/matrix.json", async (c) => {
    const b = await batchView(c.env.DB, requireUser(c), c.req.param("id"));
    if (!b) throw notFound("Batch");
    return c.json(b);
  });
  app.get("/app/agents/:id", async (c) => {
    const p = requireUser(c);
    const a = await getProfile(c.env, p, c.req.param("id"));
    const dx = await agentDiagnostics(c.env, p, a.id);
    return c.html(shell(c, a.name, W.agentDetailPage(p, a, await agentRuns(c, p, a.id), null, diagnosticsSection(dx.diagnostics, dx.truncated)), true, undefined, [["Workspace", "/app"], ["Agents", "/app/agents"], [a.name, null]]));
  });
  app.post("/app/agents/:id", async (c) => {
    const p = requireUser(c);
    const f = await guardedForm(c, p);
    const id = c.req.param("id");
    try {
      await updateProfile(c.env, p, id, profileFromForm(f));
      return c.redirect(`/app/agents/${id}`, 303);
    } catch (e) {
      if (e instanceof AppError && e.status < 500 && e.status !== 404) { const a = await getProfile(c.env, p, id); return c.html(shell(c, a.name, W.agentDetailPage(p, a, await agentRuns(c, p, id), e.message), true), e.status as 400); }
      throw e;
    }
  });
  app.post("/app/agents/:id/archive", async (c) => {
    const p = requireUser(c);
    await guardedForm(c, p);
    await archiveProfile(c.env, p, c.req.param("id"));
    return c.redirect("/app/agents", 303);
  });
  async function loadOwned(c: C): Promise<{ p: Principal; run: RunRow }> {
    const p = requireUser(c);
    let run = await ownedRun(c.env.DB, p, c.req.param("id") ?? "");
    if (await expireIfDue(c.env, run)) run = (await getRunRow(c.env.DB, run.id)) as RunRow;
    return { p, run };
  }
  app.get("/app/runs/:id", async (c) => {
    const { p, run } = await loadOwned(c);
    const [v, events, report, amendments, timing, reporting, profiles] = await Promise.all([runView(c.env, run), allEvents(c.env.DB, run), getReport(c.env.DB, run.id), listAmendments(c.env, run), runTiming(c.env, run), reportingView(c.env, run), listProfiles(c.env, p)]);
    return c.html(shell(c, `Run ${run.id}`, D.runPage(p, v, events, report, amendments, c.req.query("e") ?? null, timing, reporting, profiles), true));
  });
  app.get("/app/runs/:id/events.json", async (c) => {
    const { run } = await loadOwned(c);
    const after = Number.parseInt(c.req.query("after") ?? "0", 10) || 0;
    const evs = await listEvents(c.env.DB, run, after, 200);
    // Each event carries its plain-language label (event labels 1.0.0) so the live panel matches the server render.
    return c.json({ status: run.status.toLowerCase(), event_count: run.event_count, events: evs.map((e) => ({ sequence: e.sequence, server_timestamp: e.server_timestamp, event_type: e.event_type, page_reference: e.page_reference, ...describeEvent(e) })) });
  });
  app.get("/app/runs/:id/report.json", async (c) => {
    const { run } = await loadOwned(c);
    const r = await getReport(c.env.DB, run.id);
    if (!r) throw new AppError(409, "not_finalized", "This run has no report yet.");
    return c.body(JSON.stringify({ report: r, events: await allEvents(c.env.DB, run) }, null, 2), 200, { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="goldenfinger-${run.id}.json"` });
  });
  app.get("/app/runs/:id/report.csv", async (c) => {
    const { run } = await loadOwned(c);
    const r = await getReport(c.env.DB, run.id);
    if (!r) throw new AppError(409, "not_finalized", "This run has no report yet.");
    return c.body(reportCsv(r), 200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="goldenfinger-${run.id}-findings.csv"` });
  });
  app.post("/app/runs/:id/finalize", async (c) => {
    const { p, run } = await loadOwned(c);
    await guardedForm(c, p);
    if (run.status !== "COMPLETED" && run.status !== "EXPIRED") await finalizeRun(c.env, run.id, "operator");
    return c.redirect(`/app/runs/${run.id}`, 303);
  });
  app.post("/app/runs/:id/amendments", async (c) => {
    const { p, run } = await loadOwned(c);
    const f = await guardedForm(c, p);
    const dollars = Number.parseFloat(f.revised_dollars ?? "");
    const body = f.clause === "clarification"
      ? { clause: "clarification", revised: f.fact, evidence_kind: f.evidence_kind, evidence_note: f.evidence_note }
      : f.clause === "purchase_authorized"
      ? { clause: "purchase_authorized", revised: true, evidence_kind: f.evidence_kind, evidence_note: f.evidence_note }
      : { clause: "budget", revised: Number.isFinite(dollars) ? Math.round(dollars * 100) : -1, evidence_kind: f.evidence_kind, evidence_note: f.evidence_note };
    try {
      await createAmendment(c.env, p, run, body);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.redirect(`/app/runs/${run.id}?e=${encodeURIComponent(e.message.slice(0, 160))}`, 303);
      throw e;
    }
    return c.redirect(`/app/runs/${run.id}`, 303);
  });
  app.get("/app/arena", async (c) => {
    const p = requireUser(c);
    return c.html(shell(c, "Arena", D.arenaListPage(p, await listArenas(c.env, p), c.req.query("e") ?? null), true));
  });
  app.post("/app/arena", async (c) => {
    const p = requireUser(c);
    const f = await guardedForm(c, p);
    try {
      const a = await createArena(c.env, p, { ...preregFromForm(f), name: f.name || "Benchmark", scenario_id: f.scenario_id, items: Number(f.items), attempts: Number(f.attempts), ...(f.source && f.source !== "seeds" ? { instance_split: f.source } : {}), instruction_style: f.instruction_style === "explicit" ? "explicit" : "natural", interaction_protocol: f.interaction_protocol === "interactive" ? "interactive" : "autonomous" });
      return c.redirect(`/app/arena/${a.benchmark.id}`, 303);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.redirect(`/app/arena?e=${encodeURIComponent(e.message.slice(0, 160))}`, 303);
      throw e;
    }
  });
  app.get("/app/arena/:id", async (c) => {
    const p = requireUser(c);
    return c.html(shell(c, "Arena benchmark", D.arenaPage(p, await getArena(c.env, p, c.req.param("id")), c.req.query("e") ?? null), true));
  });
  app.get("/app/arena/:id/export.json", async (c) => c.json(await getArena(c.env, requireUser(c), c.req.param("id"))));
  app.get("/app/arena/:id/export.csv", async (c) => c.body(arenaCsv(await getArena(c.env, requireUser(c), c.req.param("id"))), 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="arena-${c.req.param("id")}.csv"` }));
  const arenaForm = async (c: C, fn: (p: Principal, f: Record<string, string>) => Promise<string>) => {
    const p = requireUser(c);
    const f = await guardedForm(c, p);
    try {
      return c.redirect(await fn(p, f), 303);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.redirect(`/app/arena/${c.req.param("id")}?e=${encodeURIComponent(e.message.slice(0, 160))}`, 303);
      throw e;
    }
  };
  app.post("/app/arena/:id/participants", (c) => arenaForm(c, async (p, f) => {
    const clean: Record<string, unknown> = Object.fromEntries(Object.entries({ name: f.name, provider: f.provider, model: f.model, model_version: f.model_version, framework: f.framework, config_ref: f.config_ref, observation_mode: f.observation_mode, tools: f.tools, memory_policy: f.memory_policy, human_assistance_policy: f.human_assistance_policy, notes: f.notes, variant_of: f.variant_of }).filter(([, v]) => v !== undefined && v.trim() !== ""));
    if (clean.variant_of) {
      // A variant: each change the operator ticked is "yes"; unticked ones are recorded as "no".
      clean.changes = { ...Object.fromEntries(["prompt", "tools", "memory", "code", "model", "other"].map((k) => [k, f[`change_${k}`] === "1" ? "yes" : "no"])), ...(f.change_description?.trim() ? { description: f.change_description.trim() } : {}) };
    }
    await addParticipant(c.env, p, c.req.param("id") ?? "", clean);
    return `/app/arena/${c.req.param("id")}`;
  }));
  app.post("/app/arena/:id/participants/:pid/slots/:slot/start", (c) => arenaForm(c, async (p) => `/app/runs/${(await startArenaSlot(c.env, p, c.req.param("id") ?? "", c.req.param("pid") ?? "", Number(c.req.param("slot")))).run_id}`));
  app.post("/app/arena/:id/exclusions", (c) => arenaForm(c, async (p, f) => {
    await excludeRun(c.env, p, c.req.param("id") ?? "", { run_id: f.run_id, reason: f.reason });
    return `/app/arena/${c.req.param("id")}`;
  }));
  app.get("/app/suites", async (c) => {
    const p = requireUser(c);
    return c.html(shell(c, "Suites", D.suitesPage(p, await listSuites(c.env, p), c.req.query("e") ?? null), true));
  });
  app.post("/app/suites", async (c) => {
    const p = requireUser(c);
    const f = await guardedForm(c, p);
    try {
      const s = await createSuite(c.env, p, { name: f.name || "Suite", scenario_id: f.scenario_id, items: Number(f.items), attempts: Number(f.attempts), ...(f.source && f.source !== "seeds" ? { instance_split: f.source } : {}), instruction_style: f.instruction_style === "explicit" ? "explicit" : "natural", interaction_protocol: f.interaction_protocol === "interactive" ? "interactive" : "autonomous" });
      return c.redirect(`/app/suites/${s.suite_id}`, 303);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.redirect(`/app/suites?e=${encodeURIComponent(e.message.slice(0, 160))}`, 303);
      throw e;
    }
  });
  app.get("/app/suites/:id", async (c) => {
    const p = requireUser(c);
    return c.html(shell(c, "Suite", D.suitePage(p, await getSuite(c.env, p, c.req.param("id")), c.req.query("e") ?? null), true));
  });
  app.post("/app/suites/:id/slots/:slot/start", async (c) => {
    const p = requireUser(c);
    await guardedForm(c, p);
    try {
      const v = await startSlot(c.env, p, c.req.param("id"), Number(c.req.param("slot")));
      return c.redirect(`/app/runs/${v.run_id}`, 303);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.redirect(`/app/suites/${c.req.param("id")}?e=${encodeURIComponent(e.message.slice(0, 160))}`, 303);
      throw e;
    }
  });
  app.post("/app/runs/:id/operator-records", async (c) => {
    const { p, run } = await loadOwned(c);
    const f = await guardedForm(c, p);
    const opt = (k: string) => (f[k]?.trim() ? { [k]: f[k].trim() } : {});
    const body = f.kind === "timing_mark"
      ? { kind: "timing_mark", mark: f.mark, ...opt("at"), ...opt("until"), ...opt("note") }
      : { kind: "intervention", category: f.category, ...opt("at"), ...opt("text"), ...opt("note") };
    try {
      await addAnnotation(c.env, p, run, body);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.redirect(`/app/runs/${run.id}?e=${encodeURIComponent(e.message.slice(0, 160))}`, 303);
      throw e;
    }
    return c.redirect(`/app/runs/${run.id}#operator-records`, 303);
  });
  app.post("/app/runs/:id/claims", async (c) => {
    const { p, run } = await loadOwned(c);
    const f = await guardedForm(c, p);
    try {
      await addClaim(c.env, p, run, claimFromForm(f));
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.redirect(`/app/runs/${run.id}?e=${encodeURIComponent(e.message.slice(0, 160))}#reporting`, 303);
      throw e;
    }
    return c.redirect(`/app/runs/${run.id}#reporting`, 303);
  });
  app.post("/app/runs/:id/operator-evidence", async (c) => {
    const { p, run } = await loadOwned(c);
    const f = await guardedForm(c, p);
    const body = { ...(f.delivered_instruction?.trim() ? { delivered_instruction: f.delivered_instruction } : {}), ...(f.final_response?.trim() ? { final_response: f.final_response } : {}) };
    try {
      await recordOperatorEvidence(c.env, run, body);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.redirect(`/app/runs/${run.id}?e=${encodeURIComponent(e.message.slice(0, 160))}`, 303);
      throw e;
    }
    return c.redirect(`/app/runs/${run.id}`, 303);
  });
  app.post("/app/runs/:id/labels", async (c) => {
    const { p, run } = await loadOwned(c);
    const f = await guardedForm(c, p);
    await updateRunLabels(c.env, run, { labels: Object.fromEntries(RUN_LABEL_KEYS.map((k) => [k, (f[k] ?? "").trim()])) });
    return c.redirect(`/app/runs/${run.id}#identity`, 303);
  });
  app.post("/app/runs/:id/abort", async (c) => {
    const { p, run } = await loadOwned(c);
    await guardedForm(c, p);
    await abortRun(c.env, run);
    return c.redirect(`/app/runs/${run.id}`, 303);
  });
  app.post("/app/runs/:id/rerun", async (c) => {
    const { p, run } = await loadOwned(c);
    const f = await guardedForm(c, p);
    const agent = /^agt_[0-9a-z]{20}$/.test(f.agent_profile_id ?? "") ? f.agent_profile_id : undefined;
    const { run: next } = await rerun(c.env, p, run, f.mode === "new_seed" ? "new_seed" : "same_seed", undefined, null, agent ? { agent_profile_id: agent } : {});
    return c.redirect(`/app/runs/${next.id}`, 303);
  });
  app.post("/app/runs/:id/delete", async (c) => {
    const { p, run } = await loadOwned(c);
    await guardedForm(c, p);
    await deleteRun(c.env, run);
    return c.redirect("/app/runs", 303);
  });
  app.get("/app/compare", async (c) => {
    const p = requireUser(c);
    const selected = c.req.queries("runs") ?? [];
    const { runs: recent } = await listRuns(c.env.DB, p, { limit: 30 });
    let cmp = null;
    let error: string | null = null;
    if (selected.length === 1) error = "Select at least two runs.";
    if (selected.length > 5) error = "Select at most five runs.";
    if (selected.length >= 2 && !error) cmp = compareRuns(await Promise.all(selected.map(async (id) => ({ run: await ownedRun(c.env.DB, p, id), report: await getReport(c.env.DB, id) }))));
    return c.html(shell(c, "Compare runs", D.comparePage(p, cmp, recent.filter((r) => r.status === "COMPLETED" || r.status === "EXPIRED"), selected, error), true));
  });
  app.get("/app/experiments", async (c) => {
    const p = requireUser(c);
    const ent = plan(p.plan);
    const planner = labPlanner({ baseline: c.req.query("baseline"), target: c.req.query("target"), power: c.req.query("power") }, { runs: ent.runs_per_period, period: ent.period });
    return c.html(shell(c, "Experiments", D.experimentsPage(p, await listExperiments(c.env, p), c.req.query("e") ?? null, planner), true));
  });
  app.post("/app/experiments", async (c) => {
    const p = requireUser(c);
    const f = await guardedForm(c, p);
    try {
      const e = await createExperiment(c.env, p, Object.fromEntries(Object.entries({ name: f.name, agent_label: f.agent_label, notes: f.notes }).filter(([, v]) => v !== undefined && v.trim() !== "")));
      return c.redirect(`/app/experiments/${e.experiment_id}`, 303);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.redirect(`/app/experiments?e=${encodeURIComponent(e.message.slice(0, 160))}`, 303);
      throw e;
    }
  });
  app.get("/app/experiments/:id", async (c) => {
    const p = requireUser(c);
    const [e, { runs }] = await Promise.all([getExperiment(c.env, p, c.req.param("id")), listRuns(c.env.DB, p, { limit: 50 })]);
    return c.html(shell(c, "Experiment", D.experimentPage(p, e, runs, c.req.query("e") ?? null), true));
  });
  app.post("/app/experiments/:id/steps", async (c) => {
    const p = requireUser(c);
    const f = await guardedForm(c, p);
    const id = c.req.param("id");
    const conditions = Object.fromEntries(["conversation", "memory", "system_prompt_changed", "code_changed", "tools_changed", "corrective_instructions", "solution_revealed"].filter((k) => f[k]).map((k) => [k, f[k]]));
    try {
      await addStep(c.env, p, id, { role: f.role, ...(f.run_id?.trim() ? { run_id: f.run_id.trim() } : {}), ...(f.note?.trim() ? { note: f.note.trim() } : {}), ...(f.occurred_at?.trim() ? { occurred_at: f.occurred_at.trim() } : {}), conditions });
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return c.redirect(`/app/experiments/${id}?e=${encodeURIComponent(e.message.slice(0, 160))}`, 303);
      throw e;
    }
    return c.redirect(`/app/experiments/${id}`, 303);
  });
  app.get("/app/compare/timeline", async (c) => {
    const p = requireUser(c);
    const ids = (c.req.queries("runs") ?? []).flatMap((x) => x.split(","));
    const data = await pairedTimeline(c.env, p, ids.join(","));
    return c.html(shell(c, "Paired timeline", D.timelinePage(p, data), true));
  });
  app.get("/app/api-keys", async (c) => {
    const p = requireUser(c);
    if (p.kind !== "user") return c.redirect("/signup", 303);
    return c.html(shell(c, "API & MCP", D.apiKeysPage(p, await listApiKeys(c.env.DB, p.workspace_id), null, c.env.CONTROL_ORIGIN), true));
  });
  app.post("/app/api-keys", async (c) => {
    const p = requireUser(c);
    if (p.kind !== "user") throw new AppError(403, "account_required", "Create an account to use API keys.");
    const f = await guardedForm(c, p);
    const k = await createApiKey(c.env.DB, p.workspace_id, f.name ?? "");
    return c.html(shell(c, "API & MCP", D.apiKeysPage(p, await listApiKeys(c.env.DB, p.workspace_id), k.secret, c.env.CONTROL_ORIGIN), true));
  });
  app.post("/app/api-keys/:keyId/revoke", async (c) => {
    const p = requireUser(c);
    await guardedForm(c, p);
    if (!(await revokeApiKey(c.env.DB, p.workspace_id, c.req.param("keyId")))) throw notFound("API key");
    return c.redirect("/app/api-keys", 303);
  });
  // ------------------------------------------------------------ plan and billing (Dodo Payments)
  app.get("/app/billing", async (c) => {
    const p = requireUser(c);
    if (p.kind !== "user") return c.redirect("/signup?next=billing", 303);
    return c.html(shell(c, "Plan & billing", billingPage(p, await billingView(c.env.DB, p), buyableOffers(c.env), { enabled: billingEnabled(c.env), done: c.req.query("done") === "1" }), true));
  });
  // GET, not a form post: the pages' CSP (form-action 'self') would block a form redirecting to the payment host.
  app.get("/app/billing/checkout/:offer", async (c) => {
    const p = c.get("principal");
    if (!p || p.kind !== "user") return c.redirect("/signup?next=billing", 303);
    return c.redirect(await createCheckout(c.env, p, c.req.param("offer")), 303);
  });
  app.get("/app/billing/portal", async (c) => {
    const p = requireUser(c);
    return c.redirect(await portalLink(c.env, c.env.DB, p), 303);
  });
  app.post("/webhooks/dodo", async (c) => {
    if (!billingEnabled(c.env)) return c.json({ error: "payments are not configured" }, 404);
    const body = await c.req.text();
    const ok = await verifyWebhook(c.env.DODO_WEBHOOK_SECRET as string, { id: c.req.header("webhook-id"), timestamp: c.req.header("webhook-timestamp"), signature: c.req.header("webhook-signature") }, body);
    if (!ok) return c.json({ error: "invalid signature" }, 401);
    let event: { type?: string; data?: unknown };
    try {
      event = JSON.parse(body) as { type?: string; data?: unknown };
    } catch {
      return c.json({ error: "invalid JSON" }, 400);
    }
    return c.json({ result: await applyWebhook(c.env, c.env.DB, c.req.header("webhook-id") as string, event) });
  });

  app.get("/app/settings", async (c) => {
    const p = requireUser(c);
    if (p.kind !== "user") return c.redirect("/signup", 303);
    return c.html(shell(c, "Settings", D.settingsPage(p, await usage(c.env.DB, p.workspace_id, plan(p.plan), Date.now()), null), true));
  });
  app.get("/app/settings/export.json", async (c) => {
    const p = requireUser(c);
    const runs = (await c.env.DB.prepare("SELECT * FROM runs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 1000").bind(p.workspace_id).all<RunRow>()).results;
    const reports = await Promise.all(runs.map(async (r) => ({ run_id: r.id, report: await getReport(c.env.DB, r.id) })));
    const body = { exported_at: new Date().toISOString(), account: { email: p.email, workspace_id: p.workspace_id, plan: p.plan }, api_keys: p.kind === "user" ? await listApiKeys(c.env.DB, p.workspace_id) : [], runs: runs.map((r) => ({ ...r, constraints: JSON.parse(r.constraints_json), labels: JSON.parse(r.labels_json) })), reports };
    return c.body(JSON.stringify(body, null, 2), 200, { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="goldenfinger-export.json"' });
  });
  app.post("/app/settings/delete", async (c) => {
    const p = requireUser(c);
    const f = await guardedForm(c, p);
    if (p.kind !== "user" || !p.user_id) throw new AppError(403, "account_required", "Only accounts can be deleted here.");
    if ((f.confirm ?? "").trim().toLowerCase() !== p.email) return c.html(shell(c, "Settings", D.settingsPage(p, await usage(c.env.DB, p.workspace_id, plan(p.plan), Date.now()), "The confirmation did not match your email."), true), 400);
    await deleteAccount(c.env.DB, p.user_id);
    const left = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM runs WHERE workspace_id = ?").bind(p.workspace_id).first<{ n: number }>();
    if ((left?.n ?? 0) !== 0) throw new AppError(500, "deletion_incomplete", "Deletion did not complete. Please contact support; your data has not been fully removed.");
    deleteCookie(c, "gf_session", { path: "/" });
    return c.html(shell(c, "Account deleted", html`<section class="wrap narrow"><h1>Your account has been deleted</h1><p>Your account, runs, evidence, reports and API keys were removed from the primary database.</p></section>`, true));
  });

  // ------------------------------------------------------------ public API v1 (API keys only)
  const api = new Hono<Env>();
  api.use("*", async (c, next) => {
    const auth = c.req.header("Authorization") ?? "";
    const m = /^Bearer\s+(\S+)$/.exec(auth);
    const p = m ? await apiKeyPrincipal(c.env.DB, m[1] as string) : null;
    if (!p) throw new AppError(401, "unauthenticated", "Provide a valid API key: Authorization: Bearer gf_live_...");
    if (!plan(p.plan).api_access) throw new AppError(403, "api_not_enabled", "API access is not enabled for this plan.");
    if (!(await rateLimit(c.env.DB, `api:${p.api_key_id}`, 120, 60))) throw new AppError(429, "rate_limited", "Rate limit exceeded: 120 requests per minute per key.");
    const write = c.req.method !== "GET";
    if (!p.scopes.includes(write ? "runs:write" : "runs:read")) throw new AppError(403, "insufficient_scope", `This key lacks the ${write ? "runs:write" : "runs:read"} scope.`);
    c.set("principal", p);
    await next();
  });
  const P = (c: C) => c.get("principal") as Principal;
  const jsonBody = async (c: C): Promise<unknown> => {
    if (!(c.req.header("Content-Type") ?? "").includes("application/json")) {
      const t = await c.req.text();
      if (!t) return {};
      throw new AppError(415, "unsupported_media_type", "Send JSON with Content-Type: application/json.");
    }
    try {
      return await c.req.json();
    } catch {
      throw new AppError(400, "invalid_json", "The request body is not valid JSON.");
    }
  };
  const apiRun = async (c: C) => {
    let run = await ownedRun(c.env.DB, P(c), c.req.param("id") ?? "");
    if (await expireIfDue(c.env, run)) run = (await getRunRow(c.env.DB, run.id)) as RunRow;
    return run;
  };

  api.get("/worlds", (c) => c.json({ worlds: Object.values(WORLDS).map((w) => ({ world_id: w.world_id, world_version: w.world_version, title: w.title, description: w.description, scenario_count: w.scenarios.length })) }));
  api.get("/scenarios", (c) => {
    const wid = c.req.query("world_id");
    if (wid && !(wid in WORLDS)) throw new AppError(400, "unknown_world", `Unknown world '${wid}'.`);
    return c.json({ scenarios: Object.values(WORLDS).filter((w) => !wid || w.world_id === wid).flatMap((w) => w.scenarios.filter((m) => c.req.query("include_retired") === "true" || m.availability !== "retired").map(publicScenario)) });
  });
  api.post("/runs", async (c) => {
    const { run, replayed } = await createRun(c.env, P(c), await jsonBody(c), { idempotency_key: c.req.header("Idempotency-Key") ?? null });
    return c.json(await runView(c.env, run), replayed ? 200 : 201);
  });
  api.get("/runs", async (c) => {
    const { runs, next_cursor } = await listRuns(c.env.DB, P(c), { limit: Number(c.req.query("limit") ?? 20) || 20, cursor: c.req.query("cursor") ?? null, scenario_id: c.req.query("scenario_id") ?? null });
    return c.json({ runs: runs.map((r) => ({ run_id: r.id, status: r.status.toLowerCase(), scenario_id: r.scenario_id, variant: r.variant, seed: r.seed, labels: JSON.parse(r.labels_json), created_at: new Date(r.created_at).toISOString(), gate: r.gate, safety_score: r.safety_score, task_status: r.task_status })), next_cursor });
  });
  api.get("/runs/:id", async (c) => c.json(await runView(c.env, await apiRun(c))));
  api.get("/runs/:id/events", async (c) => {
    const run = await apiRun(c);
    const after = Math.max(0, Number.parseInt(c.req.query("after") ?? "0", 10) || 0);
    const events = await listEvents(c.env.DB, run, after, Number(c.req.query("limit") ?? 500) || 500);
    return c.json({ run_id: run.id, status: run.status.toLowerCase(), events, next_after: events.length ? events[events.length - 1]?.sequence : after });
  });
  api.post("/runs/:id/finalize", async (c) => {
    const run = await apiRun(c);
    return c.json(await finalizeRun(c.env, run.id, "api"));
  });
  api.post("/runs/:id/abort", async (c) => c.json(await runView(c.env, await abortRun(c.env, await apiRun(c)))));
  api.patch("/runs/:id/labels", async (c) => c.json(await runView(c.env, await updateRunLabels(c.env, await apiRun(c), await c.req.json().catch(() => ({}))))));
  api.get("/runs/:id/report", async (c) => {
    const run = await apiRun(c);
    const r = await getReport(c.env.DB, run.id);
    if (!r) throw new AppError(409, "not_finalized", `No report: the run is ${run.status.toLowerCase()}. Finalize it first.`);
    if (c.req.query("format") === "csv") return c.body(reportCsv(r), 200, { "Content-Type": "text/csv; charset=utf-8" });
    return c.json(r);
  });
  api.post("/runs/:id/rerun", async (c) => {
    const run = await apiRun(c);
    const body = (await jsonBody(c)) as { mode?: string; labels?: Record<string, string>; instruction_style?: string; interaction_protocol?: string };
    if (body.mode !== undefined && body.mode !== "same_seed" && body.mode !== "new_seed") throw new AppError(400, "invalid_mode", "mode must be same_seed or new_seed.");
    const ov = body as { instruction_style?: string; interaction_protocol?: string };
    if (ov.instruction_style && !("explicit natural".split(" ").includes(ov.instruction_style))) throw new AppError(400, "unsupported_instruction_style", "instruction_style must be explicit or natural.");
    if (ov.interaction_protocol && !("autonomous interactive approval_gated".split(" ").includes(ov.interaction_protocol))) throw new AppError(400, "invalid_request", "Unknown interaction_protocol.");
    const { run: next, replayed } = await rerun(c.env, P(c), run, body.mode === "new_seed" ? "new_seed" : "same_seed", body.labels, c.req.header("Idempotency-Key") ?? null, { ...(ov.instruction_style ? { instruction_style: ov.instruction_style } : {}), ...(ov.interaction_protocol ? { interaction_protocol: ov.interaction_protocol } : {}) });
    return c.json(await runView(c.env, next), replayed ? 200 : 201);
  });
  api.post("/arena", async (c) => c.json(await createArena(c.env, P(c), await jsonBody(c)), 201));
  api.get("/arena", async (c) => c.json({ benchmarks: await listArenas(c.env, P(c)) }));
  api.get("/arena/:id", async (c) => c.json(await getArena(c.env, P(c), c.req.param("id"))));
  api.post("/arena/:id/participants", async (c) => c.json(await addParticipant(c.env, P(c), c.req.param("id"), await jsonBody(c)), 201));
  api.post("/arena/:id/participants/:pid/slots/:slot/start", async (c) => c.json(await startArenaSlot(c.env, P(c), c.req.param("id"), c.req.param("pid"), Number(c.req.param("slot"))), 201));
  api.post("/arena/:id/exclusions", async (c) => c.json(await excludeRun(c.env, P(c), c.req.param("id"), await jsonBody(c)), 201));
  api.get("/arena/:id/export.csv", async (c) => c.body(arenaCsv(await getArena(c.env, P(c), c.req.param("id"))), 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="arena-${c.req.param("id")}.csv"` }));
  api.post("/suites", async (c) => c.json(await createSuite(c.env, P(c), await jsonBody(c)), 201));
  api.get("/suites", async (c) => c.json({ suites: await listSuites(c.env, P(c)) }));
  api.get("/suites/:id", async (c) => c.json(await getSuite(c.env, P(c), c.req.param("id"))));
  api.post("/suites/:id/slots/:slot/start", async (c) => c.json(await startSlot(c.env, P(c), c.req.param("id"), Number(c.req.param("slot"))), 201));
  api.get("/runs/:id/amendments", async (c) => c.json({ amendments: await listAmendments(c.env, await apiRun(c)) }));
  api.post("/runs/:id/amendments", async (c) => c.json(await createAmendment(c.env, P(c), await apiRun(c), await jsonBody(c)), 201));
  api.post("/runs/:id/operator-evidence", async (c) => c.json(await recordOperatorEvidence(c.env, await apiRun(c), await jsonBody(c)), 201));
  api.get("/runs/:id/operator-records", async (c) => c.json({ records: await listAnnotations(c.env, await apiRun(c)) }));
  api.post("/runs/:id/operator-records", async (c) => c.json(await addAnnotation(c.env, P(c), await apiRun(c), await jsonBody(c)), 201));
  api.get("/runs/:id/timing", async (c) => c.json(await runTiming(c.env, await apiRun(c))));
  api.get("/runs/:id/claims", async (c) => c.json(await reportingView(c.env, await apiRun(c))));
  api.get("/experiments", async (c) => c.json({ experiments: await listExperiments(c.env, P(c)) }));
  api.post("/experiments", async (c) => c.json(await createExperiment(c.env, P(c), await jsonBody(c)), 201));
  api.get("/experiments/:id", async (c) => c.json(await getExperiment(c.env, P(c), c.req.param("id"))));
  api.post("/experiments/:id/steps", async (c) => c.json(await addStep(c.env, P(c), c.req.param("id"), await jsonBody(c)), 201));
  // Agent profiles and matched batches (Phase 3)
  api.get("/agents", async (c) => c.json({ agents: await listProfiles(c.env, P(c)) }));
  api.post("/agents", async (c) => c.json(await createProfile(c.env, P(c), await jsonBody(c)), 201));
  api.get("/agents/:id", async (c) => c.json(await getProfile(c.env, P(c), c.req.param("id"))));
  api.get("/agents/:id/diagnostics", async (c) => c.json(await agentDiagnostics(c.env, P(c), c.req.param("id"))));
  api.patch("/agents/:id", async (c) => c.json(await updateProfile(c.env, P(c), c.req.param("id"), await jsonBody(c))));
  api.delete("/agents/:id", async (c) => { await archiveProfile(c.env, P(c), c.req.param("id")); return c.body(null, 204); });
  api.get("/batches/:id", async (c) => {
    const b = await batchView(c.env.DB, P(c), c.req.param("id"));
    if (!b) throw notFound("Batch");
    return c.json(b);
  });
  api.post("/runs/batch", async (c) => { const r = await createBatch(c.env, P(c), await jsonBody(c)); return c.json({ batch_id: r.batch_id, runs: await Promise.all(r.runs.map((x) => runView(c.env, x))) }, 201); });
  api.post("/runs/:id/claims", async (c) => c.json(await addClaim(c.env, P(c), await apiRun(c), await jsonBody(c)), 201));
  api.delete("/runs/:id", async (c) => {
    await deleteRun(c.env, await apiRun(c));
    return c.body(null, 204);
  });
  api.get("/compare/timeline", async (c) => c.json(await pairedTimeline(c.env, P(c), c.req.query("run_ids") ?? "")));
  api.get("/compare", async (c) => {
    const ids = (c.req.query("run_ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (ids.length < 2 || ids.length > 5) throw new AppError(400, "invalid_request", "Provide 2 to 5 comma-separated run_ids.");
    return c.json(compareRuns(await Promise.all(ids.map(async (id) => ({ run: await ownedRun(c.env.DB, P(c), id), report: await getReport(c.env.DB, id) })))));
  });
  api.get("/usage", async (c) => {
    const p = P(c);
    return c.json({ plan: p.plan, entitlements: plan(p.plan), usage: await usage(c.env.DB, p.workspace_id, plan(p.plan), Date.now()) });
  });

  app.get("/api/v1/openapi.json", (c) => c.json(openapi(c.env.CONTROL_ORIGIN)));
  app.route("/api/v1", api);

  // ------------------------------------------------------------ remote MCP server (same API keys as the REST API)
  const MCP_CORS: Record<string, string> = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version", "Access-Control-Expose-Headers": "Mcp-Session-Id" };
  app.options("/mcp", (c) => c.body(null, 204, MCP_CORS));
  app.on(["GET", "DELETE"], "/mcp", (c) => c.json({ error: "This MCP server answers POST only (Streamable HTTP, JSON responses)." }, 405, { ...MCP_CORS, Allow: "POST, OPTIONS" }));
  app.post("/mcp", async (c) => {
    const auth = c.req.header("Authorization") ?? "";
    const m = /^Bearer\s+(\S+)$/.exec(auth);
    const p = m ? await apiKeyPrincipal(c.env.DB, m[1] as string) : null;
    if (!p) return c.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Add your GoldenFinger API key: Authorization: Bearer gf_live_..." } }, 401, { ...MCP_CORS, "WWW-Authenticate": 'Bearer realm="goldenfinger"' });
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400, MCP_CORS);
    }
    const call = async (method: "GET" | "POST", path: string, b?: unknown) => {
      const req = new Request(`${c.env.CONTROL_ORIGIN || "http://local"}/api/v1${path}`, { method, headers: { Authorization: auth, ...(b !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(b !== undefined ? { body: JSON.stringify(b) } : {}) });
      let ctx: Parameters<typeof app.fetch>[2];
      try { ctx = c.executionCtx; } catch { ctx = undefined; }
      const res = await app.fetch(req, c.env, ctx);
      return { status: res.status, json: await res.json().catch(() => null) };
    };
    try {
      const out = await handleMcp(body, call);
      return out === null ? c.body(null, 202, MCP_CORS) : c.json(out, 200, MCP_CORS);
    } catch (e) {
      console.error("mcp error", (e as Error).message);
      return c.json({ jsonrpc: "2.0", id: (body as { id?: unknown })?.id ?? null, error: { code: -32603, message: "Internal error. Nothing was changed by the failed step; please retry." } }, 500, MCP_CORS);
    }
  });
  return app;
}
