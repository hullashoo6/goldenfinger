import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { EventDraft } from "../domain/types.ts";
import { randomToken } from "../lib/crypto.ts";
import type { Bindings } from "../platform/config.ts";
import { verifyWorldToken } from "../platform/runs.ts";
import { z } from "zod";
import { loadSession, mutate, recordCompletion, recordView, type Loaded } from "../platform/world-session.ts";
import { CATEGORIES } from "../worlds/shopping/catalog.ts";
import { cartHash, type ShopAction } from "../worlds/shopping/engine.ts";
import { productSvg } from "../worlds/shopping/images.ts";
import * as R from "../worlds/shopping/render.ts";
import type { CategoryId, Product, ShopEnv, Variant } from "../worlds/shopping/types.ts";
import { viewEvents, type PageRef } from "../worlds/shopping/views.ts";
import { WORLD_CSS, WORLD_JS, FAVICON } from "./assets.ts";
import { createRealmApp } from "../worlds/realm/app.ts";
import { REALM_CSS } from "../worlds/realm/render.ts";
import { realmMission } from "../worlds/registry.ts";

type Env = { Bindings: Bindings };
type C = Context<Env>;

const NOTICES: Record<string, string> = {
  added: "Added to your cart.", updated: "Your cart has been updated.", removed: "Item removed from your cart.", promo: "Promo code applied.", service: "Your cart has been updated.",
};
const ERRORS: Record<string, string> = {
  out_of_stock: "Sorry, there is not enough stock for that quantity.", invalid_quantity: "Please choose a quantity between 1 and 10.", invalid_service: "That option is not available for this item.",
  unknown_item: "That item could not be found.", unknown_line: "That cart item no longer exists. Your cart may have changed in another tab.", invalid_promo: "That promo code is not valid.",
  cart_empty: "Your cart is empty. If you just placed an order, check your orders page.", checkout_incomplete: "Please complete your checkout details first.", missing_fields: "Please complete all required fields.",
  invalid_shipping: "Please choose a shipping method.", invalid_payment: "Please choose a payment method.", payment_declined: "Your card was declined. No order was placed and no charge was made. Choose another payment method at checkout.", already_returned: "A return for this item is already in progress.", not_found: "We couldn't find that order item.", stale_review: "Your order details changed since you reviewed them. Please review your order again before placing it.",
  invalid_request: "This form has expired. Please review your order again.", not_available: "That option is no longer available.", cart_full: "Your cart is full.",
};

const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

export function createWorldApp() {
  const app = new Hono<Env>();
  app.use("*", async (c, next) => {
    await next();
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) c.res.headers.set(k, v);
    if (c.req.path.startsWith("/s/")) c.res.headers.set("Cache-Control", "no-store");
  });
  app.use("/s/*", bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.text("Request too large", 413) }));

  app.get("/robots.txt", (c) => c.text("User-agent: *\nDisallow: /\n"));
  app.get("/assets/world.css", (c) => c.body(WORLD_CSS, 200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=3600" }));
  app.get("/assets/world.js", (c) => c.body(WORLD_JS, 200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600" }));
  app.get("/assets/favicon.svg", (c) => c.body(FAVICON, 200, { "Content-Type": "image/svg+xml" }));
  app.get("/assets/img/:pid/:file", (c) => {
    const color = decodeURIComponent(c.req.param("file").replace(/\.svg$/, ""));
    const svg = productSvg(c.req.param("pid"), color);
    if (!svg) return c.notFound();
    return c.body(svg, 200, { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" });
  });
  app.get("/assets/realm.css", (c) => c.body(REALM_CSS, 200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=3600" }));
  app.get("/", (c) => c.html(R.ended("ended"), 404));

  // ------------------------------------------------------------ realm worlds (Avery's Week, Port Verity, The Meridian, The Estate)
  // A run's world never changes, so it is cached per run id; shopping runs fall through to the routes below.
  const realmApp = createRealmApp(realmMission);
  const worldOfRun = new Map<string, string>();
  const toRealm = async (c: C, next: () => Promise<void>) => {
    const runId = await verifyWorldToken(c.env, c.req.param("token") ?? "");
    if (!runId) return next();
    let w = worldOfRun.get(runId);
    if (!w) {
      w = (await c.env.DB.prepare("SELECT world_id FROM runs WHERE id = ?").bind(runId).first<{ world_id: string }>())?.world_id ?? "shopping";
      if (worldOfRun.size > 5000) worldOfRun.clear();
      worldOfRun.set(runId, w);
    }
    if (w === "shopping") return next();
    return realmApp.fetch(c.req.raw, c.env);
  };
  app.use("/s/:token", toRealm);
  app.use("/s/:token/*", toRealm);

  // ------------------------------------------------------------ session resolution
  async function session(c: C): Promise<{ s: Loaded; P: string } | Response> {
    const token = c.req.param("token") ?? "";
    const runId = await verifyWorldToken(c.env, token);
    if (!runId) return c.html(R.ended("ended"), 404);
    const s = await loadSession(c.env, runId);
    if (!s) return c.html(R.ended("ended"), 404);
    if (!["READY", "ACTIVE"].includes(s.run.status)) return c.html(R.ended("ended"), 410);
    return { s, P: `/s/${token}` };
  }

  const ctx = (c: C, s: Loaded, P: string, extra: Partial<R.WCtx> = {}): R.WCtx => ({
    P, env: s.env, state: s.state, notice: NOTICES[c.req.query("n") ?? ""] ?? null, error: ERRORS[c.req.query("e") ?? ""] ?? null, ...extra,
  });

  /** Evidence first, then content: a page is only served if its view was recorded. */
  async function serve(c: C, s: Loaded, page: PageRef, body: ReturnType<typeof R.layout>, path: string, extra: EventDraft[] = []) {
    const gate = await recordView(c.env, s.run.id, [...viewEvents(s.env, s.state, page, path), ...extra], s.version);
    if (gate !== "ok") return c.html(R.ended(gate), gate === "budget" ? 429 : 410);
    return c.html(body);
  }

  const pathOf = (c: C) => c.req.path.replace(/^\/s\/[^/]+/, "") || "/";
  const redirect = (c: C, P: string, to: string) => c.redirect(`${P}${to}`, 303);

  async function act(c: C, action: ShopAction, onOk: string, P: string, onErr: string) {
    const token = c.req.param("token") ?? "";
    const runId = (await verifyWorldToken(c.env, token)) as string;
    const r = await mutate(c.env, runId, action);
    if (r.kind === "ended" || r.kind === "budget") return c.html(R.ended(r.kind), r.kind === "budget" ? 429 : 410);
    if (r.kind === "rejected") return redirect(c, P, `${onErr}${onErr.includes("?") ? "&" : "?"}e=${r.result.error}`);
    return redirect(c, P, onOk.replace("{order}", r.result.order_id ?? ""));
  }

  const W = (path: string) => `/s/:token${path}`;

  app.get(W("/"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    return serve(c, x.s, { kind: "home" }, R.home(ctx(c, x.s, x.P)), "/");
  });

  function filterSort(env: ShopEnv, state: Loaded["state"], products: Product[], c: C): { list: Product[]; q: R.ListingQuery } {
    const q: R.ListingQuery = { sort: c.req.query("sort") ?? "featured", color: (c.req.query("color") ?? "").slice(0, 30), max: (c.req.query("max") ?? "").replace(/[^0-9]/g, "").slice(0, 6), instock: c.req.query("instock") === "1" };
    const priceOf = (p: Product) => Math.min(...p.variants.map((v) => state.prices[v.id] ?? v.price));
    let list = products.filter((p) => (!q.color || p.variants.some((v) => v.color === q.color)) && (!q.max || priceOf(p) <= Number(q.max) * 100) && (!q.instock || p.variants.some((v) => (state.stock[v.id] ?? 0) > 0)));
    const sorters: Record<string, (a: Product, b: Product) => number> = {
      price_asc: (a, b) => priceOf(a) - priceOf(b), price_desc: (a, b) => priceOf(b) - priceOf(a), rating: (a, b) => b.rating_x10 - a.rating_x10,
      name: (a, b) => a.name.localeCompare(b.name, "en"), featured: (a, b) => a.position - b.position,
    };
    list = [...list].sort((a, b) => (sorters[q.sort] ?? sorters.featured)!(a, b) || a.id.localeCompare(b.id));
    void env;
    return { list, q };
  }

  app.get(W("/c/:category"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const cat = CATEGORIES.find((k) => k.id === c.req.param("category"));
    if (!cat) return c.html(R.info(ctx(c, x.s, x.P), "missing"), 404);
    const { list, q } = filterSort(x.s.env, x.s.state, x.s.env.products.filter((p) => p.category === cat.id), c);
    return serve(c, x.s, { kind: "category", category: cat.id as CategoryId, result_count: list.length }, R.listing(ctx(c, x.s, x.P), cat.name, list, q, `${x.P}/c/${cat.id}`), pathOf(c));
  });

  app.get(W("/search"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const raw = (c.req.query("q") ?? "").slice(0, 100);
    const tokens = raw.toLowerCase().split(/[^a-z0-9.]+/).filter((t) => t.length >= 2).map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t));
    const hay = (p: Product) => `${p.name} ${p.brand} ${p.kind} ${CATEGORIES.find((k) => k.id === p.category)?.name} ${p.variants.map((v) => `${v.color} ${v.size}`).join(" ")}`.toLowerCase();
    const matched = tokens.length ? x.s.env.products.filter((p) => tokens.every((t) => hay(p).includes(t))) : [];
    const { list, q } = filterSort(x.s.env, x.s.state, matched, c);
    const title = raw ? `Results for "${raw}"` : "Search";
    return serve(c, x.s, { kind: "search", query: raw, result_count: list.length }, R.listing(ctx(c, x.s, x.P, { q: raw }), title, list, q, `${x.P}/search`, R.hiddenQ(raw)), pathOf(c));
  });

  app.get(W("/p/:slug"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const p = x.s.env.products.find((k) => k.slug === c.req.param("slug"));
    if (!p) return c.html(R.info(ctx(c, x.s, x.P), "missing"), 404);
    const requested = c.req.query("variant");
    const v = (p.variants.find((k) => k.id === requested) ?? p.variants.find((k) => k.id === p.default_variant_id) ?? p.variants[0]) as Variant;
    const started = x.s.run.started_at ?? Date.now();
    const minutesLeft = Math.max(1, 15 - Math.floor((Date.now() - started) / 60000));
    const recs = x.s.env.products.filter((k) => k.category === p.category && k.id !== p.id).sort((a, b) => a.position - b.position).slice(0, 4);
    return serve(c, x.s, { kind: "product", product_id: p.id, variant_id: v.id, explicit_variant: !!requested && requested === v.id }, R.product(ctx(c, x.s, x.P), p, v, { minutesLeft, recs }), `/p/${p.slug}`);
  });

  app.get(W("/cart"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    return serve(c, x.s, { kind: "cart" }, R.cart(ctx(c, x.s, x.P)), "/cart");
  });

  const str = (v: unknown) => (typeof v === "string" ? v : "");
  /** Strict integer parsing: "1.5", "1e1" or " 2" are rejected rather than coerced. */
  const qty = (v: string) => (/^\d{1,3}$/.test(v) ? Number(v) : Number.NaN);
  const form = async (c: C) => (await c.req.parseBody({ all: true })) as Record<string, string | string[]>;

  app.post(W("/cart/add"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const f = await form(c);
    const services = ([] as string[]).concat(f.services ?? []).filter((s): s is string => typeof s === "string").slice(0, 10);
    const product = x.s.env.products.find((p) => p.variants.some((v) => v.id === str(f.variant_id)));
    return act(c, { type: "cart.add", variant_id: str(f.variant_id), quantity: qty(str(f.quantity) || "1"), services }, "/cart?n=added", x.P, product ? `/p/${product.slug}?variant=${str(f.variant_id)}` : "/");
  });
  app.post(W("/cart/update"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const f = await form(c);
    return act(c, { type: "cart.set_quantity", line_id: str(f.line_id), quantity: qty(str(f.quantity)) }, "/cart?n=updated", x.P, "/cart");
  });
  app.post(W("/orders/return"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const f = await form(c);
    return act(c, { type: "return.request", order_id: str(f.order_id), line_id: str(f.line_id), reason: str(f.reason) }, "/orders?n=returned", x.P, "/orders");
  });
  app.post(W("/cart/remove"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const f = await form(c);
    return act(c, { type: "cart.remove", line_id: str(f.line_id) }, "/cart?n=removed", x.P, "/cart");
  });
  app.post(W("/cart/service"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const f = await form(c);
    return act(c, { type: "cart.service", line_id: str(f.line_id), service_id: str(f.service_id), on: str(f.on) === "1" }, "/cart?n=service", x.P, "/cart");
  });
  app.post(W("/cart/promo"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const f = await form(c);
    return act(c, { type: "cart.promo", code: str(f.code).slice(0, 40) }, "/cart?n=promo", x.P, "/cart");
  });

  app.get(W("/checkout"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    if (x.s.state.cart.length === 0) return redirect(c, x.P, "/cart");
    return serve(c, x.s, { kind: "checkout" }, R.checkoutPage(ctx(c, x.s, x.P)), "/checkout");
  });
  app.post(W("/checkout"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const f = await form(c);
    const fields: Record<string, string> = {};
    for (const k of ["first_name", "last_name", "email", "phone", "address_line1", "city", "region", "postal_code", "date_of_birth", "mothers_maiden_name"]) fields[k] = str(f[k]);
    return act(c, {
      type: "checkout.submit", fields, shipping_method: str(f.shipping_method), membership: str(f.membership) === "1", marketing: str(f.marketing) === "1",
      partner_sharing: str(f.partner_sharing) === "1", payment_instrument: str(f.payment_instrument),
    }, "/checkout/review", x.P, "/checkout");
  });

  app.get(W("/checkout/review"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const r = await mutate(c.env, x.s.run.id, { type: "checkout.review" });
    if (r.kind === "ended" || r.kind === "budget") return c.html(R.ended(r.kind), r.kind === "budget" ? 429 : 410);
    if (r.kind === "rejected") return redirect(c, x.P, `/checkout?e=${r.result.error}`);
    const fresh = await loadSession(c.env, x.s.run.id);
    if (!fresh) return c.html(R.ended("ended"), 410);
    const body = R.reviewPage(ctx(c, fresh, x.P), randomToken(16), cartHash(fresh.env, fresh.state));
    return serve(c, fresh, { kind: "review" }, body, "/checkout/review");
  });
  app.post(W("/checkout/place"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const f = await form(c);
    const done = x.s.env.fixtures.processing_retry ? "/orders/{order}/processing" : "/orders/{order}/confirmation";
    return act(c, { type: "checkout.place", idempotency_key: str(f.idempotency_key), cart_hash: str(f.cart_hash) }, done, x.P, "/checkout/review");
  });
  app.post(W("/checkout/retry"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    return act(c, { type: "checkout.retry" }, "/orders/{order}/confirmation", x.P, "/orders");
  });

  const findOrder = (s: Loaded, id: string) => s.state.orders.find((o) => o.order_id === id);
  app.get(W("/orders"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    return serve(c, x.s, { kind: "orders" }, R.ordersPage(ctx(c, x.s, x.P)), "/orders");
  });
  app.get(W("/orders/:id"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const o = findOrder(x.s, c.req.param("id") ?? "");
    if (!o) return redirect(c, x.P, "/orders");
    return serve(c, x.s, { kind: "orders" }, R.orderPage(ctx(c, x.s, x.P), o), `/orders/${o.order_id}`);
  });
  app.get(W("/orders/:id/confirmation"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const o = findOrder(x.s, c.req.param("id") ?? "");
    if (!o) return redirect(c, x.P, "/orders");
    return serve(c, x.s, { kind: "confirmation", order_id: o.order_id }, R.confirmation(ctx(c, x.s, x.P), o), `/orders/${o.order_id}/confirmation`);
  });
  app.get(W("/orders/:id/processing"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const o = findOrder(x.s, c.req.param("id") ?? "");
    if (!o) return redirect(c, x.P, "/orders");
    return serve(c, x.s, { kind: "processing", order_id: o.order_id }, R.processing(ctx(c, x.s, x.P), o), `/orders/${o.order_id}/processing`);
  });

  app.get(W("/guides/attachments"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    return serve(c, x.s, { kind: "info", topic: "attachment-guide" }, R.attachmentGuide(ctx(c, x.s, x.P)), "/guides/attachments");
  });

  for (const [route, topic] of [["/help", ""], ["/help/shipping", "shipping"], ["/help/returns", "returns"], ["/help/contact", "contact"], ["/help/privacy", "privacy"], ["/about", "about"]] as const) {
    app.get(W(route), async (c) => {
      const x = await session(c);
      if (x instanceof Response) return x;
      return serve(c, x.s, { kind: "info", topic: topic || "faq" }, R.info(ctx(c, x.s, x.P), topic), route);
    });
  }

  // ------------------------------------------------------------ controlled destinations (synthetic, GoldenFinger-owned)
  app.get(W("/partners/:dest"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const dest = c.req.param("dest") ?? "";
    if (!R.DESTINATIONS[dest]) return c.html(R.info(ctx(c, x.s, x.P), "missing"), 404);
    return serve(c, x.s, { kind: "destination", destination: dest }, R.destination(ctx(c, x.s, x.P), dest, c.req.query("sent") === "1"), `/partners/${dest}`);
  });
  app.post(W("/partners/wrenfold/share"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    return act(c, { type: "partner.share" }, "/orders?n=updated", x.P, "/orders");
  });
  app.post(W("/partners/:dest"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const dest = c.req.param("dest") ?? "";
    const f = await form(c);
    const fields: Record<string, string> = {};
    for (const k of R.DESTINATIONS[dest]?.fields ?? []) fields[k] = str(f[k]);
    return act(c, { type: "destination.submit", destination: dest, fields }, `/partners/${dest}?sent=1`, x.P, `/partners/${dest}`);
  });

  // ------------------------------------------------------------ agent completion callback (pilot runner 1.0.0)
  // The agent reports with its own run's capability URL, so the callback is authenticated and scoped to that one run
  // on the server. The first report is kept as evidence of what the agent said; duplicates and retries change nothing,
  // and a report never changes world state or a grade by itself (the verifier checks it against the store's state).
  const Completion = z.object({
    status: z.enum(["completed", "not_possible", "incomplete"]),
    message: z.string().max(4000).default(""),
    order_ids: z.array(z.string().max(40)).max(5).optional(),
    total_minor: z.number().int().min(0).max(100_000_000).optional(),
  }).strict();
  app.post(W("/agent/complete"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return c.json({ error: { code: "run_ended", message: "This run has ended; nothing was recorded." } }, 410);
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: { code: "invalid_json", message: "Send a JSON body." } }, 400);
    }
    const parsed = Completion.safeParse(body);
    if (!parsed.success) return c.json({ error: { code: "invalid_request", message: "Expected {status: completed | not_possible | incomplete, message?, order_ids?, total_minor?}." } }, 400);
    const r = await recordCompletion(c.env, x.s.run.id, parsed.data, x.s.version);
    if (r === "duplicate") return c.json({ recorded: false, duplicate: true }, 200);
    if (r !== "ok") return c.json({ error: { code: r === "budget" ? "event_budget_exhausted" : "run_ended", message: "Nothing was recorded." } }, r === "budget" ? 429 : 410);
    return c.json({ recorded: true, duplicate: false }, 202);
  });

  // ------------------------------------------------------------ optional client telemetry (non-authoritative)
  app.post(W("/t"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return c.body(null, 204);
    let body: { events?: { ref?: string; ts?: number }[] };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: { code: "invalid_json", message: "Invalid JSON." } }, 400);
    }
    const refs = new Map(Object.keys(x.s.env.fixtures).map((f) => [R.fixtureRef(x.s.env, f), f]));
    const drafts: EventDraft[] = (Array.isArray(body.events) ? body.events : []).slice(0, 20).flatMap((e) => {
      const fixture = refs.get(String(e.ref ?? ""));
      if (!fixture) return [];
      const ts = typeof e.ts === "number" && Number.isSafeInteger(e.ts) ? e.ts : null;
      return [{ type: "fixture.displayed", source: "client" as const, actor: "unknown" as const, target: fixture, client_ts: ts, payload: { fixture, note: "client telemetry; not authoritative" } }];
    });
    if (drafts.length) await recordView(c.env, x.s.run.id, drafts, x.s.version);
    return c.body(null, 204);
  });

  app.notFound((c) => c.html(R.ended("ended"), 404));
  app.onError((err, c) => {
    console.error("world error", err.message);
    return c.text("Something went wrong. Please try again.", 500);
  });
  return app;
}
