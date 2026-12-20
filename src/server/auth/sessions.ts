// Server-side sessions. The browser holds only an opaque token in an HttpOnly cookie; the database holds
// its SHA-256 hash. Every request re-reads the account, roles and permissions, so permission changes,
// deactivation and link revocation take effect on the very next request.
import type { RequestCtx } from "../domain/context";
import { buildSession, accountUsable, mfaRequiredFor } from "./rbac";
import { randomToken, sha256Hex } from "./crypto";
import type { Stmt } from "../db/driver";

export const SESSION_COOKIE = "tf_session";
export const SESSION_IDLE_MS = 8 * 60 * 60 * 1000;
export const SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000;

function cookie(c: RequestCtx, value: string, maxAgeSec: number) {
  const secure = c.origin.startsWith("https://") ? "; Secure" : "";
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}
export const clearCookie = (c: RequestCtx) => { c.setCookie = cookie(c, "", 0); };

export function readCookie(header: string | null, name = SESSION_COOKIE) {
  if (!header) return null;
  for (const part of header.split(";")) { const [k, ...v] = part.trim().split("="); if (k === name) return v.join("=") || null; }
  return null;
}

/** PASSWORD_MFA marks a staff session that passed MFA; administrators need one. */
export type SessionMethod = "PASSWORD" | "PASSWORD_MFA" | "MAGIC_LINK";
export async function startSession(c: RequestCtx, userId: string, method: SessionMethod, publishLinkId?: string) {
  const token = randomToken("s_"); const hash = await sha256Hex(token); const t = Date.now();
  c.pending.push({ sql: "INSERT INTO sessions (token_hash, user_id, auth_method, publish_link_id, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)", params: [hash, userId, method, publishLinkId ?? null, t, t, t + SESSION_MAX_MS] });
  c.setCookie = cookie(c, token, SESSION_MAX_MS / 1000);
  c.sessionTokenHash = hash;
}

export const revokeUserSessions = (userId: string, exceptHash?: string): Stmt =>
  exceptHash ? { sql: "DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", params: [userId, exceptHash] } : { sql: "DELETE FROM sessions WHERE user_id = ?", params: [userId] };

interface SessionRow { token_hash: string; user_id: string; auth_method: SessionMethod; publish_link_id: string | null; last_seen_at: number; expires_at: number }

export async function resolveSession(c: RequestCtx, cookieHeader: string | null) {
  const token = readCookie(cookieHeader);
  if (!token) return;
  const hash = await sha256Hex(token);
  const row = await c.sql.first<SessionRow>("SELECT token_hash, user_id, auth_method, publish_link_id, last_seen_at, expires_at FROM sessions WHERE token_hash = ?", hash);
  const t = Date.now();
  if (!row || row.expires_at < t || row.last_seen_at + SESSION_IDLE_MS < t) {
    if (row) await c.sql.run("DELETE FROM sessions WHERE token_hash = ?", hash);
    clearCookie(c); return;
  }
  const user = c.db.users.find((u) => u.id === row.user_id);
  if (!accountUsable(c.db, user)) { await c.sql.run("DELETE FROM sessions WHERE user_id = ?", row.user_id); clearCookie(c); return; }
  const internalUser = c.db.orgs.find((o) => o.id === user.orgId)?.type === "CAMG";
  if (internalUser !== (row.auth_method !== "MAGIC_LINK")) { await c.sql.run("DELETE FROM sessions WHERE token_hash = ?", hash); clearCookie(c); return; }
  // Someone granted admin permissions after signing in without MFA must sign in again and pass MFA.
  if (internalUser && row.auth_method !== "PASSWORD_MFA" && mfaRequiredFor(c.db, user)) { await c.sql.run("DELETE FROM sessions WHERE token_hash = ?", hash); clearCookie(c); return; }
  let linkModelId: string | undefined;
  if (row.publish_link_id) {
    const link = await c.sql.first<{ model_id: string; revoked_at: number | null; user_id: string }>("SELECT model_id, revoked_at, user_id FROM publish_links WHERE id = ?", row.publish_link_id);
    if (!link || link.revoked_at || link.user_id !== user.id) { await c.sql.run("DELETE FROM sessions WHERE token_hash = ?", hash); clearCookie(c); return; }
    linkModelId = link.model_id;
  }
  c.session = buildSession(c.db, user.id, { authMethod: row.auth_method === "MAGIC_LINK" ? "MAGIC_LINK" : "PASSWORD", linkModelId });
  c.sessionTokenHash = hash;
  if (t - row.last_seen_at > 60_000) await c.sql.run("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?", t, hash);
}
