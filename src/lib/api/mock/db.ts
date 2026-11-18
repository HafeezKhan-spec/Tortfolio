// MOCK in-memory data store with illustrative seed data. Temporary until the backend is connected.
// Values here are sample placeholders, not CAMG business data.
import type * as T from "@/types";

export const PERMISSIONS: T.Permission[] = [
  ["model:read", "View models"], ["model:create", "Create and duplicate models"], ["model:edit", "Edit draft models"], ["model:submit", "Submit models for review"],
  ["model:approve", "Approve or return models"], ["model:publish", "Publish and unpublish models"], ["model:reallocate", "Reallocate budgets"],
  ["tort:read", "View tort library"], ["tort:create", "Create torts"], ["tort:edit", "Edit torts and profiles"], ["tort:archive", "Archive torts"],
  ["library:manage", "Manage stage timings and intermediaries"], ["firm:read", "View handling law firms"], ["firm:edit", "Maintain firm profiles"],
  ["document:read", "Download documents"], ["document:upload", "Upload documents"],
  ["comment:read", "View comments"], ["comment:create", "Create comments"], ["comment:resolve", "Resolve comments"], ["comment:internal", "See internal comments"],
  ["ai:use", "Use AI assistant"], ["org:manage", "Manage organisations"], ["user:manage", "Manage all users"], ["user:manage_org", "Manage own organisation's users"],
  ["role:manage", "Manage roles and permissions"], ["settings:manage", "Manage system settings"], ["audit:read", "View audit log"],
].map(([key, description]) => ({ key, resource: key.split(":")[0], action: key.split(":")[1], description }));

const ALL = PERMISSIONS.map((p) => p.key);
const READ = ["model:read", "tort:read", "firm:read", "document:read", "comment:read", "comment:internal", "ai:use"];
const BUILD = [...READ, "model:create", "model:edit", "model:submit", "model:reallocate", "tort:create", "tort:edit", "tort:archive", "library:manage", "firm:edit", "document:upload", "comment:create", "comment:resolve"];
const EXT = ["model:read", "tort:read", "firm:read", "document:read", "comment:read", "comment:create", "ai:use"];

export interface DB {
  seq: number; orgs: T.Organisation[]; roles: T.Role[]; users: T.User[]; settings: T.SystemSettings; torts: T.Tort[]; variants: Record<string, T.InclusionVariant[]>;
  profiles: T.TortProfile[]; profileVersions: T.ProfileVersion[]; tierTables: T.TierTable[]; historical: T.HistoricalDataset[]; stages: T.StageTiming[];
  intermediaries: T.Intermediary[]; firms: T.HandlingFirm[]; documents: T.DocumentRef[]; models: T.Model[]; versions: T.ModelVersion[]; lines: T.ModelLine[];
  threads: T.CommentThread[]; notifications: Record<string, T.AppNotification[]>; audit: T.AuditEntry[]; sessionUserId: string | null;
}

let db: DB | null = null;
export const getDb = () => (db ??= seed());
export const nextId = (p: string) => `${p}_${++getDb().seq}`;

const d = (daysAgo: number) => new Date(Date.UTC(2026, 10, 15) - daysAgo * 86_400_000).toISOString();

function pv(values: Partial<T.ProfileValues>): T.ProfileValues {
  return { inclusions: "Signed retainer, ID verification, medical records", caseStage: "Signed Retainer", costPerCase: 5000, attritionPct: 0.2, settlementLow: 50000, settlementHigh: 100000,
    settlementSource: "MANUAL", attorneyFeePct: 0.4, funderSplitPct: 0.4, criteriaNotes: "", sourceNotes: "", ...values };
}

function seed(): DB {
  const orgs: T.Organisation[] = [
    { id: "org_camg", name: "CAMG", type: "CAMG", active: true, createdAt: d(900) },
    { id: "org_f1", name: "Northbridge Capital", type: "FUNDER", active: true, createdAt: d(400) },
    { id: "org_f2", name: "Halcyon Legal Finance", type: "FUNDER", active: true, createdAt: d(300) },
    { id: "org_lf1", name: "Mercer & Vale LLP", type: "FIRM", active: true, firmId: "firm_1", createdAt: d(500) },
    { id: "org_lf2", name: "Okafor Reyes Trial Lawyers", type: "FIRM", active: true, firmId: "firm_2", createdAt: d(450) },
  ];
  const roles: T.Role[] = [
    { id: "role_super", name: "Super Admin", description: "Full platform administration", orgType: "CAMG", permissions: ALL, system: true },
    { id: "role_builder", name: "Model Builder", description: "Builds models and maintains the library", orgType: "CAMG", permissions: BUILD },
    { id: "role_approver", name: "Approver", description: "Reviews, approves and publishes models", orgType: "CAMG", permissions: [...BUILD, "model:approve", "model:publish"] },
    { id: "role_viewer", name: "Internal Viewer", description: "Read-only internal access", orgType: "CAMG", permissions: READ },
    { id: "role_funder_admin", name: "Funder Admin", description: "Manages funder users", orgType: "FUNDER", permissions: [...EXT, "user:manage_org"] },
    { id: "role_funder_user", name: "Funder User", description: "Views published models", orgType: "FUNDER", permissions: EXT },
    { id: "role_firm_admin", name: "Firm Admin", description: "Manages firm users", orgType: "FIRM", permissions: [...EXT, "user:manage_org"] },
    { id: "role_firm_user", name: "Firm User", description: "Views firm records", orgType: "FIRM", permissions: EXT },
  ];
  const users: T.User[] = [
    { id: "u_admin", name: "Dana Whitfield", email: "dana@camg.example", orgId: "org_camg", roleIds: ["role_super"], status: "ACTIVE", lastLoginAt: d(0), mfaEnabled: true },
    { id: "u_builder", name: "Marcus Lee", email: "marcus@camg.example", orgId: "org_camg", roleIds: ["role_builder"], status: "ACTIVE", lastLoginAt: d(1), mfaEnabled: true },
    { id: "u_approver", name: "Priya Shah", email: "priya@camg.example", orgId: "org_camg", roleIds: ["role_approver"], status: "ACTIVE", lastLoginAt: d(0), mfaEnabled: true },
    { id: "u_viewer", name: "Tom Becker", email: "tom@camg.example", orgId: "org_camg", roleIds: ["role_viewer"], status: "ACTIVE", lastLoginAt: d(6), mfaEnabled: true },
    { id: "u_funder", name: "Elena Novak", email: "elena@northbridge.example", orgId: "org_f1", roleIds: ["role_funder_admin"], status: "ACTIVE", lastLoginAt: d(2), mfaEnabled: false },
    { id: "u_funder2", name: "James Ortiz", email: "james@northbridge.example", orgId: "org_f1", roleIds: ["role_funder_user"], status: "INVITED", mfaEnabled: false },
    { id: "u_firm", name: "Grace Mercer", email: "grace@mercervale.example", orgId: "org_lf1", roleIds: ["role_firm_admin"], status: "ACTIVE", lastLoginAt: d(3), mfaEnabled: false },
    { id: "u_firm2", name: "Sam Okafor", email: "sam@okaforreyes.example", orgId: "org_lf2", roleIds: ["role_firm_user"], status: "ACTIVE", lastLoginAt: d(12), mfaEnabled: false },
  ];
  const settings: T.SystemSettings = { appName: "Tortfolio", primaryColor: "#3a3a3a", accentColor: "#7bc130", reviewPeriodDays: 90, historicalBandPct: 10, standardFootnotes: [
    "Costs include CAMG contracting and contact centre charges.", "Costs and demand evolve weekly.", "Pricing is based on standard leadership criteria.",
    "All torts include signed retainers with ID verification and medical release forms as needed.", "Settlement portion ranges from 33% to 50%."] };
  const firms: T.HandlingFirm[] = [
    { id: "firm_1", name: "Mercer & Vale LLP", website: "https://mercervale.example", summary: "National mass tort practice focused on product liability.", trackRecord: "Leadership roles in multiple MDLs.", status: "ACTIVE", attorneys: [{ id: "a1", name: "Grace Mercer", title: "Managing Partner" }, { id: "a2", name: "Daniel Vale", title: "Partner" }], profilePdfDocId: "doc_f1", profileCount: 0, publishedModelCount: 0 },
    { id: "firm_2", name: "Okafor Reyes Trial Lawyers", website: "https://okaforreyes.example", summary: "Trial firm handling environmental and pharmaceutical torts.", trackRecord: "Bellwether trial experience.", status: "ACTIVE", attorneys: [{ id: "a3", name: "Sam Okafor", title: "Partner" }], profileCount: 0, publishedModelCount: 0 },
    { id: "firm_3", name: "Lindqvist Harper", website: "https://lindqvistharper.example", summary: "Asbestos and occupational exposure specialists.", trackRecord: "Long-standing asbestos docket.", status: "ACTIVE", attorneys: [], profileCount: 0, publishedModelCount: 0 },
  ];
  const intermediaries: T.Intermediary[] = [{ id: "int_1", name: "Summit Intake Partners", active: true }, { id: "int_2", name: "ClearPath Referrals", active: true }];
  const stages: T.StageTiming[] = [
    { id: "st_1", stage: "Signed Retainer", minMonths: 24, maxMonths: 48, order: 1 }, { id: "st_2", stage: "Medical Records", minMonths: 18, maxMonths: 36, order: 2 },
    { id: "st_3", stage: "Filed", minMonths: 12, maxMonths: 30, order: 3 }, { id: "st_4", stage: "Settlement Program", minMonths: 6, maxMonths: 18, order: 4 },
  ];
  const tortSeed: [string, string, string, string[], number, string[]][] = [
    ["t_paraquat", "Paraquat", "Environmental / Toxic", ["CA", "IL", "PA", "TX"], 30, ["firm_2"]],
    ["t_awko", "AWKO Social Media", "Product Liability", ["All states"], 120, ["firm_1"]],
    ["t_asb_lung", "Asbestos Lung Cancer", "Occupational Exposure", ["NY", "NJ", "IL", "CA"], 45, ["firm_3"]],
    ["t_asb_meso", "Asbestos Mesothelioma", "Occupational Exposure", ["NY", "NJ", "IL", "CA"], 95, ["firm_3"]],
    ["t_hair", "Hair Relaxer", "Pharmaceutical / Consumer", ["All states"], 20, ["firm_1", "firm_2"]],
    ["t_depo", "Depo-Provera", "Pharmaceutical", ["All states"], 200, ["firm_1"]],
  ];
  const torts: T.Tort[] = tortSeed.map(([id, name, category, states, reviewed, firmIds]) => ({ id, name, category, states, legalTheory: `${name}: failure to warn and design defect theories as summarised in the tort paper.`,
    active: true, tortPaperDocId: `doc_${id}`, profileCount: 0, updatedAt: d(Math.min(reviewed, 40)), lastReviewedAt: d(reviewed), reviewStatus: "CURRENT", firmIds }));
  const profiles: T.TortProfile[] = []; const profileVersions: T.ProfileVersion[] = [];
  const addProfile = (id: string, tortId: string, kind: "GENERIC" | "FIRM", vals: Partial<T.ProfileValues>, versions = 1, variantLabel?: string) => {
    for (let v = 1; v <= versions; v++) {
      const values = pv({ ...vals, costPerCase: (vals.costPerCase ?? 5000) - (versions - v) * 500 });
      profileVersions.push({ id: `${id}_v${v}`, profileId: id, version: v, effectiveDate: d(200 - v * 60), createdBy: v === 1 ? "Marcus Lee" : "Priya Shah", changeReason: v === 1 ? "Initial profile" : "Updated cost per case from weekly pricing", status: v === versions ? "CURRENT" : "SUPERSEDED", values });
    }
    profiles.push({ id, tortId, kind, firmId: vals.firmId, variantLabel, currentVersionId: `${id}_v${versions}`, currentVersion: versions, values: profileVersions.at(-1)!.values, updatedAt: d(10) });
  };
  addProfile("p_paraquat_g", "t_paraquat", "GENERIC", { costPerCase: 6500, settlementLow: 100000, settlementHigh: 200000 }, 2);
  addProfile("p_paraquat_f2", "t_paraquat", "FIRM", { firmId: "firm_2", costPerCase: 7000, settlementLow: 120000, settlementHigh: 220000, settlementSource: "FIRM_ESTIMATE", caseStage: "Medical Records" }, 3);
  addProfile("p_awko_f1", "t_awko", "FIRM", { firmId: "firm_1", intermediaryId: "int_1", costPerCase: 3500, settlementLow: 40000, settlementHigh: 90000, settlementSource: "TIERS" }, 2);
  addProfile("p_awko_f1_minor", "t_awko", "FIRM", { firmId: "firm_1", costPerCase: 4200, settlementLow: 60000, settlementHigh: 120000 }, 1, "Minor claimants");
  addProfile("p_lung_f3", "t_asb_lung", "FIRM", { firmId: "firm_3", costPerCase: 25000, settlementLow: 150000, settlementHigh: 300000, settlementSource: "HISTORICAL", attorneyFeePct: 0.4, funderSplitPct: 0.5 }, 1);
  addProfile("p_meso_f3", "t_asb_meso", "FIRM", { firmId: "firm_3", costPerCase: 40000, settlementLow: 600000, settlementHigh: 1200000, attorneyFeePct: 0.4, funderSplitPct: 0.5 }, 1);
  addProfile("p_hair_g", "t_hair", "GENERIC", { costPerCase: 4000, settlementLow: 50000, settlementHigh: 125000 }, 1);
  addProfile("p_depo_f1", "t_depo", "FIRM", { firmId: "firm_1", intermediaryId: "int_2", costPerCase: 4500, settlementLow: 75000, settlementHigh: 150000 }, 2);
  torts.forEach((t) => (t.profileCount = profiles.filter((p) => p.tortId === t.id).length));
  firms.forEach((f) => (f.profileCount = profiles.filter((p) => p.firmId === f.id).length));
  const variants: Record<string, T.InclusionVariant[]> = { t_awko: [{ id: "var_1", label: "Minor claimants", description: "Claimants under 18 at first use" }] };
  const tierTables: T.TierTable[] = [{ id: "tt_1", profileId: "p_awko_f1", type: "TIERS", rows: [
    { id: "r1", label: "Tier 1", description: "Severe injury, hospitalisation", sharePct: 15, settlementLow: 150000, settlementHigh: 300000 },
    { id: "r2", label: "Tier 2", description: "Diagnosed condition, ongoing treatment", sharePct: 35, settlementLow: 50000, settlementHigh: 100000 },
    { id: "r3", label: "Tier 3", description: "Documented treatment", sharePct: 50, settlementLow: 15000, settlementHigh: 40000 }] }];
  const historical: T.HistoricalDataset[] = [];
  const documents: T.DocumentRef[] = [
    ...torts.map((t) => ({ id: `doc_${t.id}`, name: `${t.name} – Tort Paper.pdf`, kind: "TORT_PAPER" as const, entityType: "TORT" as const, entityId: t.id, sizeKb: 840, uploadedAt: d(60), uploadedBy: "Marcus Lee" })),
    { id: "doc_f1", name: "Mercer & Vale – Firm Profile.pdf", kind: "FIRM_PROFILE", entityType: "FIRM", entityId: "firm_1", sizeKb: 1200, uploadedAt: d(90), uploadedBy: "Dana Whitfield" },
  ];
  const fn = settings.standardFootnotes;
  const models: T.Model[] = [
    { id: "m_1", name: "Northbridge Q4 Portfolio", funderOrgId: "org_f1", funderName: "Northbridge Capital", totalBudget: 5_000_000, latestVersionId: "v_1_2", latestVersion: 2, latestStatus: "PUBLISHED", moicLow: 0, moicHigh: 0, tortIds: ["t_paraquat", "t_awko", "t_asb_lung", "t_asb_meso"], createdAt: d(120), updatedAt: d(5) },
    { id: "m_2", name: "Halcyon Pharma Mix", funderOrgId: "org_f2", funderName: "Halcyon Legal Finance", totalBudget: 2_500_000, latestVersionId: "v_2_1", latestVersion: 1, latestStatus: "IN_REVIEW", moicLow: 0, moicHigh: 0, tortIds: ["t_hair", "t_depo"], createdAt: d(30), updatedAt: d(1) },
    { id: "m_3", name: "Generic Starter Model", totalBudget: 1_000_000, latestVersionId: "v_3_1", latestVersion: 1, latestStatus: "DRAFT", moicLow: 0, moicHigh: 0, tortIds: ["t_paraquat"], createdAt: d(8), updatedAt: d(0) },
  ];
  const vis = { hideFirmNames: false, hideIntermediaries: true, hideCostPerCase: true, hideInternalComments: true };
  const versions: T.ModelVersion[] = [
    { id: "v_1_1", modelId: "m_1", number: 1, label: "Initial", type: "INITIAL", status: "SUPERSEDED", createdAt: d(120), author: "Marcus Lee", approver: "Priya Shah", submittedAt: d(115), approvedAt: d(112), publishedAt: d(111), footnotes: fn, totalBudget: 5_000_000, rowVersion: 1, updatedBy: "Marcus Lee" },
    { id: "v_1_2", modelId: "m_1", number: 2, label: "Q4 revision", type: "REVISION", parentVersionId: "v_1_1", status: "PUBLISHED", createdAt: d(20), author: "Marcus Lee", approver: "Priya Shah", submittedAt: d(10), approvedAt: d(7), publishedAt: d(5), footnotes: fn, totalBudget: 5_000_000, rowVersion: 1, updatedBy: "Marcus Lee", publish: { audienceFunder: true, audienceFirmIds: ["firm_1"], visibility: vis } },
    { id: "v_2_1", modelId: "m_2", number: 1, label: "Initial", type: "INITIAL", status: "IN_REVIEW", createdAt: d(30), author: "Marcus Lee", submittedAt: d(1), footnotes: fn, totalBudget: 2_500_000, rowVersion: 1, updatedBy: "Marcus Lee" },
    { id: "v_3_1", modelId: "m_3", number: 1, label: "Initial", type: "INITIAL", status: "DRAFT", createdAt: d(8), author: "Marcus Lee", footnotes: fn, totalBudget: 1_000_000, rowVersion: 1, updatedBy: "Marcus Lee" },
  ];
  const lines: T.ModelLine[] = [];
  const mk = (versionId: string, order: number, profileId: string | null, budget: number, extra: Partial<T.ModelLine> = {}) => {
    const p = profiles.find((x) => x.id === profileId);
    const t = torts.find((x) => x.id === p?.tortId);
    const v = p?.values ?? pv({});
    lines.push({ id: `${versionId}_l${order}`, versionId, order, kind: "STANDARD", displayName: t ? `${t.name}${p?.variantLabel ? ` – ${p.variantLabel}` : ""}` : "Line", tortId: t?.id, profileId: p?.id,
      profileVersionId: p?.currentVersionId, profileVersion: p?.currentVersion, firmId: v.firmId, firmName: firms.find((f) => f.id === v.firmId)?.name,
      intermediaryId: v.intermediaryId, intermediaryName: intermediaries.find((i) => i.id === v.intermediaryId)?.name,
      caseStage: v.caseStage, inclusions: v.inclusions, costPerCase: v.costPerCase, attritionPct: v.attritionPct, settlementLow: v.settlementLow, settlementHigh: v.settlementHigh,
      attorneyFeePct: v.attorneyFeePct, funderSplitPct: v.funderSplitPct, budget, spent: 0, overrides: [], overrideHistory: [], ...extra });
  };
  for (const vid of ["v_1_1", "v_1_2"]) {
    const rev = vid === "v_1_2";
    mk(vid, 1, "p_paraquat_f2", rev ? 1_500_000 : 2_000_000, { spent: rev ? 400_000 : 0 });
    mk(vid, 2, "p_awko_f1", 1_500_000, { spent: rev ? 250_000 : 0 });
    mk(vid, 3, "p_lung_f3", rev ? 1_500_000 : 1_000_000, { groupId: "g_asb", groupLabel: "Asbestos" });
    mk(vid, 4, "p_meso_f3", 0, { kind: "DERIVED", groupId: "g_asb", groupLabel: "Asbestos", derivedFromLineId: `${vid}_l3`, derivedRule: "Lung cancer budget ÷ $250,000", derivedDivisor: 250000 });
    mk(vid, 5, null, 500_000, { kind: "RESERVE", displayName: "Reserve / Opportunistic", caseStage: "", inclusions: "", costPerCase: 0, attritionPct: 0, settlementLow: 0, settlementHigh: 0, attorneyFeePct: 0, funderSplitPct: 0 });
  }
  const l2 = lines.find((l) => l.id === "v_1_2_l1")!;
  l2.overrides = [{ field: "costPerCase", libraryValue: 7000, value: 6800, reason: "Negotiated volume pricing", by: "Marcus Lee", at: d(18) }];
  l2.costPerCase = 6800; l2.overrideHistory = [...l2.overrides];
  mk("v_2_1", 1, "p_hair_g", 1_200_000); mk("v_2_1", 2, "p_depo_f1", 1_300_000);
  mk("v_3_1", 1, "p_paraquat_g", 900_000, { profileVersionId: "p_paraquat_g_v1", profileVersion: 1, newerLibraryVersion: 2, costPerCase: 6000 });
  firms[0].publishedModelCount = 1; firms[2].publishedModelCount = 1; firms[1].publishedModelCount = 1;

  const threads: T.CommentThread[] = [
    { id: "th_1", target: { modelId: "m_1", versionId: "v_1_2" }, targetLabel: "Northbridge Q4 Portfolio · v2", visibility: "ALL", resolved: false, createdAt: d(4),
      comments: [{ id: "c1", threadId: "th_1", author: "Elena Novak", authorOrg: "Northbridge Capital", body: "Can we see the timing assumptions behind Paraquat?", createdAt: d(4), mentions: [] },
        { id: "c2", threadId: "th_1", author: "Priya Shah", authorOrg: "CAMG", body: "@Elena Novak Paraquat sits at Medical Records stage, 18–36 months.", createdAt: d(3), mentions: ["Elena Novak"] }] },
    { id: "th_2", target: { modelId: "m_2", versionId: "v_2_1", lineId: "v_2_1_l2", field: "costPerCase" }, targetLabel: "Halcyon Pharma Mix · Depo-Provera · Cost per case", visibility: "INTERNAL", resolved: false, createdAt: d(1),
      comments: [{ id: "c3", threadId: "th_2", author: "Marcus Lee", authorOrg: "CAMG", body: "Pricing likely to move next week – flag before approval.", createdAt: d(1), mentions: [] }] },
    { id: "th_3", target: { modelId: "m_1", versionId: "v_1_2", lineId: "v_1_2_l2" }, targetLabel: "Northbridge Q4 Portfolio · AWKO Social Media", visibility: "FIRM", resolved: true, createdAt: d(9),
      comments: [{ id: "c4", threadId: "th_3", author: "Grace Mercer", authorOrg: "Mercer & Vale LLP", body: "Intake volumes confirmed for Q4.", createdAt: d(9), mentions: [] }] },
  ];
  const n = (id: string, type: T.NotificationType, title: string, body: string, link: string, ago: number, read = false): T.AppNotification => ({ id, type, title, body, link, read, createdAt: d(ago) });
  const notifications: Record<string, T.AppNotification[]> = {
    u_approver: [n("n1", "SUBMITTED", "Model submitted for review", "Halcyon Pharma Mix v1 awaits your approval", "/models/m_2/review", 1), n("n2", "COMMENT", "New comment", "Elena Novak commented on Northbridge Q4 Portfolio", "/comments", 4, true)],
    u_builder: [n("n3", "APPROVED", "Model approved", "Northbridge Q4 Portfolio v2 was approved", "/models/m_1", 7, true)],
    u_funder: [n("n4", "PUBLISHED", "Model published", "Northbridge Q4 Portfolio v2 is now available", "/published/v_1_2", 5), n("n5", "MENTION", "You were mentioned", "Priya Shah mentioned you in a comment", "/comments", 3)],
    u_admin: [n("n6", "WORKFLOW", "User invited", "James Ortiz was invited to Northbridge Capital", "/admin/users", 2)],
  };
  const audit: T.AuditEntry[] = [
    { id: "au1", user: "Priya Shah", action: "PUBLISH", entityType: "ModelVersion", entityId: "v_1_2", at: d(5), before: { status: "APPROVED" }, after: { status: "PUBLISHED" } },
    { id: "au2", user: "Priya Shah", action: "APPROVE", entityType: "ModelVersion", entityId: "v_1_2", at: d(7), before: { status: "IN_REVIEW" }, after: { status: "APPROVED" } },
    { id: "au3", user: "Marcus Lee", action: "UPDATE", entityType: "ProfileVersion", entityId: "p_paraquat_f2_v3", at: d(20), before: { costPerCase: 6500 }, after: { costPerCase: 7000 } },
    { id: "au4", user: "Dana Whitfield", action: "INVITE", entityType: "User", entityId: "u_funder2", at: d(2), after: { email: "james@northbridge.example" } },
  ];
  return { seq: 1000, orgs, roles, users, settings, torts, variants, profiles, profileVersions, tierTables, historical, stages, intermediaries, firms, documents, models, versions, lines, threads, notifications, audit, sessionUserId: null };
}
