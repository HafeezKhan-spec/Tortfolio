// MOCK service implementations. Emulate backend behaviour (permissions, scope, validation, versioning) for frontend development.
import type { Services } from "../contracts";
import { ApiError, tokenStore } from "../client";
import type * as T from "@/types";
import { OVERRIDABLE_FIELDS } from "@/types";
import { getDb, nextId, PERMISSIONS } from "./db";
import { mockCalculate } from "./calc";
import { changeReasonValid, isReviewOverdue, isVersionEditable, reallocationBalanced, tierSharesTotal, tierSharesValid } from "@/lib/rules";

const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const clone = <X>(x: X): X => structuredClone(x);

const disclaimers = new Map<string, string>();
const firmUpdates: T.FirmUpdate[] = [];
const seededFU = new Set<string>();
function seedFirmUpdates(modelId: string) {
  if (seededFU.has(modelId)) return; seededFU.add(modelId);
  const m = getDb().models.find((x) => x.id === modelId); if (!m) return;
  const l = linesOf(m.latestVersionId).find((x) => x.firmId && x.kind === "STANDARD"); if (!l) return;
  const firm = getDb().firms.find((f) => f.id === l.firmId);
  firmUpdates.push({ id: nextId("fu"), modelId, lineId: l.id, lineName: l.displayName, firmId: l.firmId, firmName: firm?.name ?? l.firmName ?? "Handling firm", contactAttorney: firm?.attorneys[0]?.name ?? "", updateDate: new Date(Date.now() - 6 * 864e5).toISOString(),
    methodology: "Illustrative demo entry: severity-scored weighted average across the firm's signed inventory.", settlementBenchmark: l.settlementLow, createdBy: "Marcus Lee", createdAt: new Date(Date.now() - 6 * 864e5).toISOString() });
}
function buildSession(userId: string): T.Session {
  const db = getDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) throw new ApiError(401, "Session expired");
  const organisation = db.orgs.find((o) => o.id === user.orgId)!;
  const roles = db.roles.filter((r) => user.roleIds.includes(r.id));
  const permissions = [...new Set(roles.flatMap((r) => r.permissions))];
  return { token: `mock:${user.id}`, user, organisation, roles, permissions, scope: { orgId: organisation.id, orgType: organisation.type, firmId: organisation.firmId }, mfaRequired: organisation.type === "CAMG", disclaimerAcceptedAt: disclaimers.get(user.id) };
}
function me(): T.Session {
  const t = tokenStore.get();
  if (!t?.startsWith("mock:")) throw new ApiError(401, "Not signed in");
  return buildSession(t.slice(5));
}
function need(...keys: string[]) {
  const s = me();
  if (!keys.every((k) => s.permissions.includes(k))) throw new ApiError(403, `You do not have permission (${keys.join(", ")})`);
  return s;
}
function audit(action: string, entityType: string, entityId: string, before?: Record<string, unknown>, after?: Record<string, unknown>) {
  getDb().audit.unshift({ id: nextId("au"), user: me().user.name, action, entityType, entityId, at: now(), before, after });
}
function notify(userIds: string[], n: Omit<T.AppNotification, "id" | "read" | "createdAt">) {
  const db = getDb();
  userIds.forEach((u) => (db.notifications[u] ??= []).unshift({ ...n, id: nextId("n"), read: false, createdAt: now() }));
}
const usersWith = (perm: string, orgId?: string) => getDb().users.filter((u) => (!orgId || u.orgId === orgId) && buildSession(u.id).permissions.includes(perm)).map((u) => u.id);

const version = (id: string) => { const v = getDb().versions.find((x) => x.id === id); if (!v) throw new ApiError(404, "Version not found"); return v; };
const linesOf = (vid: string) => getDb().lines.filter((l) => l.versionId === vid).sort((a, b) => a.order - b.order);
const calc = (vid: string) => { const v = version(vid); return mockCalculate(vid, v.totalBudget, linesOf(vid), getDb().stages); };
const publishedVersion = (modelId: string) => getDb().versions.find((v) => v.modelId === modelId && v.status === "PUBLISHED");
function editable(vid: string) { const v = version(vid); if (!isVersionEditable(v.status)) throw new ApiError(409, "This version is locked. Create a new version to make changes."); return v; }
function touch(vid: string) { const v = version(vid); v.rowVersion++; v.updatedBy = me().user.name; const m = getDb().models.find((x) => x.id === v.modelId)!; m.updatedAt = now(); }

function canSeeModel(s: T.Session, m: T.Model) {
  if (s.scope.orgType === "CAMG") return true;
  const pv = publishedVersion(m.id);
  if (!pv) return false;
  if (s.scope.orgType === "FUNDER") return m.funderOrgId === s.scope.orgId && !!pv.publish?.audienceFunder;
  return !!s.scope.firmId && !!pv.publish?.audienceFirmIds.includes(s.scope.firmId) && linesOf(pv.id).some((l) => l.firmId === s.scope.firmId);
}
function hydrateModel(m: T.Model): T.Model {
  const s = me();
  const vid = s.scope.orgType === "CAMG" ? m.latestVersionId : publishedVersion(m.id)?.id ?? m.latestVersionId;
  const c = calc(vid);
  const v = version(vid);
  return { ...clone(m), latestVersionId: vid, latestVersion: v.number, latestStatus: v.status, moicLow: c.summary.moicLow, moicHigh: c.summary.moicHigh };
}
function refreshTort(t: T.Tort) {
  const days = getDb().settings.reviewPeriodDays;
  const n = new Date();
  t.reviewStatus = isReviewOverdue(t.lastReviewedAt, n, days) ? "OVERDUE" : isReviewOverdue(t.lastReviewedAt, n, days - 14) ? "DUE" : "CURRENT";
  t.profileCount = getDb().profiles.filter((p) => p.tortId === t.id).length;
  return t;
}
function profileScope(s: T.Session, p: T.TortProfile) { return s.scope.orgType !== "FIRM" || p.firmId === s.scope.firmId; }
function threadVisible(s: T.Session, t: T.CommentThread) {
  if (s.scope.orgType === "CAMG") return true;
  if (t.target.modelId && !canSeeModel(s, getDb().models.find((m) => m.id === t.target.modelId)!)) return false;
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
  db.lines.forEach((l) => { const p = db.profiles.find((x) => x.id === l.profileId); l.newerLibraryVersion = p && l.profileVersion && p.currentVersion > l.profileVersion && isVersionEditable(version(l.versionId).status) ? p.currentVersion : undefined; });
}
function applyLatest(l: T.ModelLine) {
  const p = getDb().profiles.find((x) => x.id === l.profileId); if (!p) return;
  const fresh = newLineFromProfile(l.versionId, l.order, p);
  const keep = new Map(l.overrides.map((o) => [o.field, o]));
  OVERRIDABLE_FIELDS.forEach((f) => { const o = keep.get(f); (l as unknown as Record<string, unknown>)[f] = o ? o.value : (fresh as unknown as Record<string, unknown>)[f]; if (o) o.libraryValue = (fresh as unknown as Record<string, string | number>)[f]; });
  Object.assign(l, { profileVersionId: p.currentVersionId, profileVersion: p.currentVersion, newerLibraryVersion: undefined, firmId: fresh.firmId, firmName: fresh.firmName, intermediaryId: fresh.intermediaryId, intermediaryName: fresh.intermediaryName });
}
function stripPublished(vid: string, s: T.Session): T.PublishedModelView {
  const v = version(vid); const m = getDb().models.find((x) => x.id === v.modelId)!;
  if (v.status !== "PUBLISHED" || !canSeeModel(s, m)) throw new ApiError(404, "This model is not available");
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
  seedFirmUpdates(m.id);
  const fus = firmUpdates.filter((u) => u.modelId === m.id && (!u.lineId || ls.some((l) => l.id === u.lineId))).map((u) => (vis.hideFirmNames ? { ...u, firmId: undefined, firmName: "Handling firm", contactAttorney: "" } : u));
  return clone({ firmUpdates: fus, model: { id: m.id, name: m.name, funderName: m.funderName }, version: { id: v.id, number: v.number, label: v.label, publishedAt: v.publishedAt, footnotes: v.footnotes, totalBudget: v.totalBudget }, lines, summary: c.summary, documents: docs, visibility: vis });
}
function textBlob(content: string, type: string) { return new Blob([content], { type }); }

export const mockServices: Services = {
  auth: {
    async login(email) {
      await wait(); const u = getDb().users.find((x) => x.email.toLowerCase() === email.toLowerCase().trim());
      if (!u || u.status !== "ACTIVE") throw new ApiError(401, "Invalid email or password");
      const s = buildSession(u.id);
      if (s.mfaRequired || u.mfaEnabled) return { mfaChallengeId: `mfa:${u.id}` };
      tokenStore.set(s.token); u.lastLoginAt = now(); return { session: s };
    },
    async requestMagicLink() { await wait(); },
    async verifyMagicLink(token) { await wait(); const email = decodeURIComponent(token.replace(/^magic:/, "")); const u = getDb().users.find((x) => x.email.toLowerCase() === email.toLowerCase());
      if (!u || u.status !== "ACTIVE") throw new ApiError(401, "This sign-in link is invalid or has expired");
      const s = buildSession(u.id); if (s.organisation.type === "CAMG") throw new ApiError(403, "CAMG staff sign in with password and MFA");
      tokenStore.set(s.token); u.lastLoginAt = now(); return { ...s, authMethod: "MAGIC_LINK" }; },
    async acceptDisclaimer() { const s = me(); disclaimers.set(s.user.id, now()); audit("ACCEPT_DISCLAIMER", "User", s.user.id, undefined, { at: disclaimers.get(s.user.id) }); return me(); }, async forgotPassword() { await wait(); },
    async resetPassword(_t, password) { await wait(); if (password.length < 8) throw new ApiError(422, "Password too short", [{ field: "password", message: "Use at least 8 characters" }]); },
    async verifyMfa(challengeId, code) { await wait(); if (!/^\d{6}$/.test(code)) throw new ApiError(422, "Enter the 6-digit code", [{ field: "code", message: "Invalid code" }]); const s = buildSession(challengeId.slice(4)); tokenStore.set(s.token); return s; },
    async getInvitation(token) { await wait(); const u = getDb().users.find((x) => x.id === token && x.status === "INVITED") ?? getDb().users.find((x) => x.status === "INVITED"); if (!u) throw new ApiError(404, "Invitation not found or expired"); const db = getDb(); return { email: u.email, orgName: db.orgs.find((o) => o.id === u.orgId)!.name, roleNames: db.roles.filter((r) => u.roleIds.includes(r.id)).map((r) => r.name) }; },
    async acceptInvitation(token, i) { await wait(); const u = getDb().users.find((x) => x.id === token && x.status === "INVITED") ?? getDb().users.find((x) => x.status === "INVITED"); if (!u) throw new ApiError(404, "Invitation not found"); if (i.password.length < 8) throw new ApiError(422, "Password too short", [{ field: "password", message: "Use at least 8 characters" }]); u.name = i.name; u.status = "ACTIVE"; const s = buildSession(u.id); tokenStore.set(s.token); return s; },
    async getSession() { try { return me(); } catch { return null; } },
    async logout() { tokenStore.set(null); },
    async devSignInAs(userId) { const s = buildSession(userId); tokenStore.set(s.token); return s; },
  },
  organisations: {
    async list() { need("org:manage"); return clone(getDb().orgs); },
    async create(i) { need("org:manage"); const o = { ...i, id: nextId("org"), createdAt: now() }; getDb().orgs.push(o); audit("CREATE", "Organisation", o.id, undefined, { name: o.name }); return o; },
    async update(id, i) { need("org:manage"); const o = getDb().orgs.find((x) => x.id === id)!; const before = clone(o); Object.assign(o, i); audit("UPDATE", "Organisation", id, before as never, i as never); return clone(o); },
    async setActive(id, active) { return this.update(id, { active }); },
  },
  users: {
    async list(f) { const s = me(); const all = s.permissions.includes("user:manage"); if (!all && !s.permissions.includes("user:manage_org")) throw new ApiError(403, "Forbidden"); return clone(getDb().users.filter((u) => (all ? !f?.orgId || u.orgId === f.orgId : u.orgId === s.scope.orgId))); },
    async invite(i) { const s = me(); const all = s.permissions.includes("user:manage"); if (!all && !(s.permissions.includes("user:manage_org") && i.orgId === s.scope.orgId)) throw new ApiError(403, "Forbidden");
      if (getDb().users.some((u) => u.email === i.email)) throw new ApiError(422, "Email already exists", [{ field: "email", message: "A user with this email already exists" }]);
      const u: T.User = { id: nextId("u"), ...i, status: "INVITED", mfaEnabled: false }; getDb().users.push(u); audit("INVITE", "User", u.id, undefined, { email: u.email }); return u; },
    async update(id, i) { me(); const u = getDb().users.find((x) => x.id === id)!; const b = clone(u); Object.assign(u, i); audit("UPDATE", "User", id, b as never, i as never); return clone(u); },
    async deactivate(id) { me(); const u = getDb().users.find((x) => x.id === id)!; u.status = "DEACTIVATED"; audit("DEACTIVATE", "User", id, { status: "ACTIVE" }, { status: "DEACTIVATED" }); return clone(u); },
  },
  roles: {
    async list() { me(); return clone(getDb().roles); },
    async create(i) { need("role:manage"); const r = { ...i, id: nextId("role") }; getDb().roles.push(r); audit("CREATE", "Role", r.id, undefined, { name: r.name }); return r; },
    async update(id, i) { need("role:manage"); const r = getDb().roles.find((x) => x.id === id)!; Object.assign(r, i); audit("UPDATE", "Role", id, undefined, i as never); return clone(r); },
  },
  permissions: {
    async list() { me(); return clone(PERMISSIONS); },
    async setRolePermission(roleId, key, enabled) { need("role:manage"); const r = getDb().roles.find((x) => x.id === roleId)!; const b = r.permissions.includes(key);
      r.permissions = enabled ? [...new Set([...r.permissions, key])] : r.permissions.filter((p) => p !== key); audit("PERMISSION", "Role", roleId, { [key]: b }, { [key]: enabled }); return clone(r); },
  },
  systemSettings: {
    async get() { return clone(getDb().settings); },
    async update(i) { need("settings:manage"); const s = getDb().settings; const b = clone(s); Object.assign(s, i); audit("UPDATE", "SystemSettings", "settings", b as never, i as never); return clone(s); },
  },
  audit: {
    async list(f) { need("audit:read"); await wait(); return clone(getDb().audit.filter((a) => (!f?.user || a.user.toLowerCase().includes(f.user.toLowerCase())) && (!f?.entityType || a.entityType === f.entityType) && (!f?.action || a.action === f.action) && (!f?.from || a.at >= f.from) && (!f?.to || a.at <= f.to + "T23:59:59"))); },
  },
  dashboard: {
    async get() {
      await wait(); const s = me(); const db = getDb();
      const models = db.models.filter((m) => canSeeModel(s, m)).map(hydrateModel).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const recentComments = db.threads.filter((t) => threadVisible(s, t)).slice(0, 5);
      if (s.scope.orgType !== "CAMG") return clone({ kind: s.scope.orgType, recentModels: models, recentComments, recentTorts: s.scope.orgType === "FIRM" ? db.torts.filter((t) => t.firmIds.includes(s.scope.firmId!)) : undefined });
      const pending = models.filter((m) => m.latestStatus === "IN_REVIEW");
      return clone({ kind: "CAMG", recentModels: models.slice(0, 6), pendingApprovals: s.permissions.includes("model:approve") ? pending : [], recentComments,
        recentTorts: [...db.torts].map(refreshTort).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5),
        stats: { totalModels: models.length, draft: models.filter((m) => m.latestStatus === "DRAFT").length, inReview: pending.length, published: models.filter((m) => m.latestStatus === "PUBLISHED").length,
          awaitingMyApproval: s.permissions.includes("model:approve") ? pending.length : 0, unresolvedComments: db.threads.filter((t) => !t.resolved).length } });
    },
  },
  models: {
    async list(f) { await wait(); const s = need("model:read"); return getDb().models.filter((m) => canSeeModel(s, m)).map(hydrateModel).filter((m) =>
      (!f?.q || m.name.toLowerCase().includes(f.q.toLowerCase())) && (!f?.funderOrgId || (f.funderOrgId === "generic" ? !m.funderOrgId : m.funderOrgId === f.funderOrgId)) && (!f?.tortId || m.tortIds.includes(f.tortId)) && (!f?.status || m.latestStatus === f.status) && (!f?.from || m.createdAt >= f.from) && (!f?.to || m.createdAt <= f.to + "T23:59:59")); },
    async get(id) { const s = need("model:read"); const m = getDb().models.find((x) => x.id === id); if (!m || !canSeeModel(s, m)) throw new ApiError(404, "Model not found"); return hydrateModel(m); },
    async create(i) { need("model:create"); const db = getDb(); const id = nextId("m"); const vid = nextId("v");
      if (!i.name.trim()) throw new ApiError(422, "Name required", [{ field: "name", message: "Model name is required" }]);
      const funder = db.orgs.find((o) => o.id === i.funderOrgId);
      db.versions.push({ id: vid, modelId: id, number: 1, label: "Initial", type: "INITIAL", status: "DRAFT", createdAt: now(), author: me().user.name, footnotes: [...db.settings.standardFootnotes], totalBudget: i.totalBudget, rowVersion: 1, updatedBy: me().user.name });
      i.tortIds.forEach((tid, idx) => { const p = db.profiles.find((x) => x.tortId === tid && x.kind === "GENERIC") ?? db.profiles.find((x) => x.tortId === tid); if (p) db.lines.push(newLineFromProfile(vid, idx + 1, p)); });
      const m: T.Model = { id, name: i.name, funderOrgId: funder?.id, funderName: funder?.name, totalBudget: i.totalBudget, latestVersionId: vid, latestVersion: 1, latestStatus: "DRAFT", moicLow: 0, moicHigh: 0, tortIds: i.tortIds, createdAt: now(), updatedAt: now() };
      db.models.push(m); audit("CREATE", "Model", id, undefined, { name: i.name }); return hydrateModel(m); },
    async update(id, i) { need("model:edit"); const db = getDb(); const m = db.models.find((x) => x.id === id); if (!m) throw new ApiError(404, "Model not found");
      if (i.name !== undefined && !i.name.trim()) throw new ApiError(422, "Name required", [{ field: "name", message: "Model name is required" }]);
      const before = { name: m.name, funderOrgId: m.funderOrgId };
      if (i.name !== undefined) m.name = i.name.trim();
      if (i.funderOrgId !== undefined) { const f = db.orgs.find((o) => o.id === i.funderOrgId); m.funderOrgId = f?.id; m.funderName = f?.name; }
      m.updatedAt = now(); audit("UPDATE", "Model", id, before, { name: m.name, funderOrgId: m.funderOrgId }); return hydrateModel(m); },
    async duplicate(i) { need("model:create"); const db = getDb(); const src = version(i.sourceVersionId); const srcModel = db.models.find((m) => m.id === src.modelId)!;
      const m = await this.create({ name: i.name, funderOrgId: i.funderOrgId, totalBudget: src.totalBudget, tortIds: [] });
      const v = version(m.latestVersionId); v.type = "DUPLICATE"; v.label = `Duplicated from ${srcModel.name} v${src.number}`; v.footnotes = [...src.footnotes];
      const map = new Map<string, string>();
      linesOf(src.id).forEach((l) => { const nl = { ...clone(l), id: nextId("l"), versionId: v.id, spent: 0 }; map.set(l.id, nl.id); db.lines.push(nl); });
      linesOf(v.id).forEach((l) => { if (l.derivedFromLineId) l.derivedFromLineId = map.get(l.derivedFromLineId); if (i.refreshFromLibrary) applyLatest(l); });
      markNewer(); m.tortIds = [...new Set(linesOf(v.id).map((l) => l.tortId!).filter(Boolean))]; db.models.find((x) => x.id === m.id)!.tortIds = m.tortIds; return hydrateModel(db.models.find((x) => x.id === m.id)!); },
  },
  modelVersions: {
    async list(modelId) { await mockServices.models.get(modelId); const s = me(); return clone(getDb().versions.filter((v) => v.modelId === modelId && (s.scope.orgType === "CAMG" || v.status === "PUBLISHED")).sort((a, b) => b.number - a.number)); },
    async get(id) { const v = version(id); await mockServices.models.get(v.modelId); markNewer(); return clone(v); },
    async update(id, i) { need("model:edit"); const v = editable(id); if (i.rowVersion !== v.rowVersion) throw new ApiError(409, `This draft was updated by ${v.updatedBy}. Reload to see their changes.`);
      if (i.footnotes) v.footnotes = i.footnotes; if (i.totalBudget !== undefined) { v.totalBudget = i.totalBudget; getDb().models.find((m) => m.id === v.modelId)!.totalBudget = i.totalBudget; } touch(id); return clone(v); },
    async createRevision(modelId, fromId) { need("model:edit"); const db = getDb(); const src = version(fromId); const m = db.models.find((x) => x.id === modelId)!;
      if (db.versions.some((v) => v.modelId === modelId && (v.status === "DRAFT" || v.status === "IN_REVIEW"))) throw new ApiError(409, "This model already has an open draft or version in review.");
      const num = Math.max(...db.versions.filter((v) => v.modelId === modelId).map((v) => v.number)) + 1;
      const v: T.ModelVersion = { id: nextId("v"), modelId, number: num, label: `Revision ${num}`, type: "REVISION", parentVersionId: src.id, status: "DRAFT", createdAt: now(), author: me().user.name, footnotes: [...src.footnotes], totalBudget: src.totalBudget, rowVersion: 1, updatedBy: me().user.name };
      db.versions.push(v); const map = new Map<string, string>();
      linesOf(src.id).forEach((l) => { const nl = { ...clone(l), id: nextId("l"), versionId: v.id }; map.set(l.id, nl.id); db.lines.push(nl); });
      linesOf(v.id).forEach((l) => l.derivedFromLineId && (l.derivedFromLineId = map.get(l.derivedFromLineId)));
      m.latestVersionId = v.id; markNewer(); audit("CREATE", "ModelVersion", v.id, undefined, { type: "REVISION", parent: src.id }); return clone(v); },
    async submit(id) { need("model:submit"); const v = editable(id); v.status = "IN_REVIEW"; v.submittedAt = now(); touch(id); const m = getDb().models.find((x) => x.id === v.modelId)!;
      notify(usersWith("model:approve", "org_camg"), { type: "SUBMITTED", title: "Model submitted for review", body: `${m.name} v${v.number} awaits approval`, link: `/models/${m.id}/review` }); audit("SUBMIT", "ModelVersion", id, { status: "DRAFT" }, { status: "IN_REVIEW" }); return clone(v); },
    async approve(id) { need("model:approve"); const v = version(id); if (v.status !== "IN_REVIEW") throw new ApiError(409, "Only versions in review can be approved"); v.status = "APPROVED"; v.approvedAt = now(); v.approver = me().user.name;
      const m = getDb().models.find((x) => x.id === v.modelId)!; notify(usersWith("model:edit", "org_camg"), { type: "APPROVED", title: "Model approved", body: `${m.name} v${v.number} was approved`, link: `/models/${m.id}` }); audit("APPROVE", "ModelVersion", id, { status: "IN_REVIEW" }, { status: "APPROVED" }); return clone(v); },
    async returnToDraft(id, comment) { need("model:approve"); if (!comment.trim()) throw new ApiError(422, "Comment required", [{ field: "comment", message: "A comment is required when returning to draft" }]);
      const v = version(id); if (v.status !== "IN_REVIEW") throw new ApiError(409, "Only versions in review can be returned"); v.status = "DRAFT"; const m = getDb().models.find((x) => x.id === v.modelId)!;
      getDb().threads.unshift({ id: nextId("th"), target: { modelId: m.id, versionId: id }, targetLabel: `${m.name} · v${v.number}`, visibility: "INTERNAL", resolved: false, createdAt: now(), comments: [{ id: nextId("c"), threadId: "", author: me().user.name, authorOrg: "CAMG", body: `Returned to draft: ${comment}`, createdAt: now(), mentions: [] }] });
      notify(usersWith("model:edit", "org_camg"), { type: "RETURNED", title: "Model returned to draft", body: `${m.name} v${v.number}: ${comment}`, link: `/models/${m.id}` }); audit("RETURN", "ModelVersion", id, { status: "IN_REVIEW" }, { status: "DRAFT", comment }); return clone(v); },
    async publish(id, settings) { need("model:publish"); const db = getDb(); const v = version(id); if (v.status !== "APPROVED" && v.status !== "PUBLISHED") throw new ApiError(409, "Only approved versions can be published");
      db.versions.filter((x) => x.modelId === v.modelId && x.status === "PUBLISHED" && x.id !== id).forEach((x) => (x.status = "SUPERSEDED"));
      v.status = "PUBLISHED"; v.publishedAt = now(); v.publish = settings; const m = db.models.find((x) => x.id === v.modelId)!;
      const recips = [...(settings.audienceFunder && m.funderOrgId ? db.users.filter((u) => u.orgId === m.funderOrgId).map((u) => u.id) : []), ...db.users.filter((u) => settings.audienceFirmIds.includes(db.orgs.find((o) => o.id === u.orgId)?.firmId ?? "")).map((u) => u.id)];
      notify(recips, { type: "PUBLISHED", title: "Model published", body: `${m.name} v${v.number} is now available`, link: `/published/${id}` }); audit("PUBLISH", "ModelVersion", id, { status: "APPROVED" }, { status: "PUBLISHED", ...settings.visibility }); return clone(v); },
    async deliver(id, d) { need("model:publish"); const v = version(id); if (v.status !== "PUBLISHED") throw new ApiError(409, "Publish the version before sending it");
      const errs: T.ApiValidationError[] = []; if (!d.primaryName.trim()) errs.push({ field: "primaryName", message: "Recipient name is required" });
      const re = /^[^@\s]+@[^@\s]+\.[^@\s]+$/; if (!re.test(d.primaryEmail)) errs.push({ field: "primaryEmail", message: "Enter a valid email" });
      if (d.ccEmails.some((e) => !re.test(e))) errs.push({ field: "ccEmails", message: "One or more CC emails are invalid" });
      if (errs.length) throw new ApiError(422, "Check the delivery details", errs);
      const r = { shareLink: `${typeof window !== "undefined" ? window.location.origin : ""}/magic?token=${encodeURIComponent("magic:" + d.primaryEmail)}&to=${encodeURIComponent("/published/" + id)}`, sentTo: [d.primaryEmail, ...d.ccEmails], sentAt: now() };
      audit("DELIVER", "ModelVersion", id, undefined, { to: r.sentTo }); return r; },
    async unpublish(id) { need("model:publish"); const v = version(id); if (v.status !== "PUBLISHED") throw new ApiError(409, "Version is not published"); v.status = "APPROVED"; v.publishedAt = undefined; audit("UNPUBLISH", "ModelVersion", id, { status: "PUBLISHED" }, { status: "APPROVED" }); return clone(v); },
    async compare(fromId, toId) { me(); const a = linesOf(fromId), b = linesOf(toId); const key = (l: T.ModelLine) => l.profileId ?? l.displayName;
      const fields = ["displayName", "firmName", "intermediaryName", ...OVERRIDABLE_FIELDS, "budget", "spent"] as const;
      const changed = b.filter((l) => a.some((x) => key(x) === key(l))).map((l) => { const o = a.find((x) => key(x) === key(l))!; return { lineId: l.id, displayName: l.displayName, changes: fields.filter((f) => o[f] !== l[f]).map((f) => ({ field: f, old: o[f], new: l[f] })) }; }).filter((c) => c.changes.length);
      const ca = calc(fromId).summary, cb = calc(toId).summary;
      return clone({ fromId, toId, added: b.filter((l) => !a.some((x) => key(x) === key(l))), removed: a.filter((l) => !b.some((x) => key(x) === key(l))), changed,
        totals: (["totalBudget", "finalCases", "funderReturnLow", "funderReturnHigh", "moicLow", "moicHigh"] as const).map((f) => ({ field: f, old: ca[f], new: cb[f] })) }); },
    async getPublished(id) { await wait(); return stripPublished(id, me()); },
    async getRowVersion(id) { const v = version(id); return { rowVersion: v.rowVersion, updatedBy: v.updatedBy }; },
  },
  modelLines: {
    async list(vid) { const s = me(); const v = version(vid); await mockServices.models.get(v.modelId); if (s.scope.orgType !== "CAMG") throw new ApiError(403, "Use the published view"); markNewer(); return clone(linesOf(vid)); },
    async add(vid, i) { need("model:edit"); editable(vid); const db = getDb(); const order = linesOf(vid).length + 1; let l: T.ModelLine;
      if (i.kind === "RESERVE") l = { id: nextId("l"), versionId: vid, order, kind: "RESERVE", displayName: i.displayName ?? "Reserve / Opportunistic", caseStage: "", inclusions: "", costPerCase: 0, attritionPct: 0, settlementLow: 0, settlementHigh: 0, attorneyFeePct: 0, funderSplitPct: 0, budget: 0, spent: 0, overrides: [], overrideHistory: [] };
      else { const p = db.profiles.find((x) => x.id === i.profileId); if (!p) throw new ApiError(422, "Select a tort profile", [{ field: "profileId", message: "Profile is required" }]); l = newLineFromProfile(vid, order, p);
        if (i.kind === "DERIVED") { const src = db.lines.find((x) => x.id === i.derivedFromLineId); if (!src || !i.derivedDivisor) throw new ApiError(422, "Derived lines need a source line and rule"); Object.assign(l, { kind: "DERIVED", derivedFromLineId: src.id, derivedRule: i.derivedRule, derivedDivisor: i.derivedDivisor, groupId: src.groupId, groupLabel: src.groupLabel }); } }
      db.lines.push(l); touch(vid); const m = db.models.find((x) => x.id === version(vid).modelId)!; if (l.tortId && !m.tortIds.includes(l.tortId)) m.tortIds.push(l.tortId); return clone(l); },
    async update(id, i) { need("model:edit"); const l = getDb().lines.find((x) => x.id === id); if (!l) throw new ApiError(404, "Line not found"); editable(l.versionId);
      const { overrideReason, ...patch } = i; const by = me().user.name;
      for (const f of OVERRIDABLE_FIELDS) if (f in patch && patch[f] !== l[f]) {
        const existing = l.overrides.find((o) => o.field === f); const libraryValue = existing?.libraryValue ?? l[f];
        const entry: T.LineOverride = { field: f, libraryValue, value: patch[f] as never, reason: overrideReason, by, at: now() };
        l.overrides = [...l.overrides.filter((o) => o.field !== f), entry]; l.overrideHistory = [...l.overrideHistory, entry];
      }
      for (const k of ["budget", "spent"] as const) if (k in patch && (Number(patch[k]) < 0 || Number.isNaN(Number(patch[k])))) throw new ApiError(422, "Invalid value", [{ field: k, message: "Must be zero or more" }]);
      if ("spent" in patch && Number(patch.spent) > Number(patch.budget ?? l.budget)) throw new ApiError(422, "Spent exceeds budget", [{ field: "spent", message: "Spent cannot exceed budget" }]);
      Object.assign(l, patch); touch(l.versionId); return clone(l); },
    async remove(id) { need("model:edit"); const db = getDb(); const l = db.lines.find((x) => x.id === id)!; editable(l.versionId); db.lines = db.lines.filter((x) => x.id !== id && x.derivedFromLineId !== id); linesOf(l.versionId).forEach((x, i) => (x.order = i + 1)); touch(l.versionId); },
    async reorder(vid, ids) { need("model:edit"); editable(vid); ids.forEach((id, i) => { const l = getDb().lines.find((x) => x.id === id); if (l) l.order = i + 1; }); touch(vid); },
    async setGroup(ids, label) { need("model:edit"); const db = getDb(); const gid = label ? nextId("g") : undefined; ids.forEach((id) => { const l = db.lines.find((x) => x.id === id)!; editable(l.versionId); l.groupId = gid; l.groupLabel = label ?? undefined; }); if (ids[0]) touch(db.lines.find((x) => x.id === ids[0])!.versionId); },
    async revertOverride(id, field) { need("model:edit"); const l = getDb().lines.find((x) => x.id === id)!; editable(l.versionId); const o = l.overrides.find((x) => x.field === field); if (o) { (l as unknown as Record<string, unknown>)[field] = o.libraryValue; l.overrides = l.overrides.filter((x) => x.field !== field); l.overrideHistory.push({ ...o, value: o.libraryValue, reason: "Reverted to library value", by: me().user.name, at: now() }); } touch(l.versionId); return clone(l); },
    async updateToLatest(id) { need("model:edit"); const l = getDb().lines.find((x) => x.id === id)!; editable(l.versionId); applyLatest(l); touch(l.versionId); return clone(l); },
    async updateAllToLatest(vid) { need("model:edit"); editable(vid); markNewer(); linesOf(vid).filter((l) => l.newerLibraryVersion).forEach(applyLatest); touch(vid); },
  },
  modelCalculations: { async calculate(vid) { const s = me(); const v = version(vid); await mockServices.models.get(v.modelId); if (s.scope.orgType !== "CAMG") throw new ApiError(403, "Forbidden"); return calc(vid); },
    async whatIf(vid, budgets) { await wait(60); const v = version(vid); if (me().scope.orgType !== "CAMG") stripPublished(vid, me());
      const ls = linesOf(vid).map((l) => (budgets[l.id] != null ? { ...l, budget: Math.max(0, budgets[l.id]) } : l)); const r = mockCalculate(vid, v.totalBudget, ls, getDb().stages);
      return { summary: r.summary, lines: r.lines.map((c) => ({ lineId: c.lineId, budget: ls.find((l) => l.id === c.lineId)!.budget, funderReturnLow: c.funderReturnLow, funderReturnHigh: c.funderReturnHigh, moicLow: c.moicLow, moicHigh: c.moicHigh })) }; } },
  firmUpdates: {
    async list(f) { await wait(); await mockServices.models.get(f.modelId); if (me().scope.orgType !== "CAMG") throw new ApiError(403, "Forbidden"); seedFirmUpdates(f.modelId); return clone(firmUpdates.filter((u) => u.modelId === f.modelId && (!f.lineId || u.lineId === f.lineId))).sort((a, b) => b.updateDate.localeCompare(a.updateDate)); },
    async create({ file, ...i }) { const s = need("model:edit"); const errs: T.ApiValidationError[] = [];
      if (!i.firmName.trim()) errs.push({ field: "firmName", message: "Law firm is required" }); if (!i.contactAttorney.trim()) errs.push({ field: "contactAttorney", message: "Contact attorney is required" });
      if (!i.methodology.trim()) errs.push({ field: "methodology", message: "Describe the methodology" }); if (!(i.settlementBenchmark > 0)) errs.push({ field: "settlementBenchmark", message: "Enter the settlement benchmark" });
      if (errs.length) throw new ApiError(422, "Check the firm update", errs);
      let doc: T.DocumentRef | undefined; if (file) doc = await mockServices.documents.upload({ file, kind: "OTHER", entityType: "MODEL", entityId: i.modelId });
      const u: T.FirmUpdate = { ...i, id: nextId("fu"), documentId: doc?.id, documentName: doc?.name, createdBy: s.user.name, createdAt: now() }; firmUpdates.push(u); audit("CREATE", "FirmUpdate", u.id, undefined, { firm: u.firmName, benchmark: u.settlementBenchmark }); return clone(u); },
    async remove(id) { need("model:edit"); const i = firmUpdates.findIndex((u) => u.id === id); if (i >= 0) firmUpdates.splice(i, 1); audit("DELETE", "FirmUpdate", id); },
  },
  reallocations: {
    async start(modelId) { need("model:reallocate"); const db = getDb(); const base = db.versions.filter((v) => v.modelId === modelId && (v.status === "APPROVED" || v.status === "PUBLISHED")).sort((a, b) => b.number - a.number)[0];
      if (!base) throw new ApiError(409, "Reallocation requires an approved version"); const ls = linesOf(base.id);
      return { modelId, baseVersionId: base.id, available: ls.reduce((s, l) => s + (l.budget - l.spent), 0), lines: ls.filter((l) => l.kind !== "DERIVED").map((l) => ({ lineId: l.id, displayName: l.displayName, tortId: l.tortId, originalBudget: l.budget, spent: l.spent, remaining: l.budget - l.spent, newBudget: l.budget - l.spent })) }; },
    async complete(d) { need("model:reallocate"); if (!reallocationBalanced(d.available, d.lines)) throw new ApiError(422, "Reallocated budget must equal the available amount");
      const db = getDb(); if (db.versions.some((v) => v.modelId === d.modelId && (v.status === "DRAFT" || v.status === "IN_REVIEW"))) throw new ApiError(409, "Close the open draft before reallocating.");
      const nv = await mockServices.modelVersions.createRevision(d.modelId, d.baseVersionId); const v = version(nv.id); v.type = "REALLOCATION"; v.label = `Reallocation ${v.number}`;
      const ls = linesOf(v.id); const srcLines = linesOf(d.baseVersionId);
      d.lines.forEach((rl) => { if (rl.isNew) { const p = db.profiles.find((x) => x.tortId === rl.tortId); if (p) db.lines.push({ ...newLineFromProfile(v.id, linesOf(v.id).length + 1, p), budget: rl.newBudget }); return; }
        const idx = srcLines.findIndex((x) => x.id === rl.lineId); const l = ls[idx]; if (l) { l.budget = l.spent + rl.newBudget; } });
      v.totalBudget = linesOf(v.id).reduce((s, l) => s + l.budget, 0); audit("REALLOCATE", "ModelVersion", v.id, undefined, { base: d.baseVersionId }); return clone(v); },
  },
  torts: {
    async list(f) { await wait(); const s = need("tort:read"); return clone(getDb().torts.map(refreshTort).filter((t) => (s.scope.orgType !== "FIRM" || t.firmIds.includes(s.scope.firmId!)) && (!f?.q || t.name.toLowerCase().includes(f.q.toLowerCase())) && (!f?.category || t.category === f.category) && (!f?.firmId || t.firmIds.includes(f.firmId)))); },
    async get(id) { const s = need("tort:read"); const t = getDb().torts.find((x) => x.id === id); if (!t || (s.scope.orgType === "FIRM" && !t.firmIds.includes(s.scope.firmId!))) throw new ApiError(404, "Tort not found"); return clone(refreshTort(t)); },
    async create(i) { need("tort:create"); if (!i.name.trim()) throw new ApiError(422, "Name required", [{ field: "name", message: "Tort name is required" }]); const t: T.Tort = { ...i, id: nextId("t"), profileCount: 0, updatedAt: now(), lastReviewedAt: now(), reviewStatus: "CURRENT", firmIds: [] }; getDb().torts.push(t); audit("CREATE", "Tort", t.id, undefined, { name: t.name }); return clone(t); },
    async update(id, i) { need("tort:edit"); const t = getDb().torts.find((x) => x.id === id)!; const b = clone(t); Object.assign(t, i, { updatedAt: now() }); audit("UPDATE", "Tort", id, b as never, i as never); return clone(refreshTort(t)); },
    async archive(id) { need("tort:archive"); return this.update(id, { active: false }); },
    async categories() { return [...new Set(getDb().torts.map((t) => t.category))].sort(); },
  },
  tortProfiles: {
    async list(f) { const s = need("tort:read"); return clone(getDb().profiles.filter((p) => profileScope(s, p) && (!f.tortId || p.tortId === f.tortId) && (!f.firmId || p.firmId === f.firmId))); },
    async get(id) { const s = need("tort:read"); const p = getDb().profiles.find((x) => x.id === id); if (!p || !profileScope(s, p)) throw new ApiError(404, "Profile not found"); return clone(p); },
    async create(tortId, i) { need("tort:edit"); if (!changeReasonValid(i.changeReason)) throw new ApiError(422, "Change reason required", [{ field: "changeReason", message: "A change reason is required" }]);
      const db = getDb(); const id = nextId("p"); const vid = `${id}_v1`;
      db.profileVersions.push({ id: vid, profileId: id, version: 1, effectiveDate: now(), createdBy: me().user.name, changeReason: i.changeReason, status: "CURRENT", values: i.values });
      const p: T.TortProfile = { id, tortId, kind: i.kind, firmId: i.firmId, variantLabel: i.variantLabel, currentVersionId: vid, currentVersion: 1, values: i.values, updatedAt: now() };
      db.profiles.push(p); const t = db.torts.find((x) => x.id === tortId)!; if (i.firmId && !t.firmIds.includes(i.firmId)) t.firmIds.push(i.firmId); t.updatedAt = now(); t.lastReviewedAt = now();
      if (i.variantLabel && !(db.variants[tortId] ?? []).some((v) => v.label === i.variantLabel)) (db.variants[tortId] ??= []).push({ id: nextId("var"), label: i.variantLabel, description: "" });
      audit("CREATE", "TortProfile", id, undefined, { tortId }); return clone(p); },
    async variants(tortId) { return clone(getDb().variants[tortId] ?? []); },
  },
  profileVersions: {
    async list(pid) { await mockServices.tortProfiles.get(pid); return clone(getDb().profileVersions.filter((v) => v.profileId === pid).sort((a, b) => b.version - a.version)); },
    async create(pid, i) { need("tort:edit"); if (!changeReasonValid(i.changeReason)) throw new ApiError(422, "Change reason required", [{ field: "changeReason", message: "A change reason is required" }]);
      const db = getDb(); const p = db.profiles.find((x) => x.id === pid)!; const prev = db.profileVersions.filter((v) => v.profileId === pid);
      prev.forEach((v) => (v.status = "SUPERSEDED")); const nv: T.ProfileVersion = { id: nextId("pv"), profileId: pid, version: p.currentVersion + 1, effectiveDate: i.effectiveDate, createdBy: me().user.name, changeReason: i.changeReason, status: "CURRENT", values: clone(i.values) };
      db.profileVersions.push(nv); const before = p.values; Object.assign(p, { currentVersionId: nv.id, currentVersion: nv.version, values: clone(i.values), updatedAt: now(), firmId: i.values.firmId });
      const t = db.torts.find((x) => x.id === p.tortId)!; t.updatedAt = now(); t.lastReviewedAt = now(); markNewer();
      audit("UPDATE", "ProfileVersion", nv.id, before as never, i.values as never); return clone(nv); },
  },
  tierTables: {
    async get(pid) { const t = getDb().tierTables.find((x) => x.profileId === pid); return t ? { ...clone(t), computed: await this.preview({ rows: t.rows }) } : null; },
    async preview({ rows }) { const totals: number[] = []; rows.reduce((s, r) => (totals.push(s + Number(r.sharePct || 0)), s + Number(r.sharePct || 0)), 0);
      return { runningTotals: totals, rowWeighted: rows.map((r) => ({ low: (r.sharePct / 100) * r.settlementLow, high: (r.sharePct / 100) * r.settlementHigh })), totalSharePct: tierSharesTotal(rows), weightedLow: rows.reduce((s, r) => s + (r.sharePct / 100) * r.settlementLow, 0), weightedHigh: rows.reduce((s, r) => s + (r.sharePct / 100) * r.settlementHigh, 0) }; },
    async save(pid, i) { need("tort:edit"); if (!tierSharesValid(i.rows)) throw new ApiError(422, `Tier shares total ${tierSharesTotal(i.rows)}%. They must equal exactly 100%.`, [{ field: "rows", message: "Shares must total 100%" }]);
      const db = getDb(); let t = db.tierTables.find((x) => x.profileId === pid); if (!t) { t = { id: nextId("tt"), profileId: pid, type: i.type, rows: [] }; db.tierTables.push(t); } t.type = i.type; t.rows = clone(i.rows); audit("UPDATE", "TierTable", t.id, undefined, { rows: i.rows.length }); return (await this.get(pid))!; },
  },
  historicalDatasets: {
    async get(pid) { return clone(getDb().historical.find((x) => x.profileId === pid) ?? null); },
    async parseHeaders(file) { if (/\.xlsx?$/i.test(file.name)) return ["Case Ref", "Settlement Amount", "Days to Settlement", "Filed On"]; const text = await file.text(); return text.split(/\r?\n/)[0].split(",").map((h) => h.trim().replace(/^"|"$/g, "")); },
    async upload(pid, file, mapping, bandPct) { need("tort:edit"); let records: T.HistoricalRecord[] = [];
      if (/\.csv$/i.test(file.name)) { const [head, ...rows] = (await file.text()).split(/\r?\n/).filter(Boolean); const h = head.split(",").map((x) => x.trim().replace(/^"|"$/g, ""));
        const si = h.indexOf(mapping.settlement), di = h.indexOf(mapping.daysToSettlement), ci = mapping.caseRef ? h.indexOf(mapping.caseRef) : -1;
        if (si < 0 || di < 0) throw new ApiError(422, "Mapped columns not found in file");
        records = rows.map((r, i) => { const c = r.split(","); return { id: `hr${i}`, caseRef: ci >= 0 ? c[ci] : `Row ${i + 1}`, settlement: Number(c[si]), daysToSettlement: Number(c[di]) }; }).filter((r) => !Number.isNaN(r.settlement)); }
      else records = Array.from({ length: 24 }, (_, i) => ({ id: `hr${i}`, caseRef: `XL-${1000 + i}`, settlement: 80000 + ((i * 7919) % 90000), daysToSettlement: 300 + ((i * 131) % 400) }));
      if (!records.length) throw new ApiError(422, "No valid rows found");
      const db = getDb(); db.historical = db.historical.filter((x) => x.profileId !== pid);
      const ds: T.HistoricalDataset = { id: nextId("hd"), profileId: pid, fileName: file.name, uploadedAt: now(), bandPct, records, computed: { count: 0, averageSettlement: 0, averageDays: 0, derivedLow: 0, derivedHigh: 0 } };
      db.historical.push(ds); audit("UPLOAD", "HistoricalDataset", ds.id, undefined, { file: file.name, rows: records.length }); return this.setBand(pid, bandPct); },
    async setBand(pid, bandPct) { const ds = getDb().historical.find((x) => x.profileId === pid)!; ds.bandPct = bandPct; const n = ds.records.length;
      const avg = ds.records.reduce((s, r) => s + r.settlement, 0) / n; ds.computed = { count: n, averageSettlement: avg, averageDays: ds.records.reduce((s, r) => s + r.daysToSettlement, 0) / n, derivedLow: avg * (1 - bandPct / 100), derivedHigh: avg * (1 + bandPct / 100) }; return clone(ds); },
  },
  firms: {
    async list() { const s = need("firm:read"); return clone(getDb().firms.filter((f) => s.scope.orgType !== "FIRM" || f.id === s.scope.firmId)); },
    async get(id) { const s = need("firm:read"); const f = getDb().firms.find((x) => x.id === id); if (!f || (s.scope.orgType === "FIRM" && f.id !== s.scope.firmId)) throw new ApiError(404, "Firm not found"); return clone(f); },
    async create(i) { need("firm:edit"); const f = { ...i, id: nextId("firm"), profileCount: 0, publishedModelCount: 0 }; getDb().firms.push(f); audit("CREATE", "HandlingFirm", f.id, undefined, { name: f.name }); return clone(f); },
    async update(id, i) { need("firm:edit"); const f = getDb().firms.find((x) => x.id === id)!; const b = clone(f); Object.assign(f, i); audit("UPDATE", "HandlingFirm", id, b as never, i as never); return clone(f); },
  },
  intermediaries: {
    async list() { need("tort:read"); return clone(getDb().intermediaries); },
    async create(i) { need("library:manage"); const x = { ...i, id: nextId("int") }; getDb().intermediaries.push(x); audit("CREATE", "Intermediary", x.id, undefined, { name: x.name }); return x; },
    async update(id, i) { need("library:manage"); const x = getDb().intermediaries.find((y) => y.id === id)!; Object.assign(x, i); audit("UPDATE", "Intermediary", id, undefined, i as never); return clone(x); },
  },
  stageTimings: {
    async list() { return clone([...getDb().stages].sort((a, b) => a.order - b.order)); },
    async save(rows) { need("library:manage"); const bad = rows.find((r) => !r.stage.trim() || r.minMonths < 0 || r.maxMonths < r.minMonths); if (bad) throw new ApiError(422, `Check "${bad.stage || "unnamed stage"}": maximum months must be at least the minimum.`);
      getDb().stages = rows.map((r, i) => ({ ...r, id: r.id.startsWith("new") ? nextId("st") : r.id, order: i + 1 })); audit("UPDATE", "StageTiming", "all", undefined, { count: rows.length }); return this.list(); },
  },
  documents: {
    async list(f) { const s = need("document:read"); if (f.entityType === "FIRM" && s.scope.orgType === "FIRM" && f.entityId !== s.scope.firmId) throw new ApiError(403, "Forbidden"); return clone(getDb().documents.filter((d) => d.entityType === f.entityType && d.entityId === f.entityId)); },
    async upload(i) { need("document:upload"); const d: T.DocumentRef = { id: nextId("doc"), name: i.file.name, kind: i.kind, entityType: i.entityType, entityId: i.entityId, sizeKb: Math.ceil(i.file.size / 1024), uploadedAt: now(), uploadedBy: me().user.name };
      getDb().documents.push(d); if (i.kind === "TORT_PAPER") { const t = getDb().torts.find((x) => x.id === i.entityId); if (t) t.tortPaperDocId = d.id; } if (i.kind === "FIRM_PROFILE") { const f = getDb().firms.find((x) => x.id === i.entityId); if (f) f.profilePdfDocId = d.id; }
      audit("UPLOAD", "Document", d.id, undefined, { name: d.name }); return d; },
    async getDownloadUrl(id) { need("document:read"); const d = getDb().documents.find((x) => x.id === id); if (!d) throw new ApiError(404, "Document not found"); return URL.createObjectURL(textBlob(`Mock document: ${d.name}\nReplace with signed download URL from the backend.`, "text/plain")); },
    async remove(id) { need("document:upload"); getDb().documents = getDb().documents.filter((d) => d.id !== id); audit("DELETE", "Document", id); },
  },
  comments: {
    async list(f) { await wait(60); const s = need("comment:read"); return clone(getDb().threads.filter((t) => threadVisible(s, t) && (!f?.modelId || t.target.modelId === f.modelId) && (!f?.versionId || t.target.versionId === f.versionId) && (!f?.lineId || t.target.lineId === f.lineId) && (f?.resolved === undefined || t.resolved === f.resolved))); },
    async create(i) { const s = need("comment:create"); if (!i.body.trim()) throw new ApiError(422, "Comment is empty"); if (i.visibility === "INTERNAL" && s.scope.orgType !== "CAMG") throw new ApiError(403, "Only CAMG users can post internal comments");
      const id = nextId("th"); const mentions = [...i.body.matchAll(/@([A-Z][a-z]+ [A-Z][a-z]+)/g)].map((m) => m[1]);
      const t: T.CommentThread = { id, target: i.target, targetLabel: i.targetLabel, visibility: i.visibility, resolved: false, createdAt: now(), comments: [{ id: nextId("c"), threadId: id, author: s.user.name, authorOrg: s.organisation.name, body: i.body, createdAt: now(), mentions }] };
      getDb().threads.unshift(t); notify(getDb().users.filter((u) => mentions.includes(u.name)).map((u) => u.id), { type: "MENTION", title: "You were mentioned", body: `${s.user.name}: ${i.body.slice(0, 80)}`, link: "/comments" }); return clone(t); },
    async reply(tid, body) { const s = need("comment:create"); const t = getDb().threads.find((x) => x.id === tid)!; if (!threadVisible(s, t)) throw new ApiError(404, "Not found"); const mentions = [...body.matchAll(/@([A-Z][a-z]+ [A-Z][a-z]+)/g)].map((m) => m[1]);
      t.comments.push({ id: nextId("c"), threadId: tid, author: s.user.name, authorOrg: s.organisation.name, body, createdAt: now(), mentions });
      const participants = getDb().users.filter((u) => u.id !== s.user.id && (mentions.includes(u.name) || t.comments.some((c) => c.author === u.name))).map((u) => u.id);
      notify(participants, { type: mentions.length ? "MENTION" : "COMMENT", title: "New reply", body: `${s.user.name} replied on ${t.targetLabel}`, link: "/comments" }); return clone(t); },
    async setResolved(tid, resolved) { need("comment:resolve"); const t = getDb().threads.find((x) => x.id === tid)!; t.resolved = resolved; return clone(t); },
    async mentionable() { const s = me(); return getDb().users.filter((u) => u.status === "ACTIVE" && (s.scope.orgType === "CAMG" || u.orgId === s.scope.orgId || u.orgId === "org_camg")).map((u) => ({ id: u.id, name: u.name })); },
  },
  notifications: {
    async list() { const s = me(); return clone(getDb().notifications[s.user.id] ?? []); },
    async markRead(id) { const s = me(); (getDb().notifications[s.user.id] ?? []).forEach((n) => n.id === id && (n.read = true)); },
    async markAllRead() { const s = me(); (getDb().notifications[s.user.id] ?? []).forEach((n) => (n.read = true)); },
  },
  search: {
    async query(q) { const s = me(); const t = q.toLowerCase().trim(); if (!t) return []; const db = getDb(); const out: T.SearchResult[] = [];
      db.models.filter((m) => canSeeModel(s, m) && m.name.toLowerCase().includes(t)).forEach((m) => out.push({ id: m.id, kind: "MODEL", title: m.name, subtitle: m.funderName ?? "Generic model", to: s.scope.orgType === "CAMG" ? `/models/${m.id}` : `/published/${publishedVersion(m.id)!.id}` }));
      if (s.permissions.includes("tort:read")) db.torts.filter((x) => (s.scope.orgType !== "FIRM" || x.firmIds.includes(s.scope.firmId!)) && x.name.toLowerCase().includes(t)).forEach((x) => out.push({ id: x.id, kind: "TORT", title: x.name, subtitle: x.category, to: `/library/${x.id}` }));
      if (s.permissions.includes("firm:read")) db.firms.filter((f) => (s.scope.orgType !== "FIRM" || f.id === s.scope.firmId) && f.name.toLowerCase().includes(t)).forEach((f) => out.push({ id: f.id, kind: "FIRM", title: f.name, subtitle: f.website, to: `/firms/${f.id}` }));
      return out.slice(0, 12); },
  },
  ai: {
    async ask(question) { await wait(600); const s = need("ai:use"); const q = question.toLowerCase(); const db = getDb(); const models = db.models.filter((m) => canSeeModel(s, m));
      const tort = db.torts.find((t) => q.includes(t.name.toLowerCase().split(" ")[0].toLowerCase()));
      let content = "I can answer read-only questions about models, torts and handling firms you have access to. Try asking which models include a tort, or which models are published.";
      let links: T.AiLink[] = [];
      if (q.includes("published")) { const p = models.filter((m) => publishedVersion(m.id)); content = p.length ? `${p.length} model(s) are currently published: ${p.map((m) => m.name).join(", ")}.` : "No models you can access are currently published."; links = p.map((m) => ({ label: m.name, to: `/published/${publishedVersion(m.id)!.id}` })); }
      else if (tort && (q.includes("cost") || q.includes("change"))) { const ps = db.profiles.filter((p) => p.tortId === tort.id && profileScope(s, p)); const vs = db.profileVersions.filter((v) => ps.some((p) => p.id === v.profileId)).sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
        content = vs.length ? `${tort.name} cost per case history:\n${vs.map((v) => `• v${v.version} (${v.effectiveDate.slice(0, 10)}): $${v.values.costPerCase.toLocaleString()} – ${v.changeReason}`).join("\n")}` : `No profile history found for ${tort.name}.`; links = [{ label: tort.name, to: `/library/${tort.id}` }]; }
      else if (tort) { const ms = models.filter((m) => m.tortIds.includes(tort.id)); content = ms.length ? `${ms.length} model(s) include ${tort.name}: ${ms.map((m) => m.name).join(", ")}.` : `No models you can access include ${tort.name}.`; links = [{ label: tort.name, to: `/library/${tort.id}` }, ...ms.map((m) => ({ label: m.name, to: s.scope.orgType === "CAMG" ? `/models/${m.id}` : `/published/${publishedVersion(m.id)!.id}` }))]; }
      return { id: nextId("ai"), role: "assistant", content, links, createdAt: now() }; },
  },
  exports: {
    async modelPdf(vid) { const v = await mockServices.modelVersions.getPublished(vid); return textBlob(`MOCK PDF EXPORT\n${v.model.name} v${v.version.number}\nBackend will return a branded PDF.`, "application/pdf"); },
    async modelXlsx(vid) { const v = await mockServices.modelVersions.getPublished(vid); const head = ["Tort", "Budget", "Final cases", "Funder return low", "Funder return high", "MOIC low", "MOIC high"];
      return textBlob([head.join(","), ...v.lines.map((l) => [l.displayName, l.budget, l.calc.finalCases ?? "", l.calc.funderReturnLow ?? "", l.calc.funderReturnHigh ?? "", l.calc.moicLow ?? "", l.calc.moicHigh ?? ""].join(","))].join("\n"), "text/csv"); },
    async auditCsv(f) { const rows = await mockServices.audit.list(f); return textBlob(["user,action,entityType,entityId,at,before,after", ...rows.map((r) => [r.user, r.action, r.entityType, r.entityId, r.at, JSON.stringify(r.before ?? {}).replace(/,/g, ";"), JSON.stringify(r.after ?? {}).replace(/,/g, ";")].join(","))].join("\n"), "text/csv"); },
  },
};
