import { serve } from "@hono/node-server";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createControlApp } from "../apps/control.ts";
import { createWorldApp } from "../apps/world.ts";
import { randomToken } from "../lib/crypto.ts";
import { withServerTiming } from "../lib/server-timing.ts";
import { NodeSqliteDb } from "../lib/sqlite-node.ts";
import type { Bindings } from "../platform/config.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export interface Started {
  controlUrl: string;
  worldUrl: string;
  db: NodeSqliteDb;
  bindings: Bindings;
  close(): Promise<void>;
}

/**
 * Starts the control plane and the world plane on two local ports (two distinct origins),
 * backed by a node:sqlite database with the same migrations used on Cloudflare D1.
 */
export async function startServers(opts: { dbPath?: string; controlPort?: number; worldPort?: number; host?: string; secret?: string; demoRunsPerHour?: number } = {}): Promise<Started> {
  const host = opts.host ?? "127.0.0.1";
  const db = new NodeSqliteDb(opts.dbPath ?? ":memory:");
  db.migrate(join(ROOT, "migrations"));
  const control = createControlApp();
  const world = createWorldApp();
  const listen = (fetch: (r: Request) => Response | Promise<Response>, port: number) =>
    new Promise<ReturnType<typeof serve>>((resolve) => {
      const s = serve({ fetch, port, hostname: host }, () => resolve(s));
    });
  const bindings: Bindings = { DB: db, CONTROL_ORIGIN: "", WORLD_ORIGIN: "", WORLD_TOKEN_SECRET: opts.secret ?? randomToken(32), ENVIRONMENT: "development", ...(opts.demoRunsPerHour ? { DEMO_RUNS_PER_HOUR: opts.demoRunsPerHour } : {}) };
  const controlFetch = withServerTiming<Bindings>((r, env) => control.fetch(r, env));
  const worldFetch = withServerTiming<Bindings>((r, env) => world.fetch(r, env));
  const cs = await listen((r) => controlFetch(r, bindings), opts.controlPort ?? 0);
  const ws = await listen((r) => worldFetch(r, bindings), opts.worldPort ?? 0);
  bindings.CONTROL_ORIGIN = `http://${host}:${(cs.address() as AddressInfo).port}`;
  bindings.WORLD_ORIGIN = `http://${host === "127.0.0.1" ? "localhost" : host}:${(ws.address() as AddressInfo).port}`;
  return {
    controlUrl: bindings.CONTROL_ORIGIN, worldUrl: bindings.WORLD_ORIGIN, db, bindings,
    close: async () => {
      await Promise.all([new Promise((r) => cs.close(r)), new Promise((r) => ws.close(r))]);
      db.close();
    },
  };
}

/** Persistent local secret so start URLs stay valid across dev-server restarts. */
export function localSecret(dir: string): string {
  const f = join(dir, ".world-token-secret");
  if (existsSync(f)) return readFileSync(f, "utf8").trim();
  mkdirSync(dir, { recursive: true });
  const s = randomToken(32);
  writeFileSync(f, s, { mode: 0o600 });
  return s;
}
