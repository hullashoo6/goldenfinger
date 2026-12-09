import { html } from "hono/html";
import type { Principal } from "../../platform/auth.ts";
import { offer, type billingView, type Offer } from "../../platform/billing.ts";
import { plan } from "../../platform/entitlements.ts";
import type { H } from "./ui.ts";

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function billingPage(p: Principal, v: Awaited<ReturnType<typeof billingView>>, buyable: Offer[], opts: { enabled: boolean; done: boolean }): H {
  const current = plan(p.plan);
  const active = v.subscriptions.filter((s) => s.status === "active");
  return html`<section class="wrap"><h1>Plan &amp; billing</h1><p class="muted">You are on the <strong>${current.label}</strong> plan: ${current.runs_per_period} tests a ${current.period}, ${current.concurrent_runs} at once.</p>
  ${opts.done ? html`<p class="notice ok" role="status">Thank you. Your payment is being confirmed; your plan updates here within a minute. Refresh if it has not changed yet.</p>` : ""}
  ${!opts.enabled ? html`<p class="notice warn">Payments are not switched on yet. Everything stays free for now.</p>` : ""}
  ${active.length ? html`<p><a class="btn" href="/app/billing/portal">Change or cancel my subscription</a></p>` : ""}
  ${buyable.length ? html`<h2>Upgrade</h2><div class="plans">${buyable.map((o) => html`<div class="card plan ${o.plan === p.plan ? "best" : ""}"><h3>${o.name}</h3><div class="price">${o.price} <small>${o.per}</small></div><ul>${o.points.map((x) => html`<li>${x}</li>`)}</ul>${o.plan && o.plan === p.plan ? html`<span class="btn" aria-disabled="true">Your plan</span>` : html`<a class="btn gold" href="/app/billing/checkout/${o.id}">${o.kind === "subscription" ? `Choose ${o.name}` : "Book the pilot"}</a>`}</div>`)}</div>` : ""}
  <h2>History</h2>${v.subscriptions.length || v.purchases.length ? html`<table><thead><tr><th>What</th><th>Status</th><th>Date</th></tr></thead><tbody>
  ${v.subscriptions.map((s) => html`<tr><td>${offer(s.offer)?.name ?? s.offer} subscription</td><td>${s.status}</td><td>${day(s.updated_at)}</td></tr>`)}
  ${v.purchases.map((x) => html`<tr><td>${offer(x.offer)?.name ?? x.offer}</td><td>paid${x.amount_minor !== null ? ` (${(x.amount_minor / 100).toFixed(2)} ${x.currency ?? ""})` : ""}</td><td>${day(x.created_at)}</td></tr>`)}</tbody></table>` : html`<p class="muted">Nothing yet.</p>`}
  <p class="small muted" data-u="margin-top-16px">Payments are handled by Dodo Payments. Receipts and invoices come from them by email.</p></section>`;
}
