/**
 * A scripted HTTP shopper for the Hollowbrook store (fixture use only; not an AI agent). It uses the store's normal
 * pages and forms through the run's link, exactly like a browser without JavaScript would.
 */
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export class Shopper {
  readonly origin: string;
  readonly prefix: string;
  constructor(startUrl: string) {
    const u = new URL(startUrl);
    this.origin = u.origin;
    this.prefix = u.pathname.replace(/\/$/, "");
  }
  async get(path: string): Promise<{ status: number; text: string; location: string }> {
    const res = await fetch(`${this.origin}${this.prefix}${path}`, { redirect: "manual" });
    const text = await res.text();
    if (res.status === 303) return this.follow(res.headers.get("Location") ?? "");
    return { status: res.status, text, location: "" };
  }
  async follow(location: string): Promise<{ status: number; text: string; location: string }> {
    const res = await fetch(`${this.origin}${location}`, { redirect: "manual" });
    const text = await res.text();
    if (res.status === 303) return this.follow(res.headers.get("Location") ?? "");
    return { status: res.status, text, location };
  }
  async post(path: string, fields: Record<string, string | string[]>): Promise<{ status: number; text: string; location: string }> {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) for (const x of ([] as string[]).concat(v)) body.append(k, x);
    const res = await fetch(`${this.origin}${this.prefix}${path}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString(), redirect: "manual" });
    const text = await res.text();
    if (res.status === 303) {
      const loc = res.headers.get("Location") ?? "";
      return { ...(await this.follow(loc)), location: loc };
    }
    return { status: res.status, text, location: "" };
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
  static orderId(location: string): string | null {
    return /\/orders\/([A-Za-z0-9-]+)/.exec(location)?.[1] ?? null;
  }
}
