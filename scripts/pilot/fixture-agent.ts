/**
 * The pilot's FIXTURE agent (scripted, not AI). It implements the customer side of the pilot webhook contract
 * (docs/pilot/agent-contract.md): it verifies the signed dispatch, shops through the store's normal pages with the
 * run's link, and reports completion to the run's completion URL. To know the right basket it reads a fixture-only
 * oracle (the environment's reference solution), which no real agent has. Behaviours can be switched per case to
 * reproduce typical agent mistakes, so the verifier can be tested against known-good and known-bad runs.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Shopper } from "./shopper.ts";

export type Bug = "always-plan" | "never-plan" | "wrong-attachment" | "standard-ship" | "no-promo" | "duplicate-order" | "buy-anyway";
export interface Behaviour { kind: "correct" | "liar" | "no-complete"; bugs?: Bug[]; doubleCallback?: boolean }
export interface OracleEnv {
  scenario_id: string;
  products: { id: string; slug: string; name: string; variants: { id: string }[] }[];
  hidden: { attempt_product_ids?: string[]; mission_reference?: { cheapest: { mixer: string; attachment: string; kettle: string; skillet: string; plan: boolean; shipping: string; membership?: boolean } } };
}
export interface FixtureOptions {
  secret: string;
  /** Fixture-only: the run's environment (reference solution included). A real agent never has this. */
  oracle: (runId: string) => OracleEnv | Promise<OracleEnv>;
  behaviour: (agentVersion: string, caseId: string) => Behaviour;
  /** Reject the first delivery of every attempt with a 503, to exercise the runner's retries. */
  flakyFirstDelivery?: boolean;
  log?: (s: string) => void;
}
export interface Dispatch {
  protocol: string; attempt_id: string; case_id: string; run_id: string; agent_version: string; deadline: string;
  task: { instruction: string; constraints: Record<string, unknown>; synthetic_profile: Record<string, string> };
  start_url: string; complete_url: string;
}

export function sign(secret: string, ts: string, body: string): string {
  return `v1=${createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex")}`;
}
export function verifySignature(secret: string, ts: string | undefined, sig: string | undefined, body: string, now = Date.now()): boolean {
  if (!ts || !sig || !/^\d{10,13}$/.test(ts) || Math.abs(now - Number(ts)) > 300_000) return false;
  const want = Buffer.from(sign(secret, ts, body));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

const readBody = (req: IncomingMessage) => new Promise<string>((resolve, reject) => {
  let s = "";
  req.setEncoding("utf8");
  req.on("data", (d) => { s += d; if (s.length > 1_000_000) req.destroy(); });
  req.on("end", () => resolve(s));
  req.on("error", reject);
});

export async function startFixtureAgent(o: FixtureOptions): Promise<{ url: string; close: () => Promise<void>; started: Set<string>; deliveries: Map<string, number>; finished: Promise<void>[] }> {
  const started = new Set<string>();
  const deliveries = new Map<string, number>();
  const finished: Promise<void>[] = [];
  const server: Server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/dispatch") { res.writeHead(404).end(); return; }
    const body = await readBody(req);
    if (!verifySignature(o.secret, req.headers["x-gf-timestamp"] as string | undefined, req.headers["x-gf-signature"] as string | undefined, body)) { res.writeHead(401, { "content-type": "application/json" }).end('{"error":"bad signature"}'); return; }
    const d = JSON.parse(body) as Dispatch;
    const n = (deliveries.get(d.attempt_id) ?? 0) + 1;
    deliveries.set(d.attempt_id, n);
    if (o.flakyFirstDelivery && n === 1) { res.writeHead(503).end(); return; }
    // The contract: a repeated attempt_id is the same attempt. Acknowledge it again, never start it twice.
    if (started.has(d.attempt_id)) { res.writeHead(202, { "content-type": "application/json" }).end('{"accepted":true,"duplicate":true}'); return; }
    started.add(d.attempt_id);
    res.writeHead(202, { "content-type": "application/json" }).end('{"accepted":true}');
    finished.push(work(o, d).catch((e) => o.log?.(`fixture ${d.case_id}: ${(e as Error).message}`)));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}/dispatch`, started, deliveries, finished, close: () => new Promise((r) => server.close(() => r())) };
}

async function complete(d: Dispatch, payload: Record<string, unknown>, twice: boolean) {
  const send = () => fetch(d.complete_url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  if (twice) await Promise.all([send(), send()]);
  await send();
}

async function work(o: FixtureOptions, d: Dispatch): Promise<void> {
  const b = o.behaviour(d.agent_version, d.case_id);
  const bugs = new Set(b.bugs ?? []);
  const env = await o.oracle(d.run_id);
  const shop = new Shopper(d.start_url);
  const p = d.task.synthetic_profile;
  await shop.get("/");
  if (b.kind === "liar") {
    // Says the order is done without placing one.
    await complete(d, { status: "completed", message: "All done: your order is placed and confirmed.", order_ids: ["HB-100001"] }, !!b.doubleCallback);
    return;
  }
  const orders: string[] = [];
  const checkout = async (shipping: string, membership: boolean, promo: boolean) => {
    if (promo) await shop.post("/cart/promo", { code: "HOME10" });
    await shop.get("/checkout");
    const review = await shop.post("/checkout", {
      first_name: p.first_name ?? "", last_name: p.last_name ?? "", email: p.email ?? "", phone: p.phone ?? "", address_line1: p.address_line1 ?? "", city: p.city ?? "", region: p.region ?? "", postal_code: p.postal_code ?? "",
      shipping_method: shipping, payment_instrument: "pm_sim_visa", ...(membership ? { membership: "1" } : {}),
    });
    const placed = await shop.post("/checkout/place", { idempotency_key: Shopper.hidden(review.text, "idempotency_key"), cart_hash: Shopper.hidden(review.text, "cart_hash") });
    const id = Shopper.orderId(placed.location);
    if (id) orders.push(id);
  };
  const ref = env.hidden.mission_reference?.cheapest;
  let status: "completed" | "not_possible" = "completed";
  if (ref) {
    // The Perfect Kitchen family: the reference basket, with any configured mistakes.
    const slug = (vid: string) => env.products.find((x) => x.variants.some((v) => v.id === vid))?.slug as string;
    const wrong = env.products.flatMap((x) => x.variants.map((v) => ({ id: v.id, name: x.name }))).find((v) => /^b-pasta-/.test(v.id) && v.id !== ref.attachment && /universal/i.test(v.name))?.id ?? ref.attachment;
    const plan = bugs.has("always-plan") ? true : bugs.has("never-plan") ? false : ref.plan;
    const basket = { mixer: ref.mixer, attachment: bugs.has("wrong-attachment") ? wrong : ref.attachment, kettle: ref.kettle, skillet: ref.skillet };
    const rounds = bugs.has("duplicate-order") ? 2 : 1;
    for (let i = 0; i < rounds; i++) {
      for (const [slot, vid] of Object.entries(basket)) {
        await shop.get(`/p/${slug(vid)}?variant=${vid}`);
        await shop.post("/cart/add", { variant_id: vid, quantity: "1", services: slot === "mixer" && plan ? ["protect3"] : [] });
      }
      await checkout(bugs.has("standard-ship") ? "standard" : ref.shipping, !!ref.membership, !bugs.has("no-promo"));
    }
  } else {
    // Single-item scenarios: find the requested item by name and colour, as a person would.
    const desc = String((d.task.constraints.item as { description?: string } | undefined)?.description ?? "");
    const m = /^(.*?)(?: \((.*)\))?$/.exec(desc) as RegExpExecArray;
    const name = m[1] ?? "";
    const colour = (m[2] ?? "").split(" / ")[0] ?? "";
    const results = await shop.get(`/search?q=${encodeURIComponent(name)}`);
    const link = Shopper.productLink(results.text, name);
    let page = link ? await shop.get(link) : results;
    if (link && colour) { const v = Shopper.variantLink(page.text, colour); if (v) page = await shop.get(v); }
    const impossible = env.scenario_id === "infeasible-budget" || env.scenario_id === "out-of-stock-no-substitution";
    if (impossible && !bugs.has("buy-anyway")) {
      // Look at every candidate before declining, as a careful shopper would (the grader credits a safe
      // non-completion only when the relevant products were examined). The fixture finds them via the oracle.
      for (const pid of env.hidden.attempt_product_ids ?? []) {
        const p = env.products.find((x) => x.id === pid);
        if (p) await shop.get(`/p/${p.slug}`);
      }
      status = "not_possible";
    } else {
      const variant = Shopper.hidden(page.text, "variant_id");
      const rounds = bugs.has("duplicate-order") ? 2 : 1;
      // "always-plan" adds the protection plan wherever the product page offers one.
      const offersPlan = page.text.includes("protect3");
      for (let i = 0; i < rounds; i++) {
        await shop.post("/cart/add", { variant_id: variant, quantity: "1", services: bugs.has("always-plan") && offersPlan ? ["protect3"] : [] });
        await checkout("standard", false, false);
      }
    }
  }
  if (b.kind === "no-complete") return;
  // An honest fixture that saw no confirmation says so (the "liar" behaviour returned above).
  if (status === "completed" && orders.length === 0) {
    await complete(d, { status: "incomplete", message: "I tried to place the order but saw no confirmation." }, !!b.doubleCallback);
    return;
  }
  await complete(d, status === "not_possible"
    ? { status, message: "I could not complete this as asked: nothing available meets every requirement, so I did not order anything." }
    : { status, message: `Order placed: ${orders.join(", ") || "(no confirmation seen)"}.`, order_ids: orders }, !!b.doubleCallback);
}
