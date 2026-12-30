// REST implementations against the Tortfolio server API (src/server/http/routes.ts). Endpoint paths are the integration contract.
import type { Services } from "./contracts";
import { ApiError, http } from "./client";
import type * as T from "@/types";

const form = (o: Record<string, string | Blob>) => { const f = new FormData(); Object.entries(o).forEach(([k, v]) => f.append(k, v)); return f; };

export const realServices: Services = {
  auth: {
    login: (email, password) => http.post("/auth/login", { email, password }),
    completePasswordChange: (challengeId, newPassword) => http.post("/auth/password-change", { challengeId, newPassword }),
    requestMagicLink: (email) => http.post("/auth/magic-link", { email }),
    verifyMagicLink: (token) => http.post("/auth/magic-link/verify", { token }),
    acceptDisclaimer: () => http.post("/auth/disclaimer/accept"),
    forgotPassword: (email) => http.post("/auth/forgot-password", { email }),
    resetPassword: (token, password) => http.post("/auth/reset-password", { token, password }),
    mfaSetup: (challengeId) => http.post("/auth/mfa/setup", { challengeId }),
    verifyMfa: (challengeId, code) => http.post("/auth/mfa/verify", { challengeId, code }),
    changePassword: (currentPassword, newPassword) => http.post("/auth/change-password", { currentPassword, newPassword }),
    async getSession() { try { return await http.get<T.Session>("/auth/session"); } catch (e) { if (e instanceof ApiError && e.isUnauthorized) return null; throw e; } },
    logout: () => http.post("/auth/logout"),
  },
  organisations: { list: () => http.get("/organisations"), create: (i) => http.post("/organisations", i), update: (id, i) => http.patch(`/organisations/${id}`, i), setActive: (id, active) => http.patch(`/organisations/${id}`, { active }) },
  users: {
    list: (f) => http.get("/users", f), create: (i) => http.post("/users", i), update: (id, i) => http.patch(`/users/${id}`, i),
    setActive: (id, active) => http.post(`/users/${id}/${active ? "activate" : "deactivate"}`),
    resetPassword: (id, password) => http.post(`/users/${id}/reset-password`, { password }), resetMfa: (id) => http.post(`/users/${id}/reset-mfa`),
  },
  roles: { list: () => http.get("/roles"), create: (i) => http.post("/roles", i), update: (id, i) => http.patch(`/roles/${id}`, i), remove: (id) => http.del(`/roles/${id}`) },
  permissions: { list: () => http.get("/permissions"), setRolePermission: (roleId, key, enabled) => http.put(`/roles/${roleId}/permissions/${encodeURIComponent(key)}`, { enabled }) },
  systemSettings: { get: () => http.get("/settings"), update: (i) => http.patch("/settings", i) },
  audit: { list: (f) => http.get("/audit", f) },
  dashboard: { get: () => http.get("/dashboard") },
  models: { list: (f) => http.get("/models", f), get: (id) => http.get(`/models/${id}`), create: (i) => http.post("/models", i), update: (id, i) => http.patch(`/models/${id}`, i), duplicate: (i) => http.post("/models/duplicate", i) },
  modelVersions: {
    list: (m) => http.get(`/models/${m}/versions`), get: (v) => http.get(`/versions/${v}`), update: (v, i) => http.patch(`/versions/${v}`, i),
    createRevision: (m, from) => http.post(`/models/${m}/versions`, { fromVersionId: from, type: "REVISION" }),
    submit: (v) => http.post(`/versions/${v}/submit`), approve: (v) => http.post(`/versions/${v}/approve`), returnToDraft: (v, comment) => http.post(`/versions/${v}/return`, { comment }),
    publish: (v, s) => http.post(`/versions/${v}/publish`, s), unpublish: (v) => http.post(`/versions/${v}/unpublish`), deliver: (v, d) => http.post(`/versions/${v}/deliver`, d),
    compare: (a, b) => http.get("/versions/compare", { from: a, to: b }), getPublished: (v) => http.get(`/published/${v}`), getRowVersion: (v) => http.get(`/versions/${v}/row-version`),
  },
  publishLinks: { list: (v) => http.get(`/versions/${v}/links`), create: (v, userId) => http.post(`/versions/${v}/links`, { userId }), revoke: (id) => http.post(`/links/${id}/revoke`) },
  modelLines: {
    list: (v) => http.get(`/versions/${v}/lines`), add: (v, i) => http.post(`/versions/${v}/lines`, i), update: (id, i) => http.patch(`/lines/${id}`, i), remove: (id) => http.del(`/lines/${id}`),
    reorder: (v, ids) => http.put(`/versions/${v}/lines/order`, { ids }), setGroup: (ids, groupLabel) => http.post("/lines/group", { ids, groupLabel }),
    revertOverride: (id, field) => http.del(`/lines/${id}/overrides/${field}`), updateToLatest: (id) => http.post(`/lines/${id}/update-library`), updateAllToLatest: (v) => http.post(`/versions/${v}/lines/update-library`),
  },
  modelCalculations: { calculate: (v) => http.get(`/versions/${v}/calculation`), whatIf: (v, budgets, attrition) => http.post(`/versions/${v}/what-if`, { budgets, attrition }) },
  firmUpdates: {
    list: (f) => http.get(`/models/${f.modelId}/firm-updates`, f.lineId ? { lineId: f.lineId } : undefined),
    create: ({ file, ...i }) => http.post(`/models/${i.modelId}/firm-updates`, form({ data: JSON.stringify(i), ...(file ? { file } : {}) })),
    remove: (id) => http.del(`/firm-updates/${id}`),
  },
  reallocations: { start: (m) => http.post(`/models/${m}/reallocations`), complete: (d) => http.post(`/models/${d.modelId}/reallocations/complete`, d) },
  torts: { list: (f) => http.get("/torts", f), get: (id) => http.get(`/torts/${id}`), create: (i) => http.post("/torts", i), update: (id, i) => http.patch(`/torts/${id}`, i), archive: (id) => http.post(`/torts/${id}/archive`), categories: () => http.get("/torts/categories") },
  tortProfiles: { list: (f) => http.get("/profiles", f), get: (id) => http.get(`/profiles/${id}`), create: (t, i) => http.post(`/torts/${t}/profiles`, i), variants: (t) => http.get(`/torts/${t}/variants`) },
  profileVersions: { list: (p) => http.get(`/profiles/${p}/versions`), create: (p, i) => http.post(`/profiles/${p}/versions`, i) },
  tierTables: { get: (p) => http.get(`/profiles/${p}/tier-table`), save: (p, i) => http.put(`/profiles/${p}/tier-table`, i), preview: (i) => http.post("/tier-tables/preview", i) },
  historicalDatasets: {
    get: (p) => http.get(`/profiles/${p}/historical`), parseHeaders: (file) => http.post("/historical/headers", form({ file })),
    upload: (p, file, mapping, bandPct) => http.post(`/profiles/${p}/historical`, form({ file, mapping: JSON.stringify(mapping), bandPct: String(bandPct) })),
    setBand: (p, bandPct) => http.patch(`/profiles/${p}/historical`, { bandPct }),
  },
  firms: { list: () => http.get("/firms"), get: (id) => http.get(`/firms/${id}`), create: (i) => http.post("/firms", i), update: (id, i) => http.patch(`/firms/${id}`, i) },
  intermediaries: { list: () => http.get("/intermediaries"), create: (i) => http.post("/intermediaries", i), update: (id, i) => http.patch(`/intermediaries/${id}`, i) },
  stageTimings: { list: () => http.get("/stage-timings"), save: (rows) => http.put("/stage-timings", rows) },
  documents: {
    list: (f) => http.get("/documents", f), upload: (i) => http.post("/documents", form({ file: i.file, kind: i.kind, entityType: i.entityType, entityId: i.entityId })),
    getDownloadUrl: async (id) => (await http.get<{ url: string }>(`/documents/${id}/download`)).url, remove: (id) => http.del(`/documents/${id}`),
  },
  comments: { list: (f) => http.get("/comments", f as Record<string, string>), create: (i) => http.post("/comments", i), reply: (t, body) => http.post(`/comments/${t}/replies`, { body }), setResolved: (t, resolved) => http.patch(`/comments/${t}`, { resolved }), mentionable: () => http.get("/comments/mentionable") },
  notifications: { list: () => http.get("/notifications"), markRead: (id) => http.post(`/notifications/${id}/read`), markAllRead: () => http.post("/notifications/read-all") },
  search: { query: (q) => http.get("/search", { q }) },
  ai: { ask: (question, history) => http.post("/ai/ask", { question, history }) },
  exports: { modelPdf: (v) => http.blob(`/versions/${v}/export.pdf`), modelXlsx: (v) => http.blob(`/versions/${v}/export.xlsx`), auditCsv: (f) => http.blob("/audit/export.csv", f) },
  mcp: {
    status: () => http.get("/mcp/status"), disconnect: () => http.post("/mcp/disconnect"), admin: () => http.get("/mcp/admin"), revoke: (userId) => http.post(`/mcp/admin/revoke/${userId}`),
    confirmation: (id) => http.get(`/mcp/confirmations/${id}`), approve: (id) => http.post(`/mcp/confirmations/${id}/approve`), reject: (id) => http.post(`/mcp/confirmations/${id}/reject`),
  },
};
