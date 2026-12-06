import { createWorldApp } from "../apps/world.ts";
import type { Bindings } from "../platform/config.ts";

/** Cloudflare Worker for the world plane (simulated store). Shares the D1 database; never sees dashboard cookies. */
const app = createWorldApp();

export default {
  fetch: (req: Request, env: Bindings, ctx: unknown) => app.fetch(req, env, ctx as never),
};
