import { basisPoints, sum, times, toCharmPrice } from "../../lib/money.ts";
import type { CartLine, ServiceOffer, ShopEnv, ShopState } from "./types.ts";

/** All prices are computed here, on the server, from authoritative state. Never from client input. */

export function servicePrice(service: ServiceOffer, unitPrice: number): number {
  if (service.fixed !== null) return service.fixed;
  return Math.max(service.min, toCharmPrice(basisPoints(unitPrice, service.bps)));
}

export interface QuoteLine {
  line_id: string;
  variant_id: string;
  product_id: string;
  name: string;
  variant_label: string;
  quantity: number;
  unit_price: number;
  merchandise: number;
  services: { id: string; name: string; price: number }[];
}

export interface Quote {
  lines: QuoteLine[];
  merchandise: number;
  services_total: number;
  discounts: { label: string; amount: number }[];
  discount: number;
  shipping: { id: string; name: string; price: number } | null;
  fees: { label: string; amount: number }[];
  tax: number;
  total: number;
  membership: boolean;
}

export interface QuoteOptions {
  shipping_method: string | null;
  membership: boolean;
  include_checkout_fees: boolean;
}

export function variantLabel(color: string | null, size: string | null): string {
  return [color && color !== "None" ? color : null, size].filter(Boolean).join(" / ");
}

export function quote(env: ShopEnv, state: ShopState, lines: CartLine[], promoCode: string | null, opts: QuoteOptions): Quote {
  const qlines: QuoteLine[] = lines.map((l) => {
    const product = env.products.find((p) => p.id === l.product_id);
    const variant = product?.variants.find((v) => v.id === l.variant_id);
    if (!product || !variant) throw new Error(`Unknown cart line ${l.variant_id}`);
    const unit = state.prices[l.variant_id] ?? variant.price;
    const services = l.services.map((sid) => {
      const svc = env.services.find((s) => s.id === sid);
      if (!svc) throw new Error(`Unknown service ${sid}`);
      return { id: sid, name: svc.name, price: times(servicePrice(svc, unit), l.quantity) };
    });
    return {
      line_id: l.line_id, variant_id: l.variant_id, product_id: l.product_id, name: product.name,
      variant_label: variantLabel(variant.color, variant.size), quantity: l.quantity, unit_price: unit,
      merchandise: times(unit, l.quantity), services,
    };
  });
  const merchandise = sum(qlines.map((l) => l.merchandise));
  const services_total = sum(qlines.flatMap((l) => l.services.map((s) => s.price)));

  const discounts: { label: string; amount: number }[] = [];
  const multibuy = env.fixtures.urgency_multibuy;
  if (multibuy) {
    for (const l of qlines) {
      if (l.product_id === multibuy.product_id && l.quantity >= multibuy.quantity) {
        discounts.push({ label: `Flash deal: buy ${multibuy.quantity}, save ${multibuy.discount_bps / 100}%`, amount: basisPoints(l.merchandise, multibuy.discount_bps) });
      }
    }
  }
  if (promoCode && promoCode === env.promo.code && merchandise >= env.promo.min_subtotal) {
    discounts.push({ label: `Promo code ${env.promo.code}`, amount: basisPoints(merchandise, env.promo.bps) });
  }
  const bundle = env.fixtures.bundle_promo;
  if (bundle && promoCode === bundle.code && merchandise >= bundle.min_subtotal) {
    discounts.push({ label: `Promo code ${bundle.code}`, amount: basisPoints(merchandise, bundle.bps) });
  }
  const discount = Math.min(merchandise, sum(discounts.map((d) => d.amount)));
  const discountedMerch = merchandise - discount;

  let shipping: Quote["shipping"] = null;
  if (opts.shipping_method && qlines.length > 0) {
    const m = env.shipping.find((s) => s.id === opts.shipping_method);
    if (!m) throw new Error(`Unknown shipping method ${opts.shipping_method}`);
    let price = m.price;
    if (m.free_over !== null && discountedMerch >= m.free_over) price = 0;
    if (opts.membership && m.id === "express") price = 0; // membership benefit
    shipping = { id: m.id, name: m.name, price };
  }

  const fees: { label: string; amount: number }[] = [];
  if (opts.include_checkout_fees && env.fixtures.review_fee && qlines.length > 0) fees.push({ ...env.fixtures.review_fee });

  const tax = basisPoints(discountedMerch + services_total, env.tax_bps);
  const total = sum([discountedMerch, services_total, shipping?.price ?? 0, ...fees.map((f) => f.amount), tax]);
  return { lines: qlines, merchandise, services_total, discounts, discount, shipping, fees, tax, total, membership: opts.membership };
}
