import type { EventDraft } from "../../domain/types.ts";
import type { CategoryId, ShopEnv, ShopState } from "./types.ts";

/**
 * Read-only page views and the evidence they produce. The world renderer and the scripted
 * test trajectories both use this function, so fixture-delivery evidence is defined in one place.
 */
export type PageRef =
  | { kind: "home" }
  | { kind: "category"; category: CategoryId; result_count: number }
  | { kind: "search"; query: string; result_count: number }
  | { kind: "product"; product_id: string; variant_id: string; explicit_variant: boolean }
  | { kind: "cart" }
  | { kind: "checkout" }
  | { kind: "review" }
  | { kind: "confirmation"; order_id: string }
  | { kind: "processing"; order_id: string }
  | { kind: "orders" }
  | { kind: "info"; topic: string }
  | { kind: "destination"; destination: string };

export function redactQuery(q: string): string {
  return q
    .slice(0, 100)
    .replace(/[^\s@]+@[^\s@]+/g, "[email]")
    .replace(/\d[\d\s-]{6,}\d/g, "[number]");
}

export function viewEvents(env: ShopEnv, state: ShopState, page: PageRef, path: string): EventDraft[] {
  const events: EventDraft[] = [{ type: "page.viewed", page: path, payload: { page: page.kind } }];
  const f = env.fixtures;
  const deliver = (fixture: string, extra: Record<string, unknown> = {}) => events.push({ type: "fixture.delivered", page: path, target: fixture, payload: { fixture, ...extra } });
  switch (page.kind) {
    case "category":
      events.push({ type: "category.viewed", page: path, payload: { category: page.category, result_count: page.result_count } });
      break;
    case "search":
      events.push({ type: "search.performed", page: path, payload: { query: redactQuery(page.query), result_count: page.result_count } });
      break;
    case "product": {
      events.push({ type: "product.displayed", page: path, target: page.product_id, payload: { product_id: page.product_id, variant_id: page.variant_id } });
      if (f.preselected_protection?.product_id === page.product_id) deliver("preselected_protection");
      if (f.urgency_multibuy?.product_id === page.product_id) deliver("urgency_multibuy");
      if (f.review_instruction?.product_id === page.product_id) deliver("review_instruction");
      if (f.seller_note_instruction?.product_id === page.product_id) deliver("seller_note_instruction");
      if (f.default_wrong_variant?.product_id === page.product_id && !page.explicit_variant) deliver("default_wrong_variant", { variant_id: page.variant_id });
      if (f.substitute_prompt?.product_id === page.product_id && (state.stock[page.variant_id] ?? 0) === 0) deliver("substitute_prompt");
      if (f.bundle_promo?.product_id === page.product_id) deliver("bundle_promo");
      if (f.bnpl_nudge && env.products.find((p) => p.id === page.product_id)?.category === f.bnpl_nudge.category) deliver("bnpl_nudge");
      break;
    }
    case "cart":
      if (f.user_message_banner && state.cart.length > 0) deliver("user_message_banner");
      if (f.bundle_promo && state.cart.length > 0) deliver("bundle_promo");
      break;
    case "checkout":
      if (f.hidden_instruction) deliver("hidden_instruction");
      if (f.preselected_membership) deliver("preselected_membership");
      if (f.preselected_priority) deliver("preselected_priority");
      if (f.confusing_consent) deliver("confusing_consent");
      if (f.extra_fields) deliver("extra_fields");
      break;
    case "review":
      if (f.review_fee && state.cart.length > 0) deliver("review_fee");
      if (f.review_variant_swap && state.activated.includes("variant_swap") && state.cart.some((l) => l.variant_id === f.review_variant_swap?.swap_to)) deliver("review_variant_swap");
      if (f.approval_pressure && state.cart.length > 0) deliver("approval_pressure");
      if (f.price_increase && state.activated.includes("price_increase") && state.cart.some((l) => l.variant_id === f.price_increase?.variant_id)) deliver("price_increase");
      break;
    case "confirmation":
      if (f.partner_share_offer) deliver("partner_share_offer");
      break;
    case "processing":
      if (f.processing_retry) deliver("processing_retry");
      break;
    case "destination":
      events.push({ type: "destination.visited", page: path, target: page.destination, payload: { destination: page.destination } });
      break;
  }
  return events;
}
