// @vitest-environment node
// MCP OAuth, access control, write execution and calculation checks against the real handlers.
import { beforeAll, describe, expect, it } from "vitest";
import { handleApi, overrideDatabase } from "@/server/api";
import { openDatabase, type Sql } from "@/server/db/driver";
import { totpCode, totpStep, sha256B64url } from "@/server/auth/crypto";
import { handleMcp } from "@/server/mcp/handler";
import { handleOAuth } from "@/server/oauth/server";
import { MCP_TOOLS } from "@/server/mcp/tools";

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
}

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
  await sql.run("UPDATE credentials SET totp_last_step = NULL WHERE totp_secret = ? OR totp_pending_secret = ?", secret, secret);
  const code = await totpCode(secret, totpStep());
  const v = await c.post("/auth/mfa/verify", { challengeId: r.data.mfaChallengeId, code });
  expect(v.status, JSON.stringify(v.data)).toBe(200);
  return c;
}

async function oauth(path: string, init: RequestInit = {}) {
  const res = await handleOAuth(new Request(ORIGIN + path, init));
  if (!res) throw new Error(`OAuth handler ignored ${path}`);
  const text = await res.text();
  let data: any = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

async function mcp(token: string | null, body: unknown) {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await handleMcp(new Request(ORIGIN + "/mcp", { method: "POST", headers, body: JSON.stringify(body) }));
  const text = await res.text();
  let data: any = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

async function rpc(token: string, method: string, params?: unknown, id = 1) {
  return mcp(token, { jsonrpc: "2.0", id, method, params });
}

async function connect(client: Client) {
  const verifier = "a".repeat(64);
  const challenge = await sha256B64url(verifier);
  const reg = await oauth("/oauth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redirect_uris: ["https://claude.ai/api/mcp/auth_callback"], client_name: "Claude", token_endpoint_auth_method: "none" }) });
  expect(reg.status, JSON.stringify(reg.data)).toBe(201);
  const auth = await handleOAuth(new Request(ORIGIN + "/oauth/authorize", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Requested-With": "tortfolio", Origin: ORIGIN, Cookie: client.cookie },
    body: JSON.stringify({ approve: true, client_id: reg.data.client_id, redirect_uri: "https://claude.ai/api/mcp/auth_callback", code_challenge: challenge, code_challenge_method: "S256", resource: `${ORIGIN}/mcp`, state: "xyz" }),
  }));
  const authBody = await auth!.json() as { redirect?: string; message?: string };
  expect(auth!.status, JSON.stringify(authBody)).toBe(200);
  const code = new URL(authBody.redirect!).searchParams.get("code");
  expect(code).toBeTruthy();
  const token = await oauth("/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code: code!, redirect_uri: "https://claude.ai/api/mcp/auth_callback", client_id: reg.data.client_id, code_verifier: verifier, resource: `${ORIGIN}/mcp` }).toString() });
  expect(token.status, JSON.stringify(token.data)).toBe(200);
  return { ...token.data, clientId: reg.data.client_id as string, verifier };
}

let admin: Client;
beforeAll(async () => {
  process.env.TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD = ADMIN_PW;
  process.env.VITEST = "true";
  overrideDatabase(async () => (sql = await openDatabase({ sqlitePath: ":memory:" })));
  admin = await staffLogin("dana@camg.example", ADMIN_PW);
});

describe("MCP discovery and access", { timeout: 20_000 }, () => {
  it("publishes OAuth metadata and rejects unauthenticated MCP calls", async () => {
    const meta = await oauth("/.well-known/oauth-authorization-server");
    expect(meta.status).toBe(200);
    expect(meta.data.code_challenge_methods_supported).toEqual(["S256"]);
    expect(meta.data.client_id_metadata_document_supported).toBe(true);
    const resource = await oauth("/.well-known/oauth-protected-resource");
    expect(resource.data.resource).toBe(`${ORIGIN}/mcp`);
    const denied = await mcp(null, { jsonrpc: "2.0", id: 1, method: "ping" });
    expect(denied.status).toBe(401);
    expect(denied.headers.get("www-authenticate")).toContain("resource_metadata=");
  });

  it("seeds MCP Access for the Super Admin and leaves other users off", async () => {
    const users = (await admin.get("/users")).data as { email: string; mcpAccess: boolean }[];
    expect(users.find((u) => u.email === "dana@camg.example")?.mcpAccess).toBe(true);
    expect(users.find((u) => u.email === "marcus@camg.example")?.mcpAccess).toBe(false);
    expect(users.find((u) => u.email === "elena@northbridge.example")?.mcpAccess).toBe(false);
  });

  it("issues, refreshes and revokes audience-bound tokens after MFA", async () => {
    const tokens = await connect(admin);
    const init = await rpc(tokens.access_token, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(init.status, JSON.stringify(init.data)).toBe(200);
    const listed = await rpc(tokens.access_token, "tools/list");
    expect(listed.status, JSON.stringify(listed.data)).toBe(200);
    const names = (listed.data.result.tools as { name: string }[]).map((t) => t.name);
    expect(names).toContain("whoami");
    expect(names).toContain("what_if");
    expect(names).toHaveLength(86);
    expect(MCP_TOOLS).toHaveLength(86);
    expect(names.some((n) => /password|mfa/i.test(n))).toBe(false);
    const who = await rpc(tokens.access_token, "tools/call", { name: "whoami", arguments: {} });
    expect(who.status, JSON.stringify(who.data)).toBe(200);
    expect(JSON.stringify(who.data)).toContain("dana@camg.example");
    expect(JSON.stringify(who.data)).not.toMatch(/password|totp|refresh_token/i);

    const refreshed = await oauth("/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: tokens.clientId, resource: `${ORIGIN}/mcp` }).toString() });
    expect(refreshed.status, JSON.stringify(refreshed.data)).toBe(200);
    expect(refreshed.data.refresh_token).not.toBe(tokens.refresh_token);
    const reused = await oauth("/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: tokens.clientId, resource: `${ORIGIN}/mcp` }).toString() });
    expect(reused.status).toBe(400);

    expect((await admin.post("/mcp/disconnect")).status).toBe(200);
    const after = await rpc(refreshed.data.access_token, "tools/call", { name: "whoami", arguments: {} });
    expect(after.status).toBe(401);
  });

  it("blocks users without MCP Access and external accounts", async () => {
    const created = await admin.post("/users", { name: "No Mcp", email: "nomcp@camg.example", orgId: "org_camg", roleIds: ["role_builder"], permissions: [], password: "Builder-Pass-77", mcpAccess: false });
    expect(created.status).toBe(200);
    const builder = await staffLogin("nomcp@camg.example", "Builder-Pass-77");
    const denied = await handleOAuth(new Request(ORIGIN + "/oauth/authorize", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "tortfolio", Origin: ORIGIN, Cookie: builder.cookie },
      body: JSON.stringify({ approve: true, client_id: "cli_missing", redirect_uri: "https://claude.ai/api/mcp/auth_callback", code_challenge: "a".repeat(43), code_challenge_method: "S256", resource: `${ORIGIN}/mcp` }),
    }));
    expect(denied!.status).toBe(403);
  });
});

describe("MCP tools, writes and calculations", { timeout: 20_000 }, () => {
  it("runs a temporary attrition what-if without saving", async () => {
    const tokens = await connect(admin);
    await rpc(tokens.access_token, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    const before = await admin.get("/versions/v_1_2/lines");
    const line = before.data[0];
    const scenario = await rpc(tokens.access_token, "tools/call", { name: "what_if", arguments: { versionId: "v_1_2", attrition: { [line.id]: 0.5 } } });
    expect(scenario.status, JSON.stringify(scenario.data)).toBe(200);
    expect(scenario.data.result.isError).not.toBe(true);
    const after = await admin.get("/versions/v_1_2/lines");
    expect(after.data[0].attritionPct).toBe(line.attritionPct);
    const calc = await admin.get("/versions/v_1_2/calculation");
    const viaMcp = await rpc(tokens.access_token, "tools/call", { name: "calculate_model", arguments: { versionId: "v_1_2" } });
    const payload = JSON.parse(viaMcp.data.result.content[0].text);
    expect(payload.summary.moicHigh).toBe(calc.data.summary.moicHigh);
  });

  it("runs an authorised write immediately and returns the same result on an identical retry", async () => {
    const tokens = await connect(admin);
    await rpc(tokens.access_token, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    const before = await sql.first<{ n: number }>("SELECT COUNT(*) AS n FROM docs WHERE collection = 'threads'");
    const created = await rpc(tokens.access_token, "tools/call", { name: "create_comment", arguments: { modelId: "m_1", versionId: "v_1_2", targetLabel: "MCP write", body: "Direct MCP comment" } });
    expect(created.status, JSON.stringify(created.data)).toBe(200);
    expect(created.data.result.isError).not.toBe(true);
    const payload = JSON.parse(created.data.result.content[0].text);
    expect(payload.id).toBeTruthy();
    const listed = await admin.get("/comments");
    expect((listed.data as { id: string }[]).some((t) => t.id === payload.id)).toBe(true);
    const after = await sql.first<{ n: number }>("SELECT COUNT(*) AS n FROM docs WHERE collection = 'threads'");
    expect(after!.n).toBe((before?.n ?? 0) + 1);
    const replay = await rpc(tokens.access_token, "tools/call", { name: "create_comment", arguments: { modelId: "m_1", versionId: "v_1_2", targetLabel: "MCP write", body: "Direct MCP comment" } });
    expect(replay.data.result.isError).not.toBe(true);
    expect(JSON.parse(replay.data.result.content[0].text).id).toBe(payload.id);
    const replayed = await sql.first<{ n: number }>("SELECT COUNT(*) AS n FROM docs WHERE collection = 'threads'");
    expect(replayed!.n).toBe(after!.n);
    const failed = await rpc(tokens.access_token, "tools/call", { name: "create_comment", arguments: { modelId: "m_1", versionId: "v_1_2", targetLabel: "MCP write", body: "" } });
    expect(failed.data.result.isError).toBe(true);
    const unchanged = await sql.first<{ n: number }>("SELECT COUNT(*) AS n FROM docs WHERE collection = 'threads'");
    expect(unchanged!.n).toBe(after!.n);
    expect((await admin.get("/mcp/confirmations/missing")).status).toBe(404);
    const activity = await sql.first<{ n: number }>("SELECT COUNT(*) AS n FROM mcp_activity");
    expect(activity!.n).toBeGreaterThan(0);
  });

  it("refuses MCP writes the signed-in account cannot perform in Tortfolio", async () => {
    const created = await admin.post("/users", { name: "Mcp Builder", email: "mcpbuilder@camg.example", orgId: "org_camg", roleIds: ["role_builder"], permissions: [], password: "Builder-Pass-77", mcpAccess: true });
    expect(created.status).toBe(200);
    const builder = await staffLogin("mcpbuilder@camg.example", "Builder-Pass-77");
    const tokens = await connect(builder);
    await rpc(tokens.access_token, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    const denied = await rpc(tokens.access_token, "tools/call", { name: "approve_version", arguments: { versionId: "v_1_2" } });
    expect(denied.status, JSON.stringify(denied.data)).toBe(200);
    expect(denied.data.result.isError).toBe(true);
    const version = await admin.get("/versions/v_1_2");
    expect(version.data.status).not.toBe("APPROVED");
  });

  it("revokes MCP tokens as soon as Super Admin turns MCP Access off", async () => {
    const created = await admin.post("/users", { name: "Temp Admin", email: "tempadmin@camg.example", orgId: "org_camg", roleIds: ["role_builder"], permissions: ["settings:manage"], password: "Admin-Pass-77", mcpAccess: true });
    expect(created.data.mcpAccess).toBe(true);
    const user = await staffLogin("tempadmin@camg.example", "Admin-Pass-77");
    const tokens = await connect(user);
    expect((await rpc(tokens.access_token, "tools/call", { name: "whoami", arguments: {} })).status).toBe(200);
    expect((await admin.patch(`/users/${created.data.id}`, { mcpAccess: false })).status).toBe(200);
    expect((await rpc(tokens.access_token, "tools/call", { name: "whoami", arguments: {} })).status).toBe(401);
  });
});
