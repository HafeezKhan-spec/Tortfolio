// Permission catalog shared by the server (which enforces it) and the UI (which only hides controls).
// Keys follow the resource:action convention; each key sits in one module and one standard level
// (View, Create, Edit, Delete, Export, Approve) so roles can be configured as a module × level matrix.

export type PermissionLevel = "view" | "create" | "edit" | "delete" | "export" | "approve";
export const PERMISSION_LEVELS: { key: PermissionLevel; label: string }[] = [
  { key: "view", label: "View" }, { key: "create", label: "Create" }, { key: "edit", label: "Edit" },
  { key: "delete", label: "Delete" }, { key: "export", label: "Export" }, { key: "approve", label: "Approve" },
];

export interface PermissionDef { key: string; module: string; level: PermissionLevel; description: string }

const def = (key: string, module: string, level: PermissionLevel, description: string): PermissionDef => ({ key, module, level, description });

/** Every permission a role or user can be granted. */
export const PERMISSION_CATALOG: PermissionDef[] = [
  def("model:read", "Models", "view", "View models"),
  def("model:create", "Models", "create", "Create and duplicate models"),
  def("model:edit", "Models", "edit", "Edit draft models and firm updates"),
  def("model:submit", "Models", "edit", "Submit models for review"),
  def("model:reallocate", "Models", "edit", "Reallocate budgets"),
  def("model:export", "Models", "export", "Export models (PDF / Excel)"),
  def("model:approve", "Models", "approve", "Approve or return models"),
  def("model:publish", "Models", "approve", "Publish and unpublish models"),
  def("model:share", "Models", "approve", "Generate, copy and revoke publish links"),
  def("tort:read", "Tort library", "view", "View tort library"),
  def("tort:create", "Tort library", "create", "Create torts"),
  def("tort:edit", "Tort library", "edit", "Edit torts and profiles"),
  def("library:manage", "Tort library", "edit", "Manage stage timings and intermediaries"),
  def("tort:archive", "Tort library", "delete", "Archive torts"),
  def("firm:read", "Handling law firms", "view", "View handling law firms"),
  def("firm:edit", "Handling law firms", "edit", "Create and maintain firm profiles"),
  def("document:read", "Documents", "view", "Download documents"),
  def("document:upload", "Documents", "create", "Upload documents"),
  def("document:delete", "Documents", "delete", "Delete documents"),
  def("comment:read", "Comments", "view", "View comments"),
  def("comment:internal", "Comments", "view", "See internal comments"),
  def("comment:create", "Comments", "create", "Create comments"),
  def("comment:resolve", "Comments", "edit", "Resolve comments"),
  def("ai:use", "AI assistant", "view", "Use AI assistant"),
  def("audit:read", "Audit log", "view", "View audit log"),
  def("audit:export", "Audit log", "export", "Export the audit log"),
  def("org:manage", "Organisations", "edit", "Add funders and firms; manage organisations"),
  def("settings:manage", "System settings", "edit", "Manage system settings"),
];

export const PERMISSION_KEYS = PERMISSION_CATALOG.map((p) => p.key);
export const PERMISSION_MODULES = [...new Set(PERMISSION_CATALOG.map((p) => p.module))];

/** Held only through the Super Admin role; never grantable to another role or user. */
export const SUPER_ADMIN_ONLY = ["user:manage", "role:manage"] as const;
export const SUPER_ADMIN_ROLE_ID = "role_super";

/** The most an external (funder / firm) user can ever hold, whatever their roles say. */
export const EXTERNAL_ALLOWED = ["model:read", "model:export", "document:read", "comment:read", "comment:create"];

/** Holding any of these makes an internal account an administrator, which requires MFA at sign-in.
 *  The Super Admin holds them all; Model Builder, Approver and Internal Viewer hold none. */
export const ADMIN_PERMISSIONS = ["user:manage", "role:manage", "org:manage", "settings:manage"];
export const requiresMfa = (permissions: readonly string[]) => permissions.some((k) => ADMIN_PERMISSIONS.includes(k));
/** Administrator for MCP Access defaults: Super Admin, or any internal user with organisation or settings management. */
export const isAdministratorPermissions = (permissions: readonly string[], isSuperAdmin = false) =>
  isSuperAdmin || permissions.includes("org:manage") || permissions.includes("settings:manage");

export const isGrantable = (key: string, orgType: "CAMG" | "FUNDER" | "FIRM" | "ANY") =>
  PERMISSION_KEYS.includes(key) && (orgType === "CAMG" || EXTERNAL_ALLOWED.includes(key));
