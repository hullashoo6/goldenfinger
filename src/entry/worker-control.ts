import { createControlApp } from "../apps/control.ts";
import type { Bindings } from "../platform/config.ts";
import { runMaintenance } from "../platform/maintenance.ts";

/** Cloudflare Worker for the control plane (marketing site, dashboard, API). D1 binding: DB. */
const app = createControlApp();

export default {
  fetch: (req: Request, env: Bindings, ctx: unknown) => app.fetch(req, env, ctx as never),
  async scheduled(_event: unknown, env: Bindings) {
    const r = await runMaintenance(env);
    console.log("maintenance", JSON.stringify(r));
  },
};
