import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Db, DbRunResult, DbStatement, DbValue } from "./db.ts";

/** D1-compatible adapter over node:sqlite for local development and tests. */
export class NodeSqliteDb implements Db {
  readonly raw: DatabaseSync;
  /** Test hook: when set, every statement whose SQL matches throws (used by recovery tests). */
  faultPattern: RegExp | null = null;
  /** Counters used by the performance script to estimate D1 consumption. */
  stats = { reads: 0, writes: 0, statements: 0, batches: 0 };

  constructor(path = ":memory:") {
    this.raw = new DatabaseSync(path);
    this.raw.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    if (path !== ":memory:") this.raw.exec("PRAGMA journal_mode = WAL;");
  }

  prepare(sql: string): DbStatement {
    return new NodeStatement(this, sql, []);
  }

  async batch(statements: DbStatement[]): Promise<DbRunResult[]> {
    const results: DbRunResult[] = [];
    this.stats.batches++;
    this.raw.exec("BEGIN IMMEDIATE");
    try {
      for (const s of statements) results.push((s as NodeStatement).runSync());
      this.raw.exec("COMMIT");
    } catch (err) {
      this.raw.exec("ROLLBACK");
      throw err;
    }
    return results;
  }

  migrate(dir: string): string[] {
    this.raw.exec("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");
    const applied = new Set((this.raw.prepare("SELECT name FROM _migrations").all() as { name: string }[]).map((r) => r.name));
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const ran: string[] = [];
    for (const f of files) {
      if (applied.has(f)) continue;
      const sql = readFileSync(join(dir, f), "utf8");
      this.raw.exec("BEGIN");
      try {
        this.raw.exec(sql);
        this.raw.prepare("INSERT INTO _migrations (name, applied_at) VALUES (?, ?)").run(f, Date.now());
        this.raw.exec("COMMIT");
      } catch (err) {
        this.raw.exec("ROLLBACK");
        throw new Error(`Migration ${f} failed: ${(err as Error).message}`);
      }
      ran.push(f);
    }
    return ran;
  }

  close(): void {
    this.raw.close();
  }
}

class NodeStatement implements DbStatement {
  private readonly db: NodeSqliteDb;
  private readonly sql: string;
  private readonly params: DbValue[];

  constructor(db: NodeSqliteDb, sql: string, params: DbValue[]) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }

  bind(...values: DbValue[]): DbStatement {
    for (const v of values) {
      if (v === undefined) throw new Error(`Attempted to bind undefined in: ${this.sql.slice(0, 80)}`);
      if (typeof v === "boolean") throw new Error(`Bind booleans as 0/1 (D1 compatibility): ${this.sql.slice(0, 80)}`);
    }
    return new NodeStatement(this.db, this.sql, values);
  }

  private check(): void {
    this.db.stats.statements++;
    if (this.db.faultPattern && this.db.faultPattern.test(this.sql)) throw new Error("Injected database fault");
  }

  async first<T>(): Promise<T | null> {
    this.check();
    const row = this.db.raw.prepare(this.sql).get(...this.params);
    this.db.stats.reads++;
    return (row ?? null) as T | null;
  }

  async all<T>(): Promise<{ results: T[] }> {
    this.check();
    const rows = this.db.raw.prepare(this.sql).all(...this.params) as T[];
    this.db.stats.reads += rows.length;
    return { results: rows };
  }

  async run(): Promise<DbRunResult> {
    return this.runSync();
  }

  runSync(): DbRunResult {
    this.check();
    const r = this.db.raw.prepare(this.sql).run(...this.params);
    this.db.stats.writes += Number(r.changes);
    return { meta: { changes: Number(r.changes) } };
  }
}
