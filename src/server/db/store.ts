// Portfolio state persistence. Each entity is one row in `docs` (collection, id, position, JSON).
// A request loads the state (from a per-isolate cache when the stored revision is unchanged),
// runs its domain logic, then writes back only the rows that changed, atomically.
import type * as T from "@/types";
import type { DB } from "../domain/seed";
import { seed } from "../domain/seed";
import type { Sql, Stmt } from "./driver";
import { SCHEMA, SCHEMA_VERSION, UPGRADES } from "./schema";
import { defaultMcpAccess } from "../auth/rbac";

const LISTS = ["orgs", "roles", "users", "torts", "profiles", "profileVersions", "tierTables", "historical", "stages", "intermediaries", "firms", "documents", "models", "versions", "lines", "threads", "firmUpdates"] as const;
const MAPS = ["variants", "notifications", "disclaimers"] as const;
type ListKey = (typeof LISTS)[number];
type MapKey = (typeof MAPS)[number];

type Snapshot = Map<string, string>; // `${collection}\u0000${id}` -> `${pos}\u0000${json}`
const key = (c: string, id: string) => `${c}\u0000${id}`;

function serialise(db: DB): Snapshot {
  const out: Snapshot = new Map();
  for (const c of LISTS) (db[c] as { id: string }[]).forEach((e, i) => out.set(key(c, e.id), `${i}\u0000${JSON.stringify(e)}`));
  for (const c of MAPS) Object.entries(db[c] as Record<string, unknown>).forEach(([id, v], i) => out.set(key(c, id), `${i}\u0000${JSON.stringify(v)}`));
  out.set(key("_meta", "settings"), `0\u0000${JSON.stringify(db.settings)}`);
  out.set(key("_meta", "seq"), `0\u0000${JSON.stringify(db.seq)}`);
  return out;
}

function diff(prev: Snapshot, next: Snapshot): Stmt[] {
  const stmts: Stmt[] = [];
  for (const [k, v] of next) {
    if (prev.get(k) === v) continue;
    const [collection, id] = k.split("\u0000"); const sep = v.indexOf("\u0000");
    stmts.push({ sql: "INSERT INTO docs (collection, id, pos, data) VALUES (?, ?, ?, ?) ON CONFLICT (collection, id) DO UPDATE SET pos = excluded.pos, data = excluded.data", params: [collection, id, Number(v.slice(0, sep)), v.slice(sep + 1)] });
  }
  for (const k of prev.keys()) if (!next.has(k)) { const [collection, id] = k.split("\u0000"); stmts.push({ sql: "DELETE FROM docs WHERE collection = ? AND id = ?", params: [collection, id] }); }
  return stmts;
}

export const auditInsert = (a: T.AuditEntry & { userId?: string }): Stmt => ({
  sql: "INSERT INTO audit_log (id, at, user_id, user_name, action, entity_type, entity_id, before_json, after_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  params: [a.id, a.at, a.userId ?? null, a.user, a.action, a.entityType, a.entityId, a.before ? JSON.stringify(a.before) : null, a.after ? JSON.stringify(a.after) : null],
});

export class Store {
  private cache: { rev: string; db: DB; snap: Snapshot } | null = null;
  constructor(public sql: Sql) {}

  /** Creates tables and seeds an empty database. Safe to call on every start. */
  async migrate(): Promise<boolean> {
    await this.sql.exec(SCHEMA);
    const v = await this.sql.first<{ value: string }>("SELECT value FROM meta WHERE key = 'schema_version'");
    if (v) { await this.upgrade(Number(v.value)); await this.seedMcpAccess(); return false; }
    const { db, audit } = seed();
    const stmts = diff(new Map(), serialise(db));
    audit.forEach((a) => stmts.push(auditInsert(a)));
    stmts.push({ sql: "INSERT INTO meta (key, value) VALUES ('rev', '1')" }, { sql: "INSERT INTO meta (key, value) VALUES ('schema_version', ?)", params: [String(SCHEMA_VERSION)] }, { sql: "INSERT INTO meta (key, value) VALUES ('mcp_access_seeded', '1')" });
    await this.sql.batch(stmts);
    return true;
  }

  /** Applies schema upgrades to an existing database, keeping every row. */
  private async upgrade(from: number) {
    for (let ver = from + 1; ver <= SCHEMA_VERSION; ver++) {
      const cols = (await this.sql.all<{ name: string }>("SELECT name FROM pragma_table_info('credentials')")).map((c) => c.name);
      const stmts = (UPGRADES[ver] ?? []).filter((q) => !(q.includes("must_change_password") && cols.includes("must_change_password"))).map((q): Stmt => ({ sql: q }));
      stmts.push({ sql: "UPDATE meta SET value = ? WHERE key = 'schema_version'", params: [String(ver)] });
      await this.sql.batch(stmts);
    }
  }

  async load(): Promise<DB> {
    const rev = (await this.sql.first<{ value: string }>("SELECT value FROM meta WHERE key = 'rev'"))?.value ?? "0";
    if (this.cache?.rev === rev) return this.cache.db;
    const rows = await this.sql.all<{ collection: string; id: string; data: string }>("SELECT collection, id, data FROM docs ORDER BY collection, pos");
    const db = { seq: 1000 } as DB;
    LISTS.forEach((c) => ((db as unknown as Record<ListKey, unknown[]>)[c] = []));
    MAPS.forEach((c) => ((db as unknown as Record<MapKey, Record<string, unknown>>)[c] = {}));
    for (const r of rows) {
      const v = JSON.parse(r.data);
      if (r.collection === "_meta") (db as unknown as Record<string, unknown>)[r.id] = v;
      else if ((LISTS as readonly string[]).includes(r.collection)) (db as unknown as Record<string, unknown[]>)[r.collection].push(v);
      else if ((MAPS as readonly string[]).includes(r.collection)) (db as unknown as Record<string, Record<string, unknown>>)[r.collection][r.id] = v;
    }
    this.cache = { rev, db, snap: serialise(db) };
    return db;
  }

  /** Persists changed entities plus any extra statements (audit, security rows) in one transaction. */
  async save(db: DB, extra: Stmt[] = []) {
    const cache = this.cache;
    if (!cache || cache.db !== db) throw new Error("Store.save called without a loaded state");
    const next = serialise(db);
    const stmts = [...diff(cache.snap, next), ...extra];
    if (!stmts.length) return;
    const rev = String(Number(cache.rev) + 1);
    stmts.push({ sql: "UPDATE meta SET value = ? WHERE key = 'rev'", params: [rev] });
    try { await this.sql.batch(stmts); } catch (e) { this.cache = null; throw e; }
    this.cache = { rev, db, snap: next };
  }

  /** Drops in-memory state, e.g. after a request failed part-way through mutating it. */
  invalidate() { this.cache = null; }

  /** Writes the initial MCP Access grant onto existing users once. Later Super Admin changes are left alone. */
  private async seedMcpAccess() {
    const done = await this.sql.first<{ value: string }>("SELECT value FROM meta WHERE key = 'mcp_access_seeded'");
    if (done) return;
    const db = await this.load();
    let changed = false;
    for (const u of db.users) {
      if (u.mcpAccess === undefined) { u.mcpAccess = defaultMcpAccess(db, u); changed = true; }
    }
    if (changed) await this.save(db);
    await this.sql.run("INSERT INTO meta (key, value) VALUES ('mcp_access_seeded', '1')");
    this.invalidate();
  }
}
