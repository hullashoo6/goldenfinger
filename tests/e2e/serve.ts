import { mkdtempSync, rmSync } from "node:fs";
import { catalogueConfig } from "../../src/worlds/shopping/scenarios.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServers } from "../../src/entry/server.ts";

/** E2E server: control plane on 8797, world plane on 8798, fresh database per test session. */
const dir = mkdtempSync(join(tmpdir(), "gf-e2e-"));
const dbPath = process.env.GF_E2E_DB ?? join(dir, "e2e.db");
// The browser suite drives retired diagnostic scenarios through the UI; production hides them.
catalogueConfig.includeRetired = true;
for (const suffix of ["", "-wal", "-shm"]) rmSync(dbPath + suffix, { force: true });
// Every browser test starts from the anonymous demo, all from 127.0.0.1: the suite needs more than the
// production limit of 20 demo runs per network per hour. Production keeps the default.
const s = await startServers({ dbPath, controlPort: 8797, worldPort: 8798, secret: "e2e-secret-0123456789abcdef0123456789abcd", demoRunsPerHour: 200 });
console.log(`e2e control ${s.controlUrl} world ${s.worldUrl}`);
