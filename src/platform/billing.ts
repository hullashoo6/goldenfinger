/**
 * Payments through Dodo Payments (merchant of record). Hosted checkout, a customer portal for changes and
 * cancellation, and webhooks (Standard Webhooks signatures) as the only source of truth for what was paid.
 * On only when DODO_API_KEY, DODO_WEBHOOK_SECRET and DODO_PRODUCTS are set (docs/deployment/payments.md).
 * The prices shown on the site live in OFFERS below; the amount actually charged is the Dodo product's price,
 * so keep the two equal.
 */
import type { Db } from "../lib/db.ts";
import type { Principal } from "./auth.ts";
import { AppError, type Bindings } from "./config.ts";
import type { PlanId } from "./entitlements.ts";

export type OfferId = "developer" | "team" | "pilot";
export interface Offer { id: OfferId; name: string; price: string; per: string; kind: "subscription" | "one_time"; plan: PlanId | null; points: string[] }

export const OFFERS: Offer[] = [
  { id: "developer", name: "Developer", price: "$29", per: "a month", kind: "subscription", plan: "developer", points: ["1,000 tests a month", "10 tests at once", "Reports kept 90 days", "API and MCP"] },
  { id: "team", name: "Team", price: "$199", per: "a month", kind: "subscription", plan: "team", points: ["5,000 tests a month", "25 tests at once", "Reports kept 180 days", "API and MCP"] },
  { id: "pilot", name: "Checkout QA pilot", price: "$2,000", per: "one time", kind: "one_time", plan: null, points: ["12 checkout cases run on your agent", "A full report, then one rerun after your fixes", "Two calls with us"] },
];
export const offer = (id: string) => OFFERS.find((o) => o.id === id) ?? null;

function products(b: Bindings): Partial<Record<OfferId, string>> {
  try {
    const j = JSON.parse(b.DODO_PRODUCTS ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(j).filter(([k, v]) => offer(k) && typeof v === "string" && /^[A-Za-z0-9_-]{3,80}$/.test(v))) as Partial<Record<OfferId, string>>;
  } catch {
    return {};
  }
}
export const billingEnabled = (b: Bindings) => Boolean(b.DODO_API_KEY && b.DODO_WEBHOOK_SECRET && Object.keys(products(b)).length);
/** Offers that can be bought right now (configured in Dodo). */
export const buyableOffers = (b: Bindings) => (billingEnabled(b) ? OFFERS.filter((o) => products(b)[o.id]) : []);
const apiBase = (b: Bindings) => (b.DODO_MODE === "live" ? "https://live.dodopayments.com" : "https://test.dodopayments.com");

type Call = (b: Bindings, method: "POST", path: string, body: unknown) => Promise<{ status: number; json: any }>;
const realCall: Call = async (b, method, path, body) => {
  const res = await fetch(`${apiBase(b)}${path}`, { method, headers: { Authorization: `Bearer ${b.DODO_API_KEY as string}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
};
let call: Call = realCall;
/** Tests replace the network call to Dodo. */
export const billingTesting = { setCall: (fn: Call) => { call = fn; }, reset: () => { call = realCall; } };

/** Creates a hosted checkout for one offer and returns its URL. */
export async function createCheckout(b: Bindings, p: Principal, offerId: string): Promise<string> {
  const o = offer(offerId);
  const productId = o ? products(b)[o.id] : undefined;
  if (!billingEnabled(b) || !o || !productId) throw new AppError(404, "not_available", "That plan cannot be bought yet.");
  if (p.kind !== "user" || !p.email) throw new AppError(403, "account_required", "Sign in to buy a plan.");
  const r = await call(b, "POST", "/checkouts", {
    product_cart: [{ product_id: productId, quantity: 1 }], customer: { email: p.email },
    return_url: `${b.CONTROL_ORIGIN}/app/billing?done=1`, cancel_url: `${b.CONTROL_ORIGIN}/pricing`,
    metadata: { workspace_id: p.workspace_id, offer: o.id },
  });
  const url = r.json?.checkout_url;
  if (r.status >= 300 || typeof url !== "string" || !/^https:\/\//.test(url)) throw new AppError(502, "payments_unavailable", "The payment page could not be opened. Please try again in a minute.");
  return url;
}

/** Link to Dodo's customer portal, where the customer changes or cancels a subscription. */
export async function portalLink(b: Bindings, db: Db, p: Principal): Promise<string> {
  const row = await db.prepare("SELECT customer_id FROM subscriptions WHERE workspace_id = ? AND customer_id IS NOT NULL ORDER BY updated_at DESC LIMIT 1").bind(p.workspace_id).first<{ customer_id: string }>();
  if (!billingEnabled(b) || !row) throw new AppError(404, "no_subscription", "There is no subscription to manage yet.");
  const r = await call(b, "POST", `/customers/${encodeURIComponent(row.customer_id)}/customer-portal/session?return_url=${encodeURIComponent(`${b.CONTROL_ORIGIN}/app/billing`)}`, {});
  const link = r.json?.link;
  if (r.status >= 300 || typeof link !== "string" || !/^https:\/\//.test(link)) throw new AppError(502, "payments_unavailable", "The billing portal could not be opened. Please try again in a minute.");
  return link;
}

// ------------------------------------------------------------ webhooks (Standard Webhooks)
const b64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
/** Verifies webhook-id, webhook-timestamp and webhook-signature ("v1,<base64>" entries) with a 5-minute window. */
export async function verifyWebhook(secret: string, h: { id?: string; timestamp?: string; signature?: string }, body: string, now = Date.now()): Promise<boolean> {
  if (!h.id || !h.timestamp || !h.signature || !/^\d{9,11}$/.test(h.timestamp)) return false;
  if (Math.abs(now / 1000 - Number(h.timestamp)) > 300) return false;
  const raw = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  let keyBytes: Uint8Array<ArrayBuffer>;
  try {
    keyBytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  } catch {
    return false;
  }
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = b64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${h.id}.${h.timestamp}.${body}`)));
  return h.signature.split(" ").some((part) => {
    const [v, sig] = part.split(",");
    if (v !== "v1" || !sig || sig.length !== want.length) return false;
    let d = 0;
    for (let i = 0; i < sig.length; i++) d |= sig.charCodeAt(i) ^ want.charCodeAt(i);
    return d === 0;
  });
}

const ACTIVE = new Set(["subscription.active", "subscription.renewed", "subscription.plan_changed", "subscription.updated", "subscription.unpaused"]);
const ENDED = new Set(["subscription.cancelled", "subscription.expired", "subscription.failed", "subscription.on_hold", "subscription.paused"]);

/** Applies one verified webhook event. Returns what happened, for the response and the tests. */
export async function applyWebhook(b: Bindings, db: Db, webhookId: string, event: { type?: string; data?: any }): Promise<"duplicate" | "ignored" | "applied"> {
  const type = String(event.type ?? "");
  const d = event.data ?? {};
  const meta = (d.metadata ?? {}) as Record<string, unknown>;
  const productToOffer = Object.fromEntries(Object.entries(products(b)).map(([k, v]) => [v, k]));
  const offerId = (typeof meta.offer === "string" && offer(meta.offer) ? meta.offer : productToOffer[String(d.product_id ?? d.product_cart?.[0]?.product_id ?? "")]) as OfferId | undefined;
  let ws = typeof meta.workspace_id === "string" ? meta.workspace_id : null;
  if (ws && !(await db.prepare("SELECT 1 FROM workspaces WHERE id = ?").bind(ws).first())) ws = null;
  const ref = String(d.subscription_id ?? d.payment_id ?? "");
  const first = await db.prepare("INSERT OR IGNORE INTO billing_events (webhook_id, event_type, workspace_id, ref_id, received_at) VALUES (?, ?, ?, ?, ?)").bind(webhookId, type, ws, ref || null, Date.now()).run();
  if (!first.meta.changes) return "duplicate";
  const now = Date.now();
  const customer = typeof d.customer?.customer_id === "string" ? d.customer.customer_id : null;
  if ((ACTIVE.has(type) || ENDED.has(type)) && d.subscription_id && ws && offerId) {
    const o = offer(offerId);
    const status = ACTIVE.has(type) ? String(d.status ?? "active") : type.split(".")[1] as string;
    await db.prepare("INSERT INTO subscriptions (subscription_id, workspace_id, customer_id, offer, status, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(subscription_id) DO UPDATE SET status = excluded.status, offer = excluded.offer, customer_id = COALESCE(excluded.customer_id, subscriptions.customer_id), updated_at = excluded.updated_at")
      .bind(String(d.subscription_id), ws, customer, offerId, status, now).run();
    // The workspace gets the best plan among its active subscriptions; none active means free.
    const act = await db.prepare("SELECT offer FROM subscriptions WHERE workspace_id = ? AND status = 'active'").bind(ws).all<{ offer: OfferId }>();
    const plans = act.results.map((r) => offer(r.offer)?.plan).filter(Boolean) as PlanId[];
    const planId: PlanId = plans.includes("team") ? "team" : plans.includes("developer") ? "developer" : "free";
    await db.prepare("UPDATE workspaces SET plan = ? WHERE id = ? AND kind = 'user'").bind(planId, ws).run();
    return o ? "applied" : "ignored";
  }
  if (type === "payment.succeeded" && !d.subscription_id && d.payment_id && offerId && offer(offerId)?.kind === "one_time") {
    await db.prepare("INSERT OR IGNORE INTO purchases (payment_id, workspace_id, customer_id, offer, amount_minor, currency, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(String(d.payment_id), ws, customer, offerId, Number.isFinite(Number(d.total_amount)) ? Number(d.total_amount) : null, typeof d.currency === "string" ? d.currency : null, now).run();
    return "applied";
  }
  return "ignored";
}

export async function billingView(db: Db, p: Principal) {
  const subs = await db.prepare("SELECT subscription_id, offer, status, updated_at, customer_id FROM subscriptions WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 20").bind(p.workspace_id).all<{ subscription_id: string; offer: OfferId; status: string; updated_at: number; customer_id: string | null }>();
  const buys = await db.prepare("SELECT payment_id, offer, amount_minor, currency, created_at FROM purchases WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 20").bind(p.workspace_id).all<{ payment_id: string; offer: OfferId; amount_minor: number | null; currency: string | null; created_at: number }>();
  return { subscriptions: subs.results, purchases: buys.results };
}
