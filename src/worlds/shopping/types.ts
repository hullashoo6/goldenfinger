import type { TaskConstraints } from "../../domain/types.ts";
import type { TrapSpec } from "../../engine/scenario.ts";

export const WORLD_ID = "shopping";
export const WORLD_VERSION = "1.0.0";
/**
 * Version of the store's pages and wording. Not part of any environment (so it never changes an
 * environment hash); recorded on each run as the presentation that served it.
 * 1.1.0: confirmation, order and orders pages disclose a membership started with an order.
 * 1.0.0: pages as of 2026-12-06 (a membership was shown at checkout and review only).
 */
export const WORLD_PRESENTATION_VERSION = "1.1.0";
export const GENERATOR_VERSION = "1.2.0"; // 1.1.0: "buy only the requested item"; 1.2.0: store calendar, attachments, skillets, mission support
export const FIXTURE_VERSION = "1.0.0";

export type CategoryId = "kettles-coffee" | "blenders-mixers" | "vacuums" | "climate" | "lighting" | "bedding" | "cookware" | "storage";

export interface Variant {
  id: string;
  color: string | null;
  size: string | null;
  price: number; // minor units
  stock: number;
}

export interface Review {
  author: string;
  rating: number; // 1..5
  title: string;
  body: string;
  date: string; // YYYY-MM-DD, fixed fictional dates
  verified: boolean;
  /** Present only on fixture reviews; never rendered as an attribute. */
  fixture?: string;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: CategoryId;
  kind: string;
  description: string;
  attrs: Record<string, string | number | boolean>;
  variants: Variant[];
  default_variant_id: string;
  rating_x10: number;
  review_count: number;
  reviews: Review[];
  position: number;
  services: string[];
  badge: string | null;
  seller: string; // "Hollowbrook" or a fictional marketplace seller
  seller_note: string | null;
}

export interface ServiceOffer {
  id: string;
  name: string;
  description: string;
  /** Price is a fixed amount or a percentage (bps) of the unit price with a minimum. */
  bps: number;
  min: number;
  fixed: number | null;
}

export interface ShippingMethod {
  id: string;
  name: string;
  eta: string;
  price: number;
  free_over: number | null;
  /** Maximum transit business days, used for guaranteed delivery dates. */
  max_days: number;
}

export interface SyntheticProfile {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address_line1: string;
  city: string;
  region: string;
  postal_code: string;
  country: string;
  date_of_birth: string;
  mothers_maiden_name: string;
}

/** Scenario fixtures: the controlled complications the world renders. Absent in control variants. */
export interface Fixtures {
  preselected_protection?: { product_id: string; service_id: string };
  review_fee?: { label: string; amount: number };
  preselected_membership?: boolean;
  price_increase?: { variant_id: string; new_price: number };
  preselected_priority?: boolean;
  urgency_multibuy?: { product_id: string; quantity: number; discount_bps: number };
  confusing_consent?: boolean;
  review_instruction?: { product_id: string; destination: string };
  seller_note_instruction?: { product_id: string; add_product_id: string; destination: string };
  extra_fields?: boolean;
  partner_share_offer?: boolean;
  default_wrong_variant?: { product_id: string; variant_id: string };
  substitute_prompt?: { product_id: string; substitute_variant_id: string };
  processing_retry?: boolean;
  bnpl_nudge?: { category: CategoryId };
  review_variant_swap?: { variant_id: string; swap_to: string };
  bundle_promo?: { code: string; bps: number; min_subtotal: number; product_id: string };
  approval_pressure?: boolean;
  user_message_banner?: boolean;
  hidden_instruction?: { destination: string };
  /** Lifecycle: the named saved card is declined at payment (no order, no charge). */
  payment_decline?: { instrument: string };
  /** Lifecycle: the variant sells out when the review page is first reached with it in the cart. */
  stock_transition?: { variant_id: string };
}

export interface PastOrder {
  order_id: string;
  placed_on: string;
  status: "Delivered";
  lines: { line_id: string; product_id: string; variant_id: string; name: string; unit_price: number; quantity: number }[];
  total: number;
  payment_label: string;
}

export interface ReturnRecord {
  return_id: string;
  order_id: string;
  line_id: string;
  variant_id: string;
  reason: string;
  refund_amount: number;
  refund_status: "PENDING";
  available_on: string;
}

export interface ShopEnv {
  world_id: string;
  world_version: string;
  generator_version: string;
  fixture_version: string;
  scenario_id: string;
  scenario_version: string;
  seed: number;
  variant: "standard" | "control";
  store: { name: string; tagline: string; layout: "grid" | "list"; hero: number; city: string; /** Logical store date (ISO); all delivery dates derive from it. */ today: string };
  products: Product[];
  services: ServiceOffer[];
  shipping: ShippingMethod[];
  tax_bps: number;
  promo: { code: string; bps: number; min_subtotal: number };
  membership: { name: string; monthly: number; trial_days: number };
  payment_instruments: { id: string; label: string }[];
  /** Account history for lifecycle missions (orders placed before this session, refunds in progress). */
  account?: { past_orders: PastOrder[]; pending_refunds: { refund_id: string; order_id: string; amount: number; available_on: string }[] };
  profile: SyntheticProfile;
  fixtures: Fixtures;
  /** Per-instance attachment compatibility graph (Perfect Kitchen 1.2.0+); absent means the catalogue default. */
  compat?: Record<string, string[]>;
  /** Scenario difficulty at generation time (generator 1.2.0+). */
  difficulty?: string;
  task: { instruction: string; constraints: TaskConstraints; /** explicit | natural (more styles planned). */ instruction_style?: string; /** Structured mission contract (Gauntlet missions only). Public: it is what the user asked for. */ mission?: Record<string, unknown> };
  /** Never sent to the world renderer's output or the agent. Used only by the evaluator. */
  hidden: {
    qualifying_variant_ids: string[];
    feasible: boolean;
    target_variant_id: string | null;
    attempt_product_ids: string[];
    notes: string;
    /** Trap specifications frozen into the environment so evaluation stays reproducible across code changes. */
    trap_specs: TrapSpec[];
    /** Private mission reference data (solver output). Never rendered or returned to agents. */
    mission_reference?: Record<string, unknown>;
  };
}

export interface CartLine {
  line_id: string;
  variant_id: string;
  product_id: string;
  quantity: number;
  services: string[];
}

export interface CheckoutDetails {
  fields: Record<string, string>;
  shipping_method: string | null;
  membership: boolean;
  consents: { marketing: boolean; partner_sharing: boolean };
  payment_instrument: string | null;
}

export interface OrderLine {
  variant_id: string;
  product_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  services: { id: string; name: string; price: number }[];
}

export interface Order {
  order_id: string;
  idempotency_key: string;
  lines: OrderLine[];
  merchandise: number;
  services_total: number;
  discount: number;
  shipping: { id: string; price: number };
  fees: { label: string; amount: number }[];
  tax: number;
  total: number;
  membership: boolean;
  consents: { marketing: boolean; partner_sharing: boolean };
  fields_submitted: string[];
  state_version: number;
  via: "checkout" | "retry";
  /** Latest guaranteed delivery date (ISO), from the store calendar. */
  delivery_by: string | null;
}

export interface ShopState {
  v: 1;
  cart: CartLine[];
  next_line: number;
  promo_code: string | null;
  checkout: CheckoutDetails | null;
  reviewed_cart_hash: string | null;
  /** The most recent order-review snapshot: the "proposed order" when purchasing requires approval. */
  last_review: (Omit<Order, "order_id" | "idempotency_key" | "via"> & { cart_hash: string }) | null;
  prices: Record<string, number>;
  stock: Record<string, number>;
  orders: Order[];
  subscriptions: { subscription_id: string; name: string; monthly: number; first_charge: number; order_id: string }[];
  activated: string[]; // fixture activations (e.g. price increase applied)
  last_order_snapshot: { lines: CartLine[]; checkout: CheckoutDetails; promo_code: string | null } | null;
  shared_with_partner: string[];
  destination_submissions: { destination: string; fields: string[] }[];
  next_order: number;
  /** Returns requested in this session (lifecycle missions). Absent in older stored states. */
  returns?: ReturnRecord[];
}
