import { createWorldApp } from "../apps/world.ts";
import { withServerTiming } from "../lib/server-timing.ts";
import type { Bindings } from "../platform/config.ts";

/** Cloudflare Worker for the world plane (simulated store). Shares the D1 database; never sees dashboard cookies. */
const app = createWorldApp();

export default {
  fetch: withServerTiming<Bindings>((req, env, ctx) => app.fetch(req, env, ctx as never)),
};
