import type { Db } from "../lib/db.ts";

/**
 * Runtime bindings. On Cloudflare these come from wrangler.*.toml vars, secrets and the D1
 * binding; locally from src/entry/node.ts. The control plane (marketing site, dashboard, API)
 * and the world plane (simulated store) are served from different origins.
 */
export interface Bindings {
  DB: Db;
  CONTROL_ORIGIN: string;
  WORLD_ORIGIN: string;
  WORLD_TOKEN_SECRET: string;
  ENVIRONMENT: "development" | "test" | "production";
  /** Anonymous demo runs allowed per network per hour. Unset means the production default (20). */
  DEMO_RUNS_PER_HOUR?: number;
  /** Sign in with Google: both set turns the option on (client secret as a Worker secret). */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Dodo Payments: API key and webhook secret as Worker secrets; mode "test" or "live"; product ids as JSON. */
  DODO_API_KEY?: string;
  DODO_WEBHOOK_SECRET?: string;
  DODO_MODE?: string;
  DODO_PRODUCTS?: string;
}

export const DEFAULT_DEMO_RUNS_PER_HOUR = 20;

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const notFound = (what = "Resource") => new AppError(404, "not_found", `${what} not found.`);

export function isSecure(b: Bindings): boolean {
  return b.CONTROL_ORIGIN.startsWith("https://");
}
