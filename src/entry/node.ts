import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { runMaintenance } from "../platform/maintenance.ts";
import { localSecret, ROOT, startServers } from "./server.ts";

/**
 * Local development server: `npm run dev`.
 * Control plane (site, dashboard, API): http://127.0.0.1:8787
 * World plane (simulated store):         http://localhost:8788   (a different origin on purpose)
 */
const dataDir = process.env.GF_DATA_DIR ?? join(ROOT, "data");
mkdirSync(dataDir, { recursive: true });
const s = await startServers({
  dbPath: process.env.GF_DB ?? join(dataDir, "goldenfinger.db"),
  controlPort: Number(process.env.PORT ?? 8787),
  worldPort: Number(process.env.WORLD_PORT ?? 8788),
  secret: process.env.WORLD_TOKEN_SECRET ?? localSecret(dataDir),
});
console.log(`GoldenFinger control plane: ${s.controlUrl}`);
console.log(`GoldenFinger world plane:   ${s.worldUrl}`);
setInterval(() => {
  runMaintenance(s.bindings).catch((e: Error) => console.error("maintenance failed:", e.message));
}, 60_000).unref();
