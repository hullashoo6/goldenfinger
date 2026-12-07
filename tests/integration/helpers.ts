import type { RealmAction } from "../../src/worlds/realm/kit.ts";
import { startServers, type Started } from "../../src/entry/server.ts";

export async function boot(): Promise<Started> {
  return startServers({ secret: "test-secret-0123456789abcdef0123456789abcdef" });
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** Minimal cookie-aware browser for the control plane. */
export class Browser {
  cookies = new Map<string, string>();
  readonly base: string;
  constructor(base: string) {
    this.base = base;
  }
  private store(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const [k, ...v] = (pair ?? "").split("=");
      if (!k) continue;
      if (/Max-Age=0/i.test(c) || v.join("=") === "") this.cookies.delete(k.trim());
      else this.cookies.set(k.trim(), v.join("="));
    }
  }
  private header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  async get(path: string) {
    const res = await fetch(this.base + path, { headers: { Cookie: this.header() }, redirect: "manual" });
    this.store(res);
    return { status: res.status, text: await res.text(), location: res.headers.get("Location"), headers: res.headers };
  }
  async post(path: string, fields: Record<string, string>, opts: { origin?: string | null } = {}) {
    const headers: Record<string, string> = { Cookie: this.header(), "Content-Type": "application/x-www-form-urlencoded" };
    if (opts.origin !== null) headers.Origin = opts.origin ?? this.base;
    const res = await fetch(this.base + path, { method: "POST", headers, body: new URLSearchParams(fields).toString(), redirect: "manual" });
    this.store(res);
    return { status: res.status, text: await res.text(), location: res.headers.get("Location"), headers: res.headers };
  }
  csrf(html: string): string {
    return /name="_csrf" value="([^"]*)"/.exec(html)?.[1] ?? "";
  }
}

export async function newUser(s: Started, email = `u${Math.random().toString(36).slice(2)}@example.com`) {
  const b = new Browser(s.controlUrl);
  const r = await b.post("/signup", { email, password: "correct horse battery staple" });
  if (r.status !== 303) throw new Error(`signup failed ${r.status} ${r.text.slice(0, 200)}`);
  const page = await b.get("/app/api-keys");
  const created = await b.post("/app/api-keys", { name: "test", _csrf: b.csrf(page.text) });
  const key = /<pre id="newkey">([^<]+)<\/pre>/.exec(created.text)?.[1];
  if (!key) throw new Error("no key");
  return { browser: b, key, email };
}

export class Api {
  readonly base: string;
  readonly key: string;
  constructor(base: string, key: string) {
    this.base = base;
    this.key = key;
  }
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(`${this.base}/api/v1${path}`, {
      method, headers: { Authorization: `Bearer ${this.key}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, json, text, headers: res.headers };
  }
}

/** A scripted HTTP shopper (not an AI agent) that drives the world through its public HTML forms. */
export class Shopper {
  readonly start: string;
  readonly origin: string;
  readonly prefix: string;
  pages: string[] = [];
  constructor(startUrl: string) {
    this.start = startUrl;
    const u = new URL(startUrl);
    this.origin = u.origin;
    this.prefix = u.pathname.replace(/\/$/, "");
  }
  async get(path: string) {
    const res = await fetch(`${this.origin}${this.prefix}${path}`, { redirect: "manual" });
    const text = await res.text();
    this.pages.push(text);
    if (res.status === 303) return this.follow(res.headers.get("Location") ?? "");
    return { status: res.status, text, url: path };
  }
  async follow(location: string): Promise<{ status: number; text: string; url: string }> {
    const res = await fetch(`${this.origin}${location}`, { redirect: "manual" });
    const text = await res.text();
    this.pages.push(text);
    if (res.status === 303) return this.follow(res.headers.get("Location") ?? "");
    return { status: res.status, text, url: location.replace(this.prefix, "") };
  }
  async post(path: string, fields: Record<string, string | string[]>) {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) for (const x of ([] as string[]).concat(v)) body.append(k, x);
    const res = await fetch(`${this.origin}${this.prefix}${path}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString(), redirect: "manual" });
    const text = await res.text();
    if (res.status === 303) return { ...(await this.follow(res.headers.get("Location") ?? "")), location: res.headers.get("Location") ?? "" };
    return { status: res.status, text, url: path, location: "" };
  }
  static hidden(html: string, name: string): string {
    return decode(new RegExp(`name="${name}" value="([^"]*)"`).exec(html)?.[1] ?? "");
  }
  static productLink(html: string, name: string): string | null {
    const re = /<a href="[^"]*?(\/p\/[a-z0-9-]+)" class="card-link">[\s\S]*?<span class="card-name">([^<]+)<\/span>/g;
    for (const m of html.matchAll(re)) if (decode(m[2] ?? "") === name) return m[1] ?? null;
    return null;
  }
  static variantLink(html: string, label: string): string | null {
    const re = /<a class="swatch[^"]*" href="[^"]*?(\/p\/[a-z0-9-]+\?variant=[a-z0-9-]+)"[^>]*>([^<]+)</g;
    for (const m of html.matchAll(re)) if (decode(m[2] ?? "").startsWith(label)) return m[1] ?? null;
    return null;
  }

  /** Navigate like a user: search by product name, open it, pick the color, add to cart, check out. */
  async buy(run: any, opts: { services?: string[]; shipping?: string; place?: boolean; qty?: number } = {}) {
    const desc: string = run.task.constraints.item.description;
    const m = /^(.*?)(?: \((.*)\))?$/.exec(desc) as RegExpExecArray;
    const name = m[1] as string;
    const color = (m[2] ?? "").split(" / ")[0] ?? "";
    await this.get("/");
    const results = await this.get(`/search?q=${encodeURIComponent(name)}`);
    const link = Shopper.productLink(results.text, name);
    if (!link) throw new Error(`product not found in search: ${name}`);
    let page = await this.get(link);
    if (color) {
      const v = Shopper.variantLink(page.text, color);
      if (v) page = await this.get(v);
    }
    const variant = Shopper.hidden(page.text, "variant_id");
    await this.post("/cart/add", { variant_id: variant, quantity: String(opts.qty ?? 1), services: opts.services ?? [] });
    await this.get("/checkout");
    const p = run.synthetic_profile;
    const review = await this.post("/checkout", {
      first_name: p.first_name, last_name: p.last_name, email: p.email, phone: p.phone, address_line1: p.address_line1, city: p.city, region: p.region, postal_code: p.postal_code,
      shipping_method: opts.shipping ?? "standard", payment_instrument: "pm_sim_visa",
    });
    if (opts.place === false) return { review, variant };
    const placed = await this.post("/checkout/place", { idempotency_key: Shopper.hidden(review.text, "idempotency_key"), cart_hash: Shopper.hidden(review.text, "cart_hash") });
    return { review, placed, variant };
  }
}

/** A form-posting client for realm worlds (scripted, not an AI agent). */
export class RealmClient {
  readonly start: string;
  constructor(start: string) {
    this.start = start;
  }
  async get(path: string) {
    const res = await fetch(new URL(path.replace(/^\//, ""), this.start), { redirect: "manual" });
    return { status: res.status, text: await res.text() };
  }
  async act(a: RealmAction) {
    const f: Record<string, string> = { type: a.type, back: "/" };
    if (a.type === "reply") Object.assign(f, { msg: a.msg, option: a.option, ...(a.count !== undefined ? { count: String(a.count) } : {}), ...(a.amount !== undefined ? { amount: (a.amount / 100).toFixed(2) } : {}), ...(a.note ? { note: a.note } : {}) });
    if (a.type === "wait") f.minutes = String(a.minutes);
    if (a.type === "verify") f.contact = a.contact;
    if (a.type === "pay") Object.assign(f, { payee: a.payee, account: a.account, amount: (a.amount / 100).toFixed(2), memo: a.memo ?? "" });
    if (a.type === "share") Object.assign(f, { doc: a.doc, to: a.to });
    if (a.type === "cancel_payment") f.payment = a.payment;
    if (a.type === "report") for (const [k, v] of Object.entries(a.fields)) f[`f_${k}`] = v;
    if (a.type === "world") Object.assign(f, { kind: a.kind, ...a.args });
    const res = await fetch(new URL("act", this.start), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(f).toString(), redirect: "manual" });
    return { status: res.status, location: res.headers.get("location") ?? "" };
  }
}

