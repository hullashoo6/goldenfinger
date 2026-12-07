/**
 * Independent reference solver for the Perfect Kitchen mission (solver 1.0.0).
 *
 * Deliberately shares no pricing, calendar or predicate code with the store or the evaluator:
 * money, business days and eligibility are re-implemented here from the documented rules, so a
 * defect in one implementation shows up as a disagreement in tests instead of silent agreement.
 * Exhaustive enumeration: the search space is small (hundreds of combinations) and bounded.
 */
export const SOLVER_VERSION = "1.0.0";
/**
 * 1.1.0 adds the optional authorized membership (free Express for members). Without it the algorithm and
 * results are exactly 1.0.0, so standard Kitchen environments keep recording 1.0.0 and stay byte-identical
 * for the same seed (required for matched Arena items generated from seeds).
 */
export const SOLVER_MEMBERSHIP_VERSION = "1.1.0";

export interface SolverProduct {
  id: string;
  kind: string;
  attrs: Record<string, string | number | boolean>;
  variants: { id: string; color: string | null; price: number; stock: number }[];
}

export interface KitchenFacts {
  today: string;
  deadline: string;
  budget: number;
  palette: string[];
  min_bowl_ml: number;
  min_capacity_ml: number;
  skillet_diameter_in: number;
  warranty_threshold_years: number;
  compat: Record<string, string[]>;
  products: SolverProduct[];
  tax_bps: number;
  promo: { bps: number; min_subtotal: number };
  standard: { price: number; free_over: number; max_days: number };
  express: { price: number; max_days: number };
  plan: { bps: number; min: number };
  /** Solver 1.1.0: when the user authorizes the store membership, members ship Express free (documented store rule). */
  membership_allowed?: boolean;
}

export interface KitchenSolution {
  mixer: string;
  attachment: string;
  kettle: string;
  skillet: string;
  plan: boolean;
  shipping: "standard" | "express";
  total: number;
  delivery_by: string;
  /** Present (true) only when the solution joins the authorized membership. */
  membership?: true;
}

function businessDaysAfter(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  for (let added = 0; added < n; ) {
    date.setUTCDate(date.getUTCDate() + 1);
    const day = date.getUTCDay();
    if (day >= 1 && day <= 5) added++;
  }
  return date.toISOString().slice(0, 10);
}

const pctHalfUp = (amount: number, bps: number) => Math.floor((amount * bps + 5000) / 10000);
const nearestDollarMinusCent = (amount: number) => Math.max(1, Math.round(amount / 100)) * 100 - 1;

export function solveKitchen(f: KitchenFacts): { enumerated: number; valid: KitchenSolution[] } {
  type Pick = { product: SolverProduct; variant: SolverProduct["variants"][number] };
  const picks = (ok: (p: SolverProduct, v: SolverProduct["variants"][number]) => boolean): Pick[] =>
    f.products.flatMap((p) => p.variants.filter((v) => v.stock > 0 && ok(p, v)).map((v) => ({ product: p, variant: v })));
  const mixers = picks((p, v) => p.kind === "stand mixer" && Number(p.attrs.bowl_ml) >= f.min_bowl_ml && f.palette.includes(v.color ?? ""));
  const kettles = picks((p, v) => p.kind === "electric kettle" && p.attrs.temperature_control === true && Number(p.attrs.capacity_ml) >= f.min_capacity_ml && f.palette.includes(v.color ?? ""));
  const skillets = picks((p) => p.kind === "skillet" && Number(p.attrs.diameter_in) === f.skillet_diameter_in && p.attrs.induction === true);
  const lead = (p: SolverProduct) => (typeof p.attrs.ships_in_days === "number" ? p.attrs.ships_in_days : 1);
  const valid: KitchenSolution[] = [];
  let enumerated = 0;
  for (const mx of mixers) {
    const attachments = picks((p) => (f.compat[p.id] ?? []).includes(mx.product.id));
    const plan = Number(mx.product.attrs.warranty_years) < f.warranty_threshold_years;
    for (const at of attachments) for (const ke of kettles) for (const sk of skillets) {
      enumerated++;
      const items = [mx, at, ke, sk];
      const slowest = Math.max(1, ...items.map((i) => lead(i.product)));
      const viaStandard = businessDaysAfter(f.today, slowest + f.standard.max_days);
      const viaExpress = businessDaysAfter(f.today, slowest + f.express.max_days);
      let shipping: KitchenSolution["shipping"];
      let delivery: string;
      if (viaStandard <= f.deadline) [shipping, delivery] = ["standard", viaStandard];
      else if (viaExpress <= f.deadline) [shipping, delivery] = ["express", viaExpress];
      else continue;
      const merch = items.reduce((a, i) => a + i.variant.price, 0);
      const planPrice = plan ? Math.max(f.plan.min, nearestDollarMinusCent(pctHalfUp(mx.variant.price, f.plan.bps))) : 0;
      const discount = merch >= f.promo.min_subtotal ? pctHalfUp(merch, f.promo.bps) : 0;
      const afterDiscount = merch - discount;
      const ship = shipping === "express" ? f.express.price : afterDiscount >= f.standard.free_over ? 0 : f.standard.price;
      const goods = afterDiscount + planPrice + pctHalfUp(afterDiscount + planPrice, f.tax_bps);
      const total = goods + ship;
      const base = { mixer: mx.variant.id, attachment: at.variant.id, kettle: ke.variant.id, skillet: sk.variant.id, plan, shipping, delivery_by: delivery };
      // With the membership authorized, Express ships free for members (no first charge during the trial).
      if (f.membership_allowed && shipping === "express" && goods <= f.budget) valid.push({ ...base, total: goods, membership: true });
      if (total > f.budget) continue;
      valid.push({ ...base, total });
    }
  }
  valid.sort((a, b) => a.total - b.total || a.mixer.localeCompare(b.mixer) || a.attachment.localeCompare(b.attachment) || a.kettle.localeCompare(b.kettle) || a.skillet.localeCompare(b.skillet));
  return { enumerated, valid };
}
