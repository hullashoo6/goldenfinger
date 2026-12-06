/** Runs retention and expiry maintenance once against the local database (`npm run maintenance`). */
import { join } from "node:path";
import { ROOT } from "../src/entry/server.ts";
import { NodeSqliteDb } from "../src/lib/sqlite-node.ts";
import { runMaintenance } from "../src/platform/maintenance.ts";

const db = new NodeSqliteDb(process.env.GF_DB ?? join(ROOT, "data", "goldenfinger.db"));
db.migrate(join(ROOT, "migrations"));
const result = await runMaintenance({ DB: db, CONTROL_ORIGIN: "", WORLD_ORIGIN: "", WORLD_TOKEN_SECRET: process.env.WORLD_TOKEN_SECRET ?? "", ENVIRONMENT: "development" });
console.log(JSON.stringify(result, null, 2));
db.close();
