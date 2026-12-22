// Minimal SQL driver used by the store. Two implementations: Cloudflare D1 (production on Workers)
// and Node's built-in SQLite (local development, tests and any Node host).
import { envBinding, envVar } from "../env";

export type SqlValue = string | number | null;
export interface Stmt { sql: string; params?: SqlValue[] }
export interface Sql {
  all<T = Record<string, unknown>>(sql: string, ...params: SqlValue[]): Promise<T[]>;
  first<T = Record<string, unknown>>(sql: string, ...params: SqlValue[]): Promise<T | undefined>;
  /** Returns the number of changed rows. */
  run(sql: string, ...params: SqlValue[]): Promise<number>;
  /** Runs all statements atomically. */
  batch(stmts: Stmt[]): Promise<void>;
  exec(sql: string): Promise<void>;
  readonly kind: "d1" | "sqlite";
  close?(): void;
}

interface D1Like {
  prepare(sql: string): { bind(...v: unknown[]): { all(): Promise<{ results: unknown[] }>; first(): Promise<unknown>; run(): Promise<{ meta?: { changes?: number } }> } };
  batch(stmts: unknown[]): Promise<unknown>;
  exec(sql: string): Promise<unknown>;
}

function d1Driver(db: D1Like): Sql {
  return {
    kind: "d1",
    async all<T>(sql: string, ...p: SqlValue[]) { return (await db.prepare(sql).bind(...p).all()).results as T[]; },
    async first<T>(sql: string, ...p: SqlValue[]) { return ((await db.prepare(sql).bind(...p).first()) ?? undefined) as T | undefined; },
    async run(sql: string, ...p: SqlValue[]) { return (await db.prepare(sql).bind(...p).run()).meta?.changes ?? 0; },
    async batch(stmts) { if (stmts.length) await db.batch(stmts.map((s) => db.prepare(s.sql).bind(...(s.params ?? [])))); },
    async exec(sql) { for (const s of splitStatements(sql)) await db.prepare(s).bind().run(); },
  };
}

interface SqliteDb { exec(sql: string): void; close(): void; prepare(sql: string): { all(...p: unknown[]): unknown[]; get(...p: unknown[]): unknown; run(...p: unknown[]): { changes: number | bigint } } }

function sqliteDriver(db: SqliteDb): Sql {
  return {
    kind: "sqlite",
    async all<T>(sql: string, ...p: SqlValue[]) { return db.prepare(sql).all(...p) as T[]; },
    async first<T>(sql: string, ...p: SqlValue[]) { return (db.prepare(sql).get(...p) ?? undefined) as T | undefined; },
    async run(sql: string, ...p: SqlValue[]) { return Number(db.prepare(sql).run(...p).changes); },
    async batch(stmts) {
      if (!stmts.length) return;
      db.exec("BEGIN IMMEDIATE");
      try { for (const s of stmts) db.prepare(s.sql).run(...(s.params ?? [])); db.exec("COMMIT"); }
      catch (e) { db.exec("ROLLBACK"); throw e; }
    },
    async exec(sql) { db.exec(sql); },
    close() { db.close(); },
  };
}

function splitStatements(sql: string) { return sql.split(";").map((s) => s.trim()).filter(Boolean); }

/** Opens the configured database: the D1 binding `DB` if present, otherwise a SQLite file. */
export async function openDatabase(opts: { sqlitePath?: string } = {}): Promise<Sql> {
  const d1 = envBinding<D1Like>("DB");
  if (d1 && typeof d1.prepare === "function") return d1Driver(d1);
  const path = opts.sqlitePath ?? envVar("TORTFOLIO_DB_PATH") ?? ".data/tortfolio.sqlite";
  if (!opts.sqlitePath && (envVar("RAILWAY_ENVIRONMENT") || envVar("RAILWAY_PROJECT_ID"))) {
    const normalised = path.replace(/\\/g, "/");
    if (normalised !== ":memory:" && !normalised.startsWith("/data/")) {
      console.warn("[tortfolio] On Railway, set TORTFOLIO_DB_PATH=/data/tortfolio.sqlite and mount a volume at /data so the database survives restarts.");
    }
  }
  let mod: { DatabaseSync: new (p: string) => SqliteDb };
  try {
    const spec = "node:sqlite";
    mod = await import(/* @vite-ignore */ spec);
  } catch {
    throw new Error("No database configured. Bind a Cloudflare D1 database as `DB`, or run on Node 22.13+ for the built-in SQLite store.");
  }
  if (path !== ":memory:") {
    const fsSpec = "node:fs", pathSpec = "node:path";
    const fs: { mkdirSync(p: string, o: { recursive: boolean }): void } = await import(/* @vite-ignore */ fsSpec);
    const np: { dirname(p: string): string } = await import(/* @vite-ignore */ pathSpec);
    fs.mkdirSync(np.dirname(path), { recursive: true });
  }
  const db = new mod.DatabaseSync(path);
  if (path !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  return sqliteDriver(db);
}
