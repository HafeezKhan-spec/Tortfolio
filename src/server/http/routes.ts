// REST route table. Paths are the integration contract used by src/lib/api/real.ts.
import { authService } from "../auth/service";
import { services as S } from "../domain/services";
import { invalid } from "../errors";
import { approveOwnConfirmation, disconnectOwnMcp, getConfirmationForUser, mcpAdminOverview, mcpStatus, rejectOwnConfirmation, revokeUserMcp } from "../mcp/admin";

export interface Req { params: Record<string, string>; query: URLSearchParams; body: Record<string, unknown>; form?: FormData }
type Handler = (r: Req) => Promise<unknown>;
export interface Route { method: string; pattern: RegExp; keys: string[]; handler: Handler; public?: boolean }

const routes: Route[] = [];
function add(method: string, path: string, handler: Handler, isPublic = false) {
  const keys: string[] = [];
  const pattern = new RegExp("^" + path.replace(/\//g, "\\/").replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "$");
  routes.push({ method, pattern, keys, handler, public: isPublic });
}
const q = (r: Req, k: string) => r.query.get(k) || undefined;
const file = (r: Req, k = "file") => { const f = r.form?.get(k); return f instanceof File ? f : undefined; };
const json = <X>(r: Req, k: string): X => { const v = r.form?.get(k); try { return JSON.parse(typeof v === "string" ? v : "{}") as X; } catch { return {} as X; } };

// Auth (public endpoints are callable without a session; each does its own checks)
add("POST", "/auth/login", (r) => authService.login(r.body), true);
add("POST", "/auth/magic-link", (r) => authService.requestMagicLink(r.body), true);
add("POST", "/auth/magic-link/verify", (r) => authService.verifyMagicLink(r.body), true);
add("POST", "/auth/password-change", (r) => authService.completePasswordChange(r.body), true);
add("POST", "/auth/mfa/setup", (r) => authService.mfaSetup(r.body), true);
add("POST", "/auth/mfa/verify", (r) => authService.verifyMfa(r.body), true);
add("POST", "/auth/forgot-password", (r) => authService.forgotPassword(r.body), true);
add("POST", "/auth/reset-password", (r) => authService.resetPassword(r.body), true);
add("POST", "/auth/logout", () => authService.logout(), true);
add("GET", "/auth/session", () => authService.getSession());
add("POST", "/auth/disclaimer/accept", () => authService.acceptDisclaimer());
add("POST", "/auth/change-password", (r) => authService.changePassword(r.body));

// Administration
add("GET", "/organisations", () => S.organisations.list());
add("POST", "/organisations", (r) => S.organisations.create(r.body));
add("PATCH", "/organisations/:id", (r) => S.organisations.update(r.params.id, r.body));
add("GET", "/users", (r) => S.users.list({ orgId: q(r, "orgId") }));
add("POST", "/users", (r) => S.users.create(r.body));
add("PATCH", "/users/:id", (r) => S.users.update(r.params.id, r.body));
add("POST", "/users/:id/deactivate", (r) => S.users.setActive(r.params.id, false));
add("POST", "/users/:id/activate", (r) => S.users.setActive(r.params.id, true));
add("POST", "/users/:id/reset-password", (r) => S.users.resetPassword(r.params.id, r.body));
add("POST", "/users/:id/reset-mfa", (r) => S.users.resetMfa(r.params.id));
add("GET", "/roles", () => S.roles.list());
add("POST", "/roles", (r) => S.roles.create(r.body));
add("PATCH", "/roles/:id", (r) => S.roles.update(r.params.id, r.body));
add("DELETE", "/roles/:id", (r) => S.roles.remove(r.params.id));
add("GET", "/permissions", () => S.permissions.list());
add("PUT", "/roles/:id/permissions/:key", (r) => S.permissions.setRolePermission(r.params.id, decodeURIComponent(r.params.key), !!r.body.enabled));
add("GET", "/settings", () => S.systemSettings.get());
add("PATCH", "/settings", (r) => S.systemSettings.update(r.body));
add("GET", "/audit", (r) => S.audit.list({ user: q(r, "user"), entityType: q(r, "entityType"), action: q(r, "action"), from: q(r, "from"), to: q(r, "to") }));
add("GET", "/audit/export.csv", (r) => S.exports.auditCsv({ user: q(r, "user"), entityType: q(r, "entityType"), action: q(r, "action"), from: q(r, "from"), to: q(r, "to") }));
add("GET", "/dashboard", () => S.dashboard.get());

// Models and versions
add("GET", "/models", (r) => S.models.list({ q: q(r, "q"), funderOrgId: q(r, "funderOrgId"), tortId: q(r, "tortId"), status: q(r, "status"), from: q(r, "from"), to: q(r, "to") }));
add("POST", "/models/duplicate", (r) => S.models.duplicate(r.body as never));
add("POST", "/models", (r) => S.models.create(r.body));
add("GET", "/models/:id", (r) => S.models.get(r.params.id));
add("PATCH", "/models/:id", (r) => S.models.update(r.params.id, r.body));
add("GET", "/models/:id/versions", (r) => S.modelVersions.list(r.params.id));
add("POST", "/models/:id/versions", (r) => S.modelVersions.createRevision(r.params.id, String(r.body.fromVersionId ?? "")));
add("GET", "/versions/compare", (r) => S.modelVersions.compare(q(r, "from") ?? "", q(r, "to") ?? ""));
add("GET", "/versions/:id", (r) => S.modelVersions.get(r.params.id));
add("PATCH", "/versions/:id", (r) => S.modelVersions.update(r.params.id, r.body));
add("POST", "/versions/:id/submit", (r) => S.modelVersions.submit(r.params.id));
add("POST", "/versions/:id/approve", (r) => S.modelVersions.approve(r.params.id));
add("POST", "/versions/:id/return", (r) => S.modelVersions.returnToDraft(r.params.id, r.body.comment));
add("POST", "/versions/:id/publish", (r) => S.modelVersions.publish(r.params.id, r.body));
add("POST", "/versions/:id/unpublish", (r) => S.modelVersions.unpublish(r.params.id));
add("POST", "/versions/:id/deliver", (r) => S.modelVersions.deliver(r.params.id, r.body));
add("GET", "/versions/:id/row-version", (r) => S.modelVersions.getRowVersion(r.params.id));
add("GET", "/published/:id", (r) => S.modelVersions.getPublished(r.params.id));
add("GET", "/versions/:id/links", (r) => S.publishLinks.list(r.params.id));
add("POST", "/versions/:id/links", (r) => S.publishLinks.create(r.params.id, r.body));
add("POST", "/links/:id/revoke", (r) => S.publishLinks.revoke(r.params.id));
add("GET", "/versions/:id/lines", (r) => S.modelLines.list(r.params.id));
add("POST", "/versions/:id/lines", (r) => S.modelLines.add(r.params.id, r.body as never));
add("PUT", "/versions/:id/lines/order", (r) => S.modelLines.reorder(r.params.id, r.body.ids));
add("POST", "/versions/:id/lines/update-library", (r) => S.modelLines.updateAllToLatest(r.params.id));
add("POST", "/lines/group", (r) => S.modelLines.setGroup(r.body.ids, r.body.groupLabel));
add("PATCH", "/lines/:id", (r) => S.modelLines.update(r.params.id, r.body));
add("DELETE", "/lines/:id", (r) => S.modelLines.remove(r.params.id));
add("DELETE", "/lines/:id/overrides/:field", (r) => S.modelLines.revertOverride(r.params.id, r.params.field as never));
add("POST", "/lines/:id/update-library", (r) => S.modelLines.updateToLatest(r.params.id));
add("GET", "/versions/:id/calculation", (r) => S.modelCalculations.calculate(r.params.id));
add("POST", "/versions/:id/what-if", (r) => S.modelCalculations.whatIf(r.params.id, r.body.budgets, r.body.attrition));
add("GET", "/models/:id/firm-updates", (r) => S.firmUpdates.list({ modelId: r.params.id, lineId: q(r, "lineId") }));
add("POST", "/models/:id/firm-updates", (r) => S.firmUpdates.create({ ...json<Record<string, unknown>>(r, "data"), modelId: r.params.id }, file(r)));
add("DELETE", "/firm-updates/:id", (r) => S.firmUpdates.remove(r.params.id));
add("POST", "/models/:id/reallocations", (r) => S.reallocations.start(r.params.id));
add("POST", "/models/:id/reallocations/complete", (r) => S.reallocations.complete({ ...(r.body as object), modelId: r.params.id } as never));
add("GET", "/versions/:id/export.pdf", (r) => S.exports.modelPdf(r.params.id));
add("GET", "/versions/:id/export.xlsx", (r) => S.exports.modelXlsx(r.params.id));

// Library
add("GET", "/torts", (r) => S.torts.list({ q: q(r, "q"), category: q(r, "category"), firmId: q(r, "firmId") }));
add("GET", "/torts/categories", () => S.torts.categories());
add("POST", "/torts", (r) => S.torts.create(r.body));
add("GET", "/torts/:id", (r) => S.torts.get(r.params.id));
add("PATCH", "/torts/:id", (r) => S.torts.update(r.params.id, r.body));
add("POST", "/torts/:id/archive", (r) => S.torts.archive(r.params.id));
add("POST", "/torts/:id/profiles", (r) => S.tortProfiles.create(r.params.id, r.body as never));
add("GET", "/torts/:id/variants", (r) => S.tortProfiles.variants(r.params.id));
add("GET", "/profiles", (r) => S.tortProfiles.list({ tortId: q(r, "tortId"), firmId: q(r, "firmId") }));
add("GET", "/profiles/:id", (r) => S.tortProfiles.get(r.params.id));
add("GET", "/profiles/:id/versions", (r) => S.profileVersions.list(r.params.id));
add("POST", "/profiles/:id/versions", (r) => S.profileVersions.create(r.params.id, r.body as never));
add("GET", "/profiles/:id/tier-table", (r) => S.tierTables.get(r.params.id));
add("PUT", "/profiles/:id/tier-table", (r) => S.tierTables.save(r.params.id, r.body as never));
add("POST", "/tier-tables/preview", (r) => S.tierTables.preview(r.body as never));
add("GET", "/profiles/:id/historical", (r) => S.historicalDatasets.get(r.params.id));
add("POST", "/historical/headers", (r) => { const f = file(r); if (!f) throw invalid("Choose a file", [{ field: "file", message: "Choose a file" }]); return S.historicalDatasets.parseHeaders(f); });
add("POST", "/profiles/:id/historical", (r) => { const f = file(r); if (!f) throw invalid("Choose a file", [{ field: "file", message: "Choose a file" }]); return S.historicalDatasets.upload(r.params.id, f, json(r, "mapping"), Number(r.form?.get("bandPct") ?? 10)); });
add("PATCH", "/profiles/:id/historical", (r) => S.historicalDatasets.setBand(r.params.id, r.body.bandPct));
add("GET", "/firms", () => S.firms.list());
add("POST", "/firms", (r) => S.firms.create(r.body));
add("GET", "/firms/:id", (r) => S.firms.get(r.params.id));
add("PATCH", "/firms/:id", (r) => S.firms.update(r.params.id, r.body));
add("GET", "/intermediaries", () => S.intermediaries.list());
add("POST", "/intermediaries", (r) => S.intermediaries.create(r.body));
add("PATCH", "/intermediaries/:id", (r) => S.intermediaries.update(r.params.id, r.body));
add("GET", "/stage-timings", () => S.stageTimings.list());
add("PUT", "/stage-timings", (r) => S.stageTimings.save(r.body as never));

// Documents, collaboration and the rest
add("GET", "/documents", (r) => S.documents.list({ entityType: q(r, "entityType") as never, entityId: q(r, "entityId") ?? "" }));
add("POST", "/documents", (r) => { const f = file(r); return S.documents.upload({ file: f as File, kind: String(r.form?.get("kind") ?? "OTHER") as never, entityType: String(r.form?.get("entityType") ?? "") as never, entityId: String(r.form?.get("entityId") ?? "") }); });
add("GET", "/documents/:id/download", (r) => S.documents.getDownloadUrl(r.params.id));
add("GET", "/documents/:id/file", (r) => S.documents.file(r.params.id));
add("DELETE", "/documents/:id", (r) => S.documents.remove(r.params.id));
add("GET", "/comments/mentionable", () => S.comments.mentionable());
add("GET", "/comments", (r) => S.comments.list({ modelId: q(r, "modelId"), versionId: q(r, "versionId"), lineId: q(r, "lineId"), resolved: q(r, "resolved") === undefined ? undefined : q(r, "resolved") === "true" }));
add("POST", "/comments", (r) => S.comments.create(r.body as never));
add("POST", "/comments/:id/replies", (r) => S.comments.reply(r.params.id, r.body.body));
add("PATCH", "/comments/:id", (r) => S.comments.setResolved(r.params.id, r.body.resolved));
add("GET", "/notifications", () => S.notifications.list());
add("POST", "/notifications/read-all", () => S.notifications.markAllRead());
add("POST", "/notifications/:id/read", (r) => S.notifications.markRead(r.params.id));
add("GET", "/search", (r) => S.search.query(q(r, "q") ?? ""));
add("POST", "/ai/ask", (r) => S.ai.ask(r.body.question));

// MCP management. Access grants stay on the user screens; these routes only show status, confirm actions and revoke tokens.
add("GET", "/mcp/status", () => mcpStatus());
add("POST", "/mcp/disconnect", () => disconnectOwnMcp());
add("GET", "/mcp/admin", () => mcpAdminOverview());
add("POST", "/mcp/admin/revoke/:id", (r) => revokeUserMcp(r.params.id));
add("GET", "/mcp/confirmations/:id", (r) => getConfirmationForUser(r.params.id));
add("POST", "/mcp/confirmations/:id/approve", (r) => approveOwnConfirmation(r.params.id));
add("POST", "/mcp/confirmations/:id/reject", (r) => rejectOwnConfirmation(r.params.id));

export function matchRoute(method: string, path: string): { route: Route; params: Record<string, string> } | { allowed: string[] } | null {
  const allowed: string[] = [];
  for (const route of routes) {
    const m = route.pattern.exec(path);
    if (!m) continue;
    if (route.method !== method) { allowed.push(route.method); continue; }
    const params: Record<string, string> = {};
    route.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
    return { route, params };
  }
  return allowed.length ? { allowed } : null;
}
