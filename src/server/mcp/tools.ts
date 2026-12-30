// MCP tools wrap existing domain services. Financial figures always come from those services / calc.ts.
import type * as T from "@/types";
import { services } from "../domain/services";
import { me } from "../domain/context";
import { HttpError } from "../errors";

export interface ToolDef {
  name: string;
  description: string;
  write: boolean;
  inputSchema: Record<string, unknown>;
  preview?: (args: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>;
  run: (args: Record<string, unknown>) => Promise<unknown>;
}

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });
const bool = (description: string) => ({ type: "boolean", description });

const read = (name: string, description: string, properties: Record<string, unknown>, required: string[], run: ToolDef["run"]): ToolDef =>
  ({ name, description, write: false, inputSchema: obj(properties, required), run });
const write = (name: string, description: string, properties: Record<string, unknown>, required: string[], run: ToolDef["run"], preview?: ToolDef["preview"]): ToolDef =>
  ({ name, description, write: true, inputSchema: obj(properties, required), run, preview });

const s = (args: Record<string, unknown>, key: string) => {
  const v = args[key];
  if (typeof v !== "string" || !v.trim()) throw new HttpError(422, `${key} is required`);
  return v.trim();
};
const opt = (args: Record<string, unknown>, key: string) => (typeof args[key] === "string" ? String(args[key]) : undefined);
const n = (args: Record<string, unknown>, key: string) => {
  const v = Number(args[key]);
  if (!Number.isFinite(v)) throw new HttpError(422, `${key} must be a number`);
  return v;
};

export const MCP_TOOLS: ToolDef[] = [
  read("whoami", "Show the connected Tortfolio user, roles, permissions and MCP connection status.", {}, [], async () => {
    const session = me();
    return { user: { id: session.user.id, name: session.user.name, email: session.user.email }, organisation: session.organisation.name, roles: session.roles.map((r) => r.name), permissions: session.permissions, mcpAccess: true, isSuperAdmin: !!session.isSuperAdmin };
  }),
  read("get_dashboard", "Return the dashboard summary for the signed-in user.", {}, [], () => services.dashboard.get()),
  read("search", "Search models, torts and firms the user can see.", { q: str("Search text") }, ["q"], (a) => services.search.query(s(a, "q"))),
  read("list_notifications", "List in-app notifications.", {}, [], () => services.notifications.list()),
  write("mark_notification_read", "Mark one notification, or all notifications, as read.", { id: str("Notification id"), all: bool("Mark every notification read") }, [], async (a) => { if (a.all === true) { await services.notifications.markAllRead(); return { ok: true }; } await services.notifications.markRead(s(a, "id")); return { ok: true }; }),

  read("list_models", "List financial models visible to the user, including server-computed MOIC.", { q: str("Name filter"), status: str("Latest status"), funderOrgId: str("Funder organisation id"), tortId: str("Tort id") }, [], (a) => services.models.list({ q: opt(a, "q"), status: opt(a, "status"), funderOrgId: opt(a, "funderOrgId"), tortId: opt(a, "tortId") })),
  read("get_model", "Get one model.", { modelId: str("Model id") }, ["modelId"], (a) => services.models.get(s(a, "modelId"))),
  read("list_versions", "List versions of a model.", { modelId: str("Model id") }, ["modelId"], (a) => services.modelVersions.list(s(a, "modelId"))),
  read("get_version", "Get one model version.", { versionId: str("Version id") }, ["versionId"], (a) => services.modelVersions.get(s(a, "versionId"))),
  read("list_lines", "List lines on a version.", { versionId: str("Version id") }, ["versionId"], (a) => services.modelLines.list(s(a, "versionId"))),
  read("calculate_model", "Run Tortfolio's calculation engine for a version. Do not invent figures.", { versionId: str("Version id") }, ["versionId"], (a) => services.modelCalculations.calculate(s(a, "versionId"))),
  read("compare_versions", "Compare two versions using the server calculation engine.", { fromId: str("Earlier version id"), toId: str("Later version id") }, ["fromId", "toId"], (a) => services.modelVersions.compare(s(a, "fromId"), s(a, "toId"))),
  read("rank_models_by_moic", "Rank visible models by the server-computed projected MOIC.", { status: str("Optional status filter") }, [], async (a) => {
    const models = await services.models.list({ status: opt(a, "status") });
    return [...models].sort((x, y) => (y.moicHigh ?? 0) - (x.moicHigh ?? 0)).map((m) => ({ id: m.id, name: m.name, status: m.latestStatus, totalBudget: m.totalBudget, moicLow: m.moicLow, moicHigh: m.moicHigh }));
  }),
  read("list_pending_approvals", "List models waiting for approval.", {}, [], async () => (await services.models.list({ status: "IN_REVIEW" }))),
  read("get_published_model", "Get a published model view.", { versionId: str("Version id") }, ["versionId"], (a) => services.modelVersions.getPublished(s(a, "versionId"))),
  read("what_if", "Run a temporary unsaved scenario with alternative budgets and/or attrition. Uses the calculation engine and does not save.", {
    versionId: str("Version id"), budgets: { type: "object", description: "Map of line id to scenario budget" }, attrition: { type: "object", description: "Map of line id to attrition as a decimal, e.g. 0.22" },
  }, ["versionId"], (a) => services.modelCalculations.whatIf(s(a, "versionId"), (a.budgets ?? {}) as Record<string, number>, a.attrition as Record<string, number> | undefined)),
  read("portfolio_report", "Build a portfolio performance report from server-calculated model figures.", {}, [], async () => {
    const models = await services.models.list({});
    const dashboard = await services.dashboard.get();
    return { generatedFrom: "Tortfolio calculation engine", dashboard, models: models.map((m) => ({ id: m.id, name: m.name, status: m.latestStatus, budget: m.totalBudget, moicLow: m.moicLow, moicHigh: m.moicHigh, funder: m.funderName })) };
  }),

  write("create_model", "Create a draft financial model.", { name: str("Model name"), totalBudget: num("Total budget"), funderOrgId: str("Optional funder organisation id"), tortIds: { type: "array", items: { type: "string" } } }, ["name", "totalBudget"],
    (a) => services.models.create({ name: s(a, "name"), totalBudget: n(a, "totalBudget"), funderOrgId: opt(a, "funderOrgId"), tortIds: Array.isArray(a.tortIds) ? a.tortIds.map(String) : [] }),
    (a) => ({ action: "Create model", name: a.name, totalBudget: a.totalBudget, funderOrgId: a.funderOrgId ?? null, tortIds: a.tortIds ?? [] })),
  write("update_model", "Rename a model or change its funder.", { modelId: str("Model id"), name: str("New name"), funderOrgId: str("Funder organisation id") }, ["modelId"],
    (a) => services.models.update(s(a, "modelId"), { name: opt(a, "name"), funderOrgId: opt(a, "funderOrgId") }),
    async (a) => ({ action: "Update model", current: await services.models.get(s(a, "modelId")), proposed: { name: a.name, funderOrgId: a.funderOrgId } })),
  write("duplicate_model", "Duplicate a model version.", { sourceVersionId: str("Source version id"), name: str("New model name"), funderOrgId: str("Optional funder"), refreshFromLibrary: bool("Refresh lines from the library") }, ["sourceVersionId", "name"],
    (a) => services.models.duplicate({ sourceVersionId: s(a, "sourceVersionId"), name: s(a, "name"), funderOrgId: opt(a, "funderOrgId"), refreshFromLibrary: a.refreshFromLibrary === true })),
  write("create_revision", "Create a new draft revision from an existing version.", { modelId: str("Model id"), fromVersionId: str("Source version id") }, ["modelId", "fromVersionId"],
    (a) => services.modelVersions.createRevision(s(a, "modelId"), s(a, "fromVersionId"))),
  write("update_version", "Change a draft version budget or footnotes.", { versionId: str("Version id"), totalBudget: num("Total budget"), footnotes: { type: "array", items: { type: "string" } }, rowVersion: num("Current row version") }, ["versionId", "rowVersion"],
    (a) => services.modelVersions.update(s(a, "versionId"), { totalBudget: a.totalBudget === undefined ? undefined : n(a, "totalBudget"), footnotes: Array.isArray(a.footnotes) ? a.footnotes.map(String) : undefined, rowVersion: n(a, "rowVersion") }),
    async (a) => ({ action: "Update draft version", current: await services.modelVersions.get(s(a, "versionId")), proposed: { totalBudget: a.totalBudget, footnotes: a.footnotes } })),
  write("add_line", "Add a line to a draft version.", { versionId: str("Version id"), kind: str("STANDARD, RESERVE or DERIVED"), profileId: str("Profile id"), displayName: str("Display name"), derivedFromLineId: str("Source line"), derivedRule: str("Rule"), derivedDivisor: num("Divisor") }, ["versionId"],
    (a) => services.modelLines.add(s(a, "versionId"), { kind: (opt(a, "kind") ?? "STANDARD") as T.LineKind, profileId: opt(a, "profileId"), displayName: opt(a, "displayName"), derivedFromLineId: opt(a, "derivedFromLineId"), derivedRule: opt(a, "derivedRule"), derivedDivisor: a.derivedDivisor === undefined ? undefined : n(a, "derivedDivisor") })),
  write("update_line", "Change a draft line budget, spent amount or financial assumptions.", { lineId: str("Line id"), budget: num("Budget"), spent: num("Spent"), attritionPct: num("Attrition as a decimal"), costPerCase: num("Cost per case"), settlementLow: num("Settlement low"), settlementHigh: num("Settlement high"), attorneyFeePct: num("Attorney fee"), funderSplitPct: num("Funder split"), overrideReason: str("Reason for overriding library values") }, ["lineId"],
    (a) => services.modelLines.update(s(a, "lineId"), a),
    (a) => ({ action: "Update model line", lineId: a.lineId, proposed: a, warning: "Financial figures will be recalculated by Tortfolio after this change." })),
  write("remove_line", "Remove a line from a draft version.", { lineId: str("Line id") }, ["lineId"], async (a) => { await services.modelLines.remove(s(a, "lineId")); return { ok: true }; }),
  write("reorder_lines", "Reorder lines on a draft version.", { versionId: str("Version id"), ids: { type: "array", items: { type: "string" } } }, ["versionId", "ids"], async (a) => { await services.modelLines.reorder(s(a, "versionId"), a.ids); return { ok: true }; }),
  write("submit_version", "Submit a draft for review.", { versionId: str("Version id") }, ["versionId"], (a) => services.modelVersions.submit(s(a, "versionId"))),
  write("approve_version", "Approve a version in review.", { versionId: str("Version id") }, ["versionId"], (a) => services.modelVersions.approve(s(a, "versionId"))),
  write("return_version", "Return a version in review to draft.", { versionId: str("Version id"), comment: str("Required comment") }, ["versionId", "comment"], (a) => services.modelVersions.returnToDraft(s(a, "versionId"), s(a, "comment"))),
  write("publish_version", "Publish an approved version.", { versionId: str("Version id"), audienceFunder: bool("Share with the funder"), audienceFirmIds: { type: "array", items: { type: "string" } }, visibility: { type: "object" } }, ["versionId"],
    (a) => services.modelVersions.publish(s(a, "versionId"), a),
    async (a) => ({ action: "Publish version", version: await services.modelVersions.get(s(a, "versionId")), audienceFunder: a.audienceFunder, audienceFirmIds: a.audienceFirmIds, warning: "Publishing makes the model visible to the selected audience." })),
  write("unpublish_version", "Unpublish a published version.", { versionId: str("Version id") }, ["versionId"], (a) => services.modelVersions.unpublish(s(a, "versionId"))),
  write("deliver_version", "Email a published model to an authorised recipient.", { versionId: str("Version id"), primaryName: str("Recipient name"), primaryEmail: str("Recipient email"), ccEmails: { type: "array", items: { type: "string" } }, message: str("Optional message") }, ["versionId", "primaryName", "primaryEmail"],
    async (a) => { const sent = await services.modelVersions.deliver(s(a, "versionId"), a); return { sentTo: sent.sentTo, sentAt: sent.sentAt, emailed: sent.emailed, linkIssued: true }; },
    (a) => ({ action: "Send published model", to: a.primaryEmail, cc: a.ccEmails ?? [], warning: "This sends email through the existing Gmail delivery path. The personal link is not returned to Claude." })),
  read("list_publish_links", "List publish-link recipients for a version.", { versionId: str("Version id") }, ["versionId"], (a) => services.publishLinks.list(s(a, "versionId"))),
  write("create_publish_link", "Create a publish link for an authorised recipient. The raw link is returned once and is not stored in MCP logs.", { versionId: str("Version id"), userId: str("Recipient user id") }, ["versionId", "userId"],
    async (a) => { const created = await services.publishLinks.create(s(a, "versionId"), { userId: s(a, "userId") }); return { linkId: created.link.id, userId: created.link.userId, email: created.link.email, urlIssued: true }; }),
  write("revoke_publish_link", "Revoke a publish link.", { linkId: str("Link id") }, ["linkId"], (a) => services.publishLinks.revoke(s(a, "linkId"))),
  read("start_reallocation", "Preview remaining budget for a reallocation. Nothing is saved.", { modelId: str("Model id") }, ["modelId"], (a) => services.reallocations.start(s(a, "modelId"))),
  write("complete_reallocation", "Save a confirmed reallocation as a new version.", { modelId: str("Model id"), baseVersionId: str("Base version id"), lines: { type: "array" } }, ["modelId", "baseVersionId", "lines"],
    (a) => services.reallocations.complete(a as unknown as T.ReallocationDraft)),
  read("list_firm_updates", "List firm settlement updates for a model.", { modelId: str("Model id"), lineId: str("Optional line id") }, ["modelId"], (a) => services.firmUpdates.list({ modelId: s(a, "modelId"), lineId: opt(a, "lineId") })),
  write("create_firm_update", "Record a firm settlement update.", { modelId: str("Model id"), lineId: str("Line id"), lineName: str("Line name"), firmId: str("Firm id"), firmName: str("Firm name"), contactAttorney: str("Attorney"), updateDate: str("Date"), methodology: str("Methodology"), settlementBenchmark: num("Benchmark") }, ["modelId", "firmName", "contactAttorney", "methodology", "settlementBenchmark"],
    (a) => services.firmUpdates.create(a)),
  write("delete_firm_update", "Delete a firm update.", { id: str("Firm update id") }, ["id"], async (a) => { await services.firmUpdates.remove(s(a, "id")); return { ok: true }; }),

  read("list_torts", "List torts.", { q: str("Search"), category: str("Category"), firmId: str("Firm id") }, [], (a) => services.torts.list({ q: opt(a, "q"), category: opt(a, "category"), firmId: opt(a, "firmId") })),
  read("get_tort", "Get one tort.", { tortId: str("Tort id") }, ["tortId"], (a) => services.torts.get(s(a, "tortId"))),
  read("list_tort_categories", "List tort categories.", {}, [], () => services.torts.categories()),
  write("create_tort", "Create a tort.", { name: str("Name"), category: str("Category"), legalTheory: str("Legal theory"), states: { type: "array", items: { type: "string" } } }, ["name"], (a) => services.torts.create(a as never)),
  write("update_tort", "Update a tort.", { tortId: str("Tort id"), name: str("Name"), category: str("Category"), legalTheory: str("Legal theory"), states: { type: "array", items: { type: "string" } }, active: bool("Active") }, ["tortId"], (a) => services.torts.update(s(a, "tortId"), a)),
  write("archive_tort", "Archive a tort.", { tortId: str("Tort id") }, ["tortId"], (a) => services.torts.archive(s(a, "tortId"))),
  read("list_profiles", "List tort profiles.", { tortId: str("Tort id"), firmId: str("Firm id") }, [], (a) => services.tortProfiles.list({ tortId: opt(a, "tortId"), firmId: opt(a, "firmId") })),
  read("get_profile", "Get one profile.", { profileId: str("Profile id") }, ["profileId"], (a) => services.tortProfiles.get(s(a, "profileId"))),
  write("create_profile", "Create a tort profile.", { tortId: str("Tort id"), kind: str("GENERIC or FIRM"), firmId: str("Firm id"), variantLabel: str("Variant"), values: { type: "object" }, changeReason: str("Change reason") }, ["tortId", "values", "changeReason"],
    (a) => services.tortProfiles.create(s(a, "tortId"), a as never)),
  read("list_profile_versions", "List profile versions.", { profileId: str("Profile id") }, ["profileId"], (a) => services.profileVersions.list(s(a, "profileId"))),
  write("create_profile_version", "Create a new profile version.", { profileId: str("Profile id"), values: { type: "object" }, changeReason: str("Change reason"), effectiveDate: str("Effective date") }, ["profileId", "values", "changeReason"],
    (a) => services.profileVersions.create(s(a, "profileId"), a as never)),
  read("get_tier_table", "Get a profile tier table.", { profileId: str("Profile id") }, ["profileId"], (a) => services.tierTables.get(s(a, "profileId"))),
  write("save_tier_table", "Save a profile tier table. Shares must total 100%.", { profileId: str("Profile id"), type: str("TIERS or SEVERITY"), rows: { type: "array" } }, ["profileId", "rows"],
    (a) => services.tierTables.save(s(a, "profileId"), { type: (opt(a, "type") ?? "TIERS") as T.TierTableType, rows: a.rows as T.TierRow[] })),
  read("get_historical_dataset", "Get historical settlement data for a profile.", { profileId: str("Profile id") }, ["profileId"], (a) => services.historicalDatasets.get(s(a, "profileId"))),

  read("list_firms", "List handling law firms.", {}, [], () => services.firms.list()),
  read("get_firm", "Get one handling law firm.", { firmId: str("Firm id") }, ["firmId"], (a) => services.firms.get(s(a, "firmId"))),
  write("create_firm", "Create a handling law firm.", { name: str("Name"), website: str("Website"), summary: str("Summary"), trackRecord: str("Track record"), status: str("ACTIVE or INACTIVE") }, ["name"], (a) => services.firms.create(a as never)),
  write("update_firm", "Update a handling law firm.", { firmId: str("Firm id"), name: str("Name"), website: str("Website"), summary: str("Summary"), trackRecord: str("Track record"), status: str("Status") }, ["firmId"], (a) => services.firms.update(s(a, "firmId"), a)),
  read("list_intermediaries", "List intermediaries.", {}, [], () => services.intermediaries.list()),
  write("create_intermediary", "Create an intermediary.", { name: str("Name"), contact: str("Contact"), notes: str("Notes") }, ["name"], (a) => services.intermediaries.create(a as never)),
  write("update_intermediary", "Update an intermediary.", { id: str("Intermediary id"), name: str("Name"), contact: str("Contact"), notes: str("Notes"), active: bool("Active") }, ["id"], (a) => services.intermediaries.update(s(a, "id"), a)),
  read("list_stage_timings", "List stage timings.", {}, [], () => services.stageTimings.list()),
  write("save_stage_timings", "Replace stage timings.", { rows: { type: "array" } }, ["rows"], (a) => services.stageTimings.save(a.rows as T.StageTiming[])),

  read("list_organisations", "List organisations the user can see.", {}, [], () => services.organisations.list()),
  write("create_organisation", "Create a funder or firm organisation.", { name: str("Name"), type: str("FUNDER or FIRM"), firmId: str("Linked firm id") }, ["name", "type"], (a) => services.organisations.create({ name: s(a, "name"), type: s(a, "type") as T.OrgType, active: true, firmId: opt(a, "firmId") })),
  write("update_organisation", "Update an organisation.", { id: str("Organisation id"), name: str("Name"), active: bool("Active"), firmId: str("Firm id") }, ["id"], (a) => services.organisations.update(s(a, "id"), a)),

  read("list_users", "List users. Super Admin sees the full directory; publishers see audience contacts only.", { orgId: str("Organisation filter") }, [], (a) => services.users.list({ orgId: opt(a, "orgId") })),
  read("list_roles", "List roles. Super Admin only.", {}, [], () => services.roles.list()),
  read("list_permissions", "List the permission catalog. Super Admin only.", {}, [], () => services.permissions.list()),
  write("create_user", "Create a user. MCP Access, passwords and MFA stay under Super Admin control in the application UI; this tool cannot grant MCP Access.", { name: str("Name"), email: str("Email"), orgId: str("Organisation id"), roleIds: { type: "array", items: { type: "string" } }, permissions: { type: "array", items: { type: "string" } } }, ["name", "email", "orgId", "roleIds"],
    async (a) => {
      const org = (await services.organisations.list()).find((o) => o.id === s(a, "orgId"));
      if (!org || org.type === "CAMG") throw new HttpError(422, "Create CAMG staff accounts in the Tortfolio user screen so temporary passwords never pass through Claude.");
      return services.users.create({ name: s(a, "name"), email: s(a, "email"), orgId: s(a, "orgId"), roleIds: Array.isArray(a.roleIds) ? a.roleIds.map(String) : [], permissions: Array.isArray(a.permissions) ? a.permissions.map(String) : [], mcpAccess: false });
    }),
  write("update_user", "Update a user's name, organisation, roles or application permissions. MCP Access cannot be changed through Claude.", { userId: str("User id"), name: str("Name"), orgId: str("Organisation id"), roleIds: { type: "array", items: { type: "string" } }, permissions: { type: "array", items: { type: "string" } } }, ["userId"],
    (a) => services.users.update(s(a, "userId"), { name: opt(a, "name"), orgId: opt(a, "orgId"), roleIds: Array.isArray(a.roleIds) ? a.roleIds.map(String) : undefined, permissions: Array.isArray(a.permissions) ? a.permissions.map(String) : undefined })),
  write("set_user_active", "Activate or deactivate a user.", { userId: str("User id"), active: bool("Active") }, ["userId", "active"], (a) => services.users.setActive(s(a, "userId"), a.active === true)),
  write("create_role", "Create a role.", { name: str("Name"), description: str("Description"), orgType: str("CAMG, FUNDER, FIRM or ANY"), permissions: { type: "array", items: { type: "string" } } }, ["name"], (a) => services.roles.create(a as never)),
  write("update_role", "Update a role.", { roleId: str("Role id"), name: str("Name"), description: str("Description") }, ["roleId"], (a) => services.roles.update(s(a, "roleId"), a)),
  write("delete_role", "Delete an unused role.", { roleId: str("Role id") }, ["roleId"], async (a) => { await services.roles.remove(s(a, "roleId")); return { ok: true }; }),
  write("set_role_permission", "Enable or disable a role permission.", { roleId: str("Role id"), key: str("Permission key"), enabled: bool("Enabled") }, ["roleId", "key", "enabled"],
    (a) => services.permissions.setRolePermission(s(a, "roleId"), s(a, "key"), a.enabled === true)),

  read("get_settings", "Read system settings.", {}, [], () => services.systemSettings.get()),
  write("update_settings", "Update system settings.", { appName: str("Application name"), primaryColor: str("Primary colour"), accentColor: str("Accent colour"), reviewPeriodDays: num("Review period"), historicalBandPct: num("Historical band") }, [],
    (a) => services.systemSettings.update(a)),
  read("list_audit", "Read the audit log.", { user: str("User filter"), entityType: str("Entity type"), action: str("Action"), from: str("From date"), to: str("To date") }, [],
    (a) => services.audit.list({ user: opt(a, "user"), entityType: opt(a, "entityType"), action: opt(a, "action"), from: opt(a, "from"), to: opt(a, "to") })),
  read("list_comments", "List comment threads.", { modelId: str("Model id"), versionId: str("Version id"), resolved: bool("Resolved") }, [],
    (a) => services.comments.list({ modelId: opt(a, "modelId"), versionId: opt(a, "versionId"), resolved: typeof a.resolved === "boolean" ? a.resolved : undefined })),
  write("create_comment", "Create a comment thread.", { modelId: str("Model id"), versionId: str("Version id"), targetLabel: str("Label"), visibility: str("INTERNAL, FUNDER, FIRM or ALL"), body: str("Comment") }, ["body", "targetLabel"],
    (a) => services.comments.create({ target: { modelId: opt(a, "modelId"), versionId: opt(a, "versionId") }, targetLabel: s(a, "targetLabel"), visibility: (opt(a, "visibility") ?? "INTERNAL") as T.CommentVisibility, body: s(a, "body") })),
  write("reply_comment", "Reply to a comment thread.", { threadId: str("Thread id"), body: str("Reply") }, ["threadId", "body"], (a) => services.comments.reply(s(a, "threadId"), s(a, "body"))),
  write("resolve_comment", "Resolve or reopen a comment thread.", { threadId: str("Thread id"), resolved: bool("Resolved") }, ["threadId", "resolved"], (a) => services.comments.setResolved(s(a, "threadId"), a.resolved === true)),
  read("list_documents", "List document metadata. File bytes are not sent to Claude.", { entityType: str("TORT, FIRM, MODEL or PROFILE"), entityId: str("Entity id") }, ["entityType", "entityId"],
    (a) => services.documents.list({ entityType: s(a, "entityType") as T.DocumentRef["entityType"], entityId: s(a, "entityId") })),
  write("delete_document", "Delete a document.", { documentId: str("Document id") }, ["documentId"], async (a) => { await services.documents.remove(s(a, "documentId")); return { ok: true }; }),
  read("export_model_summary", "Export a published model summary using the existing export service. Returns the calculated published figures, not a newly invented report.", { versionId: str("Published version id") }, ["versionId"],
    async (a) => { const view = await services.modelVersions.getPublished(s(a, "versionId")); return { model: view.model, version: view.version, summary: view.summary, note: "Figures come from Tortfolio's calculation engine." }; }),
];

export const TOOL_MAP = new Map(MCP_TOOLS.map((t) => [t.name, t]));
