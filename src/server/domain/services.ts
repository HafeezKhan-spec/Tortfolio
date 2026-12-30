// Domain services: the authoritative implementation of every non-auth API operation.
// Each operation checks the caller's permissions and record scope on the server. External (funder /
// firm) users only ever see models published to them, with hidden fields stripped server-side.
import type * as T from "@/types";
import { OVERRIDABLE_FIELDS } from "@/types";
import { EMAIL_RE } from "@/lib/rules";
import { PERMISSION_KEYS, SUPER_ADMIN_ROLE_ID, isGrantable } from "@/lib/permissions";
import { changeReasonValid, isReviewOverdue, isVersionEditable, reallocationBalanced, tierSharesTotal, tierSharesValid } from "@/lib/rules";
import { HttpError, forbidden, invalid, notFound } from "../errors";
import { appBaseUrl } from "../env";
import { linkEmail, sendEmail } from "../email";
import { b64url, randomToken, sha256Hex } from "../auth/crypto";
import { accountUsable, buildSession, defaultMcpAccess, effectivePermissions, hasMcpAccess, isInternalOrg, isSuperAdminUser, mfaRequiredFor, publicUser } from "../auth/rbac";
import { revokeUserSessions } from "../auth/sessions";
import { checkPassword, getCred, setPasswordStmt } from "../auth/service";
import { audit, ctx, getDb, internal, me, need, nextId, now, superAdmin } from "./context";
import { calculate } from "./calc";
import { PERMISSIONS } from "./seed";

const clone = <X>(x: X): X => structuredClone(x);
/** Copies only allowed fields from client input (no mass assignment of ids, status, counters…). */
function pick<K extends string>(input: unknown, keys: readonly K[]): Partial<Record<K, unknown>> {
  const out: Partial<Record<K, unknown>> = {};
  if (input && typeof input === "object") for (const k of keys) if (k in input && (input as Record<string, unknown>)[k] !== undefined) out[k] = (input as Record<string, unknown>)[k];
  return out;
}
const str = (v: unknown, field: string, label: string) => { if (typeof v !== "string" || !v.trim()) throw invalid(`${label} is required`, [{ field, message: `${label} is required` }]); return v.trim(); };

function notify(userIds: string[], n: Omit<T.AppNotification, "id" | "read" | "createdAt">) {
  const db = getDb();
  userIds.forEach((u) => (db.notifications[u] ??= []).unshift({ ...n, id: nextId("n"), read: false, createdAt: now() }));
}
const usersWith = (perm: string, orgId?: string) => getDb().users.filter((u) => (!orgId || u.orgId === orgId) && u.status === "ACTIVE" && effectivePermissions(getDb(), u).includes(perm)).map((u) => u.id);

const version = (id: string) => { const v = getDb().versions.find((x) => x.id === id); if (!v) throw notFound("Version not found"); return v; };
const modelOf = (id: string) => { const m = getDb().models.find((x) => x.id === id); if (!m) throw notFound("Model not found"); return m; };
const linesOf = (vid: string) => getDb().lines.filter((l) => l.versionId === vid).sort((a, b) => a.order - b.order);
const calc = (vid: string) => { const v = version(vid); return calculate(vid, v.totalBudget, linesOf(vid), getDb().stages); };
const publishedVersion = (modelId: string) => getDb().versions.find((v) => v.modelId === modelId && v.status === "PUBLISHED");
function editable(vid: string) { const v = version(vid); if (!isVersionEditable(v.status)) throw new HttpError(409, "This version is locked. Create a new version to make changes."); return v; }
function reflect(v: T.ModelVersion) {
  const m = getDb().models.find((x) => x.id === v.modelId); if (!m) return;
  const latest = getDb().versions.filter((x) => x.modelId === v.modelId).sort((a, b) => b.number - a.number)[0];
  if (latest) { m.latestVersionId = latest.id; m.latestVersion = latest.number; m.latestStatus = latest.status; m.totalBudget = latest.totalBudget; }
  m.updatedAt = now();
}
function touch(vid: string) { const v = version(vid); v.rowVersion++; v.updatedBy = me().user.name; reflect(v); }

/** Record scope: CAMG staff see the workspace; external users see only models published to their organisation or firm. */
function canSeeModel(s: T.Session, m: T.Model) {
  if (s.scope.orgType === "CAMG") return s.permissions.includes("model:read");
  if (s.linkModelId && s.linkModelId !== m.id) return false;
  const pv = publishedVersion(m.id);
  if (!pv) return false;
  if (s.scope.orgType === "FUNDER") return m.funderOrgId === s.scope.orgId && !!pv.publish?.audienceFunder;
  return !!s.scope.firmId && !!pv.publish?.audienceFirmIds.includes(s.scope.firmId) && linesOf(pv.id).some((l) => l.firmId === s.scope.firmId);
}
/** For publish links: the published version this recipient may open, if any. */
export function publishedLandingFor(s: T.Session, modelId: string) {
  const m = getDb().models.find((x) => x.id === modelId);
  return m && canSeeModel(s, m) ? publishedVersion(m.id)?.id ?? null : null;
}
function visibleModel(id: string) { const s = need("model:read"); const m = getDb().models.find((x) => x.id === id); if (!m || !canSeeModel(s, m)) throw notFound("Model not found"); return m; }
function hydrateModel(m: T.Model): T.Model {
  const s = me();
  const vid = s.scope.orgType === "CAMG" ? m.latestVersionId : publishedVersion(m.id)?.id ?? m.latestVersionId;
  const c = calc(vid); const v = version(vid);
  return { ...clone(m), latestVersionId: vid, latestVersion: v.number, latestStatus: v.status, moicLow: c.summary.moicLow, moicHigh: c.summary.moicHigh };
}
function refreshTort(t: T.Tort) {
  const days = getDb().settings.reviewPeriodDays; const n = new Date();
  t.reviewStatus = isReviewOverdue(t.lastReviewedAt, n, days) ? "OVERDUE" : isReviewOverdue(t.lastReviewedAt, n, days - 14) ? "DUE" : "CURRENT";
  t.profileCount = getDb().profiles.filter((p) => p.tortId === t.id).length;
  return t;
}
function threadVisible(s: T.Session, t: T.CommentThread) {
  if (s.scope.orgType === "CAMG") return t.visibility !== "INTERNAL" || s.permissions.includes("comment:internal");
  if (!t.target.modelId) return false;
  const m = getDb().models.find((x) => x.id === t.target.modelId);
  if (!m || !canSeeModel(s, m)) return false;
  return t.visibility === "ALL" || (t.visibility === "FUNDER" && s.scope.orgType === "FUNDER") || (t.visibility === "FIRM" && s.scope.orgType === "FIRM");
}
function newLineFromProfile(versionId: string, order: number, p: T.TortProfile): T.ModelLine {
  const db = getDb(); const t = db.torts.find((x) => x.id === p.tortId)!; const v = p.values;
  return { id: nextId("l"), versionId, order, kind: "STANDARD", displayName: `${t.name}${p.variantLabel ? ` – ${p.variantLabel}` : ""}`, tortId: t.id, profileId: p.id, profileVersionId: p.currentVersionId, profileVersion: p.currentVersion,
    firmId: v.firmId, firmName: db.firms.find((f) => f.id === v.firmId)?.name, intermediaryId: v.intermediaryId, intermediaryName: db.intermediaries.find((i) => i.id === v.intermediaryId)?.name,
    caseStage: v.caseStage, inclusions: v.inclusions, costPerCase: v.costPerCase, attritionPct: v.attritionPct, settlementLow: v.settlementLow, settlementHigh: v.settlementHigh,
    attorneyFeePct: v.attorneyFeePct, funderSplitPct: v.funderSplitPct, budget: 0, spent: 0, overrides: [], overrideHistory: [] };
}
function markNewer() {
  const db = getDb();
  db.lines.forEach((l) => { const p = db.profiles.find((x) => x.id === l.profileId); const n = p && l.profileVersion && p.currentVersion > l.profileVersion && isVersionEditable(version(l.versionId).status) ? p.currentVersion : undefined; if (l.newerLibraryVersion !== n) l.newerLibraryVersion = n; });
}
function applyLatest(l: T.ModelLine) {
  const p = getDb().profiles.find((x) => x.id === l.profileId); if (!p) return;
  const fresh = newLineFromProfile(l.versionId, l.order, p);
  const keep = new Map(l.overrides.map((o) => [o.field, o]));
  OVERRIDABLE_FIELDS.forEach((f) => { const o = keep.get(f); (l as unknown as Record<string, unknown>)[f] = o ? o.value : (fresh as unknown as Record<string, unknown>)[f]; if (o) o.libraryValue = (fresh as unknown as Record<string, string | number>)[f]; });
  Object.assign(l, { profileVersionId: p.currentVersionId, profileVersion: p.currentVersion, newerLibraryVersion: undefined, firmId: fresh.firmId, firmName: fresh.firmName, intermediaryId: fresh.intermediaryId, intermediaryName: fresh.intermediaryName });
}
function stripPublished(vid: string, s: T.Session): T.PublishedModelView {
  const v = version(vid); const m = modelOf(v.modelId);
  if (v.status !== "PUBLISHED" || !canSeeModel(s, m)) throw notFound("This model is not available");
  const vis = v.publish!.visibility; const c = calc(vid);
  let ls = linesOf(vid);
  if (s.scope.orgType === "FIRM") ls = ls.filter((l) => l.firmId === s.scope.firmId);
  const lines = ls.map((l) => {
    const out: T.PublishedModelView["lines"][number] = { id: l.id, displayName: l.displayName, kind: l.kind, tortId: l.tortId, caseStage: l.caseStage, inclusions: l.inclusions, attritionPct: l.attritionPct,
      settlementLow: l.settlementLow, settlementHigh: l.settlementHigh, attorneyFeePct: l.attorneyFeePct, funderSplitPct: l.funderSplitPct, budget: l.budget, groupId: l.groupId, groupLabel: l.groupLabel, derivedRule: l.derivedRule, calc: c.lines.find((x) => x.lineId === l.id)! };
    if (!vis.hideFirmNames) { out.firmId = l.firmId; out.firmName = l.firmName; }
    if (!vis.hideIntermediaries) out.intermediaryName = l.intermediaryName;
    if (!vis.hideCostPerCase) out.costPerCase = l.costPerCase;
    return out;
  });
  const docs = getDb().documents.filter((d) => (d.entityType === "TORT" && ls.some((l) => l.tortId === d.entityId)) || (!vis.hideFirmNames && d.entityType === "FIRM" && ls.some((l) => l.firmId === d.entityId)));
  const fus = getDb().firmUpdates.filter((u) => u.modelId === m.id && (!u.lineId || ls.some((l) => l.id === u.lineId))).map((u) => (vis.hideFirmNames ? { ...u, firmId: undefined, firmName: "Handling firm", contactAttorney: "" } : u));
  return clone({ firmUpdates: fus, model: { id: m.id, name: m.name, funderName: m.funderName }, version: { id: v.id, number: v.number, label: v.label, publishedAt: v.publishedAt, footnotes: v.footnotes, totalBudget: v.totalBudget }, lines, summary: c.summary, documents: docs, visibility: vis });
}
/** Documents an external user may open: those shown on models published to them. */
function externalDocIds(s: T.Session) {
  const ids = new Set<string>();
  getDb().models.filter((m) => canSeeModel(s, m)).forEach((m) => { const pv = publishedVersion(m.id); if (pv) stripPublished(pv.id, s).documents.forEach((d) => ids.add(d.id)); });
  return ids;
}
function textBlob(content: string, type: string) { return new Blob([content], { type }); }
/** Minimal single-font, multi-page PDF (Helvetica, A4) for model exports. */
function simplePdf(lines: string[]) {
  const wrap = (t: string) => { const out: string[] = []; let cur = ""; for (const w of t.split(" ")) { if ((cur + " " + w).trim().length > 95) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim(); } out.push(cur); return out; };
  const all = lines.flatMap((l) => (l ? wrap(l) : [""])); const pages: string[][] = []; for (let i = 0; i < all.length; i += 52) pages.push(all.slice(i, i + 52));
  const esc = (t: string) => t.replace(/[^\x20-\x7e]/g, (c) => (c === "–" ? "-" : c === "·" ? "-" : "?")).replace(/([\\()])/g, "\\$1");
  const objs: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids: number[] = [];
  pages.forEach((pg) => {
    const stream = `BT /F1 10 Tf 50 800 Td 14 TL ${pg.map((l) => `(${esc(l)}) '`).join(" ")} ET`;
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`); const contentId = objs.length;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`); kids.push(objs.length);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n"; const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return out;
}

// ── Users, roles and permissions (Super Admin only) ─────────────────────────────────────
function validRoles(roleIds: unknown, orgType: T.OrgType) {
  if (!Array.isArray(roleIds) || !roleIds.length) throw invalid("Assign at least one role", [{ field: "roleIds", message: "Assign at least one role" }]);
  const db = getDb();
  return [...new Set(roleIds as string[])].map((id) => {
    const r = db.roles.find((x) => x.id === id);
    if (!r) throw invalid("Unknown role", [{ field: "roleIds", message: "Unknown role" }]);
    if (r.orgType !== "ANY" && r.orgType !== orgType) throw invalid(`${r.name} cannot be assigned to a ${orgType.toLowerCase()} user`, [{ field: "roleIds", message: `${r.name} applies to ${r.orgType} users only` }]);
    return r.id;
  });
}
function validGrants(keys: unknown, orgType: T.OrgType) {
  if (keys === undefined) return [];
  if (!Array.isArray(keys)) throw invalid("Invalid permissions");
  const bad = (keys as unknown[]).find((k) => typeof k !== "string" || !isGrantable(k, orgType));
  if (bad !== undefined) throw invalid(`Permission ${String(bad)} cannot be granted to this user`, [{ field: "permissions", message: `${String(bad)} cannot be granted to ${orgType === "CAMG" ? "internal" : "external"} users` }]);
  return [...new Set(keys as string[])];
}
const activeSuperAdmins = () => getDb().users.filter((u) => u.status === "ACTIVE" && isSuperAdminUser(getDb(), u));
async function adminView(u: T.User, known: Partial<Pick<T.User, "hasPassword" | "mfaEnrolled" | "mustChangePassword">> = {}): Promise<T.User> {
  const cred = await getCred(u.id);
  return { ...clone(u), permissions: u.permissions ?? [], hasPassword: known.hasPassword ?? !!cred?.password_hash, mfaEnrolled: known.mfaEnrolled ?? !!cred?.totp_secret,
    mfaRequired: mfaRequiredFor(getDb(), u), mustChangePassword: known.mustChangePassword ?? !!cred?.must_change_password, mcpAccess: u.mcpAccess ?? defaultMcpAccess(getDb(), u) };
}
function notSelf(id: string, what: string) { if (id === me().user.id) throw forbidden(`You cannot change your own ${what}. Ask another Super Admin.`); }
const revokeMcpTokens = (userId: string) => ({ sql: "UPDATE oauth_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", params: [Date.now(), userId] });
function resolveMcpAccess(db: ReturnType<typeof getDb>, u: T.User, requested: unknown, internalUser: boolean) {
  if (!internalUser) {
    if (requested === true) throw invalid("MCP Access is not available to funder or firm users in this release", [{ field: "mcpAccess", message: "External users cannot connect through Claude yet" }]);
    return false;
  }
  if (requested === undefined) return u.mcpAccess ?? defaultMcpAccess(db, u);
  return requested === true;
}

export const services = {
  organisations: {
    async list() {
      const s = me(); const db = getDb();
      if (s.permissions.includes("org:manage")) return clone(db.orgs);
      if (s.scope.orgType === "CAMG" && ["model:create", "model:edit", "model:publish"].some((k) => s.permissions.includes(k))) return clone(db.orgs.filter((o) => o.type === "FUNDER" && o.active));
      throw forbidden();
    },
    async create(i: unknown) {
      internal("org:manage"); const f = pick(i, ["name", "type", "active", "firmId"] as const);
      const name = str(f.name, "name", "Name"); const type = f.type as T.OrgType;
      if (!["CAMG", "FUNDER", "FIRM"].includes(type)) throw invalid("Choose an organisation type");
      if (type === "CAMG" && getDb().orgs.some((o) => o.type === "CAMG")) throw invalid("There is already a CAMG organisation");
      const o: T.Organisation = { id: nextId("org"), name, type, active: f.active !== false, firmId: type === "FIRM" ? (f.firmId as string | undefined) : undefined, createdAt: now() };
      getDb().orgs.push(o); audit("CREATE", "Organisation", o.id, undefined, { name: o.name, type }); return clone(o);
    },
    async update(id: string, i: unknown) {
      internal("org:manage"); const o = getDb().orgs.find((x) => x.id === id); if (!o) throw notFound("Organisation not found");
      const f = pick(i, ["name", "active", "firmId"] as const);
      if (o.type === "CAMG" && f.active === false) throw invalid("The CAMG organisation cannot be deactivated");
      const before = clone(o);
      if (f.name !== undefined) o.name = str(f.name, "name", "Name");
      if (f.active !== undefined) o.active = !!f.active;
      if (f.firmId !== undefined && o.type === "FIRM") o.firmId = (f.firmId as string) || undefined;
      if (!o.active) getDb().users.filter((u) => u.orgId === o.id).forEach((u) => ctx().pending.push(revokeUserSessions(u.id)));
      audit("UPDATE", "Organisation", id, before as never, f as never); return clone(o);
    },
  },
  users: {
    async list(f: { orgId?: string }) {
      const s = me(); const db = getDb();
      if (s.isSuperAdmin) return Promise.all(db.users.filter((u) => !f.orgId || u.orgId === f.orgId).map((u) => adminView(u)));
      // Publishers need the external contacts in a model's audience; they get the minimum fields.
      if (s.scope.orgType === "CAMG" && (s.permissions.includes("model:publish") || s.permissions.includes("model:share")))
        return db.users.filter((u) => !isInternalOrg(db.orgs.find((o) => o.id === u.orgId)) && (!f.orgId || u.orgId === f.orgId))
          .map((u) => ({ id: u.id, name: u.name, email: u.email, orgId: u.orgId, roleIds: [], status: u.status, mfaEnabled: false }));
      throw forbidden();
    },
    async create(i: unknown) {
      superAdmin(); const db = getDb(); const f = pick(i, ["name", "email", "orgId", "roleIds", "permissions", "password", "mcpAccess"] as const);
      const name = str(f.name, "name", "Full name"); const email = str(f.email, "email", "Email").toLowerCase();
      if (!EMAIL_RE.test(email)) throw invalid("Enter a valid email", [{ field: "email", message: "Enter a valid email" }]);
      if (db.users.some((u) => u.email.toLowerCase() === email)) throw invalid("Email already exists", [{ field: "email", message: "A user with this email already exists" }]);
      const org = db.orgs.find((o) => o.id === f.orgId); if (!org) throw invalid("Choose an organisation", [{ field: "orgId", message: "Choose an organisation" }]);
      const roleIds = validRoles(f.roleIds, org.type); const permissions = validGrants(f.permissions, org.type);
      const draft: T.User = { id: nextId("u"), name, email, orgId: org.id, roleIds, permissions, status: "ACTIVE", mfaEnabled: false };
      const mcpAccess = resolveMcpAccess(db, draft, f.mcpAccess, isInternalOrg(org));
      const u: T.User = { ...draft, mcpAccess };
      // The Super Admin's password for a new staff account is temporary: it must be replaced at first sign-in.
      if (isInternalOrg(org)) ctx().pending.push(await setPasswordStmt(u.id, checkPassword(f.password, email), true));
      else if (f.password) throw invalid("External users sign in by magic link and do not have a password", [{ field: "password", message: "Leave blank for funder and firm users" }]);
      db.users.push(u); audit("CREATE", "User", u.id, undefined, { email, orgId: org.id, roleIds, permissions, mcpAccess });
      return adminView(u, { hasPassword: isInternalOrg(org), mfaEnrolled: false, mustChangePassword: isInternalOrg(org) });
    },
    async update(id: string, i: unknown) {
      const s = superAdmin(); const db = getDb(); const u = db.users.find((x) => x.id === id); if (!u) throw notFound("User not found");
      const f = pick(i, ["name", "orgId", "roleIds", "permissions", "mcpAccess"] as const);
      if (id === s.user.id && (f.orgId !== undefined || f.roleIds !== undefined || f.permissions !== undefined || f.mcpAccess !== undefined)) notSelf(id, "roles, permissions, organisation or MCP Access");
      const before = { name: u.name, orgId: u.orgId, roleIds: u.roleIds, permissions: u.permissions ?? [], mcpAccess: hasMcpAccess(db, u) };
      const org = f.orgId !== undefined ? db.orgs.find((o) => o.id === f.orgId) : db.orgs.find((o) => o.id === u.orgId);
      if (!org) throw invalid("Choose an organisation", [{ field: "orgId", message: "Choose an organisation" }]);
      const wasInternal = isInternalOrg(db.orgs.find((o) => o.id === u.orgId));
      if (f.name !== undefined) u.name = str(f.name, "name", "Full name");
      u.orgId = org.id;
      if (f.roleIds !== undefined || f.orgId !== undefined) u.roleIds = validRoles(f.roleIds ?? u.roleIds, org.type);
      if (f.permissions !== undefined || f.orgId !== undefined) u.permissions = validGrants(f.permissions ?? u.permissions ?? [], org.type);
      if (f.mcpAccess !== undefined || f.orgId !== undefined || f.roleIds !== undefined || f.permissions !== undefined) {
        u.mcpAccess = resolveMcpAccess(db, u, f.mcpAccess !== undefined ? f.mcpAccess : u.mcpAccess, isInternalOrg(org));
      }
      if (u.status === "ACTIVE" && before.roleIds.includes(SUPER_ADMIN_ROLE_ID) && !isSuperAdminUser(db, u) && !activeSuperAdmins().length) throw invalid("At least one active Super Admin is required");
      if (wasInternal && !isInternalOrg(org)) ctx().pending.push({ sql: "DELETE FROM credentials WHERE user_id = ?", params: [u.id] }, revokeUserSessions(u.id), revokeMcpTokens(u.id));
      else if (before.mcpAccess && !hasMcpAccess(db, u)) ctx().pending.push(revokeMcpTokens(u.id));
      audit("UPDATE", "User", id, before, { name: u.name, orgId: u.orgId, roleIds: u.roleIds, permissions: u.permissions, mcpAccess: u.mcpAccess });
      return adminView(u);
    },
    async setActive(id: string, active: boolean) {
      superAdmin(); notSelf(id, "account status"); const db = getDb(); const u = db.users.find((x) => x.id === id); if (!u) throw notFound("User not found");
      const before = u.status;
      if (!active && isSuperAdminUser(db, u) && activeSuperAdmins().length <= 1) throw invalid("At least one active Super Admin is required");
      u.status = active ? "ACTIVE" : "DEACTIVATED";
      if (!active) ctx().pending.push(revokeUserSessions(u.id), revokeMcpTokens(u.id), { sql: "UPDATE publish_links SET revoked_at = ?, revoked_by = ? WHERE user_id = ? AND revoked_at IS NULL", params: [Date.now(), me().user.name, u.id] });
      audit(active ? "ACTIVATE" : "DEACTIVATE", "User", id, { status: before }, { status: u.status });
      return adminView(u);
    },
    async resetPassword(id: string, i: { password?: unknown }) {
      superAdmin(); const db = getDb(); const u = db.users.find((x) => x.id === id); if (!u) throw notFound("User not found");
      if (id === me().user.id) throw forbidden("Change your own password from My profile.");
      if (!isInternalOrg(db.orgs.find((o) => o.id === u.orgId))) throw invalid("Funder and firm users sign in by magic link and have no password");
      const pw = checkPassword(i.password, u.email);
      // Temporary password: the user is signed out everywhere and must choose a new one at next sign-in.
      ctx().pending.push(await setPasswordStmt(u.id, pw, true), revokeUserSessions(u.id));
      audit("PASSWORD_RESET", "User", id, undefined, { by: "Super Admin", temporary: true }); return adminView(u, { hasPassword: true, mustChangePassword: true });
    },
    async resetMfa(id: string) {
      superAdmin(); const db = getDb(); const u = db.users.find((x) => x.id === id); if (!u) throw notFound("User not found");
      if (!isInternalOrg(db.orgs.find((o) => o.id === u.orgId))) throw invalid("Only internal users use authenticator apps");
      ctx().pending.push({ sql: "UPDATE credentials SET totp_secret = NULL, totp_pending_secret = NULL, totp_last_step = NULL WHERE user_id = ?", params: [u.id] }, revokeUserSessions(u.id, id === me().user.id ? ctx().sessionTokenHash : undefined));
      u.mfaEnabled = false; audit("MFA_RESET", "User", id); return adminView(u, { mfaEnrolled: false });
    },
  },
  roles: {
    async list() { const s = me(); if (!s.isSuperAdmin) throw forbidden(); return clone(getDb().roles); },
    async create(i: unknown) {
      superAdmin(); const db = getDb(); const f = pick(i, ["name", "description", "orgType", "permissions"] as const);
      const name = str(f.name, "name", "Name"); const orgType = (f.orgType ?? "CAMG") as T.Role["orgType"];
      if (!["CAMG", "FUNDER", "FIRM", "ANY"].includes(orgType)) throw invalid("Choose who the role applies to");
      if (db.roles.some((r) => r.name.toLowerCase() === name.toLowerCase())) throw invalid("A role with this name already exists", [{ field: "name", message: "Name already used" }]);
      const permissions = validGrants(f.permissions ?? [], orgType === "CAMG" ? "CAMG" : "FUNDER");
      const r: T.Role = { id: nextId("role"), name, description: typeof f.description === "string" ? f.description : "", orgType, permissions };
      db.roles.push(r); audit("CREATE", "Role", r.id, undefined, { name, orgType, permissions }); return clone(r);
    },
    async update(id: string, i: unknown) {
      const s = superAdmin(); const db = getDb(); const r = db.roles.find((x) => x.id === id); if (!r) throw notFound("Role not found");
      if (r.system) throw forbidden("The Super Admin role cannot be changed");
      const f = pick(i, ["name", "description", "orgType"] as const);
      if (f.orgType !== undefined && f.orgType !== r.orgType && db.users.some((u) => u.roleIds.includes(id))) throw invalid("Remove this role from its users before changing who it applies to");
      if (s.user.roleIds.includes(id) && f.orgType !== undefined) notSelf(id, "roles");
      const before = clone(r);
      if (f.name !== undefined) r.name = str(f.name, "name", "Name");
      if (f.description !== undefined) r.description = String(f.description);
      if (f.orgType !== undefined) { r.orgType = f.orgType as T.Role["orgType"]; if (r.orgType !== "CAMG") r.permissions = r.permissions.filter((k) => isGrantable(k, "FUNDER")); }
      audit("UPDATE", "Role", id, before as never, f as never); return clone(r);
    },
    async remove(id: string) {
      superAdmin(); const db = getDb(); const r = db.roles.find((x) => x.id === id); if (!r) throw notFound("Role not found");
      if (r.system) throw forbidden("The Super Admin role cannot be deleted");
      const n = db.users.filter((u) => u.roleIds.includes(id)).length;
      if (n) throw new HttpError(409, `This role is assigned to ${n} user${n === 1 ? "" : "s"}. Reassign them first.`);
      db.roles = db.roles.filter((x) => x.id !== id); audit("DELETE", "Role", id, { name: r.name });
    },
  },
  permissions: {
    async list() { superAdmin(); return clone(PERMISSIONS); },
    async setRolePermission(roleId: string, key: string, enabled: boolean) {
      const s = superAdmin(); const r = getDb().roles.find((x) => x.id === roleId); if (!r) throw notFound("Role not found");
      if (r.system) throw forbidden("The Super Admin role always has every permission");
      if (s.user.roleIds.includes(roleId)) notSelf(roleId, "permissions");
      if (!PERMISSION_KEYS.includes(key)) throw invalid("Unknown permission");
      if (enabled && !isGrantable(key, r.orgType === "CAMG" ? "CAMG" : "FUNDER")) throw invalid(`${key} cannot be granted to funder or firm roles`);
      const b = r.permissions.includes(key);
      r.permissions = enabled ? [...new Set([...r.permissions, key])] : r.permissions.filter((p) => p !== key);
      audit("PERMISSION", "Role", roleId, { [key]: b }, { [key]: enabled }); return clone(r);
    },
  },
  systemSettings: {
    async get() { me(); return clone(getDb().settings); },
    async update(i: unknown) {
      internal("settings:manage"); const s = getDb().settings; const b = clone(s);
      const f = pick(i, ["appName", "logoUrl", "primaryColor", "accentColor", "standardFootnotes", "reviewPeriodDays", "historicalBandPct"] as const);
      Object.assign(s, f); audit("UPDATE", "SystemSettings", "settings", b as never, f as never); return clone(s);
    },
  },
  audit: {
    async list(f: { user?: string; entityType?: string; action?: string; from?: string; to?: string }) {
      internal("audit:read");
      const where: string[] = []; const p: (string | number)[] = [];
      if (f.user) { where.push("LOWER(user_name) LIKE ?"); p.push(`%${f.user.toLowerCase()}%`); }
      if (f.entityType) { where.push("entity_type = ?"); p.push(f.entityType); }
      if (f.action) { where.push("action = ?"); p.push(f.action); }
      if (f.from) { where.push("at >= ?"); p.push(f.from); }
      if (f.to) { where.push("at <= ?"); p.push(`${f.to}T23:59:59`); }
      const rows = await ctx().sql.all<{ id: string; at: string; user_name: string; action: string; entity_type: string; entity_id: string; before_json: string | null; after_json: string | null }>(
        `SELECT id, at, user_name, action, entity_type, entity_id, before_json, after_json FROM audit_log ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY at DESC LIMIT 1000`, ...p);
      return rows.map((r): T.AuditEntry => ({ id: r.id, at: r.at, user: r.user_name, action: r.action, entityType: r.entity_type, entityId: r.entity_id, before: r.before_json ? JSON.parse(r.before_json) : undefined, after: r.after_json ? JSON.parse(r.after_json) : undefined }));
    },
  },
  dashboard: {
    async get(): Promise<T.DashboardData> {
      const s = me(); const db = getDb();
      const models = db.models.filter((m) => canSeeModel(s, m)).map(hydrateModel).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const recentComments = s.permissions.includes("comment:read") ? db.threads.filter((t) => threadVisible(s, t)).slice(0, 5) : [];
      if (s.scope.orgType !== "CAMG") return clone({ kind: s.scope.orgType, recentModels: models, recentComments });
      const pending = models.filter((m) => m.latestStatus === "IN_REVIEW");
      return clone({ kind: "CAMG", recentModels: models.slice(0, 6), pendingApprovals: s.permissions.includes("model:approve") ? pending : [], recentComments,
        recentTorts: s.permissions.includes("tort:read") ? [...db.torts].map(refreshTort).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5) : [],
        stats: { totalModels: models.length, draft: models.filter((m) => m.latestStatus === "DRAFT").length, inReview: pending.length, published: models.filter((m) => m.latestStatus === "PUBLISHED").length,
          awaitingMyApproval: s.permissions.includes("model:approve") ? pending.length : 0, unresolvedComments: db.threads.filter((t) => !t.resolved && threadVisible(s, t)).length } });
    },
  },
  models: {
    async list(f: { q?: string; funderOrgId?: string; tortId?: string; status?: string; from?: string; to?: string }) {
      const s = need("model:read");
      return getDb().models.filter((m) => canSeeModel(s, m)).map(hydrateModel).filter((m) =>
        (!f.q || m.name.toLowerCase().includes(f.q.toLowerCase())) && (!f.funderOrgId || (f.funderOrgId === "generic" ? !m.funderOrgId : m.funderOrgId === f.funderOrgId)) && (!f.tortId || m.tortIds.includes(f.tortId)) && (!f.status || m.latestStatus === f.status) && (!f.from || m.createdAt >= f.from) && (!f.to || m.createdAt <= f.to + "T23:59:59"));
    },
    async get(id: string) { return hydrateModel(visibleModel(id)); },
    async create(i: { name?: unknown; funderOrgId?: unknown; totalBudget?: unknown; tortIds?: unknown }) {
      internal("model:create"); const db = getDb(); const id = nextId("m"); const vid = nextId("v");
      const name = str(i.name, "name", "Model name"); const totalBudget = Number(i.totalBudget);
      if (!(totalBudget >= 0)) throw invalid("Enter the total budget", [{ field: "totalBudget", message: "Must be zero or more" }]);
      const tortIds = Array.isArray(i.tortIds) ? (i.tortIds as string[]).filter((t) => db.torts.some((x) => x.id === t)) : [];
      const funder = db.orgs.find((o) => o.id === i.funderOrgId && o.type === "FUNDER");
      db.versions.push({ id: vid, modelId: id, number: 1, label: "Initial", type: "INITIAL", status: "DRAFT", createdAt: now(), author: me().user.name, footnotes: [...db.settings.standardFootnotes], totalBudget, rowVersion: 1, updatedBy: me().user.name });
      tortIds.forEach((tid, idx) => { const p = db.profiles.find((x) => x.tortId === tid && x.kind === "GENERIC") ?? db.profiles.find((x) => x.tortId === tid); if (p) db.lines.push(newLineFromProfile(vid, idx + 1, p)); });
      const m: T.Model = { id, name, funderOrgId: funder?.id, funderName: funder?.name, totalBudget, latestVersionId: vid, latestVersion: 1, latestStatus: "DRAFT", moicLow: 0, moicHigh: 0, tortIds, createdAt: now(), updatedAt: now() };
      db.models.push(m); audit("CREATE", "Model", id, undefined, { name }); return hydrateModel(m);
    },
    async update(id: string, i: { name?: unknown; funderOrgId?: unknown }) {
      internal("model:edit"); const db = getDb(); const m = modelOf(id);
      const before = { name: m.name, funderOrgId: m.funderOrgId };
      if (i.name !== undefined) m.name = str(i.name, "name", "Model name");
      if (i.funderOrgId !== undefined) { const f = db.orgs.find((o) => o.id === i.funderOrgId && o.type === "FUNDER"); m.funderOrgId = f?.id; m.funderName = f?.name; }
      m.updatedAt = now(); audit("UPDATE", "Model", id, before, { name: m.name, funderOrgId: m.funderOrgId }); return hydrateModel(m);
    },
    async duplicate(i: { sourceVersionId: string; name: string; funderOrgId?: string; refreshFromLibrary: boolean }) {
      internal("model:create"); const db = getDb(); const src = version(i.sourceVersionId); const srcModel = modelOf(src.modelId);
      const m = await services.models.create({ name: i.name, funderOrgId: i.funderOrgId, totalBudget: src.totalBudget, tortIds: [] });
      const v = version(m.latestVersionId); v.type = "DUPLICATE"; v.label = `Duplicated from ${srcModel.name} v${src.number}`; v.footnotes = [...src.footnotes];
      const map = new Map<string, string>();
      linesOf(src.id).forEach((l) => { const nl = { ...clone(l), id: nextId("l"), versionId: v.id, spent: 0 }; map.set(l.id, nl.id); db.lines.push(nl); });
      linesOf(v.id).forEach((l) => { if (l.derivedFromLineId) l.derivedFromLineId = map.get(l.derivedFromLineId); if (i.refreshFromLibrary) applyLatest(l); });
      markNewer(); const stored = modelOf(m.id); stored.tortIds = [...new Set(linesOf(v.id).map((l) => l.tortId!).filter(Boolean))]; return hydrateModel(stored);
    },
  },
  modelVersions: {
    async list(modelId: string) { visibleModel(modelId); const s = me(); return clone(getDb().versions.filter((v) => v.modelId === modelId && (s.scope.orgType === "CAMG" || v.status === "PUBLISHED")).sort((a, b) => b.number - a.number)); },
    async get(id: string) { const v = version(id); visibleModel(v.modelId); if (me().scope.orgType !== "CAMG" && v.status !== "PUBLISHED") throw notFound("Version not found"); markNewer(); return clone(v); },
    async update(id: string, i: { footnotes?: unknown; totalBudget?: unknown; rowVersion?: unknown }) {
      internal("model:edit"); const v = editable(id); if (i.rowVersion !== v.rowVersion) throw new HttpError(409, `This draft was updated by ${v.updatedBy}. Reload to see their changes.`);
      if (Array.isArray(i.footnotes)) v.footnotes = (i.footnotes as unknown[]).map(String);
      if (i.totalBudget !== undefined) { const b = Number(i.totalBudget); if (!(b >= 0)) throw invalid("Invalid budget", [{ field: "totalBudget", message: "Must be zero or more" }]); v.totalBudget = b; modelOf(v.modelId).totalBudget = b; }
      touch(id); return clone(v);
    },
    async createRevision(modelId: string, fromId: string) {
      internal("model:edit"); const db = getDb(); const src = version(fromId); const m = modelOf(modelId);
      if (src.modelId !== modelId) throw invalid("That version belongs to another model");
      if (db.versions.some((v) => v.modelId === modelId && (v.status === "DRAFT" || v.status === "IN_REVIEW"))) throw new HttpError(409, "This model already has an open draft or version in review.");
      const num = Math.max(...db.versions.filter((v) => v.modelId === modelId).map((v) => v.number)) + 1;
      const v: T.ModelVersion = { id: nextId("v"), modelId, number: num, label: `Revision ${num}`, type: "REVISION", parentVersionId: src.id, status: "DRAFT", createdAt: now(), author: me().user.name, footnotes: [...src.footnotes], totalBudget: src.totalBudget, rowVersion: 1, updatedBy: me().user.name };
      db.versions.push(v); const map = new Map<string, string>();
      linesOf(src.id).forEach((l) => { const nl = { ...clone(l), id: nextId("l"), versionId: v.id }; map.set(l.id, nl.id); db.lines.push(nl); });
      linesOf(v.id).forEach((l) => l.derivedFromLineId && (l.derivedFromLineId = map.get(l.derivedFromLineId)));
      m.latestVersionId = v.id; reflect(v); markNewer(); audit("CREATE", "ModelVersion", v.id, undefined, { type: "REVISION", parent: src.id }); return clone(v);
    },
    async submit(id: string) {
      internal("model:submit"); const v = editable(id); v.status = "IN_REVIEW"; v.submittedAt = now(); reflect(v); touch(id); const m = modelOf(v.modelId);
      notify(usersWith("model:approve", "org_camg"), { type: "SUBMITTED", title: "Model submitted for review", body: `${m.name} v${v.number} awaits approval`, link: `/models/${m.id}/review` }); audit("SUBMIT", "ModelVersion", id, { status: "DRAFT" }, { status: "IN_REVIEW" }); return clone(v);
    },
    async approve(id: string) {
      internal("model:approve"); const v = version(id); if (v.status !== "IN_REVIEW") throw new HttpError(409, "Only versions in review can be approved"); v.status = "APPROVED"; v.approvedAt = now(); v.approver = me().user.name; reflect(v);
      const m = modelOf(v.modelId); notify(usersWith("model:edit", "org_camg"), { type: "APPROVED", title: "Model approved", body: `${m.name} v${v.number} was approved`, link: `/models/${m.id}` }); audit("APPROVE", "ModelVersion", id, { status: "IN_REVIEW" }, { status: "APPROVED" }); return clone(v);
    },
    async returnToDraft(id: string, comment: unknown) {
      internal("model:approve"); if (typeof comment !== "string" || !comment.trim()) throw invalid("Comment required", [{ field: "comment", message: "A comment is required when returning to draft" }]);
      const v = version(id); if (v.status !== "IN_REVIEW") throw new HttpError(409, "Only versions in review can be returned"); v.status = "DRAFT"; reflect(v); const m = modelOf(v.modelId);
      const tid = nextId("th");
      getDb().threads.unshift({ id: tid, target: { modelId: m.id, versionId: id }, targetLabel: `${m.name} · v${v.number}`, visibility: "INTERNAL", resolved: false, createdAt: now(), comments: [{ id: nextId("c"), threadId: tid, author: me().user.name, authorOrg: "CAMG", body: `Returned to draft: ${comment}`, createdAt: now(), mentions: [] }] });
      notify(usersWith("model:edit", "org_camg"), { type: "RETURNED", title: "Model returned to draft", body: `${m.name} v${v.number}: ${comment}`, link: `/models/${m.id}` }); audit("RETURN", "ModelVersion", id, { status: "IN_REVIEW" }, { status: "DRAFT", comment }); return clone(v);
    },
    async publish(id: string, i: unknown) {
      internal("model:publish"); const db = getDb(); const v = version(id); if (v.status !== "APPROVED" && v.status !== "PUBLISHED") throw new HttpError(409, "Only approved versions can be published");
      const f = pick(i, ["audienceFunder", "audienceFirmIds", "visibility"] as const); const vis = (f.visibility ?? {}) as Record<string, unknown>;
      const settings: T.PublishSettings = { audienceFunder: !!f.audienceFunder, audienceFirmIds: Array.isArray(f.audienceFirmIds) ? (f.audienceFirmIds as string[]).filter((x) => db.firms.some((fm) => fm.id === x)) : [],
        visibility: { hideFirmNames: !!vis.hideFirmNames, hideIntermediaries: !!vis.hideIntermediaries, hideCostPerCase: !!vis.hideCostPerCase, hideInternalComments: vis.hideInternalComments !== false } };
      if (!settings.audienceFunder && !settings.audienceFirmIds.length) throw invalid("Choose at least one audience");
      db.versions.filter((x) => x.modelId === v.modelId && x.status === "PUBLISHED" && x.id !== id).forEach((x) => (x.status = "SUPERSEDED"));
      v.status = "PUBLISHED"; v.publishedAt = now(); v.publish = settings; reflect(v); const m = modelOf(v.modelId);
      const recips = [...(settings.audienceFunder && m.funderOrgId ? db.users.filter((u) => u.orgId === m.funderOrgId).map((u) => u.id) : []), ...db.users.filter((u) => settings.audienceFirmIds.includes(db.orgs.find((o) => o.id === u.orgId)?.firmId ?? "")).map((u) => u.id)];
      notify(recips, { type: "PUBLISHED", title: "Model published", body: `${m.name} v${v.number} is now available`, link: `/published/${id}` }); audit("PUBLISH", "ModelVersion", id, { status: "APPROVED" }, { status: "PUBLISHED", ...settings.visibility }); return clone(v);
    },
    /** Issues the primary recipient's publish link and emails it when email is configured. */
    async deliver(id: string, d: { primaryName?: unknown; primaryEmail?: unknown; ccEmails?: unknown; message?: unknown }): Promise<T.PublishDeliveryResult> {
      internal("model:share"); const db = getDb(); const v = version(id); if (v.status !== "PUBLISHED") throw new HttpError(409, "Publish the version before sending it");
      const errs: T.ApiValidationError[] = []; const primaryName = typeof d.primaryName === "string" ? d.primaryName.trim() : ""; const primaryEmail = typeof d.primaryEmail === "string" ? d.primaryEmail.trim().toLowerCase() : "";
      const cc = Array.isArray(d.ccEmails) ? (d.ccEmails as unknown[]).map((e) => String(e).trim()).filter(Boolean) : [];
      if (!primaryName) errs.push({ field: "primaryName", message: "Recipient name is required" });
      if (!EMAIL_RE.test(primaryEmail)) errs.push({ field: "primaryEmail", message: "Enter a valid email" });
      if (cc.some((e) => !EMAIL_RE.test(e))) errs.push({ field: "ccEmails", message: "One or more CC emails are invalid" });
      const recipient = db.users.find((u) => u.email.toLowerCase() === primaryEmail);
      if (!errs.length && (!recipient || !audienceUsers(v).some((u) => u.id === recipient.id))) errs.push({ field: "primaryEmail", message: "This email is not an active user in the selected audience, so the model would not appear on their dashboard." });
      if (errs.length) throw invalid("Check the delivery details", errs);
      const { url } = await issuePublishLink(v, recipient!);
      const m = modelOf(v.modelId); const message = typeof d.message === "string" && d.message.trim() ? d.message.trim() : "";
      const mail = await sendEmail({ to: recipient!.email, subject: `${m.name} is ready to view`, ...linkEmail({ greeting: `Hello ${recipient!.name},`, intro: `CAMG has shared "${m.name}" with you.${message ? ` ${message}` : ""}`, cta: "Open the model", url, footer: "This link is personal to you. Do not forward it." }) });
      // CC recipients are told about the model but never receive the personal link.
      for (const e of cc) await sendEmail({ to: e, subject: `${m.name} was shared with ${recipient!.name}`, text: `CAMG shared "${m.name}" with ${recipient!.name} (${recipient!.email}). Registered users can sign in at ${appBaseUrl(ctx().origin)}/login.` });
      const sentTo = mail.delivered ? [recipient!.email, ...cc] : [];
      audit("DELIVER", "ModelVersion", id, undefined, { to: recipient!.email, cc, emailed: mail.delivered });
      return { shareLink: url, sentTo, sentAt: now(), emailed: mail.delivered };
    },
    async unpublish(id: string) { internal("model:publish"); const v = version(id); if (v.status !== "PUBLISHED") throw new HttpError(409, "Version is not published"); v.status = "APPROVED"; v.publishedAt = undefined; reflect(v); audit("UNPUBLISH", "ModelVersion", id, { status: "PUBLISHED" }, { status: "APPROVED" }); return clone(v); },
    async compare(fromId: string, toId: string) {
      internal("model:read"); const va = version(fromId), vb = version(toId); visibleModel(va.modelId); visibleModel(vb.modelId);
      const a = linesOf(fromId), b = linesOf(toId); const key = (l: T.ModelLine) => l.profileId ?? l.displayName;
      const fields = ["displayName", "firmName", "intermediaryName", ...OVERRIDABLE_FIELDS, "budget", "spent"] as const;
      const changed = b.filter((l) => a.some((x) => key(x) === key(l))).map((l) => { const o = a.find((x) => key(x) === key(l))!; return { lineId: l.id, displayName: l.displayName, changes: fields.filter((f) => o[f] !== l[f]).map((f) => ({ field: f, old: o[f], new: l[f] })) }; }).filter((c) => c.changes.length);
      const ca = calc(fromId).summary, cb = calc(toId).summary;
      return clone({ fromId, toId, added: b.filter((l) => !a.some((x) => key(x) === key(l))), removed: a.filter((l) => !b.some((x) => key(x) === key(l))), changed,
        totals: (["totalBudget", "finalCases", "funderReturnLow", "funderReturnHigh", "moicLow", "moicHigh"] as const).map((f) => ({ field: f, old: ca[f], new: cb[f] })) });
    },
    async getPublished(id: string) { need("model:read"); return stripPublished(id, me()); },
    async getRowVersion(id: string) { internal("model:read"); const v = version(id); visibleModel(v.modelId); return { rowVersion: v.rowVersion, updatedBy: v.updatedBy }; },
  },
  publishLinks: {
    async list(versionId: string): Promise<T.PublishLinkRecipient[]> {
      internal("model:share"); const v = version(versionId);
      const links = await linkRows(v.modelId);
      const recipients = audienceUsers(v);
      const out: T.PublishLinkRecipient[] = recipients.map((u) => ({ userId: u.id, name: u.name, email: u.email, orgName: getDb().orgs.find((o) => o.id === u.orgId)?.name ?? "", link: links.find((l) => l.userId === u.id && l.active) ?? links.find((l) => l.userId === u.id) }));
      // Keep revoked/orphaned links of people no longer in the audience visible for the record.
      links.filter((l) => !recipients.some((u) => u.id === l.userId) && l.active).forEach((l) => out.push({ userId: l.userId, name: l.userName, email: l.email, orgName: l.orgName, link: l }));
      return out;
    },
    async create(versionId: string, i: { userId?: unknown }): Promise<T.PublishLinkCreated> {
      internal("model:share"); const v = version(versionId);
      if (v.status !== "PUBLISHED") throw new HttpError(409, "Publish this version before generating links");
      const u = audienceUsers(v).find((x) => x.id === i.userId);
      if (!u) throw invalid("Links can only be generated for active users in this model's published audience", [{ field: "userId", message: "Not an authorised recipient" }]);
      return issuePublishLink(v, u);
    },
    async revoke(linkId: string): Promise<T.PublishLink> {
      const s = internal("model:share"); const c = ctx();
      const row = await c.sql.first<LinkRow>("SELECT * FROM publish_links WHERE id = ?", linkId);
      if (!row) throw notFound("Link not found");
      if (!row.revoked_at) {
        row.revoked_at = Date.now(); row.revoked_by = s.user.name;
        c.pending.push({ sql: "UPDATE publish_links SET revoked_at = ?, revoked_by = ? WHERE id = ?", params: [row.revoked_at, row.revoked_by, linkId] }, { sql: "DELETE FROM sessions WHERE publish_link_id = ?", params: [linkId] });
        audit("PUBLISH_LINK_REVOKED", "PublishLink", linkId, undefined, { userId: row.user_id, modelId: row.model_id });
      }
      return toLink(row);
    },
  },
  modelLines: {
    async list(vid: string) { internal("model:read"); const v = version(vid); visibleModel(v.modelId); markNewer(); return clone(linesOf(vid)); },
    async add(vid: string, i: { kind?: T.LineKind; profileId?: string; displayName?: string; derivedFromLineId?: string; derivedRule?: string; derivedDivisor?: number; groupLabel?: string }) {
      internal("model:edit"); editable(vid); const db = getDb(); const order = linesOf(vid).length + 1; let l: T.ModelLine;
      if (i.kind === "RESERVE") l = { id: nextId("l"), versionId: vid, order, kind: "RESERVE", displayName: typeof i.displayName === "string" && i.displayName.trim() ? i.displayName.trim() : "Reserve / Opportunistic", caseStage: "", inclusions: "", costPerCase: 0, attritionPct: 0, settlementLow: 0, settlementHigh: 0, attorneyFeePct: 0, funderSplitPct: 0, budget: 0, spent: 0, overrides: [], overrideHistory: [] };
      else {
        const p = db.profiles.find((x) => x.id === i.profileId); if (!p) throw invalid("Select a tort profile", [{ field: "profileId", message: "Profile is required" }]); l = newLineFromProfile(vid, order, p);
        if (i.kind === "DERIVED") { const src = db.lines.find((x) => x.id === i.derivedFromLineId && x.versionId === vid); if (!src || !(Number(i.derivedDivisor) > 0)) throw invalid("Derived lines need a source line and rule"); Object.assign(l, { kind: "DERIVED", derivedFromLineId: src.id, derivedRule: String(i.derivedRule ?? ""), derivedDivisor: Number(i.derivedDivisor), groupId: src.groupId, groupLabel: src.groupLabel }); }
      }
      db.lines.push(l); touch(vid); const m = modelOf(version(vid).modelId); if (l.tortId && !m.tortIds.includes(l.tortId)) m.tortIds.push(l.tortId); return clone(l);
    },
    async update(id: string, i: Record<string, unknown>) {
      internal("model:edit"); const l = getDb().lines.find((x) => x.id === id); if (!l) throw notFound("Line not found"); editable(l.versionId);
      const overrideReason = typeof i.overrideReason === "string" ? i.overrideReason : undefined;
      const patch = pick(i, [...OVERRIDABLE_FIELDS, "budget", "spent", "displayName", "derivedRule", "derivedDivisor"] as const) as Partial<T.ModelLine>;
      const by = me().user.name;
      for (const f of OVERRIDABLE_FIELDS) if (f in patch && patch[f] !== l[f]) {
        const existing = l.overrides.find((o) => o.field === f); const libraryValue = existing?.libraryValue ?? l[f];
        const entry: T.LineOverride = { field: f, libraryValue, value: patch[f] as never, reason: overrideReason, by, at: now() };
        l.overrides = [...l.overrides.filter((o) => o.field !== f), entry]; l.overrideHistory = [...l.overrideHistory, entry];
      }
      for (const k of ["budget", "spent"] as const) if (k in patch && (Number(patch[k]) < 0 || Number.isNaN(Number(patch[k])))) throw invalid("Invalid value", [{ field: k, message: "Must be zero or more" }]);
      if ("spent" in patch && Number(patch.spent) > Number(patch.budget ?? l.budget)) throw invalid("Spent exceeds budget", [{ field: "spent", message: "Spent cannot exceed budget" }]);
      Object.assign(l, patch); touch(l.versionId); return clone(l);
    },
    async remove(id: string) { internal("model:edit"); const db = getDb(); const l = db.lines.find((x) => x.id === id); if (!l) throw notFound("Line not found"); editable(l.versionId); db.lines = db.lines.filter((x) => x.id !== id && x.derivedFromLineId !== id); linesOf(l.versionId).forEach((x, i) => (x.order = i + 1)); touch(l.versionId); },
    async reorder(vid: string, ids: unknown) { internal("model:edit"); editable(vid); (Array.isArray(ids) ? ids : []).forEach((id, i) => { const l = getDb().lines.find((x) => x.id === id && x.versionId === vid); if (l) l.order = i + 1; }); touch(vid); },
    async setGroup(ids: unknown, label: unknown) {
      internal("model:edit"); const db = getDb(); const list = Array.isArray(ids) ? (ids as string[]) : []; const gid = label ? nextId("g") : undefined;
      list.forEach((id) => { const l = db.lines.find((x) => x.id === id); if (!l) throw notFound("Line not found"); editable(l.versionId); l.groupId = gid; l.groupLabel = label ? String(label) : undefined; });
      if (list[0]) touch(db.lines.find((x) => x.id === list[0])!.versionId);
    },
    async revertOverride(id: string, field: T.OverridableField) {
      internal("model:edit"); const l = getDb().lines.find((x) => x.id === id); if (!l) throw notFound("Line not found"); editable(l.versionId);
      const o = l.overrides.find((x) => x.field === field); if (o) { (l as unknown as Record<string, unknown>)[field] = o.libraryValue; l.overrides = l.overrides.filter((x) => x.field !== field); l.overrideHistory.push({ ...o, value: o.libraryValue, reason: "Reverted to library value", by: me().user.name, at: now() }); }
      touch(l.versionId); return clone(l);
    },
    async updateToLatest(id: string) { internal("model:edit"); const l = getDb().lines.find((x) => x.id === id); if (!l) throw notFound("Line not found"); editable(l.versionId); applyLatest(l); touch(l.versionId); return clone(l); },
    async updateAllToLatest(vid: string) { internal("model:edit"); editable(vid); markNewer(); linesOf(vid).filter((l) => l.newerLibraryVersion).forEach(applyLatest); touch(vid); },
  },
  modelCalculations: {
    async calculate(vid: string) { internal("model:read"); const v = version(vid); visibleModel(v.modelId); return calc(vid); },
    async whatIf(vid: string, budgets: unknown, attrition?: unknown) {
      const s = need("model:read"); const v = version(vid); visibleModel(v.modelId); if (s.scope.orgType !== "CAMG") stripPublished(vid, s);
      const b = (budgets && typeof budgets === "object" ? budgets : {}) as Record<string, number>;
      const a = (attrition && typeof attrition === "object" ? attrition : {}) as Record<string, number>;
      const adjustable = (l: T.ModelLine) => s.scope.orgType !== "FIRM" || l.firmId === s.scope.firmId;
      const ls = linesOf(vid).map((l) => {
        if (!adjustable(l)) return l;
        const next = { ...l };
        if (b[l.id] != null) next.budget = Math.max(0, Number(b[l.id]) || 0);
        if (a[l.id] != null) { const pct = Number(a[l.id]); if (!(pct >= 0 && pct <= 1)) throw invalid("Attrition must be between 0 and 1"); next.attritionPct = pct; }
        return next;
      });
      const r = calculate(vid, v.totalBudget, ls, getDb().stages);
      const visible = s.scope.orgType === "FIRM" ? new Set(ls.filter((l) => l.firmId === s.scope.firmId).map((l) => l.id)) : null;
      return { summary: r.summary, lines: r.lines.filter((c) => !visible || visible.has(c.lineId)).map((c) => ({ lineId: c.lineId, budget: ls.find((l) => l.id === c.lineId)!.budget, funderReturnLow: c.funderReturnLow, funderReturnHigh: c.funderReturnHigh, moicLow: c.moicLow, moicHigh: c.moicHigh })) };
    },
  },
  firmUpdates: {
    async list(f: { modelId: string; lineId?: string }) { internal("model:read"); visibleModel(f.modelId); return clone(getDb().firmUpdates.filter((u) => u.modelId === f.modelId && (!f.lineId || u.lineId === f.lineId))).sort((a, b) => b.updateDate.localeCompare(a.updateDate)); },
    async create(raw: Record<string, unknown>, file?: File) {
      const s = internal("model:edit"); const i = pick(raw, ["modelId", "lineId", "lineName", "firmId", "firmName", "contactAttorney", "updateDate", "methodology", "settlementBenchmark"] as const);
      const modelId = String(i.modelId ?? ""); modelOf(modelId);
      const errs: T.ApiValidationError[] = [];
      if (!String(i.firmName ?? "").trim()) errs.push({ field: "firmName", message: "Law firm is required" }); if (!String(i.contactAttorney ?? "").trim()) errs.push({ field: "contactAttorney", message: "Contact attorney is required" });
      if (!String(i.methodology ?? "").trim()) errs.push({ field: "methodology", message: "Describe the methodology" }); if (!(Number(i.settlementBenchmark) > 0)) errs.push({ field: "settlementBenchmark", message: "Enter the settlement benchmark" });
      if (errs.length) throw invalid("Check the firm update", errs);
      let doc: T.DocumentRef | undefined; if (file) doc = await services.documents.upload({ file, kind: "OTHER", entityType: "MODEL", entityId: modelId }, true);
      const u: T.FirmUpdate = { ...(i as unknown as T.FirmUpdate), modelId, settlementBenchmark: Number(i.settlementBenchmark), updateDate: String(i.updateDate ?? now()), id: nextId("fu"), documentId: doc?.id, documentName: doc?.name, createdBy: s.user.name, createdAt: now() };
      getDb().firmUpdates.push(u); audit("CREATE", "FirmUpdate", u.id, undefined, { firm: u.firmName, benchmark: u.settlementBenchmark }); return clone(u);
    },
    async remove(id: string) { internal("model:edit"); const db = getDb(); if (!db.firmUpdates.some((u) => u.id === id)) throw notFound("Firm update not found"); db.firmUpdates = db.firmUpdates.filter((u) => u.id !== id); audit("DELETE", "FirmUpdate", id); },
  },
  reallocations: {
    async start(modelId: string) {
      internal("model:reallocate"); modelOf(modelId); const db = getDb(); const base = db.versions.filter((v) => v.modelId === modelId && (v.status === "APPROVED" || v.status === "PUBLISHED")).sort((a, b) => b.number - a.number)[0];
      if (!base) throw new HttpError(409, "Reallocation requires an approved version"); const ls = linesOf(base.id);
      return { modelId, baseVersionId: base.id, available: ls.reduce((s, l) => s + (l.budget - l.spent), 0), lines: ls.filter((l) => l.kind !== "DERIVED").map((l) => ({ lineId: l.id, displayName: l.displayName, tortId: l.tortId, originalBudget: l.budget, spent: l.spent, remaining: l.budget - l.spent, newBudget: l.budget - l.spent })) };
    },
    async complete(d: T.ReallocationDraft) {
      internal("model:reallocate"); const db = getDb(); const base = version(d.baseVersionId); if (base.modelId !== d.modelId) throw invalid("Base version does not belong to this model");
      const available = linesOf(base.id).reduce((s, l) => s + (l.budget - l.spent), 0);
      if (!Array.isArray(d.lines) || !reallocationBalanced(available, d.lines)) throw invalid("Reallocated budget must equal the available amount");
      if (db.versions.some((v) => v.modelId === d.modelId && (v.status === "DRAFT" || v.status === "IN_REVIEW"))) throw new HttpError(409, "Close the open draft before reallocating.");
      const nv = await services.modelVersions.createRevision(d.modelId, d.baseVersionId); const v = version(nv.id); v.type = "REALLOCATION"; v.label = `Reallocation ${v.number}`;
      const ls = linesOf(v.id); const srcLines = linesOf(d.baseVersionId);
      d.lines.forEach((rl) => { if (rl.isNew) { const p = db.profiles.find((x) => x.tortId === rl.tortId); if (p) db.lines.push({ ...newLineFromProfile(v.id, linesOf(v.id).length + 1, p), budget: Number(rl.newBudget) }); return; }
        const idx = srcLines.findIndex((x) => x.id === rl.lineId); const l = ls[idx]; if (l) { l.budget = l.spent + Number(rl.newBudget); } });
      v.totalBudget = linesOf(v.id).reduce((s, l) => s + l.budget, 0); reflect(v); audit("REALLOCATE", "ModelVersion", v.id, undefined, { base: d.baseVersionId }); return clone(v);
    },
  },
  torts: {
    async list(f: { q?: string; category?: string; firmId?: string }) { internal("tort:read"); return clone(getDb().torts.map(refreshTort).filter((t) => (!f.q || t.name.toLowerCase().includes(f.q.toLowerCase())) && (!f.category || t.category === f.category) && (!f.firmId || t.firmIds.includes(f.firmId)))); },
    async get(id: string) { internal("tort:read"); const t = getDb().torts.find((x) => x.id === id); if (!t) throw notFound("Tort not found"); return clone(refreshTort(t)); },
    async create(i: unknown) {
      internal("tort:create"); const f = pick(i, ["name", "category", "legalTheory", "states", "active", "tortPaperDocId"] as const);
      const t: T.Tort = { name: str(f.name, "name", "Tort name"), category: String(f.category ?? ""), legalTheory: String(f.legalTheory ?? ""), states: Array.isArray(f.states) ? (f.states as unknown[]).map(String) : [], active: f.active !== false, tortPaperDocId: f.tortPaperDocId as string | undefined, id: nextId("t"), profileCount: 0, updatedAt: now(), lastReviewedAt: now(), reviewStatus: "CURRENT", firmIds: [] };
      getDb().torts.push(t); audit("CREATE", "Tort", t.id, undefined, { name: t.name }); return clone(t);
    },
    async update(id: string, i: unknown, perm = "tort:edit") {
      internal(perm); const t = getDb().torts.find((x) => x.id === id); if (!t) throw notFound("Tort not found"); const b = clone(t);
      const f = pick(i, ["name", "category", "legalTheory", "states", "active", "tortPaperDocId", "lastReviewedAt"] as const);
      if (f.name !== undefined) f.name = str(f.name, "name", "Tort name");
      Object.assign(t, f, { updatedAt: now() }); audit("UPDATE", "Tort", id, b as never, f as never); return clone(refreshTort(t));
    },
    async archive(id: string) { return services.torts.update(id, { active: false }, "tort:archive"); },
    async categories() { internal("tort:read"); return [...new Set(getDb().torts.map((t) => t.category))].sort(); },
  },
  tortProfiles: {
    async list(f: { tortId?: string; firmId?: string }) { internal("tort:read"); return clone(getDb().profiles.filter((p) => (!f.tortId || p.tortId === f.tortId) && (!f.firmId || p.firmId === f.firmId))); },
    async get(id: string) { internal("tort:read"); const p = getDb().profiles.find((x) => x.id === id); if (!p) throw notFound("Profile not found"); return clone(p); },
    async create(tortId: string, i: { kind?: "GENERIC" | "FIRM"; firmId?: string; variantLabel?: string; values?: T.ProfileValues; changeReason?: string }) {
      internal("tort:edit"); if (!changeReasonValid(i.changeReason)) throw invalid("Change reason required", [{ field: "changeReason", message: "A change reason is required" }]);
      const db = getDb(); const t = db.torts.find((x) => x.id === tortId); if (!t) throw notFound("Tort not found"); if (!i.values) throw invalid("Profile values are required");
      const id = nextId("p"); const vid = `${id}_v1`;
      db.profileVersions.push({ id: vid, profileId: id, version: 1, effectiveDate: now(), createdBy: me().user.name, changeReason: i.changeReason!, status: "CURRENT", values: clone(i.values) });
      const p: T.TortProfile = { id, tortId, kind: i.kind === "FIRM" ? "FIRM" : "GENERIC", firmId: i.firmId, variantLabel: i.variantLabel, currentVersionId: vid, currentVersion: 1, values: clone(i.values), updatedAt: now() };
      db.profiles.push(p); if (i.firmId && !t.firmIds.includes(i.firmId)) t.firmIds.push(i.firmId); t.updatedAt = now(); t.lastReviewedAt = now();
      if (i.variantLabel && !(db.variants[tortId] ?? []).some((v) => v.label === i.variantLabel)) (db.variants[tortId] ??= []).push({ id: nextId("var"), label: i.variantLabel, description: "" });
      audit("CREATE", "TortProfile", id, undefined, { tortId }); return clone(p);
    },
    async variants(tortId: string) { internal("tort:read"); return clone(getDb().variants[tortId] ?? []); },
  },
  profileVersions: {
    async list(pid: string) { await services.tortProfiles.get(pid); return clone(getDb().profileVersions.filter((v) => v.profileId === pid).sort((a, b) => b.version - a.version)); },
    async create(pid: string, i: { values?: T.ProfileValues; changeReason?: string; effectiveDate?: string }) {
      internal("tort:edit"); if (!changeReasonValid(i.changeReason)) throw invalid("Change reason required", [{ field: "changeReason", message: "A change reason is required" }]);
      const db = getDb(); const p = db.profiles.find((x) => x.id === pid); if (!p) throw notFound("Profile not found"); if (!i.values) throw invalid("Profile values are required");
      db.profileVersions.filter((v) => v.profileId === pid).forEach((v) => (v.status = "SUPERSEDED"));
      const nv: T.ProfileVersion = { id: nextId("pv"), profileId: pid, version: p.currentVersion + 1, effectiveDate: i.effectiveDate ?? now(), createdBy: me().user.name, changeReason: i.changeReason!, status: "CURRENT", values: clone(i.values) };
      db.profileVersions.push(nv); const before = p.values; Object.assign(p, { currentVersionId: nv.id, currentVersion: nv.version, values: clone(i.values), updatedAt: now(), firmId: i.values.firmId });
      const t = db.torts.find((x) => x.id === p.tortId)!; t.updatedAt = now(); t.lastReviewedAt = now(); markNewer();
      audit("UPDATE", "ProfileVersion", nv.id, before as never, i.values as never); return clone(nv);
    },
  },
  tierTables: {
    async get(pid: string) { internal("tort:read"); const t = getDb().tierTables.find((x) => x.profileId === pid); return t ? { ...clone(t), computed: await services.tierTables.preview({ rows: t.rows }) } : null; },
    async preview({ rows }: { rows: T.TierRow[] }) {
      internal("tort:read"); const rs = Array.isArray(rows) ? rows : []; const totals: number[] = []; rs.reduce((s, r) => (totals.push(s + Number(r.sharePct || 0)), s + Number(r.sharePct || 0)), 0);
      return { runningTotals: totals, rowWeighted: rs.map((r) => ({ low: (r.sharePct / 100) * r.settlementLow, high: (r.sharePct / 100) * r.settlementHigh })), totalSharePct: tierSharesTotal(rs), weightedLow: rs.reduce((s, r) => s + (r.sharePct / 100) * r.settlementLow, 0), weightedHigh: rs.reduce((s, r) => s + (r.sharePct / 100) * r.settlementHigh, 0) };
    },
    async save(pid: string, i: { type: T.TierTableType; rows: T.TierRow[] }) {
      internal("tort:edit"); if (!getDb().profiles.some((p) => p.id === pid)) throw notFound("Profile not found");
      if (!Array.isArray(i.rows) || !tierSharesValid(i.rows)) throw invalid(`Tier shares total ${tierSharesTotal(i.rows ?? [])}%. They must equal exactly 100%.`, [{ field: "rows", message: "Shares must total 100%" }]);
      const db = getDb(); let t = db.tierTables.find((x) => x.profileId === pid); if (!t) { t = { id: nextId("tt"), profileId: pid, type: i.type, rows: [] }; db.tierTables.push(t); } t.type = i.type === "SEVERITY" ? "SEVERITY" : "TIERS"; t.rows = clone(i.rows); audit("UPDATE", "TierTable", t.id, undefined, { rows: i.rows.length }); return (await services.tierTables.get(pid))!;
    },
  },
  historicalDatasets: {
    async get(pid: string) { internal("tort:read"); return clone(getDb().historical.find((x) => x.profileId === pid) ?? null); },
    async parseHeaders(file: File) {
      internal("tort:edit"); if (!/\.csv$/i.test(file.name)) throw invalid("Upload the historical data as a CSV file", [{ field: "file", message: "CSV files only" }]);
      const text = await file.text(); return text.split(/\r?\n/)[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
    },
    async upload(pid: string, file: File, mapping: T.ColumnMapping, bandPct: number) {
      internal("tort:edit"); if (!getDb().profiles.some((p) => p.id === pid)) throw notFound("Profile not found");
      if (!/\.csv$/i.test(file.name)) throw invalid("Upload the historical data as a CSV file", [{ field: "file", message: "CSV files only" }]);
      const [head, ...rows] = (await file.text()).split(/\r?\n/).filter(Boolean); const h = (head ?? "").split(",").map((x) => x.trim().replace(/^"|"$/g, ""));
      const si = h.indexOf(mapping.settlement), di = h.indexOf(mapping.daysToSettlement), ci = mapping.caseRef ? h.indexOf(mapping.caseRef) : -1;
      if (si < 0 || di < 0) throw invalid("Mapped columns not found in file");
      const records: T.HistoricalRecord[] = rows.map((r, i) => { const c = r.split(","); return { id: `hr${i}`, caseRef: ci >= 0 ? c[ci] : `Row ${i + 1}`, settlement: Number(c[si]), daysToSettlement: Number(c[di]) }; }).filter((r) => !Number.isNaN(r.settlement));
      if (!records.length) throw invalid("No valid rows found");
      const db = getDb(); db.historical = db.historical.filter((x) => x.profileId !== pid);
      const ds: T.HistoricalDataset = { id: nextId("hd"), profileId: pid, fileName: file.name, uploadedAt: now(), bandPct, records, computed: { count: 0, averageSettlement: 0, averageDays: 0, derivedLow: 0, derivedHigh: 0 } };
      db.historical.push(ds); audit("UPLOAD", "HistoricalDataset", ds.id, undefined, { file: file.name, rows: records.length }); return services.historicalDatasets.setBand(pid, bandPct);
    },
    async setBand(pid: string, bandPct: unknown) {
      internal("tort:edit"); const ds = getDb().historical.find((x) => x.profileId === pid); if (!ds) throw notFound("No historical data uploaded");
      const b = Number(bandPct); if (!(b >= 0 && b <= 100)) throw invalid("Band must be between 0 and 100%"); ds.bandPct = b; const n = ds.records.length;
      const avg = ds.records.reduce((s, r) => s + r.settlement, 0) / n; ds.computed = { count: n, averageSettlement: avg, averageDays: ds.records.reduce((s, r) => s + r.daysToSettlement, 0) / n, derivedLow: avg * (1 - b / 100), derivedHigh: avg * (1 + b / 100) }; return clone(ds);
    },
  },
  firms: {
    async list() { internal("firm:read"); return clone(getDb().firms); },
    async get(id: string) { internal("firm:read"); const f = getDb().firms.find((x) => x.id === id); if (!f) throw notFound("Firm not found"); return clone(f); },
    async create(i: unknown) {
      internal("firm:edit"); const f = pick(i, ["name", "website", "summary", "trackRecord", "status", "attorneys", "profilePdfDocId"] as const);
      const firm: T.HandlingFirm = { name: str(f.name, "name", "Firm name"), website: String(f.website ?? ""), summary: String(f.summary ?? ""), trackRecord: String(f.trackRecord ?? ""), status: f.status === "INACTIVE" ? "INACTIVE" : "ACTIVE", attorneys: Array.isArray(f.attorneys) ? (f.attorneys as T.Attorney[]) : [], profilePdfDocId: f.profilePdfDocId as string | undefined, id: nextId("firm"), profileCount: 0, publishedModelCount: 0 };
      getDb().firms.push(firm); audit("CREATE", "HandlingFirm", firm.id, undefined, { name: firm.name }); return clone(firm);
    },
    async update(id: string, i: unknown) {
      internal("firm:edit"); const firm = getDb().firms.find((x) => x.id === id); if (!firm) throw notFound("Firm not found"); const b = clone(firm);
      const f = pick(i, ["name", "website", "summary", "trackRecord", "status", "attorneys", "profilePdfDocId"] as const);
      if (f.name !== undefined) f.name = str(f.name, "name", "Firm name");
      Object.assign(firm, f); audit("UPDATE", "HandlingFirm", id, b as never, f as never); return clone(firm);
    },
  },
  intermediaries: {
    async list() { internal("tort:read"); return clone(getDb().intermediaries); },
    async create(i: unknown) { internal("library:manage"); const f = pick(i, ["name", "contact", "notes", "active"] as const); const x: T.Intermediary = { name: str(f.name, "name", "Name"), contact: f.contact as string | undefined, notes: f.notes as string | undefined, active: f.active !== false, id: nextId("int") }; getDb().intermediaries.push(x); audit("CREATE", "Intermediary", x.id, undefined, { name: x.name }); return clone(x); },
    async update(id: string, i: unknown) { internal("library:manage"); const x = getDb().intermediaries.find((y) => y.id === id); if (!x) throw notFound("Intermediary not found"); const f = pick(i, ["name", "contact", "notes", "active"] as const); Object.assign(x, f); audit("UPDATE", "Intermediary", id, undefined, f as never); return clone(x); },
  },
  stageTimings: {
    async list() { internal("tort:read"); return clone([...getDb().stages].sort((a, b) => a.order - b.order)); },
    async save(rows: T.StageTiming[]) {
      internal("library:manage"); if (!Array.isArray(rows)) throw invalid("Invalid stage timings");
      const bad = rows.find((r) => !String(r.stage ?? "").trim() || !(r.minMonths >= 0) || r.maxMonths < r.minMonths); if (bad) throw invalid(`Check "${bad.stage || "unnamed stage"}": maximum months must be at least the minimum.`);
      getDb().stages = rows.map((r, i) => ({ id: String(r.id ?? "").startsWith("new") || !r.id ? nextId("st") : r.id, stage: String(r.stage).trim(), minMonths: Number(r.minMonths), maxMonths: Number(r.maxMonths), order: i + 1 })); audit("UPDATE", "StageTiming", "all", undefined, { count: rows.length }); return services.stageTimings.list();
    },
  },
  documents: {
    async list(f: { entityType: T.DocumentRef["entityType"]; entityId: string }) {
      const s = need("document:read"); const docs = getDb().documents.filter((d) => d.entityType === f.entityType && d.entityId === f.entityId);
      if (s.scope.orgType === "CAMG") return clone(docs);
      const allowed = externalDocIds(s); return clone(docs.filter((d) => allowed.has(d.id)));
    },
    async upload(i: { file: File; kind: T.DocumentKind; entityType: T.DocumentRef["entityType"]; entityId: string }, viaModelEdit = false) {
      if (!viaModelEdit) internal("document:upload");
      if (!(i.file instanceof Blob)) throw invalid("Choose a file", [{ field: "file", message: "Choose a file" }]);
      if (i.file.size > 5 * 1024 * 1024) throw invalid("Files must be 5 MB or smaller", [{ field: "file", message: "Files must be 5 MB or smaller" }]);
      if (!["TORT", "FIRM", "MODEL", "PROFILE"].includes(i.entityType)) throw invalid("Invalid document target");
      const d: T.DocumentRef = { id: nextId("doc"), name: (i.file.name || "document").slice(0, 200), kind: ["TORT_PAPER", "FIRM_PROFILE"].includes(i.kind) ? i.kind : "OTHER", entityType: i.entityType, entityId: String(i.entityId), sizeKb: Math.ceil(i.file.size / 1024), uploadedAt: now(), uploadedBy: me().user.name };
      const bytes = new Uint8Array(await i.file.arrayBuffer());
      ctx().pending.push({ sql: "INSERT INTO files (id, content_type, data) VALUES (?, ?, ?)", params: [d.id, i.file.type || "application/octet-stream", b64url(bytes)] });
      getDb().documents.push(d); if (d.kind === "TORT_PAPER") { const t = getDb().torts.find((x) => x.id === d.entityId); if (t) t.tortPaperDocId = d.id; } if (d.kind === "FIRM_PROFILE") { const f = getDb().firms.find((x) => x.id === d.entityId); if (f) f.profilePdfDocId = d.id; }
      audit("UPLOAD", "Document", d.id, undefined, { name: d.name }); return d;
    },
    async getDownloadUrl(id: string) { await services.documents.file(id, true); return { url: `/api/documents/${encodeURIComponent(id)}/file` }; },
    /** Returns the stored file after the same access checks as the document list. */
    async file(id: string, checkOnly = false): Promise<{ name: string; type: string; bytes: Uint8Array } | null> {
      const s = need("document:read"); const d = getDb().documents.find((x) => x.id === id); if (!d) throw notFound("Document not found");
      if (s.scope.orgType !== "CAMG" && !externalDocIds(s).has(id)) throw notFound("Document not found");
      if (checkOnly) return null;
      const row = await ctx().sql.first<{ content_type: string; data: string }>("SELECT content_type, data FROM files WHERE id = ?", id);
      if (!row) throw notFound("This document's file has not been uploaded yet. Upload it again from the record it belongs to.");
      const bin = atob(row.data.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((row.data.length + 3) % 4));
      return { name: d.name, type: row.content_type, bytes: Uint8Array.from(bin, (c) => c.charCodeAt(0)) };
    },
    async remove(id: string) { internal("document:delete"); const db = getDb(); if (!db.documents.some((d) => d.id === id)) throw notFound("Document not found"); db.documents = db.documents.filter((d) => d.id !== id); ctx().pending.push({ sql: "DELETE FROM files WHERE id = ?", params: [id] }); audit("DELETE", "Document", id); },
  },
  comments: {
    async list(f: { modelId?: string; versionId?: string; lineId?: string; resolved?: boolean }) {
      const s = need("comment:read");
      return clone(getDb().threads.filter((t) => threadVisible(s, t) && (!f.modelId || t.target.modelId === f.modelId) && (!f.versionId || t.target.versionId === f.versionId) && (!f.lineId || t.target.lineId === f.lineId) && (f.resolved === undefined || t.resolved === f.resolved)));
    },
    async create(i: { target?: T.CommentTarget; targetLabel?: unknown; visibility?: T.CommentVisibility; body?: unknown }) {
      const s = need("comment:create"); const body = typeof i.body === "string" ? i.body.trim() : ""; if (!body) throw invalid("Comment is empty");
      const visibility = i.visibility ?? "ALL";
      if (!["INTERNAL", "FUNDER", "FIRM", "ALL"].includes(visibility)) throw invalid("Invalid visibility");
      if (s.scope.orgType !== "CAMG" && !(visibility === "ALL" || visibility === s.scope.orgType)) throw forbidden("You can only post comments visible to your organisation or everyone");
      const target = pick(i.target, ["modelId", "versionId", "lineId", "field"] as const) as T.CommentTarget;
      if (target.modelId) visibleModel(target.modelId); else if (s.scope.orgType !== "CAMG") throw forbidden();
      const id = nextId("th"); const mentions = [...body.matchAll(/@([A-Z][a-z]+ [A-Z][a-z]+)/g)].map((m) => m[1]);
      const t: T.CommentThread = { id, target, targetLabel: String(i.targetLabel ?? ""), visibility, resolved: false, createdAt: now(), comments: [{ id: nextId("c"), threadId: id, author: s.user.name, authorOrg: s.organisation.name, body, createdAt: now(), mentions }] };
      getDb().threads.unshift(t);
      notify(getDb().users.filter((u) => mentions.includes(u.name) && u.id !== s.user.id && threadVisible(buildSession(getDb(), u.id), t)).map((u) => u.id), { type: "MENTION", title: "You were mentioned", body: `${s.user.name}: ${body.slice(0, 80)}`, link: "/comments" });
      return clone(t);
    },
    async reply(tid: string, body: unknown) {
      const s = need("comment:create"); const t = getDb().threads.find((x) => x.id === tid); if (!t || !threadVisible(s, t)) throw notFound("Not found");
      const text = typeof body === "string" ? body.trim() : ""; if (!text) throw invalid("Comment is empty");
      const mentions = [...text.matchAll(/@([A-Z][a-z]+ [A-Z][a-z]+)/g)].map((m) => m[1]);
      t.comments.push({ id: nextId("c"), threadId: tid, author: s.user.name, authorOrg: s.organisation.name, body: text, createdAt: now(), mentions });
      const participants = getDb().users.filter((u) => u.id !== s.user.id && accountUsable(getDb(), u) && (mentions.includes(u.name) || t.comments.some((c) => c.author === u.name)) && threadVisible(buildSession(getDb(), u.id), t)).map((u) => u.id);
      notify(participants, { type: mentions.length ? "MENTION" : "COMMENT", title: "New reply", body: `${s.user.name} replied on ${t.targetLabel}`, link: "/comments" }); return clone(t);
    },
    async setResolved(tid: string, resolved: unknown) { const s = need("comment:resolve"); const t = getDb().threads.find((x) => x.id === tid); if (!t || !threadVisible(s, t)) throw notFound("Not found"); t.resolved = !!resolved; return clone(t); },
    async mentionable() { const s = need("comment:read"); return getDb().users.filter((u) => u.status === "ACTIVE" && (s.scope.orgType === "CAMG" || u.orgId === s.scope.orgId || u.orgId === "org_camg")).map((u) => ({ id: u.id, name: u.name })); },
  },
  notifications: {
    async list() { const s = me(); return clone(getDb().notifications[s.user.id] ?? []); },
    async markRead(id: string) { const s = me(); (getDb().notifications[s.user.id] ?? []).forEach((n) => n.id === id && (n.read = true)); },
    async markAllRead() { const s = me(); (getDb().notifications[s.user.id] ?? []).forEach((n) => (n.read = true)); },
  },
  search: {
    async query(q: string) {
      const s = me(); const t = String(q ?? "").toLowerCase().trim(); if (!t) return []; const db = getDb(); const out: T.SearchResult[] = [];
      if (s.permissions.includes("model:read")) db.models.filter((m) => canSeeModel(s, m) && m.name.toLowerCase().includes(t)).forEach((m) => out.push({ id: m.id, kind: "MODEL", title: m.name, subtitle: m.funderName ?? "Generic model", to: s.scope.orgType === "CAMG" ? `/models/${m.id}` : `/published/${publishedVersion(m.id)!.id}` }));
      if (s.scope.orgType === "CAMG" && s.permissions.includes("tort:read")) db.torts.filter((x) => x.name.toLowerCase().includes(t)).forEach((x) => out.push({ id: x.id, kind: "TORT", title: x.name, subtitle: x.category, to: `/library/${x.id}` }));
      if (s.scope.orgType === "CAMG" && s.permissions.includes("firm:read")) db.firms.filter((f) => f.name.toLowerCase().includes(t)).forEach((f) => out.push({ id: f.id, kind: "FIRM", title: f.name, subtitle: f.website, to: `/firms/${f.id}` }));
      return out.slice(0, 12);
    },
  },
  ai: {
    async ask(question: unknown) {
      const s = internal("ai:use"); const q = String(question ?? "").toLowerCase(); const db = getDb(); const models = db.models.filter((m) => canSeeModel(s, m));
      const tort = s.permissions.includes("tort:read") ? db.torts.find((t) => q.includes(t.name.toLowerCase().split(" ")[0].toLowerCase())) : undefined;
      let content = "I can answer read-only questions about models, torts and handling firms you have access to. Try asking which models include a tort, or which models are published.";
      let links: T.AiLink[] = [];
      if (q.includes("published")) { const p = models.filter((m) => publishedVersion(m.id)); content = p.length ? `${p.length} model(s) are currently published: ${p.map((m) => m.name).join(", ")}.` : "No models you can access are currently published."; links = p.map((m) => ({ label: m.name, to: `/published/${publishedVersion(m.id)!.id}` })); }
      else if (tort && (q.includes("cost") || q.includes("change"))) { const ps = db.profiles.filter((p) => p.tortId === tort.id); const vs = db.profileVersions.filter((v) => ps.some((p) => p.id === v.profileId)).sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
        content = vs.length ? `${tort.name} cost per case history:\n${vs.map((v) => `• v${v.version} (${v.effectiveDate.slice(0, 10)}): $${v.values.costPerCase.toLocaleString()} – ${v.changeReason}`).join("\n")}` : `No profile history found for ${tort.name}.`; links = [{ label: tort.name, to: `/library/${tort.id}` }]; }
      else if (tort) { const ms = models.filter((m) => m.tortIds.includes(tort.id)); content = ms.length ? `${ms.length} model(s) include ${tort.name}: ${ms.map((m) => m.name).join(", ")}.` : `No models you can access include ${tort.name}.`; links = [{ label: tort.name, to: `/library/${tort.id}` }, ...ms.map((m) => ({ label: m.name, to: `/models/${m.id}` }))]; }
      return { id: nextId("ai"), role: "assistant", content, links, createdAt: now() } as T.AiMessage;
    },
  },
  exports: {
    async modelPdf(vid: string) {
      need("model:export", "model:read"); const v = stripPublished(vid, me()); const fmt = (n: number | null | undefined) => (n == null ? "–" : Math.round(n).toLocaleString("en-US"));
      return new Blob([simplePdf([`${v.model.name} – Version ${v.version.number} (${v.version.label})`, `Published ${v.version.publishedAt?.slice(0, 10) ?? ""}${v.model.funderName ? ` · ${v.model.funderName}` : ""}`, "",
        `Budget $${fmt(v.version.totalBudget)} · Final cases ${fmt(v.summary.finalCases)} · Funder return $${fmt(v.summary.funderReturnLow)} – $${fmt(v.summary.funderReturnHigh)} · MOIC ${v.summary.moicLow.toFixed(2)}x – ${v.summary.moicHigh.toFixed(2)}x`, "",
        ...v.lines.map((l) => `${l.displayName}: budget $${fmt(l.budget)}, final cases ${fmt(l.calc.finalCases)}, MOIC ${l.calc.moicLow?.toFixed(2) ?? "–"}x – ${l.calc.moicHigh?.toFixed(2) ?? "–"}x`), "",
        ...v.version.footnotes.map((f, i) => `${i + 1}. ${f}`), "", "Figures are estimated projections, not guarantees of future results."])], { type: "application/pdf" });
    },
    async modelXlsx(vid: string) {
      need("model:export", "model:read"); const v = stripPublished(vid, me()); const head = ["Tort", "Budget", "Final cases", "Funder return low", "Funder return high", "MOIC low", "MOIC high"];
      return textBlob([head.join(","), ...v.lines.map((l) => [l.displayName, l.budget, l.calc.finalCases ?? "", l.calc.funderReturnLow ?? "", l.calc.funderReturnHigh ?? "", l.calc.moicLow ?? "", l.calc.moicHigh ?? ""].join(","))].join("\n"), "text/csv");
    },
    async auditCsv(f: { user?: string; entityType?: string; action?: string; from?: string; to?: string }) {
      internal("audit:export"); const rows = await services.audit.list(f);
      return textBlob(["user,action,entityType,entityId,at,before,after", ...rows.map((r) => [r.user, r.action, r.entityType, r.entityId, r.at, JSON.stringify(r.before ?? {}).replace(/,/g, ";"), JSON.stringify(r.after ?? {}).replace(/,/g, ";")].join(","))].join("\n"), "text/csv");
    },
  },
};

// ── Publish links ─────────────────────────────────────────────────────────────────────
interface LinkRow { id: string; token_hash: string; user_id: string; model_id: string; version_id: string; created_by: string; created_at: number; revoked_at: number | null; revoked_by: string | null; last_used_at: number | null; use_count: number }
const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : undefined);
function toLink(r: LinkRow): T.PublishLink {
  const db = getDb(); const u = db.users.find((x) => x.id === r.user_id);
  return { id: r.id, userId: r.user_id, userName: u?.name ?? "Removed user", email: u?.email ?? "", orgName: db.orgs.find((o) => o.id === u?.orgId)?.name ?? "", modelId: r.model_id, versionId: r.version_id,
    createdAt: iso(r.created_at)!, createdBy: r.created_by, revokedAt: iso(r.revoked_at), revokedBy: r.revoked_by ?? undefined, lastUsedAt: iso(r.last_used_at), useCount: r.use_count, active: !r.revoked_at };
}
async function linkRows(modelId: string) { return (await ctx().sql.all<LinkRow>("SELECT * FROM publish_links WHERE model_id = ? ORDER BY created_at DESC", modelId)).map(toLink); }
/** Active external users who can see this published version. */
function audienceUsers(v: T.ModelVersion) {
  const db = getDb(); const m = modelOf(v.modelId);
  if (v.status !== "PUBLISHED" || !v.publish) return [];
  return db.users.filter((u) => {
    if (!accountUsable(db, u)) return false; const org = db.orgs.find((o) => o.id === u.orgId)!;
    if (org.type === "FUNDER") return v.publish!.audienceFunder && m.funderOrgId === org.id;
    if (org.type === "FIRM") return !!org.firmId && v.publish!.audienceFirmIds.includes(org.firmId) && linesOf(v.id).some((l) => l.firmId === org.firmId);
    return false;
  });
}
/** Revokes the recipient's current link for this model and issues a new one. The raw token is returned once. */
async function issuePublishLink(v: T.ModelVersion, u: T.User): Promise<T.PublishLinkCreated> {
  const c = ctx(); const s = me(); const token = randomToken("pl_"); const id = nextId("pl"); const t = Date.now();
  const old = await c.sql.all<{ id: string }>("SELECT id FROM publish_links WHERE model_id = ? AND user_id = ? AND revoked_at IS NULL", v.modelId, u.id);
  for (const o of old) {
    c.pending.push({ sql: "UPDATE publish_links SET revoked_at = ?, revoked_by = ? WHERE id = ?", params: [t, s.user.name, o.id] }, { sql: "DELETE FROM sessions WHERE publish_link_id = ?", params: [o.id] });
    audit("PUBLISH_LINK_REVOKED", "PublishLink", o.id, undefined, { userId: u.id, modelId: v.modelId, reason: "regenerated" });
  }
  const row: LinkRow = { id, token_hash: await sha256Hex(token), user_id: u.id, model_id: v.modelId, version_id: v.id, created_by: s.user.name, created_at: t, revoked_at: null, revoked_by: null, last_used_at: null, use_count: 0 };
  c.pending.push({ sql: "INSERT INTO publish_links (id, token_hash, user_id, model_id, version_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", params: [row.id, row.token_hash, row.user_id, row.model_id, row.version_id, row.created_by, row.created_at] });
  audit("PUBLISH_LINK_CREATED", "PublishLink", id, undefined, { userId: u.id, email: u.email, modelId: v.modelId, versionId: v.id });
  return { link: toLink(row), url: `${appBaseUrl(c.origin)}/magic?token=${encodeURIComponent(token)}` };
}

export { publicUser };
