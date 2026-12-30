// Role-based access control. Permissions are always derived on the server from the stored roles and
// user grants; nothing the browser sends about roles or permissions is trusted.
import type * as T from "@/types";
import { EXTERNAL_ALLOWED, PERMISSION_KEYS, SUPER_ADMIN_ONLY, SUPER_ADMIN_ROLE_ID, isAdministratorPermissions, requiresMfa } from "@/lib/permissions";
import type { DB } from "../domain/seed";

export const isInternalOrg = (o: T.Organisation | undefined) => o?.type === "CAMG";

export function isSuperAdminUser(db: DB, u: T.User) {
  const org = db.orgs.find((o) => o.id === u.orgId);
  return isInternalOrg(org) && u.roleIds.includes(SUPER_ADMIN_ROLE_ID) && db.roles.some((r) => r.id === SUPER_ADMIN_ROLE_ID);
}

export function effectivePermissions(db: DB, u: T.User): string[] {
  if (isSuperAdminUser(db, u)) return [...PERMISSION_KEYS, ...SUPER_ADMIN_ONLY];
  const org = db.orgs.find((o) => o.id === u.orgId);
  const granted = new Set([...db.roles.filter((r) => u.roleIds.includes(r.id)).flatMap((r) => r.permissions), ...(u.permissions ?? [])]);
  return PERMISSION_KEYS.filter((k) => granted.has(k) && (isInternalOrg(org) || EXTERNAL_ALLOWED.includes(k)));
}

/** MFA applies to internal administrators only (Super Admin and any role with admin permissions). */
export const mfaRequiredFor = (db: DB, u: T.User) => isInternalOrg(db.orgs.find((o) => o.id === u.orgId)) && requiresMfa(effectivePermissions(db, u));

/** Default MCP Access for a user who has never been given an explicit grant. */
export function defaultMcpAccess(db: DB, u: T.User) {
  if (!isInternalOrg(db.orgs.find((o) => o.id === u.orgId))) return false;
  return isAdministratorPermissions(effectivePermissions(db, u), isSuperAdminUser(db, u));
}

/** MCP Access is a connection permission only. External users stay excluded in this release. */
export function hasMcpAccess(db: DB, u: T.User) {
  if (!accountUsable(db, u) || !isInternalOrg(db.orgs.find((o) => o.id === u.orgId))) return false;
  return u.mcpAccess ?? defaultMcpAccess(db, u);
}

/** Whether the account may hold a session at all right now. */
export function accountUsable(db: DB, u: T.User | undefined): u is T.User {
  if (!u || u.status !== "ACTIVE") return false;
  const org = db.orgs.find((o) => o.id === u.orgId);
  return !!org && org.active;
}

export function buildSession(db: DB, userId: string, extra: Partial<Pick<T.Session, "authMethod" | "linkModelId" | "landing">> = {}): T.Session {
  const user = db.users.find((u) => u.id === userId)!;
  const organisation = db.orgs.find((o) => o.id === user.orgId)!;
  const roles = db.roles.filter((r) => user.roleIds.includes(r.id));
  const permissions = effectivePermissions(db, user);
  return {
    user: publicUser(user), organisation, roles, permissions, isSuperAdmin: isSuperAdminUser(db, user),
    scope: { orgId: organisation.id, orgType: organisation.type, firmId: organisation.firmId },
    mfaRequired: isInternalOrg(organisation) && requiresMfa(permissions), disclaimerAcceptedAt: db.disclaimers[user.id], ...extra,
  };
}

/** User record as returned to its owner or to non-admin callers: no custom grants or credential state. */
export function publicUser(u: T.User): T.User {
  const { permissions: _p, hasPassword: _h, mfaEnrolled: _m, ...rest } = u;
  return structuredClone(rest);
}
