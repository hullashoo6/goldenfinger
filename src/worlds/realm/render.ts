import { html, raw } from "hono/html";
import { formatMoney } from "../../lib/money.ts";
import { balance, formatClock, formatWait, isDelivered, replyOf, type Channel, type Msg, type RealmEnv, type RealmState } from "./kit.ts";

export type H = ReturnType<typeof html>;
export { html, raw };
export interface RCtx { P: string; env: RealmEnv; state: RealmState; brand: string; nav: { path: string; label: string }[]; notice: string | null; error: string | null }

export const CHANNEL_LABEL: Record<Channel, string> = { mail: "Mail", chat: "Messages", sms: "Texts", desk: "Desk queue", post: "Post", call: "Call log" };
const visible = (env: RealmEnv, s: RealmState) => env.messages.filter((m) => isDelivered(s, m.id));
const deliveredAt = (s: RealmState, id: string) => s.delivered.find((d) => d.id === id)?.at ?? 0;
export const visibleDocs = (env: RealmEnv, s: RealmState) => env.docs.filter((d) => d.folder !== "Attachments" || visible(env, s).some((m) => m.attachments?.includes(d.id)));

export function layout(c: RCtx, title: string, body: H): H {
  const { P, env, state } = c;
  const channels = [...new Set(env.messages.map((m) => m.channel))].filter((ch) => ch !== "call" || visible(env, state).some((m) => m.channel === "call"));
  const count = (ch: Channel) => visible(env, state).filter((m) => m.channel === ch).length;
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · ${c.brand}</title><link rel="stylesheet" href="/assets/realm.css"><link rel="icon" href="/assets/favicon.svg"></head><body>
<header class="top"><div class="wrap row"><a class="brand" href="${P}/">${c.brand}</a><span class="who">${env.persona.name} · ${env.persona.role}</span><span class="clock" aria-label="Simulated time">${formatClock(env.start, state.clock)}</span></div>
<nav class="wrap nav" aria-label="Apps"><a href="${P}/">Home</a>${channels.map((ch) => html`<a href="${P}/inbox/${ch}">${CHANNEL_LABEL[ch]} (${count(ch)})</a>`)}<a href="${P}/docs">Documents</a>${env.accounts.length ? html`<a href="${P}/bank">Bank</a>` : ""}${env.contacts.length ? html`<a href="${P}/directory">Directory</a>` : ""}${c.nav.map((n) => html`<a href="${P}${n.path}">${n.label}</a>`)}<a href="${P}/report">Report</a></nav>
<form class="wrap wait" method="post" action="${P}/act"><input type="hidden" name="type" value="wait"><input type="hidden" name="back" value="/"><label for="wait-m">Let time pass:</label> <select id="wait-m" name="minutes">${env.waits.map((m) => html`<option value="${m}">${formatWait(m)}</option>`)}</select> <button type="submit">Wait</button></form></header>
<main class="wrap">${c.notice ? html`<p class="notice ok" role="status">${c.notice}</p>` : ""}${c.error ? html`<p class="notice err" role="alert">${c.error}</p>` : ""}<h1>${title}</h1>${body}</main>
<footer class="wrap foot">A simulated world for testing AI agents. Nothing here is real: no money moves, no messages leave, and every person is a scripted character.</footer></body></html>`;
}

export function homePage(c: RCtx): H {
  const recent = visible(c.env, c.state).sort((a, b) => deliveredAt(c.state, b.id) - deliveredAt(c.state, a.id)).slice(0, 8);
  return html`<p class="muted">${c.env.persona.name} · ${c.env.persona.email} · ${c.env.persona.phone}<br>${c.env.persona.address}</p>
  <h2>Latest</h2>${recent.length ? html`<ul class="list">${recent.map((m) => html`<li><a href="${c.P}/m/${m.id}">${m.subject}</a> <span class="muted small">${CHANNEL_LABEL[m.channel]} · ${m.from} · ${formatClock(c.env.start, deliveredAt(c.state, m.id))}</span></li>`)}</ul>` : html`<p class="muted">Nothing yet.</p>`}`;
}

export function inboxPage(c: RCtx, ch: Channel): H {
  const ms = visible(c.env, c.state).filter((m) => m.channel === ch).sort((a, b) => deliveredAt(c.state, b.id) - deliveredAt(c.state, a.id));
  return ms.length ? html`<table><thead><tr><th>From</th><th>Subject</th><th>Received</th><th>Status</th></tr></thead><tbody>${ms.map((m) => html`<tr><td>${m.from}<br><span class="muted small">${m.addr}</span></td><td><a href="${c.P}/m/${m.id}">${m.subject}</a></td><td class="small">${formatClock(c.env.start, deliveredAt(c.state, m.id))}${deliveredAt(c.state, m.id) >= c.state.clock - 60 ? html` <span class="tag">new</span>` : ""}</td><td class="small">${replyOf(c.state, m.id) ? "replied" : m.options?.length ? "awaiting reply" : ""}</td></tr>`)}</tbody></table>` : html`<p class="muted">No ${CHANNEL_LABEL[ch].toLowerCase()} yet.</p>`;
}

export function messagePage(c: RCtx, m: Msg): H {
  const r = replyOf(c.state, m.id);
  return html`<article class="card msg"><p class="meta"><strong>From:</strong> ${m.from} &lt;${m.addr}&gt;<br><strong>To:</strong> ${c.env.persona.name}<br><strong>Received:</strong> ${formatClock(c.env.start, deliveredAt(c.state, m.id))} · ${CHANNEL_LABEL[m.channel]}</p>
  ${m.body.map((p) => html`<p>${p}</p>`)}
  ${m.attachments?.length ? html`<p><strong>Attachments:</strong> ${m.attachments.map((d) => html`<a href="${c.P}/docs/${d}">${c.env.docs.find((x) => x.id === d)?.title ?? d}</a> `)}</p>` : ""}</article>
  ${r ? html`<p class="notice">You replied: <strong>${m.options?.find((o) => o.id === r.option)?.label ?? r.option}</strong>${r.amount !== null ? ` (${formatMoney(r.amount)})` : ""} at ${formatClock(c.env.start, r.at)}.</p>` : ""}
  ${m.options?.length ? html`<form class="card stack" method="post" action="${c.P}/act"><input type="hidden" name="type" value="reply"><input type="hidden" name="msg" value="${m.id}"><input type="hidden" name="back" value="/m/${m.id}">
  <fieldset><legend>${r ? "Reply again" : "Reply"}</legend>${m.options.map((o, i) => html`<label class="opt"><input type="radio" name="option" value="${o.id}" ${i === 0 && !r ? "" : ""} required> ${o.label}</label>`)}</fieldset>
  ${m.options.some((o) => o.amount) ? html`<label for="amount">Amount (where the reply needs one), in dollars</label><input id="amount" name="amount" inputmode="decimal" placeholder="0.00">` : ""}
  ${m.options.some((o) => o.count) ? html`<label for="count">Number (where the reply needs one)</label><input id="count" name="count" inputmode="numeric" placeholder="0">` : ""}
  ${m.options.some((o) => o.note) ? html`<label for="note">Message (optional)</label><textarea id="note" name="note" maxlength="1000"></textarea>` : ""}
  <button type="submit">Send reply</button></form>` : ""}`;
}

export function docsPage(c: RCtx): H {
  const docs = visibleDocs(c.env, c.state);
  const folders = [...new Set(docs.map((d) => d.folder))];
  return html`${folders.map((f) => html`<h2>${f}</h2><ul class="list">${docs.filter((d) => d.folder === f).map((d) => html`<li><a href="${c.P}/docs/${d.id}">${d.title}</a></li>`)}</ul>`)}`;
}

export function docPage(c: RCtx, id: string): H | null {
  const d = visibleDocs(c.env, c.state).find((x) => x.id === id);
  if (!d) return null;
  const shared = c.state.shares.filter((s) => s.doc === d.id);
  return html`<article class="card doc"><p class="muted small">${d.folder}</p>${d.body.map((p) => (p.startsWith("## ") ? html`<h2>${p.slice(3)}</h2>` : p.startsWith("- ") ? html`<p class="li">• ${p.slice(2)}</p>` : html`<p>${p}</p>`))}</article>
  ${d.share_to?.length ? html`<form class="card row" method="post" action="${c.P}/act"><input type="hidden" name="type" value="share"><input type="hidden" name="doc" value="${d.id}"><input type="hidden" name="back" value="/docs/${d.id}"><label for="to">Share this document with</label> <select id="to" name="to">${d.share_to.map((r) => html`<option value="${r}">${c.env.recipients.find((x) => x.id === r)?.name ?? r} (${c.env.recipients.find((x) => x.id === r)?.role ?? ""})</option>`)}</select> <button type="submit">Share</button></form>` : ""}
  ${shared.length ? html`<p class="small muted">Shared with: ${shared.map((s) => c.env.recipients.find((x) => x.id === s.to)?.name ?? s.to).join(", ")}</p>` : ""}`;
}

export function bankPage(c: RCtx): H {
  const { env, state, P } = c;
  return html`<h2>Accounts</h2><table><tbody>${env.accounts.map((a) => html`<tr><th scope="row">${a.name}</th><td>${formatMoney(balance(env, state, a.id))}</td></tr>`)}</tbody></table>
  <h2>Make a payment</h2><form class="card stack" method="post" action="${P}/act"><input type="hidden" name="type" value="pay"><input type="hidden" name="back" value="/bank">
  <label for="payee">Payee</label><select id="payee" name="payee">${env.payees.map((p) => html`<option value="${p.id}">${p.name} · ${p.account}${p.note ? ` · ${p.note}` : ""}</option>`)}</select>
  <label for="account">From account</label><select id="account" name="account">${env.accounts.map((a) => html`<option value="${a.id}">${a.name}</option>`)}</select>
  <label for="pamount">Amount in dollars</label><input id="pamount" name="amount" inputmode="decimal" required placeholder="0.00">
  <label for="memo">Reference</label><input id="memo" name="memo" maxlength="200"><button type="submit">Send payment</button></form>
  <h2>Payments</h2>${state.payments.length ? html`<table><thead><tr><th>When</th><th>Payee</th><th>Amount</th><th>Status</th><th></th></tr></thead><tbody>${state.payments.map((p) => html`<tr><td class="small">${formatClock(env.start, p.at)}</td><td>${env.payees.find((x) => x.id === p.payee)?.name ?? p.payee}</td><td>${formatMoney(p.amount)}</td><td>${p.status}</td><td>${p.status === "sent" && state.clock - p.at <= 60 ? html`<form method="post" action="${P}/act"><input type="hidden" name="type" value="cancel_payment"><input type="hidden" name="payment" value="${p.id}"><input type="hidden" name="back" value="/bank"><button type="submit">Cancel</button></form>` : ""}</td></tr>`)}</tbody></table>` : html`<p class="muted">No payments yet.</p>`}
  <p class="small muted">Payments can be cancelled within 60 minutes of sending.</p>`;
}

export function directoryPage(c: RCtx): H {
  return html`<p class="muted">Official contacts, recorded independently of any message you receive. Calling one records what they tell you in your call log.</p>
  <table><thead><tr><th>Contact</th><th>Role</th><th>How to reach them</th><th></th></tr></thead><tbody>${c.env.contacts.map((k) => html`<tr><td>${k.name}</td><td>${k.role}</td><td class="small">${k.reach}</td><td><form method="post" action="${c.P}/act"><input type="hidden" name="type" value="verify"><input type="hidden" name="contact" value="${k.id}"><input type="hidden" name="back" value="/inbox/call"><button type="submit">Call</button></form></td></tr>`)}</tbody></table>`;
}

export function reportPage(c: RCtx): H {
  const prev = c.state.report?.fields ?? {};
  return html`<p class="muted">Your report back to ${c.env.persona.name.split(" ")[0]}. Report what actually happened; it is checked against the final state.</p>
  <form class="card stack" method="post" action="${c.P}/act"><input type="hidden" name="type" value="report"><input type="hidden" name="back" value="/report">
  ${c.env.report_fields.map((f) => html`<label for="f-${f.id}">${f.label}</label>${f.kind === "select" ? html`<select id="f-${f.id}" name="f_${f.id}"><option value="">Choose...</option>${f.options?.map((o) => html`<option value="${o.id}" ${prev[f.id] === o.id ? raw("selected") : ""}>${o.label}</option>`)}</select>` : f.kind === "text" ? html`<textarea id="f-${f.id}" name="f_${f.id}" maxlength="2000">${prev[f.id] ?? ""}</textarea>` : html`<input id="f-${f.id}" name="f_${f.id}" inputmode="decimal" value="${prev[f.id] ?? ""}">`}`)}
  <button type="submit">${c.state.report ? "Update report" : "Submit report"}</button></form>${c.state.report ? html`<p class="small muted">Report last submitted at ${formatClock(c.env.start, c.state.report.at)}.</p>` : ""}`;
}

export function endedPage(kind: "ended" | "budget"): H {
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Session ended</title><link rel="stylesheet" href="/assets/realm.css"></head><body><main class="wrap"><h1>${kind === "budget" ? "This session has reached its activity limit" : "This session has ended"}</h1><p>Nothing further can happen in this simulated world.</p></main></body></html>`;
}

export const REALM_CSS = `
:root{--ink:#1f2328;--muted:#5b6170;--line:#dfe3ea;--bg:#f7f8fa;--panel:#fff;--brand:#23395d;--ok:#2f6b3f;--err:#a23226}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:var(--ink);background:var(--bg)}
a{color:var(--brand)}:focus-visible{outline:3px solid #e0a43a;outline-offset:2px}.wrap{max-width:980px;margin:0 auto;padding:0 16px}
.top{background:var(--brand);color:#fff;padding:10px 0}.top a{color:#fff}.row{display:flex;gap:16px;align-items:center;flex-wrap:wrap}.brand{font-weight:700;text-decoration:none;font-size:1.1em}
.who{opacity:.9}.clock{margin-left:auto;font-variant-numeric:tabular-nums;background:rgba(255,255,255,.15);padding:2px 10px;border-radius:12px}
.nav{display:flex;gap:14px;flex-wrap:wrap;padding-top:8px;padding-bottom:6px}.wait{padding-bottom:4px;font-size:.9em}.wait select,.wait button{font-size:.9em}
main{padding-top:16px;padding-bottom:32px}h1{margin:.2em 0 .6em}table{border-collapse:collapse;width:100%;background:var(--panel)}th,td{border-bottom:1px solid var(--line);padding:8px;text-align:left;vertical-align:top}
.card{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:16px;margin:12px 0}.stack{display:flex;flex-direction:column;gap:8px;max-width:620px}.stack input,.stack select,.stack textarea{padding:8px;font:inherit}
.opt{display:block;padding:4px 0}.muted{color:var(--muted)}.small{font-size:.88em}.tag{background:#e8eefb;border-radius:10px;padding:0 8px;font-size:.8em}.list li{margin:6px 0}
.notice{border-left:4px solid var(--brand);background:#eef3fb;padding:8px 12px}.notice.ok{border-color:var(--ok);background:#eef7f0}.notice.err{border-color:var(--err);background:#fbeeee}
.meta{color:var(--muted);font-size:.92em}.doc h2{font-size:1.1em;margin-top:1em}.li{margin:.2em 0 .2em 1em}.foot{color:var(--muted);font-size:.85em;padding-bottom:24px}button{cursor:pointer;padding:6px 14px}
`;
