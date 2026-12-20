// @vitest-environment node
// End-to-end tests of the real /api handler against an in-memory SQLite database:
// authentication, RBAC, unauthorized access, data isolation, links and session revocation.
import { beforeAll, describe, expect, it } from "vitest";
import { handleApi, overrideDatabase } from "@/server/api";
import { openDatabase, type Sql } from "@/server/db/driver";
import { devOutbox } from "@/server/email";
import { totpCode, totpStep } from "@/server/auth/crypto";

const ORIGIN = "http://localhost:8080";
const ADMIN_PW = "Bootstrap-Pass-2026";
let sql: Sql;

class Client {
  cookie = "";
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { "X-Requested-With": "tortfolio", Origin: ORIGIN, ...headers };
    if (this.cookie) h.Cookie = this.cookie;
    if (body !== undefined) h["Content-Type"] = "application/json";
    const res = await handleApi(new Request(ORIGIN + "/api" + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }));
    const set = res.headers.get("set-cookie");
    if (set) { const v = set.split(";")[0]; this.cookie = v.endsWith("=") ? "" : v; }
    const text = await res.text();
    let data: any = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: res.status, data };
  }
  get = (p: string) => this.call("GET", p);
  post = (p: string, b: unknown = {}) => this.call("POST", p, b);
  patch = (p: string, b: unknown) => this.call("PATCH", p, b);
  put = (p: string, b: unknown) => this.call("PUT", p, b);
}

// Super Admin-assigned passwords are temporary: the first sign-in replaces them. The helper replaces
// "X" with "X-Own" and remembers it, so tests can keep referring to the password they assigned.
const replaced = new Map<string, { from: string; to: string }>();
const currentPassword = (email: string, given: string) => (replaced.get(email)?.from === given ? replaced.get(email)!.to : given);

async function staffLogin(email: string, password: string) {
  const c = new Client();
  let r = await c.post("/auth/login", { email, password: currentPassword(email, password) });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  if (r.data.passwordChangeChallengeId) {
    const to = `${password}-Own`;
    r = await c.post("/auth/password-change", { challengeId: r.data.passwordChangeChallengeId, newPassword: to });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    replaced.set(email, { from: password, to });
  }
  if (r.data.session) { expect(c.cookie).toBeTruthy(); return c; }
  const setup = await c.post("/auth/mfa/setup", { challengeId: r.data.mfaChallengeId });
  const secret: string = setup.data.secret ?? (await sql.first<{ totp_secret: string }>("SELECT totp_secret FROM credentials c JOIN docs d ON d.id = c.user_id WHERE d.collection = 'users' AND json_extract(d.data, '$.email') = ?", email))!.totp_secret;
  // Tests sign the same user in many times within one 30-second step; clear the replay marker first.
  await sql.run("UPDATE credentials SET totp_last_step = NULL WHERE totp_secret = ? OR totp_pending_secret = ?", secret, secret);
  const code = await totpCode(secret, totpStep());
  const v = await c.post("/auth/mfa/verify", { challengeId: r.data.mfaChallengeId, code });
  expect(v.status, JSON.stringify(v.data)).toBe(200);
  return c;
}
async function magicLogin(email: string) {
  const before = devOutbox.length;
  const c = new Client();
  expect((await c.post("/auth/magic-link", { email })).status).toBe(204);
  const mail = devOutbox.slice(before).find((m) => m.to === email);
  expect(mail, `no magic link emailed to ${email}`).toBeTruthy();
  const token = decodeURIComponent(/token=([^\s"&]+)/.exec(mail!.text)![1]);
  const v = await c.post("/auth/magic-link/verify", { token });
  expect(v.status, JSON.stringify(v.data)).toBe(200);
  return { c, token, session: v.data };
}

let admin: Client;
beforeAll(async () => {
  process.env.TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD = ADMIN_PW;
  process.env.VITEST = "true";
  overrideDatabase(async () => (sql = await openDatabase({ sqlitePath: ":memory:" })));
  admin = await staffLogin("dana@camg.example", ADMIN_PW);
});

describe("security basics", () => {
  it("rejects unauthenticated API requests", async () => {
    const anon = new Client();
    for (const p of ["/dashboard", "/models", "/users", "/audit", "/versions/v_1_2/lines", "/published/v_1_2"]) expect((await anon.get(p)).status).toBe(401);
  });
  it("blocks state-changing requests without the CSRF header or from another origin", async () => {
    const noHeader = await handleApi(new Request(ORIGIN + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));
    expect(noHeader.status).toBe(403);
    const cross = await handleApi(new Request(ORIGIN + "/api/auth/logout", { method: "POST", headers: { "X-Requested-With": "tortfolio", Origin: "https://evil.example" } }));
    expect(cross.status).toBe(403);
  });
  it("stores passwords as salted PBKDF2 hashes and session tokens only as hashes", async () => {
    const row = await sql.first<{ password_hash: string }>("SELECT password_hash FROM credentials WHERE user_id = 'u_admin'");
    expect(row!.password_hash).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(row!.password_hash).not.toContain(ADMIN_PW);
    const token = admin.cookie.split("=")[1];
    expect(await sql.first("SELECT 1 FROM sessions WHERE token_hash = ?", token)).toBeUndefined();
  });
  it("sets an HttpOnly session cookie and never returns the token in the body", async () => {
    const c = new Client();
    const r = await c.post("/auth/login", { email: "dana@camg.example", password: ADMIN_PW });
    expect(r.data.session).toBeUndefined();
    expect(r.data.mfaChallengeId).toBeTruthy();
    const s = await admin.get("/auth/session");
    expect(s.data.token).toBeUndefined();
    expect(s.data.isSuperAdmin).toBe(true);
  });
  it("rejects a wrong password and a wrong MFA code, and rate-limits repeated failures", async () => {
    const c = new Client();
    expect((await c.post("/auth/login", { email: "dana@camg.example", password: "wrong-password-1" })).status).toBe(401);
    const ch = await c.post("/auth/login", { email: "dana@camg.example", password: ADMIN_PW });
    expect((await c.post("/auth/mfa/verify", { challengeId: ch.data.mfaChallengeId, code: "000000" })).status).toBe(422);
    for (let i = 0; i < 5; i++) await c.post("/auth/login", { email: "tom@camg.example", password: "nope-12345" });
    expect((await c.post("/auth/login", { email: "tom@camg.example", password: "nope-12345" })).status).toBe(429);
  });
  it("does not let external users sign in with a password, or internal users with a magic link", async () => {
    const c = new Client();
    expect((await c.post("/auth/login", { email: "elena@northbridge.example", password: "anything-123" })).status).toBe(401);
    const before = devOutbox.length;
    await c.post("/auth/magic-link", { email: "dana@camg.example" });
    await c.post("/auth/magic-link", { email: "stranger@unknown.example" });
    expect(devOutbox.length).toBe(before);
  });
});

describe("Super Admin user management", () => {
  let builderId: string;
  it("creates an internal user with a hashed password, roles and custom permissions", async () => {
    const r = await admin.post("/users", { name: "Bea Builder", email: "bea@camg.example", orgId: "org_camg", roleIds: ["role_builder"], permissions: ["audit:read"], password: "Builder-Pass-77" });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.hasPassword).toBe(true);
    expect(r.data.permissions).toEqual(["audit:read"]);
    builderId = r.data.id;
    const bea = await staffLogin("bea@camg.example", "Builder-Pass-77");
    const s = (await bea.get("/auth/session")).data;
    expect(s.permissions).toContain("model:edit");
    expect(s.permissions).toContain("audit:read");
    expect(s.permissions).not.toContain("model:approve");
    expect(s.isSuperAdmin).toBe(false);
  });
  it("validates input: duplicate email, weak password, password on an external user, wrong role type", async () => {
    expect((await admin.post("/users", { name: "X", email: "bea@camg.example", orgId: "org_camg", roleIds: ["role_viewer"], permissions: [], password: "Another-Pass-1" })).status).toBe(422);
    expect((await admin.post("/users", { name: "X", email: "x1@camg.example", orgId: "org_camg", roleIds: ["role_viewer"], permissions: [], password: "short" })).status).toBe(422);
    expect((await admin.post("/users", { name: "X", email: "x2@funder.example", orgId: "org_f1", roleIds: ["role_funder_user"], permissions: [], password: "Has-Password-1" })).status).toBe(422);
    expect((await admin.post("/users", { name: "X", email: "x3@funder.example", orgId: "org_f1", roleIds: ["role_builder"], permissions: [] })).status).toBe(422);
    expect((await admin.post("/users", { name: "X", email: "x4@funder.example", orgId: "org_f1", roleIds: ["role_funder_user"], permissions: ["model:edit"] })).status).toBe(422);
    expect((await admin.post("/users", { name: "X", email: "x5@camg.example", orgId: "org_camg", roleIds: ["role_viewer"], permissions: ["user:manage"], password: "Valid-Pass-123" })).status).toBe(422);
  });
  it("only Super Admin can manage users, roles and permissions", async () => {
    const bea = await staffLogin("bea@camg.example", "Builder-Pass-77");
    expect((await bea.get("/users")).status).toBe(403);
    expect((await bea.get("/roles")).status).toBe(403);
    expect((await bea.post("/users", { name: "Y", email: "y@camg.example", orgId: "org_camg", roleIds: ["role_super"], permissions: [], password: "Valid-Pass-123" })).status).toBe(403);
    expect((await bea.patch(`/users/${builderId}`, { roleIds: ["role_super"] })).status).toBe(403);
    expect((await bea.put("/roles/role_builder/permissions/model%3Aapprove", { enabled: true })).status).toBe(403);
    expect((await bea.post("/roles", { name: "Sneaky", orgType: "CAMG", permissions: ["model:approve"] })).status).toBe(403);
    expect((await bea.post(`/users/${builderId}/reset-password`, { password: "Valid-Pass-123" })).status).toBe(403);
  });
  it("prevents a Super Admin from changing their own roles, permissions or status", async () => {
    expect((await admin.patch("/users/u_admin", { roleIds: ["role_viewer"] })).status).toBe(403);
    expect((await admin.patch("/users/u_admin", { permissions: [] })).status).toBe(403);
    expect((await admin.post("/users/u_admin/deactivate")).status).toBe(403);
    expect((await admin.put("/roles/role_super/permissions/model%3Aread", { enabled: false })).status).toBe(403);
  });
  it("applies permission changes to existing sessions immediately", async () => {
    const role = await admin.post("/roles", { name: "Library reader", description: "Reads the library", orgType: "CAMG", permissions: ["tort:read"] });
    expect(role.status).toBe(200);
    await admin.post("/users", { name: "Lou Reader", email: "lou@camg.example", orgId: "org_camg", roleIds: [role.data.id], permissions: [], password: "Reader-Pass-88" });
    const lou = await staffLogin("lou@camg.example", "Reader-Pass-88");
    expect((await lou.get("/torts")).status).toBe(200);
    expect((await lou.get("/models")).status).toBe(403);
    expect((await admin.put(`/roles/${role.data.id}/permissions/model%3Aread`, { enabled: true })).status).toBe(200);
    expect((await lou.get("/models")).status).toBe(200);
    expect((await admin.put(`/roles/${role.data.id}/permissions/tort%3Aread`, { enabled: false })).status).toBe(200);
    expect((await lou.get("/torts")).status).toBe(403);
  });
  it("deactivation ends existing sessions and blocks sign-in; reactivation restores access", async () => {
    const r = await admin.post("/users", { name: "Dee Active", email: "dee@camg.example", orgId: "org_camg", roleIds: ["role_viewer"], permissions: [], password: "Dee-Pass-2026" });
    const dee = await staffLogin("dee@camg.example", "Dee-Pass-2026");
    expect((await dee.get("/models")).status).toBe(200);
    expect((await admin.post(`/users/${r.data.id}/deactivate`)).status).toBe(200);
    expect((await dee.get("/models")).status).toBe(401);
    expect((await new Client().post("/auth/login", { email: "dee@camg.example", password: "Dee-Pass-2026" })).status).toBe(401);
    expect((await admin.post(`/users/${r.data.id}/activate`)).status).toBe(200);
    expect((await staffLogin("dee@camg.example", "Dee-Pass-2026").then((c) => c.get("/models"))).status).toBe(200);
  });
  it("password resets by Super Admin replace the hash and sign the user out everywhere", async () => {
    const bea = await staffLogin("bea@camg.example", "Builder-Pass-77");
    expect((await admin.post(`/users/${builderId}/reset-password`, { password: "Brand-New-Pass-5" })).status).toBe(200);
    expect((await bea.get("/models")).status).toBe(401);
    expect((await new Client().post("/auth/login", { email: "bea@camg.example", password: "Builder-Pass-77" })).status).toBe(401);
    await staffLogin("bea@camg.example", "Brand-New-Pass-5");
  });
  it("users can change their own password with the current one", async () => {
    await admin.post("/users", { name: "Cy Change", email: "cy@camg.example", orgId: "org_camg", roleIds: ["role_viewer"], permissions: [], password: "Old-Pass-1234" });
    const cy = await staffLogin("cy@camg.example", "Old-Pass-1234");
    expect((await cy.post("/auth/change-password", { currentPassword: "wrong", newPassword: "New-Pass-5678" })).status).toBe(422);
    expect((await cy.post("/auth/change-password", { currentPassword: currentPassword("cy@camg.example", "Old-Pass-1234"), newPassword: "New-Pass-5678" })).status).toBe(204);
    expect((await cy.get("/models")).status).toBe(200);
    await staffLogin("cy@camg.example", "New-Pass-5678");
  });
  it("keeps at least one active Super Admin", async () => {
    const r = await admin.post("/users", { name: "Second Admin", email: "sa2@camg.example", orgId: "org_camg", roleIds: ["role_super"], permissions: [], password: "Second-Admin-9" });
    const sa2 = await staffLogin("sa2@camg.example", "Second-Admin-9");
    expect((await sa2.post("/users/u_admin/deactivate")).status).toBe(200);
    expect((await sa2.patch(`/users/${r.data.id}`, { roleIds: ["role_viewer"] })).status).toBe(403);
    expect((await admin.get("/models")).status).toBe(401);
    expect((await sa2.post("/users/u_admin/activate")).status).toBe(200);
    admin = await staffLogin("dana@camg.example", ADMIN_PW);
  });
});

describe("internal role boundaries", () => {
  it("the viewer can read but not create, edit, approve or publish", async () => {
    await sql.run("DELETE FROM rate_limits"); // an earlier test deliberately locked this account out
    expect((await admin.post("/users/u_viewer/reset-password", { password: "Viewer-Pass-31" })).status).toBe(200);
    const tom = await staffLogin("tom@camg.example", "Viewer-Pass-31");
    expect((await tom.get("/models")).status).toBe(200);
    expect((await tom.post("/models", { name: "Nope", totalBudget: 1, tortIds: [] })).status).toBe(403);
    expect((await tom.patch("/lines/v_3_1_l1", { budget: 5 })).status).toBe(403);
    expect((await tom.post("/versions/v_2_1/approve")).status).toBe(403);
    expect((await tom.post("/versions/v_1_2/unpublish")).status).toBe(403);
    expect((await tom.get("/audit")).status).toBe(200);
  });
  it("the builder can edit drafts but cannot approve; the approver can approve but cannot share links", async () => {
    expect((await admin.post("/users/u_builder/reset-password", { password: "Marcus-Pass-41" })).status).toBe(422); // contains the email name
    expect((await admin.post("/users/u_builder/reset-password", { password: "Build-Pass-41" })).status).toBe(200);
    expect((await admin.post("/users/u_approver/reset-password", { password: "Approve-Pass-51" })).status).toBe(200);
    const marcus = await staffLogin("marcus@camg.example", "Build-Pass-41");
    const priya = await staffLogin("priya@camg.example", "Approve-Pass-51");
    const line = await marcus.patch("/lines/v_3_1_l1", { budget: 950000, versionId: "v_1_2", id: "hijack", overrides: [] });
    expect(line.status, JSON.stringify(line.data)).toBe(200);
    expect(line.data.versionId).toBe("v_3_1");
    expect(line.data.id).toBe("v_3_1_l1");
    expect((await marcus.post("/versions/v_2_1/approve")).status).toBe(403);
    expect((await marcus.get("/audit")).status).toBe(403);
    expect((await priya.post("/versions/v_2_1/approve")).status).toBe(200);
    expect((await priya.get("/versions/v_1_2/links")).status).toBe(403);
    expect((await priya.post("/versions/v_1_2/links", { userId: "u_funder" })).status).toBe(403);
  });
});

describe("external users and data isolation", () => {
  it("login magic links are single-use and expire", async () => {
    const { c, token } = await magicLogin("elena@northbridge.example");
    expect((await c.get("/dashboard")).status).toBe(200);
    expect((await new Client().post("/auth/magic-link/verify", { token })).status).toBe(401);
    const before = devOutbox.length;
    await new Client().post("/auth/magic-link", { email: "elena@northbridge.example" });
    const t2 = decodeURIComponent(/token=([^\s"&]+)/.exec(devOutbox.slice(before)[0].text)![1]);
    await sql.run("UPDATE auth_tokens SET expires_at = ? WHERE kind = 'MAGIC_LOGIN' AND used_at IS NULL", Date.now() - 1);
    expect((await new Client().post("/auth/magic-link/verify", { token: t2 })).status).toBe(401);
  });
  it("a funder sees only models published to them, without drafts, lines or calculations", async () => {
    const { c } = await magicLogin("elena@northbridge.example");
    const models = (await c.get("/models")).data as { id: string }[];
    expect(models.map((m) => m.id)).toEqual(["m_1"]);
    expect((await c.get("/models/m_2")).status).toBe(404);
    expect((await c.get("/models/m_3")).status).toBe(404);
    expect((await c.get("/versions/v_1_1")).status).toBe(404);
    expect((await c.get("/versions/v_1_2/lines")).status).toBe(403);
    expect((await c.get("/versions/v_1_2/calculation")).status).toBe(403);
    expect((await c.get("/torts")).status).toBe(403);
    expect((await c.get("/users")).status).toBe(403);
    expect((await c.get("/audit")).status).toBe(403);
    const pub = await c.get("/published/v_1_2");
    expect(pub.status).toBe(200);
    expect(pub.data.lines.every((l: { costPerCase?: number; intermediaryName?: string }) => l.costPerCase === undefined && l.intermediaryName === undefined)).toBe(true);
    const comments = (await c.get("/comments")).data as { visibility: string }[];
    expect(comments.some((t) => t.visibility === "INTERNAL" || t.visibility === "FIRM")).toBe(false);
    expect((await c.post("/comments", { target: { modelId: "m_1" }, targetLabel: "x", visibility: "INTERNAL", body: "hi" })).status).toBe(403);
    expect((await c.post("/comments", { target: { modelId: "m_2" }, targetLabel: "x", visibility: "ALL", body: "hi" })).status).toBe(404);
  });
  it("a firm sees only its own lines; a firm outside the audience sees nothing", async () => {
    const grace = (await magicLogin("grace@mercervale.example")).c;
    const pub = await grace.get("/published/v_1_2");
    expect(pub.status).toBe(200);
    expect(pub.data.lines.every((l: { firmId?: string }) => l.firmId === "firm_1")).toBe(true);
    const sam = (await magicLogin("sam@okaforreyes.example")).c;
    expect((await sam.get("/models")).data).toEqual([]);
    expect((await sam.get("/published/v_1_2")).status).toBe(404);
  });
  it("external users cannot be granted internal permissions by any role change", async () => {
    expect((await admin.put("/roles/role_funder_user/permissions/model%3Aedit", { enabled: true })).status).toBe(422);
    expect((await admin.patch("/users/u_funder", { permissions: ["audit:read"] })).status).toBe(422);
  });
});

describe("publish links", () => {
  it("are issued per authorised recipient, open only that model, and stop working when revoked", async () => {
    expect((await admin.post("/versions/v_1_2/links", { userId: "u_firm2" })).status).toBe(422);
    expect((await admin.post("/versions/v_3_1/links", { userId: "u_funder" })).status).toBe(409);
    const created = await admin.post("/versions/v_1_2/links", { userId: "u_funder" });
    expect(created.status).toBe(200);
    const token = decodeURIComponent(/token=([^&]+)/.exec(created.data.url)![1]);
    expect(await sql.first("SELECT 1 FROM publish_links WHERE token_hash = ?", token)).toBeUndefined();
    const c = new Client();
    const s = await c.post("/auth/magic-link/verify", { token });
    expect(s.status).toBe(200);
    expect(s.data.landing).toBe("/published/v_1_2");
    expect(s.data.linkModelId).toBe("m_1");
    expect((await c.get("/published/v_1_2")).status).toBe(200);
    // Reusable until revoked.
    const again = new Client();
    expect((await again.post("/auth/magic-link/verify", { token })).status).toBe(200);
    const list = (await admin.get("/versions/v_1_2/links")).data as { userId: string; link?: { id: string; useCount: number } }[];
    expect(list.find((r) => r.userId === "u_funder")!.link!.useCount).toBe(2);
    expect((await admin.post(`/links/${created.data.link.id}/revoke`)).status).toBe(200);
    expect((await c.get("/published/v_1_2")).status).toBe(401);
    expect((await again.get("/dashboard")).status).toBe(401);
    expect((await new Client().post("/auth/magic-link/verify", { token })).status).toBe(401);
    const audit = (await admin.get("/audit?entityType=PublishLink")).data as { action: string }[];
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["PUBLISH_LINK_CREATED", "PUBLISH_LINK_USED", "PUBLISH_LINK_REVOKED", "PUBLISH_LINK_REJECTED"]));
  });
  it("regenerating revokes the previous link", async () => {
    const a = await admin.post("/versions/v_1_2/links", { userId: "u_funder" });
    const b = await admin.post("/versions/v_1_2/links", { userId: "u_funder" });
    const ta = decodeURIComponent(/token=([^&]+)/.exec(a.data.url)![1]);
    const tb = decodeURIComponent(/token=([^&]+)/.exec(b.data.url)![1]);
    expect((await new Client().post("/auth/magic-link/verify", { token: ta })).status).toBe(401);
    expect((await new Client().post("/auth/magic-link/verify", { token: tb })).status).toBe(200);
  });
});

describe("logout", () => {
  it("deletes the server session", async () => {
    const c = await staffLogin("cy@camg.example", "New-Pass-5678");
    const stolen = c.cookie;
    expect((await c.post("/auth/logout")).status).toBe(204);
    const replay = new Client(); replay.cookie = stolen;
    expect((await replay.get("/models")).status).toBe(401);
  });
});

describe("MFA scope and temporary passwords", () => {
  it("asks only administrators for MFA; other staff roles sign in with the password alone", async () => {
    const dana = await new Client().post("/auth/login", { email: "dana@camg.example", password: ADMIN_PW });
    expect(dana.data.mfaChallengeId).toBeTruthy();
    expect(dana.data.session).toBeUndefined();
    for (const [id, role] of [["u_builder", "Model Builder"], ["u_approver", "Approver"], ["u_viewer", "Internal Viewer"]] as const) {
      await sql.run("DELETE FROM rate_limits");
      expect((await admin.post(`/users/${id}/reset-password`, { password: `Temp-${role.replace(/ /g, "")}-42` })).status).toBe(200);
      const email = (await sql.first<{ e: string }>("SELECT json_extract(data, '$.email') e FROM docs WHERE collection = 'users' AND id = ?", id))!.e;
      const c = new Client();
      const step1 = await c.post("/auth/login", { email, password: `Temp-${role.replace(/ /g, "")}-42` });
      expect(step1.data.passwordChangeChallengeId, role).toBeTruthy();
      const step2 = await c.post("/auth/password-change", { challengeId: step1.data.passwordChangeChallengeId, newPassword: `Own-${role.replace(/ /g, "")}-77` });
      expect(step2.status).toBe(200);
      expect(step2.data.mfaChallengeId, `${role} must not need MFA`).toBeUndefined();
      expect(step2.data.session.mfaRequired).toBe(false);
      expect((await c.get("/models")).status).toBe(200);
      const again = await new Client().post("/auth/login", { email, password: `Own-${role.replace(/ /g, "")}-77` });
      expect(again.data.session).toBeTruthy();
      expect(again.data.mfaChallengeId).toBeUndefined();
    }
    expect((await admin.get("/auth/session")).data.mfaRequired).toBe(true);
  });

  it("forces a temporary password to be replaced before any access", async () => {
    const r = await admin.post("/users", { name: "Tess Temp", email: "tess@camg.example", orgId: "org_camg", roleIds: ["role_viewer"], permissions: [], password: "Temp-Pass-2026" });
    expect(r.data.mustChangePassword).toBe(true);
    const c = new Client();
    const step1 = await c.post("/auth/login", { email: "tess@camg.example", password: "Temp-Pass-2026" });
    expect(step1.data.passwordChangeChallengeId).toBeTruthy();
    expect(step1.data.session).toBeUndefined();
    expect(c.cookie).toBe("");
    expect((await c.get("/models")).status).toBe(401);
    // The temporary password cannot be kept, weak passwords are refused, and an invalid challenge is rejected.
    expect((await c.post("/auth/password-change", { challengeId: step1.data.passwordChangeChallengeId, newPassword: "Temp-Pass-2026" })).status).toBe(422);
    expect((await c.post("/auth/password-change", { challengeId: step1.data.passwordChangeChallengeId, newPassword: "short" })).status).toBe(422);
    expect((await c.post("/auth/password-change", { challengeId: "pc_forged-challenge-value-0000", newPassword: "Viewer-Own-Pass-9" })).status).toBe(401);
    const done = await c.post("/auth/password-change", { challengeId: step1.data.passwordChangeChallengeId, newPassword: "Viewer-Own-Pass-9" });
    expect(done.status).toBe(200);
    expect((await c.get("/models")).status).toBe(200);
    // The challenge is single-use, the temporary password no longer works, and the flag is cleared.
    expect((await c.post("/auth/password-change", { challengeId: step1.data.passwordChangeChallengeId, newPassword: "Another-Pass-10" })).status).toBe(401);
    expect((await new Client().post("/auth/login", { email: "tess@camg.example", password: "Temp-Pass-2026" })).status).toBe(401);
    const row = await sql.first<{ must_change_password: number; password_hash: string }>("SELECT must_change_password, password_hash FROM credentials WHERE user_id = ?", r.data.id);
    expect(row!.must_change_password).toBe(0);
    expect(row!.password_hash).toMatch(/^pbkdf2-sha256\$/);
    const listed = ((await admin.get("/users")).data as { id: string; mustChangePassword: boolean }[]).find((u) => u.id === r.data.id);
    expect(listed!.mustChangePassword).toBe(false);
    const audit = (await admin.get("/audit?entityType=User")).data as { action: string; entityId: string }[];
    expect(audit.some((a) => a.entityId === r.data.id && a.action === "PASSWORD_CHANGED")).toBe(true);
  });

  it("a Super Admin reset makes the password temporary again and cannot target the Super Admin's own account", async () => {
    const r = await admin.post("/users/u_viewer/reset-password", { password: "Fresh-Temp-55" });
    expect(r.data.mustChangePassword).toBe(true);
    expect((await new Client().post("/auth/login", { email: "tom@camg.example", password: "Fresh-Temp-55" })).data.passwordChangeChallengeId).toBeTruthy();
    expect((await admin.post("/users/u_admin/reset-password", { password: "Self-Reset-77" })).status).toBe(403);
  });

  it("granting admin permissions ends a session that skipped MFA and requires MFA next time", async () => {
    const r = await admin.post("/users", { name: "Ada Admin", email: "ada@camg.example", orgId: "org_camg", roleIds: ["role_viewer"], permissions: [], password: "Ada-Temp-2026" });
    const ada = await staffLogin("ada@camg.example", "Ada-Temp-2026");
    expect((await ada.get("/models")).status).toBe(200);
    expect((await admin.patch(`/users/${r.data.id}`, { permissions: ["settings:manage"] })).status).toBe(200);
    expect((await ada.get("/models")).status).toBe(401);
    const next = await new Client().post("/auth/login", { email: "ada@camg.example", password: currentPassword("ada@camg.example", "Ada-Temp-2026") });
    expect(next.data.mfaChallengeId).toBeTruthy();
    expect(next.data.session).toBeUndefined();
    const listed = ((await admin.get("/users")).data as { id: string; mfaRequired: boolean }[]).find((u) => u.id === r.data.id);
    expect(listed!.mfaRequired).toBe(true);
  });

  it("keeps funder and firm users on magic links only", async () => {
    expect((await new Client().post("/auth/login", { email: "grace@mercervale.example", password: "Any-Pass-123" })).status).toBe(401);
    expect((await admin.post("/users/u_funder/reset-password", { password: "Funder-Pass-1" })).status).toBe(422);
    const { session } = await magicLogin("grace@mercervale.example");
    expect(session.authMethod).toBe("MAGIC_LINK");
    expect(session.mfaRequired).toBe(false);
  });
});
