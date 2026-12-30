// Typed service contracts. UI code depends ONLY on these interfaces; src/lib/api/real.ts implements them over the server API.
import type * as T from "@/types";

export interface AuthService {
  /** Internal (CAMG) users only. Next step: replace a temporary password, MFA (administrators), or signed in. */
  login(email: string, password: string): Promise<T.LoginResult>;
  /** Replaces a temporary password during sign-in, then continues to MFA or a session. */
  completePasswordChange(challengeId: string, newPassword: string): Promise<T.LoginResult>;
  requestMagicLink(email: string): Promise<void>;
  verifyMagicLink(token: string): Promise<T.Session>;
  acceptDisclaimer(): Promise<T.Session>;
  forgotPassword(email: string): Promise<void>;
  resetPassword(token: string, password: string): Promise<void>;
  /** First sign-in enrolls an authenticator: returns the secret and QR code to scan. */
  mfaSetup(challengeId: string): Promise<T.MfaSetup>;
  verifyMfa(challengeId: string, code: string): Promise<T.Session>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  getSession(): Promise<T.Session | null>;
  logout(): Promise<void>;
}
export interface OrganisationsService { list(): Promise<T.Organisation[]>; create(i: Omit<T.Organisation, "id" | "createdAt">): Promise<T.Organisation>; update(id: T.ID, i: Partial<T.Organisation>): Promise<T.Organisation>; setActive(id: T.ID, active: boolean): Promise<T.Organisation> }
/** Super Admin only (the server enforces it). */
export interface UsersService {
  list(filter?: { orgId?: T.ID }): Promise<T.User[]>; create(i: T.CreateUserInput): Promise<T.User>; update(id: T.ID, i: T.UpdateUserInput): Promise<T.User>;
  setActive(id: T.ID, active: boolean): Promise<T.User>; resetPassword(id: T.ID, password: string): Promise<T.User>; resetMfa(id: T.ID): Promise<T.User>;
}
export interface RolesService { list(): Promise<T.Role[]>; create(i: Omit<T.Role, "id">): Promise<T.Role>; update(id: T.ID, i: Partial<T.Role>): Promise<T.Role>; remove(id: T.ID): Promise<void> }
export interface PermissionsService { list(): Promise<T.Permission[]>; setRolePermission(roleId: T.ID, key: T.PermissionKey, enabled: boolean): Promise<T.Role> }
export interface SystemSettingsService { get(): Promise<T.SystemSettings>; update(i: Partial<T.SystemSettings>): Promise<T.SystemSettings> }
export interface AuditService { list(f?: { user?: string; entityType?: string; action?: string; from?: string; to?: string }): Promise<T.AuditEntry[]> }
export interface DashboardService { get(): Promise<T.DashboardData> }

export interface ModelsService {
  list(f?: { q?: string; funderOrgId?: string; tortId?: string; status?: string; from?: string; to?: string }): Promise<T.Model[]>;
  get(id: T.ID): Promise<T.Model>;
  create(i: { name: string; funderOrgId?: T.ID; totalBudget: number; tortIds: T.ID[] }): Promise<T.Model>;
  update(id: T.ID, i: { name?: string; funderOrgId?: T.ID | null }): Promise<T.Model>;
  duplicate(i: { sourceVersionId: T.ID; name: string; funderOrgId?: T.ID; refreshFromLibrary: boolean }): Promise<T.Model>;
}
export interface ModelVersionsService {
  list(modelId: T.ID): Promise<T.ModelVersion[]>;
  get(versionId: T.ID): Promise<T.ModelVersion>;
  update(versionId: T.ID, i: { footnotes?: string[]; totalBudget?: number; rowVersion: number }): Promise<T.ModelVersion>;
  createRevision(modelId: T.ID, fromVersionId: T.ID): Promise<T.ModelVersion>;
  submit(versionId: T.ID): Promise<T.ModelVersion>;
  approve(versionId: T.ID): Promise<T.ModelVersion>;
  returnToDraft(versionId: T.ID, comment: string): Promise<T.ModelVersion>;
  publish(versionId: T.ID, s: T.PublishSettings): Promise<T.ModelVersion>;
  unpublish(versionId: T.ID): Promise<T.ModelVersion>;
  /** Send the published version to the funder (primary + CC) and return a shareable magic link. */
  deliver(versionId: T.ID, d: T.PublishDelivery): Promise<T.PublishDeliveryResult>;
  compare(fromId: T.ID, toId: T.ID): Promise<T.VersionDiff>;
  getPublished(versionId: T.ID): Promise<T.PublishedModelView>;
  /** Poll for concurrent edits by other builders. */
  getRowVersion(versionId: T.ID): Promise<{ rowVersion: number; updatedBy: string }>;
}
/** Reusable per-recipient links to one published model, valid until revoked. */
export interface PublishLinksService { list(versionId: T.ID): Promise<T.PublishLinkRecipient[]>; create(versionId: T.ID, userId: T.ID): Promise<T.PublishLinkCreated>; revoke(linkId: T.ID): Promise<T.PublishLink> }
export interface ModelLinesService {
  list(versionId: T.ID): Promise<T.ModelLine[]>;
  add(versionId: T.ID, i: { kind: T.LineKind; profileId?: T.ID; displayName?: string; derivedFromLineId?: T.ID; derivedRule?: string; derivedDivisor?: number; groupLabel?: string }): Promise<T.ModelLine>;
  update(lineId: T.ID, i: Partial<T.ModelLine> & { overrideReason?: string }): Promise<T.ModelLine>;
  remove(lineId: T.ID): Promise<void>;
  reorder(versionId: T.ID, orderedIds: T.ID[]): Promise<void>;
  setGroup(lineIds: T.ID[], groupLabel: string | null): Promise<void>;
  revertOverride(lineId: T.ID, field: T.OverridableField): Promise<T.ModelLine>;
  updateToLatest(lineId: T.ID): Promise<T.ModelLine>;
  updateAllToLatest(versionId: T.ID): Promise<void>;
}
export interface ModelCalculationsService { calculate(versionId: T.ID): Promise<T.ModelCalculationResult>; /** Non-persisted scenario: re-run the calculation with alternative line budgets and optional attrition. */ whatIf(versionId: T.ID, budgets: Record<T.ID, number>, attrition?: Record<T.ID, number>): Promise<T.WhatIfResult> }
export interface FirmUpdatesService { list(f: { modelId: T.ID; lineId?: T.ID }): Promise<T.FirmUpdate[]>; create(i: Omit<T.FirmUpdate, "id" | "createdBy" | "createdAt" | "documentId" | "documentName"> & { file?: File }): Promise<T.FirmUpdate>; remove(id: T.ID): Promise<void> }
export interface ReallocationsService { start(modelId: T.ID): Promise<T.ReallocationDraft>; complete(d: T.ReallocationDraft): Promise<T.ModelVersion> }

export interface TortsService { list(f?: { q?: string; category?: string; firmId?: string }): Promise<T.Tort[]>; get(id: T.ID): Promise<T.Tort>; create(i: Omit<T.Tort, "id" | "profileCount" | "updatedAt" | "lastReviewedAt" | "reviewStatus" | "firmIds">): Promise<T.Tort>; update(id: T.ID, i: Partial<T.Tort>): Promise<T.Tort>; archive(id: T.ID): Promise<T.Tort>; categories(): Promise<string[]> }
export interface TortProfilesService { list(f: { tortId?: T.ID; firmId?: T.ID }): Promise<T.TortProfile[]>; get(id: T.ID): Promise<T.TortProfile>; create(tortId: T.ID, i: { kind: "GENERIC" | "FIRM"; firmId?: T.ID; variantLabel?: string; values: T.ProfileValues; changeReason: string }): Promise<T.TortProfile>; variants(tortId: T.ID): Promise<T.InclusionVariant[]> }
export interface ProfileVersionsService { list(profileId: T.ID): Promise<T.ProfileVersion[]>; create(profileId: T.ID, i: { values: T.ProfileValues; changeReason: string; effectiveDate: string }): Promise<T.ProfileVersion> }
export interface TierTablesService { get(profileId: T.ID): Promise<T.TierTable | null>; save(profileId: T.ID, i: { type: T.TierTableType; rows: T.TierRow[] }): Promise<T.TierTable>; preview(i: { rows: T.TierRow[] }): Promise<NonNullable<T.TierTable["computed"]>> }
export interface HistoricalDatasetsService { get(profileId: T.ID): Promise<T.HistoricalDataset | null>; parseHeaders(file: File): Promise<string[]>; upload(profileId: T.ID, file: File, mapping: T.ColumnMapping, bandPct: number): Promise<T.HistoricalDataset>; setBand(profileId: T.ID, bandPct: number): Promise<T.HistoricalDataset> }
export interface FirmsService { list(): Promise<T.HandlingFirm[]>; get(id: T.ID): Promise<T.HandlingFirm>; create(i: Omit<T.HandlingFirm, "id" | "profileCount" | "publishedModelCount">): Promise<T.HandlingFirm>; update(id: T.ID, i: Partial<T.HandlingFirm>): Promise<T.HandlingFirm> }
export interface IntermediariesService { list(): Promise<T.Intermediary[]>; create(i: Omit<T.Intermediary, "id">): Promise<T.Intermediary>; update(id: T.ID, i: Partial<T.Intermediary>): Promise<T.Intermediary> }
export interface StageTimingsService { list(): Promise<T.StageTiming[]>; save(rows: T.StageTiming[]): Promise<T.StageTiming[]> }
export interface DocumentsService { list(f: { entityType: T.DocumentRef["entityType"]; entityId: T.ID }): Promise<T.DocumentRef[]>; upload(i: { file: File; kind: T.DocumentKind; entityType: T.DocumentRef["entityType"]; entityId: T.ID }): Promise<T.DocumentRef>; getDownloadUrl(id: T.ID): Promise<string>; remove(id: T.ID): Promise<void> }

export interface CommentsService { list(f?: { modelId?: T.ID; versionId?: T.ID; lineId?: T.ID; resolved?: boolean }): Promise<T.CommentThread[]>; create(i: { target: T.CommentTarget; targetLabel: string; visibility: T.CommentVisibility; body: string }): Promise<T.CommentThread>; reply(threadId: T.ID, body: string): Promise<T.CommentThread>; setResolved(threadId: T.ID, resolved: boolean): Promise<T.CommentThread>; mentionable(): Promise<{ id: T.ID; name: string }[]> }
export interface NotificationsService { list(): Promise<T.AppNotification[]>; markRead(id: T.ID): Promise<void>; markAllRead(): Promise<void> }
export interface SearchService { query(q: string): Promise<T.SearchResult[]> }
export interface AiService { ask(question: string, history: T.AiMessage[]): Promise<T.AiMessage> }
export interface ExportsService { modelPdf(versionId: T.ID): Promise<Blob>; modelXlsx(versionId: T.ID): Promise<Blob>; auditCsv(f?: Parameters<AuditService["list"]>[0]): Promise<Blob> }

export interface McpConnection { clientId: string; connectedAt: string; lastActivity: string | null }
export interface McpStatus { mcpAccess: boolean; connections: McpConnection[] }
export interface McpAdminOverview {
  users: { id: string; name: string; email: string; mcpAccess: boolean }[];
  connections: { userId: string; userName: string; clientId: string; connectedAt: string; lastActivity: string | null }[];
  activity: { id: string; at: string; user_id: string | null; user_name: string; tool: string; ok: number; entity_type: string | null; entity_id: string | null; detail: string | null; confirmation_id: string | null }[];
  pending: { id: string; user_id: string; tool: string; preview_json: string; status: string; created_at: number; expires_at: number }[];
}
export interface McpConfirmationView { id: string; tool: string; status: string; preview: Record<string, unknown>; expiresAt: string }
export interface McpService {
  status(): Promise<McpStatus>;
  disconnect(): Promise<{ ok: boolean }>;
  admin(): Promise<McpAdminOverview>;
  revoke(userId: T.ID): Promise<{ ok: boolean }>;
  confirmation(id: T.ID): Promise<McpConfirmationView>;
  approve(id: T.ID): Promise<{ id: string; status: string }>;
  reject(id: T.ID): Promise<{ id: string; status: string }>;
}

export interface Services {
  auth: AuthService; organisations: OrganisationsService; users: UsersService; roles: RolesService; permissions: PermissionsService;
  systemSettings: SystemSettingsService; audit: AuditService; dashboard: DashboardService;
  models: ModelsService; modelVersions: ModelVersionsService; publishLinks: PublishLinksService; modelLines: ModelLinesService; modelCalculations: ModelCalculationsService; reallocations: ReallocationsService;
  torts: TortsService; tortProfiles: TortProfilesService; profileVersions: ProfileVersionsService; tierTables: TierTablesService; historicalDatasets: HistoricalDatasetsService;
  firms: FirmsService; firmUpdates: FirmUpdatesService; intermediaries: IntermediariesService; stageTimings: StageTimingsService; documents: DocumentsService;
  comments: CommentsService; notifications: NotificationsService; search: SearchService; ai: AiService; exports: ExportsService; mcp: McpService;
}
