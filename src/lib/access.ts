// Which signed-in users may open which screen. This only decides what the shell renders: the server checks every
// API request on its own, so a blocked screen would show no data even if this map were wrong.
import type { PermissionKey, Session } from "@/types";

type Rule = { test: RegExp; allow: (s: Session) => boolean };
const has = (s: Session, ...keys: PermissionKey[]) => keys.every((k) => s.permissions.includes(k));
const internal = (s: Session) => s.scope.orgType === "CAMG";
const staff = (...keys: PermissionKey[]) => (s: Session) => internal(s) && has(s, ...keys);

const RULES: Rule[] = [
  { test: /^\/dashboard$/, allow: () => true },
  { test: /^\/profile$/, allow: () => true },
  { test: /^\/published\/[^/]+$/, allow: (s) => has(s, "model:read") },
  { test: /^\/admin\/(users|roles|permissions|mcp)$/, allow: (s: Session) => internal(s) && !!s.isSuperAdmin },
  { test: /^\/admin\/settings$/, allow: staff("settings:manage") },
  { test: /^\/admin$/, allow: staff("org:manage") },
  { test: /^\/audit$/, allow: staff("audit:read") },
  { test: /^\/models\/new$/, allow: staff("model:create") },
  { test: /^\/models\/[^/]+\/reallocate$/, allow: staff("model:reallocate") },
  { test: /^\/models(\/.*)?$/, allow: staff("model:read") },
  { test: /^\/library\/new$/, allow: staff("tort:create") },
  { test: /^\/library\/(stages|intermediaries)$/, allow: staff("tort:read") },
  { test: /^\/library(\/.*)?$/, allow: staff("tort:read") },
  { test: /^\/firms(\/.*)?$/, allow: staff("firm:read") },
  { test: /^\/comments$/, allow: staff("comment:read") },
  { test: /^\/ai$/, allow: staff("ai:use") },
];

/** Whether the session may open this path. Unknown paths are denied for external users and allowed for staff (the API still decides). */
export function canOpen(session: Session, pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  // A publish-link session is pinned to its one published model.
  if (session.linkModelId) return path === "/profile" || (!!session.landing && path === session.landing);
  const rule = RULES.find((r) => r.test.test(path));
  return rule ? rule.allow(session) : internal(session);
}
