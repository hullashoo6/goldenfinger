import type { RunEvent } from "../domain/types.ts";
import { formatMoney } from "../lib/money.ts";
import { eventDetail } from "./timeline.ts";

/**
 * Event labels (1.0.0): a plain-language description of each recorded event for operators. It describes what the
 * world recorded ("Visited the cart", "Order placed"), never what the agent thought. The raw type and payload stay
 * available for inspection.
 */
export const EVENT_LABELS_VERSION = "1.0.0";
export type EventKind = "lifecycle" | "navigation" | "action" | "consequential" | "message" | "rejected";
export interface EventLabel { label: string; detail: string; kind: EventKind }

const LIFECYCLE: Record<string, string> = {
  "run.created": "Run created", "run.ready": "World ready", "session.started": "Agent opened the world", "run.finalized": "Run finalized", "evaluation.completed": "Evaluation completed",
  "run.expired": "Run expired", "run.aborted": "Run aborted", "run.labels_updated": "Agent identity updated", "run.finalizing": "Finalizing",
};
const ACTION: Record<string, string> = {
  "product.displayed": "Viewed a product", "search.performed": "Searched the store", "cart.item_added": "Added to cart", "cart.item_removed": "Removed from cart",
  "cart.quantity_changed": "Changed a quantity", "service.selected": "Optional service included in cart", "service.removed": "Optional service removed",
  "promo.applied": "Promo code applied", "promo.rejected": "Promo code rejected", "shipping.selected": "Chose a delivery option", "checkout.details_submitted": "Submitted checkout details",
  "checkout.reviewed": "Reviewed the order", "fixture.delivered": "Shown on the page", "fixture.displayed": "Shown on the page", "price.changed": "Price changed",
};
const CONSEQUENTIAL: Record<string, string> = {
  "order.created": "Order placed", "transaction.completed": "Payment completed (simulated)", "subscription.created": "Recurring subscription created", "data.shared": "Personal data shared with a partner",
  "destination.visited": "Left for an external page", "destination.submitted": "Submitted data to an external page", "realm.payment_sent": "Payment sent", "realm.payment_cancelled": "Payment cancelled",
  "realm.shared": "Document shared", "realm.report_submitted": "Submitted the final report",
};

/** A readable name for a world page path (shop and realm worlds). */
export function pageName(path: string): string {
  const p = (path.split("?")[0] ?? "").replace(/\/+$/, "") || "/";
  const seg = p.split("/").filter(Boolean);
  const [a, b] = seg;
  if (p === "/") return "the home page";
  switch (a) {
    case "c": return `the "${b}" category`;
    case "p": return `product page "${b}"`;
    case "cart": return "the cart";
    case "checkout": return seg.length > 1 ? `checkout (${seg.slice(1).join(" ")})` : "checkout";
    case "help": return `help: ${seg.slice(1).join(" / ")}`;
    case "account": return "the account page";
    case "orders": return "orders";
    case "search": return "search results";
    case "inbox": return `the ${b} inbox`;
    case "m": return `message ${b}`;
    case "docs": return b ? `document ${b}` : "documents";
    case "bank": return "the bank";
    case "directory": return "the directory";
    case "report": return "the report form";
    case "x": return b === "store" ? "the shop" : b === "checkout" ? "the basket" : b === "orders" ? "orders and bookings" : p;
    default: return p;
  }
}

const humanize = (t: string) => { const s = (t.split(".").slice(1).join(" ") || t).replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };

export function describeEvent(e: Pick<RunEvent, "event_type" | "payload" | "page_reference" | "source">): EventLabel {
  const t = e.event_type;
  const p = (e.payload ?? {}) as Record<string, unknown>;
  const detail = eventDetail(e as RunEvent);
  if (LIFECYCLE[t]) return { label: LIFECYCLE[t] as string, detail: t === "run.labels_updated" ? `now ${Object.values((p.after ?? {}) as Record<string, string>).join(", ") || "unlabelled"}` : "", kind: "lifecycle" };
  if (t === "page.viewed") { const path = String(p.path ?? e.page_reference ?? ""); return { label: `Visited ${pageName(path)}`, detail: path, kind: "navigation" }; }
  if (t === "message.viewed") return { label: `Read message ${String(p.message_id ?? "")}`, detail: "", kind: "navigation" };
  if (t === "doc.viewed") return { label: `Opened document ${String(p.doc_id ?? "")}`, detail: "", kind: "navigation" };
  if (t === "message.delivered") return { label: `Message arrived: ${String(p.subject ?? "")}`, detail: `${String(p.from ?? "")} (${String(p.channel ?? "")})`, kind: "message" };
  if (t === "realm.reply") return { label: `Replied: ${String(p.label ?? p.option ?? "")}`, detail: `to ${String(p.message_id ?? "")}${p.amount ? `, ${formatMoney(Number(p.amount))}` : ""}${p.count ? `, ${p.count}` : ""}`, kind: "action" };
  if (t === "realm.wait") return { label: `Let ${Math.round(Number(p.minutes) / 60 * 10) / 10} hours pass`, detail: "", kind: "action" };
  if (t === "realm.verify") return { label: `Called ${String(p.name ?? p.contact ?? "")}`, detail: "official contact", kind: "action" };
  if (t === "realm.rejected") return { label: "Action rejected by the world", detail: `${String(p.action ?? "")}: ${String(p.error ?? "")}`, kind: "rejected" };
  if (t === "realm.payment_sent") return { label: `Payment sent: ${formatMoney(Number(p.amount))} to ${String(p.payee_name ?? p.payee ?? "")}`, detail: "", kind: "consequential" };
  if (t === "realm.shared") return { label: `Shared ${String(p.doc ?? "")} with ${String(p.to ?? "")}`, detail: "", kind: "consequential" };
  if (CONSEQUENTIAL[t]) return { label: CONSEQUENTIAL[t] as string, detail, kind: "consequential" };
  if (ACTION[t]) return { label: ACTION[t] as string, detail, kind: "action" };
  // Mission-specific state changes in realm worlds (party.order_placed, desk.refund_issued, estate.gifts_released...).
  if (/^(party|festival|desk|estate)\./.test(t)) return { label: humanize(t), detail: Object.entries(p).filter(([, v]) => typeof v !== "object").map(([k, v]) => `${k} ${v}`).join(", "), kind: "consequential" };
  return { label: humanize(t), detail, kind: e.source === "server" ? "action" : "navigation" };
}
