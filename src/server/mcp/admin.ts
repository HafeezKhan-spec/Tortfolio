import { me, superAdmin } from "../domain/context";
import { hasMcpAccess } from "../auth/rbac";
import { getDb, ctx } from "../domain/context";
import { forbidden } from "../errors";

export async function mcpStatus() {
  const s = me();
  const tokens = await ctx().sql.all<{ client_id: string; created_at: number; last_used_at: number | null; expires_at: number }>(
    "SELECT client_id, created_at, last_used_at, expires_at FROM oauth_tokens WHERE user_id = ? AND kind = 'REFRESH' AND revoked_at IS NULL AND expires_at > ?", s.user.id, Date.now());
  return { mcpAccess: hasMcpAccess(getDb(), getDb().users.find((u) => u.id === s.user.id)!), connections: tokens.map((t) => ({ clientId: t.client_id, connectedAt: new Date(t.created_at).toISOString(), lastActivity: t.last_used_at ? new Date(t.last_used_at).toISOString() : null })) };
}

export async function disconnectOwnMcp() {
  const s = me();
  await ctx().sql.run("UPDATE oauth_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", Date.now(), s.user.id);
  return { ok: true };
}

export async function mcpAdminOverview() {
  superAdmin();
  const db = getDb();
  const users = db.users.filter((u) => hasMcpAccess(db, u)).map((u) => ({ id: u.id, name: u.name, email: u.email, mcpAccess: true }));
  const tokens = await ctx().sql.all<{ user_id: string; client_id: string; created_at: number; last_used_at: number | null }>(
    "SELECT user_id, client_id, created_at, last_used_at FROM oauth_tokens WHERE kind = 'REFRESH' AND revoked_at IS NULL AND expires_at > ?", Date.now());
  const activity = await ctx().sql.all("SELECT id, at, user_id, user_name, tool, ok, entity_type, entity_id, detail FROM mcp_activity ORDER BY at DESC LIMIT 200");
  return {
    users,
    connections: tokens.map((t) => ({ userId: t.user_id, userName: db.users.find((u) => u.id === t.user_id)?.name ?? t.user_id, clientId: t.client_id, connectedAt: new Date(t.created_at).toISOString(), lastActivity: t.last_used_at ? new Date(t.last_used_at).toISOString() : null })),
    activity,
  };
}

export async function revokeUserMcp(userId: string) {
  superAdmin();
  await ctx().sql.run("UPDATE oauth_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", Date.now(), userId);
  return { ok: true };
}

export function assertNoMcpPrivilegeChange() {
  throw forbidden("MCP Access can only be changed by a Super Admin in the Tortfolio application.");
}
