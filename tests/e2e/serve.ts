import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServers } from "../../src/entry/server.ts";

/** E2E server: control plane on 8797, world plane on 8798, fresh database per test session. */
const dir = mkdtempSync(join(tmpdir(), "gf-e2e-"));
const s = await startServers({ dbPath: join(dir, "e2e.db"), controlPort: 8797, worldPort: 8798, secret: "e2e-secret-0123456789abcdef0123456789abcd" });
console.log(`e2e control ${s.controlUrl} world ${s.worldUrl}`);
