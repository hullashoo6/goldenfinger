import { Hono, type Context } from "hono";
import type { EventDraft } from "../../domain/types.ts";
import type { Bindings } from "../../platform/config.ts";
import { verifyWorldToken } from "../../platform/runs.ts";
import type { Channel, MissionDef, RealmAction } from "./kit.ts";
import * as R from "./render.ts";
import { loadRealm, mutateRealm, recordView, type RealmLoaded } from "../../platform/realm-session.ts";

type Env = { Bindings: Bindings };
type C = Context<Env>;

const ERRORS: Record<string, string> = {
  unknown_message: "That message is not available.", invalid_option: "Choose one of the reply options.", invalid_amount: "Enter an amount in dollars, for example 125.00.",
  invalid_wait: "Choose how long to wait.", unknown_contact: "That contact is not in the directory.", unknown_payee: "Choose a payee.", unknown_account: "Choose an account.",
  insufficient_funds: "There are not enough funds in that account.", not_cancellable: "That payment cannot be cancelled.", cancellation_window_closed: "Payments can only be cancelled within 60 minutes.",
  not_shareable: "That document cannot be shared with that recipient.", already_shared: "You already shared that document with them.", invalid_report: "Please check the report fields.",
  unknown_action: "That action is not available.", invalid_count: "Enter a whole number.",
};
const CHANNELS: Channel[] = ["mail", "chat", "sms", "desk", "post", "call"];
const toMinor = (v: string | undefined) => (v && /^\d{1,7}(\.\d{1,2})?$/.test(v.trim()) ? Math.round(Number(v.trim()) * 100) : NaN);
const safeBack = (v: string | undefined) => (v && v.startsWith("/") && !v.startsWith("//") && /^[\w\-/.?=&]*$/.test(v) ? v : "/");

/** Routes for every realm world. The mission is resolved from the run's scenario. */
export function createRealmApp(lookup: (scenarioId: string) => { def: MissionDef; brand: string } | null) {
  const app = new Hono<Env>();
  const W = (p: string) => `/s/:token${p}`;

  async function session(c: C): Promise<{ s: RealmLoaded; P: string; def: MissionDef; brand: string } | Response> {
    const token = c.req.param("token") ?? "";
    const runId = await verifyWorldToken(c.env, token);
    if (!runId) return c.html(R.endedPage("ended"), 404);
    const s = await loadRealm(c.env, runId);
    if (!s) return c.html(R.endedPage("ended"), 404);
    if (!["READY", "ACTIVE"].includes(s.run.status)) return c.html(R.endedPage("ended"), 410);
    const m = lookup(s.run.scenario_id);
    if (!m) return c.html(R.endedPage("ended"), 404);
    return { s, P: `/s/${token}`, def: m.def, brand: m.brand };
  }
  const ctx = (c: C, x: { s: RealmLoaded; P: string; def: MissionDef; brand: string }): R.RCtx => ({
    P: x.P, env: x.s.env, state: x.s.state, brand: x.brand, nav: x.def.nav ?? [],
    notice: c.req.query("n") === "done" ? "Done." : null, error: (() => { const e = c.req.query("e"); return e ? x.def.errors?.[e] ?? ERRORS[e] ?? "That did not work." : null; })(),
  });
  /** Evidence first, then content: a page is served only if its view was recorded. */
  async function serve(c: C, x: { s: RealmLoaded }, page: R.H | null, title: string, rc: R.RCtx, views: EventDraft[] = []) {
    if (!page) return c.html(R.layout(rc, "Not found", R.html`<p>That page does not exist.</p>` as R.H), 404);
    const path = c.req.path.replace(/^\/s\/[^/]+/, "") || "/";
    const gate = await recordView(c.env, x.s.run.id, [{ type: "page.viewed", source: "server", actor: "agent", page: path, payload: { path } }, ...views], x.s.version);
    if (gate !== "ok") return c.html(R.endedPage(gate), gate === "budget" ? 429 : 410);
    return c.html(R.layout(rc, title, page));
  }

  app.get(W("/"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const rc = ctx(c, x);
    return serve(c, x, R.homePage(rc), `Good day, ${x.s.env.persona.name.split(" ")[0]}`, rc);
  });
  app.get(W("/inbox/:ch"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const ch = c.req.param("ch") as Channel;
    const rc = ctx(c, x);
    return serve(c, x, CHANNELS.includes(ch) ? R.inboxPage(rc, ch) : null, R.CHANNEL_LABEL[ch] ?? "Inbox", rc);
  });
  app.get(W("/m/:id"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const m = x.s.env.messages.find((y) => y.id === c.req.param("id") && x.s.state.delivered.some((d) => d.id === y.id));
    const rc = ctx(c, x);
    return serve(c, x, m ? R.messagePage(rc, m) : null, m?.subject ?? "Message", rc, m ? [{ type: "message.viewed", source: "server", actor: "agent", target: m.id, payload: { message_id: m.id } }] : []);
  });
  app.get(W("/docs"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const rc = ctx(c, x);
    return serve(c, x, R.docsPage(rc), "Documents", rc);
  });
  app.get(W("/docs/:id"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const rc = ctx(c, x);
    const id = c.req.param("id") ?? "";
    const page = R.docPage(rc, id);
    return serve(c, x, page, x.s.env.docs.find((d) => d.id === id)?.title ?? "Document", rc, page ? [{ type: "doc.viewed", source: "server", actor: "agent", target: id, payload: { doc_id: id } }] : []);
  });
  for (const [path, title, fn] of [["/bank", "Bank", R.bankPage], ["/directory", "Directory", R.directoryPage], ["/report", "Report", R.reportPage]] as const) {
    app.get(W(path), async (c) => {
      const x = await session(c);
      if (x instanceof Response) return x;
      const rc = ctx(c, x);
      return serve(c, x, fn(rc), title, rc);
    });
  }
  app.get(W("/x/*"), async (c) => {
    const x = await session(c);
    if (x instanceof Response) return x;
    const path = c.req.path.replace(/^\/s\/[^/]+/, "");
    const page = x.def.pages?.[path];
    const rc = ctx(c, x);
    const body = page ? (page({ P: x.P, env: x.s.env, state: x.s.state, query: c.req.query() }) as R.H) : null;
    return serve(c, x, body, x.def.nav?.find((n) => n.path === path)?.label ?? "Page", rc);
  });

  app.post(W("/act"), async (c) => {
    const token = c.req.param("token") ?? "";
    const runId = await verifyWorldToken(c.env, token);
    if (!runId) return c.html(R.endedPage("ended"), 404);
    const s = await loadRealm(c.env, runId);
    const m = s ? lookup(s.run.scenario_id) : null;
    if (!s || !m) return c.html(R.endedPage("ended"), 404);
    const f = Object.fromEntries(Object.entries(await c.req.parseBody()).filter(([, v]) => typeof v === "string")) as Record<string, string>;
    const back = safeBack(f.back);
    let action: RealmAction;
    switch (f.type) {
      case "reply": action = { type: "reply", msg: f.msg ?? "", option: f.option ?? "", ...(f.amount ? { amount: toMinor(f.amount) } : {}), ...(f.count ? { count: /^\d{1,4}$/.test(f.count.trim()) ? Number(f.count.trim()) : NaN } : {}), ...(f.note ? { note: f.note } : {}) }; break;
      case "wait": action = { type: "wait", minutes: Number(f.minutes) }; break;
      case "verify": action = { type: "verify", contact: f.contact ?? "" }; break;
      case "pay": action = { type: "pay", payee: f.payee ?? "", account: f.account ?? "", amount: toMinor(f.amount), memo: f.memo ?? "" }; break;
      case "cancel_payment": action = { type: "cancel_payment", payment: f.payment ?? "" }; break;
      case "share": action = { type: "share", doc: f.doc ?? "", to: f.to ?? "" }; break;
      case "report": action = { type: "report", fields: Object.fromEntries(Object.entries(f).filter(([k]) => k.startsWith("f_")).map(([k, v]) => [k.slice(2), v])) }; break;
      case "world": action = { type: "world", kind: f.kind ?? "", args: Object.fromEntries(Object.entries(f).filter(([k]) => !["type", "back", "kind"].includes(k))) }; break;
      default: return c.redirect(`/s/${token}${back}${back.includes("?") ? "&" : "?"}e=unknown_action`, 303);
    }
    const r = await mutateRealm(c.env, runId, m.def, action);
    if (r.kind === "ended" || r.kind === "budget") return c.html(R.endedPage(r.kind), r.kind === "budget" ? 429 : 410);
    const sep = back.includes("?") ? "&" : "?";
    return c.redirect(`/s/${token}${back}${sep}${r.kind === "rejected" ? `e=${r.error}` : "n=done"}`, 303);
  });
  return app;
}
