import { describe, expect, it } from "vitest";
import { canOpen } from "@/lib/access";
import type { Session } from "@/types";

const session = (o: Partial<Session> & { orgType?: "CAMG" | "FUNDER" | "FIRM"; perms?: string[] }): Session => ({
  user: { id: "u", name: "U", email: "u@x.example", orgId: "o", roleIds: [], status: "ACTIVE", mfaEnabled: true },
  organisation: { id: "o", name: "O", type: o.orgType ?? "CAMG", active: true, createdAt: "" },
  roles: [], permissions: o.perms ?? [], scope: { orgId: "o", orgType: o.orgType ?? "CAMG" }, mfaRequired: false, ...o,
});

describe("screen access", () => {
  const viewer = session({ perms: ["model:read", "tort:read", "firm:read", "comment:read"] });
  const admin = session({ isSuperAdmin: true, perms: ["model:read", "model:create", "org:manage", "settings:manage", "audit:read", "user:manage", "role:manage"] });
  const funder = session({ orgType: "FUNDER", perms: ["model:read", "comment:read"] });

  it("keeps user, role and permission management to the Super Admin", () => {
    for (const p of ["/admin/users", "/admin/roles", "/admin/permissions", "/admin/mcp"]) {
      expect(canOpen(admin, p)).toBe(true);
      expect(canOpen(viewer, p)).toBe(false);
      expect(canOpen(session({ perms: ["user:manage", "role:manage"] }), p)).toBe(false); // never trust a permission list alone
    }
  });
  it("follows permissions for internal screens", () => {
    expect(canOpen(viewer, "/models")).toBe(true);
    expect(canOpen(viewer, "/models/m_1/review")).toBe(true);
    expect(canOpen(viewer, "/models/new")).toBe(false);
    expect(canOpen(viewer, "/audit")).toBe(false);
    expect(canOpen(viewer, "/ai")).toBe(false);
    expect(canOpen(admin, "/models/new")).toBe(true);
  });
  it("limits external users to their portfolio, published models and profile", () => {
    expect(canOpen(funder, "/dashboard")).toBe(true);
    expect(canOpen(funder, "/published/v_1_2")).toBe(true);
    expect(canOpen(funder, "/profile")).toBe(true);
    for (const p of ["/models", "/models/m_1", "/library", "/firms", "/comments", "/ai", "/audit", "/admin", "/admin/users", "/somewhere"]) expect(canOpen(funder, p)).toBe(false);
  });
  it("pins a publish-link session to its one model", () => {
    const link = session({ orgType: "FUNDER", perms: ["model:read"], linkModelId: "m_1", landing: "/published/v_1_2" });
    expect(canOpen(link, "/published/v_1_2")).toBe(true);
    expect(canOpen(link, "/published/v_2_1")).toBe(false);
    expect(canOpen(link, "/dashboard")).toBe(false);
  });
});
