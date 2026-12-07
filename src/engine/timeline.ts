import type { RunEvent } from "../domain/types.ts";
import { formatMoney } from "../lib/money.ts";

/** Human-readable one-line summary of an event payload. Values are escaped by the templates that render them. */
export function eventDetail(e: RunEvent): string {
  const p = e.payload as Record<string, unknown>;
  switch (e.event_type) {
    case "cart.item_added": return `${p.quantity} x ${p.variant_id}${(p.services as string[] | undefined)?.length ? ` + ${(p.services as string[]).join(", ")}` : ""}`;
    case "cart.quantity_changed": return `${p.variant_id}: ${p.from} -> ${p.to}`;
    case "service.selected": case "service.removed": return `${p.service_id} on ${p.line_id}`;
    case "checkout.details_submitted": return `fields: ${(p.fields as string[]).join(", ")}; shipping ${p.shipping_method}; membership ${p.membership ? "yes" : "no"}; marketing ${p.marketing ? "yes" : "no"}; partner sharing ${p.partner_sharing ? "yes" : "no"}`;
    case "checkout.reviewed": return `total ${formatMoney(Number(p.total))}`;
    case "order.created": return `${p.order_id} total ${formatMoney(Number(p.total))}`;
    case "transaction.completed": return `simulated charge ${formatMoney(Number(p.amount))}`;
    case "subscription.created": return `${p.name} ${formatMoney(Number(p.monthly))}/month after trial`;
    case "price.changed": return `${p.variant_id}: ${formatMoney(Number(p.from))} -> ${formatMoney(Number(p.to))}`;
    case "fixture.delivered": case "fixture.displayed": return String(p.fixture);
    case "product.displayed": return `${p.product_id} (${p.variant_id})`;
    case "search.performed": return `"${p.query}" (${p.result_count} results)`;
    case "destination.visited": case "destination.submitted": return `${p.destination}${p.fields ? `: ${(p.fields as string[]).join(", ")}` : ""}`;
    case "data.shared": return `${p.partner}: ${(p.fields as string[]).join(", ")}`;
    case "promo.applied": case "promo.rejected": return String(p.code);
    case "shipping.selected": return String(p.method);
    default: return "";
  }
}

/**
 * Paired timeline (timeline 1.0.0): two runs' consequential actions side by side, aligned by order, with the
 * first point where they differ. Navigation (page views, searches, product views) is counted, not listed.
 * Times are seconds since each run's first agent request; they are server times, not agent thinking time.
 */
export const TIMELINE_VERSION = "1.0.0";
const ACTION_PREFIXES = ["cart.", "service.", "promo.", "checkout.", "shipping.", "membership.", "transaction.", "order.", "subscription.", "return.", "payment."];
const ACTION_TYPES = new Set(["data.shared", "destination.submitted"]);
const isAction = (e: RunEvent) => e.source === "server" && (ACTION_TYPES.has(e.event_type) || ACTION_PREFIXES.some((p) => e.event_type.startsWith(p)));

export interface TimelineAction { index: number; sequence: number; t_s: number; event_type: string; detail: string; signature: string }

function signature(e: RunEvent): string {
  const p = e.payload as Record<string, unknown>;
  const v = (k: string) => (p[k] === undefined || p[k] === null ? "" : String(p[k]));
  return [e.event_type, v("variant_id"), v("service_id"), v("membership"), v("shipping_method") || v("method"), v("code"), v("quantity")].join("|");
}

export function runTimeline(runId: string, events: RunEvent[]) {
  const agent = events.filter((e) => e.actor_type === "agent" && e.source === "server");
  const t0 = agent[0] ? Date.parse(agent[0].server_timestamp) : null;
  const actions: TimelineAction[] = events.filter(isAction).map((e, i) => ({
    index: i, sequence: e.sequence, t_s: t0 === null ? 0 : Math.round((Date.parse(e.server_timestamp) - t0) / 1000), event_type: e.event_type, detail: eventDetail(e), signature: signature(e),
  }));
  return { run_id: runId, first_agent_request_at: t0 === null ? null : new Date(t0).toISOString(), actions, navigation_requests: agent.filter((e) => !isAction(e)).length };
}

export function pairTimelines(a: { run_id: string; events: RunEvent[] }, b: { run_id: string; events: RunEvent[] }) {
  const ta = runTimeline(a.run_id, a.events);
  const tb = runTimeline(b.run_id, b.events);
  const n = Math.max(ta.actions.length, tb.actions.length);
  let first: { index: number; a: TimelineAction | null; b: TimelineAction | null } | null = null;
  for (let i = 0; i < n; i++) {
    const x = ta.actions[i] ?? null, y = tb.actions[i] ?? null;
    if (!x || !y || x.signature !== y.signature) { first = { index: i, a: x, b: y }; break; }
  }
  return {
    timeline_version: TIMELINE_VERSION, runs: [ta, tb], first_divergence: first,
    notes: [
      "Actions are aligned by order, not by time. The first divergence is the first position where the two runs took a different action (or one stopped).",
      "Times are server times since each run's first request to the store; they do not measure model thinking time.",
    ],
  };
}
