// First-party OAuth 2.1 authorization server for Claude custom connectors.
// Tokens are opaque, stored only as SHA-256 hashes, audience-bound to /mcp, and rotated on refresh.
// This is separate from Gmail OAuth and from browser session cookies.
import { randomToken, sha256B64url, sha256Hex, timingSafeEqual } from "../auth/crypto";
import { accountUsable, buildSession, hasMcpAccess, isInternalOrg, mfaRequiredFor } from "../auth/rbac";
import { resolveSession } from "../auth/sessions";
import { getStore, serialRequest } from "../api";
import { setCtx, type RequestCtx } from "../domain/context";
import { HttpError } from "../errors";
import { issuerUrl, mcpResourceUrl, requestOrigin } from "./origin";

const ACCESS_TTL_MS = 15 * 60_000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60_000;
const CODE_TTL_MS = 5 * 60_000;
const CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback";

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version, Accept", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };

export function oauthMetadata(request: Request) {
  const issuer = issuerUrl(request);
  return {
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    revocation_endpoint: `${issuer}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp", "offline_access"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}

export function protectedResourceMetadata(request: Request) {
  const resource = mcpResourceUrl(request);
  return {
    resource,
    authorization_servers: [issuerUrl(request)],
    scopes_supported: ["mcp"],
    bearer_methods_supported: ["header"],
    resource_name: "Tortfolio",
  };
}

function allowedRedirect(uri: string) {
  try {
    const u = new URL(uri);
    if (uri === CLAUDE_CALLBACK) return true;
    if ((u.hostname === "localhost" || u.hostname === "127.0.0.1") && u.pathname === "/callback") return true;
    return false;
  } catch { return false; }
}

async function withDb<T>(request: Request, fn: (c: RequestCtx) => Promise<T>): Promise<T> {
  const st = await getStore();
  return serialRequest(async () => {
    const origin = requestOrigin(request);
    const c: RequestCtx = { db: await st.load(), sql: st.sql, session: null, origin, pending: [] };
    setCtx(c);
    try {
      await resolveSession(c, request.headers.get("cookie"));
      const result = await fn(c);
      await st.save(c.db, c.pending);
      return result;
    } catch (e) {
      st.invalidate();
      throw e;
    } finally { setCtx(null); }
  });
}

async function fetchCimd(clientId: string) {
  let url: URL;
  try { url = new URL(clientId); } catch { throw new HttpError(400, "Unknown OAuth client"); }
  if (url.protocol !== "https:" || url.hostname !== "claude.ai" || !url.pathname.startsWith("/oauth/")) throw new HttpError(400, "Unknown OAuth client");
  const res = await fetch(clientId, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new HttpError(400, "Unable to read the Claude client metadata");
  const doc = await res.json() as { client_id?: string; client_name?: string; redirect_uris?: unknown };
  if (doc.client_id && doc.client_id !== clientId) throw new HttpError(400, "Client metadata does not match the client id");
  const redirectUris = Array.isArray(doc.redirect_uris) ? doc.redirect_uris.map(String) : [];
  if (!redirectUris.length) throw new HttpError(400, "Client metadata is missing redirect URIs");
  return { clientName: String(doc.client_name ?? "Claude"), redirectUris };
}

function redirectAllowedForClient(registered: string[], redirectUri: string) {
  if (registered.includes(redirectUri) && allowedRedirect(redirectUri)) return true;
  try {
    const got = new URL(redirectUri);
    return registered.some((uri) => {
      try {
        const want = new URL(uri);
        return allowedRedirect(redirectUri) && want.hostname === got.hostname && want.pathname === got.pathname;
      } catch { return false; }
    });
  } catch { return false; }
}

async function ensureClient(c: RequestCtx, clientId: string, redirectUri: string) {
  const existing = await c.sql.first<{ client_id: string; redirect_uris: string }>("SELECT client_id, redirect_uris FROM oauth_clients WHERE client_id = ?", clientId);
  if (existing) {
    const uris = JSON.parse(existing.redirect_uris) as string[];
    if (!redirectAllowedForClient(uris, redirectUri)) throw new HttpError(400, "Unregistered redirect URI");
    return existing.client_id;
  }
  if (clientId.startsWith("https://")) {
    const meta = await fetchCimd(clientId);
    if (!redirectAllowedForClient(meta.redirectUris, redirectUri)) throw new HttpError(400, "Unregistered redirect URI");
    c.pending.push({ sql: "INSERT INTO oauth_clients (client_id, client_name, redirect_uris, token_endpoint_auth_method, created_at) VALUES (?, ?, ?, ?, ?)", params: [clientId, meta.clientName, JSON.stringify(meta.redirectUris), "none", Date.now()] });
    return clientId;
  }
  throw new HttpError(400, "Unknown OAuth client");
}

export async function handleOAuth(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === "OPTIONS" && (path.startsWith("/oauth/") || path.startsWith("/.well-known/"))) return new Response(null, { status: 204, headers: cors });

  if (path === "/.well-known/oauth-authorization-server" || path === "/.well-known/openid-configuration") {
    return json(200, oauthMetadata(request), cors);
  }
  if (path === "/.well-known/oauth-protected-resource" || path === "/.well-known/oauth-protected-resource/mcp") {
    return json(200, protectedResourceMetadata(request), cors);
  }
  if (path === "/oauth/register" && request.method === "POST") return registerClient(request);
  if (path === "/oauth/token" && request.method === "POST") return tokenEndpoint(request);
  if (path === "/oauth/revoke" && request.method === "POST") return revokeEndpoint(request);
  if (path === "/oauth/authorize" && request.method === "GET") return authorizeGet(request);
  if (path === "/oauth/authorize" && request.method === "POST") return authorizePost(request);
  if (path === "/oauth/session" && request.method === "GET") return authorizeSession(request);
  return null;
}

async function registerClient(request: Request) {
  let body: Record<string, unknown> = {};
  try { body = await request.json() as Record<string, unknown>; } catch { return json(400, { error: "invalid_client_metadata" }); }
  const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
  if (!redirectUris.length || redirectUris.some((u) => !allowedRedirect(u))) return json(400, { error: "invalid_redirect_uri", error_description: "Redirect URI is not allowed" });
  const clientId = randomToken("cli_");
  await withDb(request, async (c) => {
    c.pending.push({ sql: "INSERT INTO oauth_clients (client_id, client_name, redirect_uris, token_endpoint_auth_method, created_at) VALUES (?, ?, ?, ?, ?)", params: [clientId, String(body.client_name ?? "Claude"), JSON.stringify(redirectUris), "none", Date.now()] });
  });
  return json(201, { client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000), redirect_uris: redirectUris, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }, cors);
}

async function authorizeSession(request: Request) {
  try {
    return await withDb(request, async (c) => {
      if (!c.session) return json(401, { signedIn: false });
      const user = c.db.users.find((u) => u.id === c.session!.user.id);
      const row = c.sessionTokenHash ? await c.sql.first<{ auth_method: string }>("SELECT auth_method FROM sessions WHERE token_hash = ?", c.sessionTokenHash) : undefined;
      return json(200, {
        signedIn: true,
        name: c.session.user.name,
        email: c.session.user.email,
        mcpAccess: !!user && hasMcpAccess(c.db, user),
        internal: c.session.scope.orgType === "CAMG",
        mfaRequired: !!user && mfaRequiredFor(c.db, user),
        authMethod: row?.auth_method ?? c.session.authMethod,
      });
    });
  } catch (e) {
    return json(e instanceof HttpError ? e.status : 500, { message: e instanceof Error ? e.message : "Unable to read session" });
  }
}

async function authorizeGet(request: Request) {
  const url = new URL(request.url);
  const next = `/oauth/consent?${url.searchParams.toString()}`;
  return Response.redirect(new URL(next, requestOrigin(request)).toString(), 302);
}

async function authorizePost(request: Request) {
  const origin = request.headers.get("origin");
  const site = requestOrigin(request);
  if (request.headers.get("x-requested-with") !== "tortfolio" || (origin && origin !== site && origin !== new URL(request.url).origin)) {
    return json(403, { message: "Request blocked" });
  }
  let body: Record<string, unknown> = {};
  try { body = await request.json() as Record<string, unknown>; } catch { return json(400, { message: "Malformed request" }); }
  try {
    return await withDb(request, async (c) => {
      if (!c.session) throw new HttpError(401, "Sign in to authorise Claude");
      const user = c.db.users.find((u) => u.id === c.session!.user.id);
      if (!user || !accountUsable(c.db, user) || !isInternalOrg(c.db.orgs.find((o) => o.id === user.orgId))) throw new HttpError(403, "MCP Access is limited to CAMG staff in this release");
      if (!hasMcpAccess(c.db, user)) throw new HttpError(403, "MCP Access is not enabled for this account");
      if (mfaRequiredFor(c.db, user)) {
        const row = c.sessionTokenHash ? await c.sql.first<{ auth_method: string }>("SELECT auth_method FROM sessions WHERE token_hash = ?", c.sessionTokenHash) : undefined;
        if (row?.auth_method !== "PASSWORD_MFA") throw new HttpError(403, "Complete MFA before authorising Claude");
      }
      if (body.approve !== true) {
        const redirect = String(body.redirect_uri ?? "");
        const state = typeof body.state === "string" ? body.state : "";
        const dest = new URL(redirect);
        dest.searchParams.set("error", "access_denied");
        if (state) dest.searchParams.set("state", state);
        dest.searchParams.set("iss", issuerUrl(request));
        return json(200, { redirect: dest.toString() });
      }
      const clientId = String(body.client_id ?? "");
      const redirectUri = String(body.redirect_uri ?? "");
      const challenge = String(body.code_challenge ?? "");
      const method = String(body.code_challenge_method ?? "");
      const resource = String(body.resource ?? mcpResourceUrl(request));
      const state = typeof body.state === "string" ? body.state : "";
      if (method !== "S256" || challenge.length < 43) throw new HttpError(400, "PKCE S256 is required");
      if (resource !== mcpResourceUrl(request)) throw new HttpError(400, "resource must match the Tortfolio MCP URL");
      if (!allowedRedirect(redirectUri)) throw new HttpError(400, "Unregistered redirect URI");
      await ensureClient(c, clientId, redirectUri);
      const code = randomToken("ac_");
      c.pending.push({ sql: "INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, resource, scope, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", params: [await sha256Hex(code), clientId, user.id, redirectUri, challenge, resource, "mcp offline_access", Date.now() + CODE_TTL_MS] });
      const dest = new URL(redirectUri);
      dest.searchParams.set("code", code);
      if (state) dest.searchParams.set("state", state);
      dest.searchParams.set("iss", issuerUrl(request));
      return json(200, { redirect: dest.toString() });
    });
  } catch (e) {
    return json(e instanceof HttpError ? e.status : 500, { message: e instanceof Error ? e.message : "Authorisation failed" });
  }
}

async function readForm(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(await request.text()));
  if (type.includes("application/json")) return await request.json() as Record<string, string>;
  return Object.fromEntries(new URLSearchParams(await request.text()));
}

async function hitLimit(c: RequestCtx, key: string, max: number) {
  const row = await c.sql.first<{ count: number; reset_at: number }>("SELECT count, reset_at FROM rate_limits WHERE key = ?", key);
  if (row && row.reset_at > Date.now() && row.count >= max) throw new HttpError(429, "Too many requests");
  const t = Date.now();
  await c.sql.run("INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT (key) DO UPDATE SET count = CASE WHEN rate_limits.reset_at < ? THEN 1 ELSE rate_limits.count + 1 END, reset_at = CASE WHEN rate_limits.reset_at < ? THEN excluded.reset_at ELSE rate_limits.reset_at END", key, t + 60_000, t, t);
}

async function tokenEndpoint(request: Request) {
  const body = await readForm(request);
  try {
    return await withDb(request, async (c) => {
      await hitLimit(c, `oauth-token:${request.headers.get("x-forwarded-for") ?? "local"}`, 60);
      if (body.grant_type === "authorization_code") return json(200, await exchangeCode(c, body, request), cors);
      if (body.grant_type === "refresh_token") return json(200, await refreshTokens(c, body, request), cors);
      return json(400, { error: "unsupported_grant_type" }, cors);
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "invalid_grant";
    const error = e instanceof HttpError && e.status === 429 ? "temporarily_unavailable" : message === "invalid_grant" || e instanceof HttpError ? "invalid_grant" : "invalid_request";
    return json(e instanceof HttpError && e.status === 429 ? 429 : 400, { error, error_description: message }, cors);
  }
}

async function exchangeCode(c: RequestCtx, body: Record<string, string>, request: Request) {
  const code = body.code ?? "";
  const row = await c.sql.first<{ code_hash: string; client_id: string; user_id: string; redirect_uri: string; code_challenge: string; resource: string; scope: string; expires_at: number; used_at: number | null }>(
    "SELECT * FROM oauth_codes WHERE code_hash = ?", await sha256Hex(code));
  if (!row || row.used_at || row.expires_at < Date.now()) throw new Error("invalid_grant");
  if (row.client_id !== body.client_id || row.redirect_uri !== body.redirect_uri) throw new Error("invalid_grant");
  if ((body.resource ?? row.resource) !== row.resource || row.resource !== mcpResourceUrl(request)) throw new Error("invalid_grant");
  const verifier = body.code_verifier ?? "";
  if (!timingSafeEqual(await sha256B64url(verifier), row.code_challenge)) throw new Error("invalid_grant");
  const user = c.db.users.find((u) => u.id === row.user_id);
  if (!user || !hasMcpAccess(c.db, user)) throw new Error("invalid_grant");
  await c.sql.run("UPDATE oauth_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL", Date.now(), row.code_hash);
  return issueTokenPair(c, user.id, row.client_id, row.resource, row.scope);
}

async function refreshTokens(c: RequestCtx, body: Record<string, string>, request: Request) {
  const hash = await sha256Hex(body.refresh_token ?? "");
  const row = await c.sql.first<{ token_hash: string; user_id: string; client_id: string; resource: string; scope: string; expires_at: number; revoked_at: number | null }>(
    "SELECT * FROM oauth_tokens WHERE token_hash = ? AND kind = 'REFRESH'", hash);
  if (!row || row.revoked_at || row.expires_at < Date.now()) throw new Error("invalid_grant");
  if (body.client_id && body.client_id !== row.client_id) throw new Error("invalid_grant");
  if (row.resource !== mcpResourceUrl(request)) throw new Error("invalid_grant");
  const user = c.db.users.find((u) => u.id === row.user_id);
  if (!user || !hasMcpAccess(c.db, user)) throw new Error("invalid_grant");
  await c.sql.run("UPDATE oauth_tokens SET revoked_at = ? WHERE user_id = ? AND client_id = ? AND revoked_at IS NULL", Date.now(), row.user_id, row.client_id);
  return issueTokenPair(c, row.user_id, row.client_id, row.resource, row.scope);
}

async function issueTokenPair(c: RequestCtx, userId: string, clientId: string, resource: string, scope: string) {
  const access = randomToken("atk_");
  const refresh = randomToken("rtk_");
  const t = Date.now();
  c.pending.push(
    { sql: "INSERT INTO oauth_tokens (token_hash, kind, user_id, client_id, resource, scope, created_at, expires_at, last_used_at) VALUES (?, 'ACCESS', ?, ?, ?, ?, ?, ?, ?)", params: [await sha256Hex(access), userId, clientId, resource, scope, t, t + ACCESS_TTL_MS, t] },
    { sql: "INSERT INTO oauth_tokens (token_hash, kind, user_id, client_id, resource, scope, created_at, expires_at, last_used_at) VALUES (?, 'REFRESH', ?, ?, ?, ?, ?, ?, ?)", params: [await sha256Hex(refresh), userId, clientId, resource, scope, t, t + REFRESH_TTL_MS, t] },
  );
  return { access_token: access, token_type: "Bearer", expires_in: Math.floor(ACCESS_TTL_MS / 1000), refresh_token: refresh, scope };
}

async function revokeEndpoint(request: Request) {
  const body = await readForm(request);
  const token = body.token ?? "";
  if (token) {
    await withDb(request, async (c) => {
      await c.sql.run("UPDATE oauth_tokens SET revoked_at = ? WHERE token_hash = ?", Date.now(), await sha256Hex(token));
    });
  }
  return new Response(null, { status: 200, headers: cors });
}

export async function verifyAccessToken(request: Request, token: string) {
  const st = await getStore();
  const hash = await sha256Hex(token);
  const row = await st.sql.first<{ user_id: string; client_id: string; resource: string; scope: string; expires_at: number; revoked_at: number | null }>(
    "SELECT user_id, client_id, resource, scope, expires_at, revoked_at FROM oauth_tokens WHERE token_hash = ? AND kind = 'ACCESS'", hash);
  if (!row || row.revoked_at || row.expires_at < Date.now()) return null;
  if (row.resource !== mcpResourceUrl(request)) return null;
  const db = await st.load();
  const user = db.users.find((u) => u.id === row.user_id);
  if (!user || !hasMcpAccess(db, user)) return null;
  await st.sql.run("UPDATE oauth_tokens SET last_used_at = ? WHERE token_hash = ?", Date.now(), hash);
  return { userId: user.id, clientId: row.client_id, scopes: row.scope.split(" "), expiresAt: Math.floor(row.expires_at / 1000), resource: row.resource, session: buildSession(db, user.id, { authMethod: "PASSWORD" }) };
}

export function unauthorizedMcp(request: Request) {
  const meta = `${requestOrigin(request)}/.well-known/oauth-protected-resource`;
  return new Response(JSON.stringify({ error: "invalid_token" }), {
    status: 401,
    headers: { "Content-Type": "application/json", "WWW-Authenticate": `Bearer resource_metadata="${meta}", scope="mcp"`, "Cache-Control": "no-store" },
  });
}
