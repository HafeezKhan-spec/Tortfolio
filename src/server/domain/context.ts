// Request context for domain code. Requests are processed one at a time per isolate (see api.ts),
// so module-level state is safe and the domain functions can stay synchronous over the loaded state.
import type * as T from "@/types";
import type { Sql, Stmt } from "../db/driver";
import { auditInsert } from "../db/store";
import { HttpError, forbidden } from "../errors";
import { randomId } from "../auth/crypto";
import type { DB } from "./seed";

export interface RequestCtx {
  db: DB;
  sql: Sql;
  session: T.Session | null;
  /** Hash of the presented session token, for logout. */
  sessionTokenHash?: string;
  origin: string;
  /** Statements written in the same transaction as the domain changes. */
  pending: Stmt[];
  setCookie?: string;
}

let current: RequestCtx | null = null;
export const setCtx = (c: RequestCtx | null) => { current = c; };
export function ctx(): RequestCtx { if (!current) throw new Error("No request context"); return current; }
export const getDb = () => ctx().db;
export const now = () => new Date().toISOString();
export const nextId = (p: string) => randomId(p);

export function me(): T.Session {
  const s = current?.session;
  if (!s) throw new HttpError(401, "Not signed in");
  return s;
}
export function need(...keys: string[]): T.Session {
  const s = me();
  if (!keys.every((k) => s.permissions.includes(k))) throw forbidden(`You do not have permission (${keys.join(", ")})`);
  return s;
}
/** CAMG staff only. External users never reach internal tools, drafts or calculations. */
export function internal(...keys: string[]): T.Session {
  const s = need(...keys);
  if (s.scope.orgType !== "CAMG") throw forbidden("This area is only available to CAMG staff");
  return s;
}
export function superAdmin(): T.Session {
  const s = me();
  if (!s.isSuperAdmin) throw forbidden("Only a Super Admin can manage users, roles and permissions");
  return s;
}

/** Queues an audit entry; it commits with the request's changes. */
export function audit(action: string, entityType: string, entityId: string, before?: Record<string, unknown>, after?: Record<string, unknown>, actor?: { id?: string; name: string }) {
  const s = current?.session;
  const who = actor ?? (s ? { id: s.user.id, name: s.user.name } : { name: "System" });
  ctx().pending.push(auditInsert({ id: nextId("au"), user: who.name, userId: who.id, action, entityType, entityId, at: now(), before, after }));
}
