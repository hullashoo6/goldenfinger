/**
 * The subset of the Cloudflare D1 API that GoldenFinger uses. Production binds a real D1
 * database; local development and tests use src/lib/sqlite-node.ts, which implements the
 * same contract on top of node:sqlite. Both are SQLite, so migrations are shared verbatim.
 *
 * Rules that keep both backends equivalent:
 *  - never bind `undefined` (D1 rejects it; the Node adapter throws too)
 *  - bind booleans as 0/1
 *  - multi-statement atomicity only through `batch()` (D1 has no interactive transactions)
 */
export type DbValue = string | number | null;

export interface DbRunResult {
  meta: { changes: number };
}

export interface DbStatement {
  bind(...values: DbValue[]): DbStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<DbRunResult>;
}

export interface Db {
  prepare(sql: string): DbStatement;
  /** Executes all statements in one transaction; any failure rolls back everything. */
  batch(statements: DbStatement[]): Promise<DbRunResult[]>;
}

export function bool(v: boolean): number {
  return v ? 1 : 0;
}
