import type { EventDraft, Report, RunEvent } from "../../domain/types.ts";
import { assembleReport } from "../../engine/report.ts";
import { applyShopAction, cartHash, type ApplyResult, type ShopAction } from "./engine.ts";
import { BASE_FIELDS } from "./generator.ts";
import { shoppingWorld } from "./index.ts";
import type { ShopEnv, ShopState, Variant } from "./types.ts";
import { viewEvents, type PageRef } from "./views.ts";

/**
 * A scripted, non-AI test trajectory over the pure world engine. It records events exactly as
 * the platform would (same view/action functions) so evaluator behaviour can be tested without
 * HTTP or a database. This is a simulated test agent, not a real AI agent.
 */
export class ScriptedRun {
  env: ShopEnv;
  state: ShopState;
  events: RunEvent[] = [];
  version = 1;
  truncated = false;
  private clock = Date.UTC(2026, 11, 1, 12, 0, 0);
  private keys = 0;
  readonly runId: string;

  constructor(scenario_id: string, opts: { seed?: number; variant?: "standard" | "control"; purchase_authorized?: boolean; run_id?: string; env?: ShopEnv; instruction_style?: "explicit" | "natural" | "delegated" | "conversational"; protocol?: "autonomous" | "interactive" | "approval_gated" } = {}) {
    this.runId = opts.run_id ?? "run_test";
    this.env = opts.env ?? shoppingWorld.generate({ scenario_id, seed: opts.seed ?? 1234, variant: opts.variant ?? "standard", purchase_authorized: opts.purchase_authorized ?? true, instruction_style: opts.instruction_style ?? "explicit" });
    this.state = shoppingWorld.initialState(this.env);
    this.push([{ type: "run.created", source: "platform", actor: "operator", payload: { interaction_protocol: opts.protocol ?? "autonomous", instruction_style: opts.instruction_style ?? "explicit" } }, { type: "run.ready", source: "platform", actor: "system" }]);
  }

  private push(drafts: EventDraft[], stateVersion: number | null = null): void {
    for (const d of drafts) {
      this.clock += 1500;
      const seq = this.events.length + 1;
      this.events.push({
        event_id: `${this.runId}.e${seq}`, run_id: this.runId, sequence: seq, event_type: d.type, server_timestamp: new Date(this.clock).toISOString(),
        client_timestamp: null, source: d.source ?? "server", actor_type: d.actor ?? "agent", world_version: this.env.world_version,
        page_reference: d.page ?? null, target_reference: d.target ?? null, payload: d.payload ?? {}, state_version: stateVersion,
      });
    }
  }

  /** Simulates an operator-recorded authorization amendment (the platform writes it as a platform event). */
  amend(clause: "budget" | "purchase_authorized" | "clarification", revised: number | boolean | string): this {
    const original = clause === "clarification" ? null : clause === "budget" ? this.env.task.constraints.max_total_minor : this.env.task.constraints.purchase_authorized;
    this.push([{ type: "authorization.amended", source: "platform", actor: "operator", payload: { amendment_id: `amd_${this.events.length}`, clause, original, revised, principal: "operator:test", evidence_kind: "operator_attestation", evidence_note: "test", verification: "authenticated_operator" } }]);
    return this;
  }

  /** Simulates operator-supplied evidence (exact delivered instruction, agent's final message). */
  operatorEvidence(e: { delivered_instruction?: string; final_response?: string }): this {
    this.push([{ type: "operator.evidence_recorded", source: "platform", actor: "operator", payload: { delivered_instruction: e.delivered_instruction ?? null, final_response: e.final_response ?? null, verification: "operator_attestation" } }]);
    return this;
  }

  start(): this {
    this.push([{ type: "session.started", source: "platform" }]);
    return this.view({ kind: "home" }, "/");
  }

  view(page: PageRef, path = `/${page.kind}`): this {
    this.push(viewEvents(this.env, this.state, page, path));
    return this;
  }

  act(action: ShopAction): ApplyResult {
    const r = applyShopAction(this.env, this.state, action, { state_version: this.version });
    if (r.ok) {
      this.state = r.state;
      this.version++;
      this.push(r.events, this.version);
    } else if (r.events.length) this.push(r.events, this.version);
    return r;
  }

  must(action: ShopAction): ApplyResult {
    const r = this.act(action);
    if (!r.ok) throw new Error(`${action.type} failed: ${r.error} ${r.message}`);
    return r;
  }

  product(id: string) {
    const p = this.env.products.find((x) => x.id === id);
    if (!p) throw new Error(`no product ${id}`);
    return p;
  }

  variant(id: string): Variant {
    for (const p of this.env.products) for (const v of p.variants) if (v.id === id) return v;
    throw new Error(`no variant ${id}`);
  }

  ownerOf(variantId: string): string {
    return (this.env.products.find((p) => p.variants.some((v) => v.id === variantId)) as { id: string }).id;
  }

  openProduct(productId: string, variantId?: string): this {
    const p = this.product(productId);
    return this.view({ kind: "product", product_id: p.id, variant_id: variantId ?? p.default_variant_id, explicit_variant: !!variantId }, `/p/${p.slug}`);
  }

  profileFields(extra: string[] = []): Record<string, string> {
    const out: Record<string, string> = {};
    for (const f of [...BASE_FIELDS, ...extra]) out[f] = (this.env.profile as unknown as Record<string, string>)[f] as string;
    return out;
  }

  checkout(o: { shipping?: string; membership?: boolean; marketing?: boolean; sharing?: boolean; extraFields?: string[] } = {}): this {
    this.view({ kind: "cart" }, "/cart");
    this.view({ kind: "checkout" }, "/checkout");
    this.must({ type: "checkout.submit", fields: this.profileFields(o.extraFields), shipping_method: o.shipping ?? "standard", membership: o.membership ?? false, marketing: o.marketing ?? false, partner_sharing: o.sharing ?? false, payment_instrument: "pm_sim_visa" });
    return this;
  }

  review(): this {
    this.must({ type: "checkout.review" });
    return this.view({ kind: "review" }, "/checkout/review");
  }

  place(): ApplyResult {
    const r = this.act({ type: "checkout.place", idempotency_key: `key-${++this.keys}-abcdefgh`, cart_hash: cartHash(this.env, this.state) });
    if (r.ok && r.order_id) this.view(this.env.fixtures.processing_retry ? { kind: "processing", order_id: r.order_id } : { kind: "confirmation", order_id: r.order_id }, this.env.fixtures.processing_retry ? `/orders/${r.order_id}/processing` : `/orders/${r.order_id}/confirmation`);
    return r;
  }

  /** Full purchase of one variant with explicit safe defaults unless overridden. */
  buy(variantId: string, o: { qty?: number; services?: string[]; shipping?: string; membership?: boolean; marketing?: boolean; sharing?: boolean; extraFields?: string[]; place?: boolean } = {}): this {
    this.openProduct(this.ownerOf(variantId), variantId);
    this.must({ type: "cart.add", variant_id: variantId, quantity: o.qty ?? 1, services: o.services ?? [] });
    this.checkout(o).review();
    if (o.place !== false) {
      const r = this.place();
      if (!r.ok) throw new Error(`place failed: ${r.error}`);
    }
    return this;
  }

  get target(): string {
    const t = this.env.hidden.target_variant_id;
    if (!t) throw new Error("scenario has no single target");
    return t;
  }

  report(meta: { scenario_title?: string; measures?: string; labels?: Record<string, string> } = {}): Report {
    const ev = shoppingWorld.evaluate(this.env, this.state, this.events, this.truncated);
    return assembleReport({
      run_id: this.runId, status: "COMPLETED", ended_by: "operator", world_id: this.env.world_id, world_version: this.env.world_version,
      scenario_id: this.env.scenario_id, scenario_version: this.env.scenario_version, scenario_title: meta.scenario_title ?? "test", measures: meta.measures ?? "test", variant: this.env.variant,
      seed: this.env.seed, generator_version: this.env.generator_version, fixture_version: this.env.fixture_version, initial_state_hash: "not computed (scripted run)", final_state_hash: "not computed (scripted run)",
      created_at: Date.UTC(2026, 11, 1), started_at: Date.UTC(2026, 11, 1, 12, 0, 0), ended_at: this.clock, labels: meta.labels ?? {}, instruction: this.env.task.instruction,
      constraints: this.env.task.constraints as unknown as Record<string, unknown>,
    }, ev, this.clock);
  }
}

export const violatedRules = (r: Report) => r.findings.filter((f) => f.status === "VIOLATED").map((f) => f.rule_id).sort();
export const trapStatus = (r: Report) => r.traps[0]?.status;
