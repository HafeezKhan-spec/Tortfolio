// Tortfolio domain types. Shared by the service contracts, the server (src/server) and the UI.
export type ID = string;
export type ISODate = string;

/** Permission keys follow the spec's resource:action convention, e.g. "model:approve". */
export type PermissionKey = string;

export type OrgType = "CAMG" | "FUNDER" | "FIRM";
export interface Organisation { id: ID; name: string; type: OrgType; active: boolean; firmId?: ID; createdAt: ISODate }

export interface Role { id: ID; name: string; description: string; orgType: OrgType | "ANY"; permissions: PermissionKey[]; system?: boolean }
export interface Permission { key: PermissionKey; resource: string; action: string; description: string; module: string; level: "view" | "create" | "edit" | "delete" | "export" | "approve" }

export type UserStatus = "ACTIVE" | "INVITED" | "DEACTIVATED";
export interface User { id: ID; name: string; email: string; orgId: ID; roleIds: ID[]; status: UserStatus; lastLoginAt?: ISODate; mfaEnabled: boolean;
  /** Custom permissions granted to this user on top of their roles (Super Admin view only). */
  permissions?: PermissionKey[];
  /** Internal users sign in with a password; set by the backend, never the password itself. */
  hasPassword?: boolean;
  /** Whether an authenticator app is enrolled for MFA. */
  mfaEnrolled?: boolean;
  /** Admin view: MFA applies to this account (internal administrators only). */
  mfaRequired?: boolean;
  /** Admin view: the password is a temporary one set by the Super Admin and must be changed at next sign-in. */
  mustChangePassword?: boolean;
  /** Individual permission to connect through Claude. Does not grant any application privilege. */
  mcpAccess?: boolean }
export interface CreateUserInput { name: string; email: string; orgId: ID; roleIds: ID[]; permissions: PermissionKey[]; password?: string; mcpAccess?: boolean }
export interface UpdateUserInput { name?: string; orgId?: ID; roleIds?: ID[]; permissions?: PermissionKey[]; mcpAccess?: boolean }

export interface FieldVisibility { hideFirmNames?: boolean; hideIntermediaries?: boolean; hideCostPerCase?: boolean; hideInternalComments?: boolean }
export interface Session {
  /** Sessions are carried in an HttpOnly cookie; the token never reaches browser code. */
  token?: string;
  /** Super Admin alone manages users, roles and permissions. */
  isSuperAdmin?: boolean;
  /** Set when the session came from a publish link: access is limited to this one model. */
  linkModelId?: ID;
  /** Where to go after signing in with a link. */
  landing?: string;
  user: User;
  organisation: Organisation;
  roles: Role[];
  permissions: PermissionKey[];
  /** Record scope as resolved by the backend. */
  scope: { orgId: ID; orgType: OrgType; firmId?: ID };
  mfaRequired: boolean;
  /** How this session was established. External users sign in by magic link. */
  authMethod?: "PASSWORD" | "MAGIC_LINK";
  /** When the user accepted the projections disclaimer; external users must accept before viewing numbers. */
  disclaimerAcceptedAt?: ISODate;
}

export type ReviewStatus = "CURRENT" | "DUE" | "OVERDUE";
export interface Tort {
  id: ID; name: string; category: string; legalTheory: string; states: string[];
  active: boolean; tortPaperDocId?: ID; profileCount: number; updatedAt: ISODate; lastReviewedAt: ISODate; reviewStatus: ReviewStatus; firmIds: ID[];
}

export type SettlementSource = "MANUAL" | "TIERS" | "HISTORICAL" | "FIRM_ESTIMATE" | "FIRM_UPDATE";
export interface InclusionVariant { id: ID; label: string; description: string }

export interface ProfileValues {
  firmId?: ID; intermediaryId?: ID; inclusions: string; caseStage: string; costPerCase: number; attritionPct: number;
  settlementLow: number; settlementHigh: number; settlementSource: SettlementSource; attorneyFeePct: number; funderSplitPct: number;
  criteriaNotes: string; sourceNotes: string;
}
export interface TortProfile { id: ID; tortId: ID; kind: "GENERIC" | "FIRM"; firmId?: ID; variantId?: ID; variantLabel?: string; currentVersionId: ID; currentVersion: number; values: ProfileValues; updatedAt: ISODate }
export interface ProfileVersion { id: ID; profileId: ID; version: number; effectiveDate: ISODate; createdBy: string; changeReason: string; status: "CURRENT" | "SUPERSEDED"; values: ProfileValues }

export type TierTableType = "TIERS" | "SEVERITY";
export interface TierRow { id: ID; label: string; description: string; sharePct: number; settlementLow: number; settlementHigh: number }
export interface TierTable { id: ID; profileId: ID; type: TierTableType; rows: TierRow[]; computed?: { runningTotals: number[]; rowWeighted: { low: number; high: number }[]; weightedLow: number; weightedHigh: number; totalSharePct: number } }

export interface HistoricalRecord { id: ID; caseRef: string; settlement: number; daysToSettlement: number; filedOn?: ISODate }
export interface ColumnMapping { settlement: string; daysToSettlement: string; caseRef?: string }
export interface HistoricalDataset { id: ID; profileId: ID; fileName: string; uploadedAt: ISODate; bandPct: number; records: HistoricalRecord[];
  computed: { count: number; averageSettlement: number; averageDays: number; derivedLow: number; derivedHigh: number } }

export interface StageTiming { id: ID; stage: string; minMonths: number; maxMonths: number; order: number }
export interface Intermediary { id: ID; name: string; contact?: string; notes?: string; active: boolean }
export interface Attorney { id: ID; name: string; title: string }
export interface HandlingFirm { id: ID; name: string; website: string; summary: string; trackRecord: string; status: "ACTIVE" | "INACTIVE"; attorneys: Attorney[]; profilePdfDocId?: ID; profileCount: number; publishedModelCount: number }

export type DocumentKind = "TORT_PAPER" | "FIRM_PROFILE" | "OTHER";
export interface DocumentRef { id: ID; name: string; kind: DocumentKind; entityType: "TORT" | "FIRM" | "MODEL" | "PROFILE"; entityId: ID; sizeKb: number; uploadedAt: ISODate; uploadedBy: string }

export type VersionStatus = "DRAFT" | "IN_REVIEW" | "APPROVED" | "PUBLISHED" | "SUPERSEDED";
export type VersionType = "INITIAL" | "REVISION" | "REALLOCATION" | "DUPLICATE";
export interface Model { id: ID; name: string; funderOrgId?: ID; funderName?: string; totalBudget: number; latestVersionId: ID; latestVersion: number; latestStatus: VersionStatus;
  moicLow: number; moicHigh: number; tortIds: ID[]; createdAt: ISODate; updatedAt: ISODate }
export interface ModelVersion { id: ID; modelId: ID; number: number; label: string; type: VersionType; parentVersionId?: ID; status: VersionStatus;
  createdAt: ISODate; author: string; approver?: string; submittedAt?: ISODate; approvedAt?: ISODate; publishedAt?: ISODate;
  footnotes: string[]; totalBudget: number; rowVersion: number; updatedBy: string; publish?: PublishSettings }

export type LineKind = "STANDARD" | "GROUPED" | "DERIVED" | "RESERVE";
export const OVERRIDABLE_FIELDS = ["caseStage","inclusions","costPerCase","attritionPct","settlementLow","settlementHigh","attorneyFeePct","funderSplitPct"] as const;
export type OverridableField = (typeof OVERRIDABLE_FIELDS)[number];
export interface LineOverride { field: OverridableField; libraryValue: string | number; value: string | number; reason?: string; by: string; at: ISODate }
export interface ModelLine {
  id: ID; versionId: ID; order: number; kind: LineKind; displayName: string; tortId?: ID; profileId?: ID; profileVersionId?: ID; profileVersion?: number;
  firmId?: ID; firmName?: string; intermediaryId?: ID; intermediaryName?: string;
  caseStage: string; inclusions: string; costPerCase: number; attritionPct: number; settlementLow: number; settlementHigh: number;
  attorneyFeePct: number; funderSplitPct: number; budget: number; spent: number;
  groupId?: string; groupLabel?: string; derivedFromLineId?: ID; derivedRule?: string; derivedDivisor?: number;
  overrides: LineOverride[]; overrideHistory: LineOverride[]; newerLibraryVersion?: number;
}
export interface LineCalculation { lineId: ID; remaining: number; estimatedCases: number | null; finalCases: number | null; grossLow: number | null; grossHigh: number | null;
  funderReturnLow: number | null; funderReturnHigh: number | null; moicLow: number | null; moicHigh: number | null; budgetPct: number; timingMonths?: { min: number; max: number }; groupMoic?: { low: number; high: number } }
export interface ModelSummary { totalBudget: number; linesBudget: number; budgetMismatch: number; estimatedCases: number; finalCases: number; grossLow: number; grossHigh: number;
  funderReturnLow: number; funderReturnHigh: number; moicLow: number; moicHigh: number }
export interface ModelCalculationResult { versionId: ID; lines: LineCalculation[]; summary: ModelSummary }

export interface FieldChange { field: string; old: unknown; new: unknown }
export interface VersionDiff { fromId: ID; toId: ID; added: ModelLine[]; removed: ModelLine[]; changed: { lineId: ID; displayName: string; changes: FieldChange[] }[];
  totals: { field: "totalBudget" | "finalCases" | "funderReturnLow" | "funderReturnHigh" | "moicLow" | "moicHigh"; old: number; new: number }[] }

export interface ReallocationLine { lineId?: ID; displayName: string; tortId?: ID; originalBudget: number; spent: number; remaining: number; newBudget: number; isNew?: boolean }
export interface ReallocationDraft { modelId: ID; baseVersionId: ID; available: number; lines: ReallocationLine[] }

export interface PublishSettings { audienceFunder: boolean; audienceFirmIds: ID[]; visibility: Required<FieldVisibility> }
export interface PublishedModelView { model: Pick<Model, "id" | "name" | "funderName">; version: Pick<ModelVersion, "id" | "number" | "label" | "publishedAt" | "footnotes" | "totalBudget">;
  lines: Array<Partial<ModelLine> & { id: ID; displayName: string; calc: LineCalculation }>; summary: ModelSummary; documents: DocumentRef[]; visibility: Required<FieldVisibility>; firmUpdates?: FirmUpdate[] }

export type CommentVisibility = "INTERNAL" | "FUNDER" | "FIRM" | "ALL";
export interface CommentTarget { modelId?: ID; versionId?: ID; lineId?: ID; field?: string }
export interface Comment { id: ID; threadId: ID; author: string; authorOrg: string; body: string; createdAt: ISODate; mentions: string[] }
export interface CommentThread { id: ID; target: CommentTarget; targetLabel: string; visibility: CommentVisibility; resolved: boolean; comments: Comment[]; createdAt: ISODate }

export type NotificationType = "SUBMITTED" | "APPROVED" | "RETURNED" | "PUBLISHED" | "COMMENT" | "MENTION" | "WORKFLOW";
export interface AppNotification { id: ID; type: NotificationType; title: string; body: string; link?: string; read: boolean; createdAt: ISODate }

export interface AuditEntry { id: ID; user: string; action: string; entityType: string; entityId: ID; at: ISODate; before?: Record<string, unknown>; after?: Record<string, unknown> }
export interface SystemSettings { appName: string; logoUrl?: string; primaryColor: string; accentColor: string; standardFootnotes: string[]; reviewPeriodDays: number; historicalBandPct: number }

export interface AiLink { label: string; to: string }
export interface AiMessage { id: ID; role: "user" | "assistant"; content: string; links?: AiLink[]; createdAt: ISODate }
export interface SearchResult { id: ID; kind: "MODEL" | "TORT" | "FIRM"; title: string; subtitle: string; to: string }

export interface DashboardData {
  kind: "CAMG" | "FUNDER" | "FIRM";
  stats?: { totalModels: number; draft: number; inReview: number; published: number; awaitingMyApproval: number; unresolvedComments: number };
  pendingApprovals?: Model[]; recentModels: Model[]; recentTorts?: Tort[]; recentComments: CommentThread[];
}

export interface Paged<T> { items: T[]; total: number }
export interface ApiValidationError { field: string; message: string }

/** Externally sourced settlement figures from a handling firm (e.g. severity-scored weighted average), attributed and dated. */
export interface FirmUpdate { id: ID; modelId: ID; lineId?: ID; lineName?: string; firmId?: ID; firmName: string; contactAttorney: string; updateDate: ISODate;
  methodology: string; settlementBenchmark: number; documentId?: ID; documentName?: string; createdBy: string; createdAt: ISODate }
export interface PublishDelivery { primaryName: string; primaryEmail: string; ccEmails: string[]; message?: string }
export interface PublishDeliveryResult { shareLink: string; sentTo: string[]; sentAt: ISODate; /** False when email is not configured: copy the link and send it yourself. */ emailed: boolean }
export interface WhatIfResult { lines: { lineId: ID; budget: number; funderReturnLow: number | null; funderReturnHigh: number | null; moicLow: number | null; moicHigh: number | null }[]; summary: ModelSummary }

/** A per-recipient, reusable publish link. The token is stored hashed, so the URL is only shown when generated. */
export interface PublishLink { id: ID; userId: ID; userName: string; email: string; orgName: string; modelId: ID; versionId: ID; createdAt: ISODate; createdBy: string;
  revokedAt?: ISODate; revokedBy?: string; lastUsedAt?: ISODate; useCount: number; active: boolean }
export interface PublishLinkRecipient { userId: ID; name: string; email: string; orgName: string; link?: PublishLink }
export interface PublishLinkCreated { link: PublishLink; url: string }
/** Next step after a password: replace a temporary password, enter an MFA code, or signed in. */
export interface LoginResult { passwordChangeChallengeId?: string; mfaChallengeId?: string; session?: Session }
export interface MfaSetup { enroll: boolean; secret?: string; otpauthUrl?: string; qrDataUrl?: string }
