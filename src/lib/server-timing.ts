import type { Db, DbStatement } from "./db.ts";

/**
 * Server-Timing (performance 1.0.0): every response reports the server-side time it took, the time spent in the
 * database and the number of queries and batches. Clients (probes, browsers' devtools) can then separate server
 * cost from network distance. Values are durations only: no identifiers or data. Wall-clock reads around I/O are
 * meaningful on Workers because the clock advances on I/O.
 */
export interface DbStats { queries: number; batches: number; ms: number }

export function instrumentDb(db: Db, stats: DbStats): Db {
  const inner = new WeakMap<DbStatement, DbStatement>();
  const timed = async <T>(f: () => Promise<T>, batch: boolean): Promise<T> => {
    const t = Date.now();
    try {
      return await f();
    } finally {
      stats.ms += Date.now() - t;
      if (batch) stats.batches++;
      else stats.queries++;
    }
  };
  const wrap = (s: DbStatement): DbStatement => {
    const w: DbStatement = {
      bind: (...v) => wrap(s.bind(...v)),
      first: <T>() => timed(() => s.first<T>(), false),
      all: <T>() => timed(() => s.all<T>(), false),
      run: () => timed(() => s.run(), false),
    };
    inner.set(w, s);
    return w;
  };
  return {
    prepare: (sql) => wrap(db.prepare(sql)),
    // D1 requires its own statement objects in a batch.
    batch: (statements) => timed(() => db.batch(statements.map((x) => inner.get(x) ?? x)), true),
  };
}

/** Wraps a fetch handler: instruments the DB binding per request and appends a Server-Timing header. */
export function withServerTiming<E extends { DB: Db }>(handler: (req: Request, env: E, ctx?: unknown) => Response | Promise<Response>) {
  return async (req: Request, env: E, ctx?: unknown): Promise<Response> => {
    const t0 = Date.now();
    const stats: DbStats = { queries: 0, batches: 0, ms: 0 };
    const res = await handler(req, { ...env, DB: instrumentDb(env.DB, stats) }, ctx);
    const value = `app;dur=${Date.now() - t0}, db;dur=${stats.ms};desc="${stats.queries} queries, ${stats.batches} batches"`;
    try {
      res.headers.append("Server-Timing", value);
      return res;
    } catch {
      // Some responses have immutable headers (e.g. redirects from fetch); copy them.
      const copy = new Response(res.body, res);
      copy.headers.append("Server-Timing", value);
      return copy;
    }
  };
}
