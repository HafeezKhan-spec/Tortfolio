// Authentication flows.
//  • Internal (CAMG) users: email + password. Administrators (Super Admin and roles with admin permissions)
//    then enter a 6-digit code from an authenticator app (TOTP); other staff roles sign in with the password alone.
//    A temporary password set by the Super Admin must be replaced at the next sign-in, before anything else.
//  • External (funder / firm) users: magic link only — a single-use login link (15 minutes) emailed to
//    a registered, active contact, or a reusable per-recipient publish link issued by a Super Admin.
// All tokens are random, stored only as SHA-256 hashes, and audited on issue, use and revocation.
import type * as T from "@/types";
import { EMAIL_RE, passwordProblem } from "@/lib/rules";
import { appBaseUrl } from "../env";
import { HttpError, invalid } from "../errors";
import { linkEmail, sendEmail } from "../email";
import { ctx, me, now, nextId, type RequestCtx } from "../domain/context";
import { auditInsert } from "../db/store";
import { hashPassword, newTotpSecret, otpauthUrl, randomToken, sha256Hex, verifyPassword, verifyTotp } from "./crypto";
import { accountUsable, buildSession, isInternalOrg, mfaRequiredFor } from "./rbac";
import { clearCookie, revokeUserSessions, startSession } from "./sessions";
import { publishedLandingFor } from "../domain/services";

const MIN = 60_000;
export const MAGIC_LOGIN_TTL_MS = 15 * MIN;
const MFA_TTL_MS = 10 * MIN;
const PASSWORD_CHANGE_TTL_MS = 10 * MIN;
const RESET_TTL_MS = 60 * MIN;
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * MIN;

const normEmail = (e: unknown) => (typeof e === "string" ? e.trim().toLowerCase() : "");
const findByEmail = (c: RequestCtx, email: string) => c.db.users.find((u) => u.email.toLowerCase() === email);
const orgOf = (c: RequestCtx, u: T.User) => c.db.orgs.find((o) => o.id === u.orgId);

/** Security events are written immediately so they survive a failed request. */
async function auditNow(action: string, entityType: string, entityId: string, after?: Record<string, unknown>, actor?: { id?: string; name: string }) {
  const s = auditInsert({ id: nextId("au"), at: now(), user: actor?.name ?? "Anonymous", userId: actor?.id, action, entityType, entityId, after });
  await ctx().sql.run(s.sql, ...(s.params ?? []));
}

// ── Rate limiting (per key, fixed window) ─────────────────────────────────────────────
async function limited(key: string, max = MAX_FAILURES) {
  const r = await ctx().sql.first<{ count: number; reset_at: number }>("SELECT count, reset_at FROM rate_limits WHERE key = ?", key);
  return !!r && r.reset_at > Date.now() && r.count >= max;
}
async function hit(key: string, windowMs = WINDOW_MS) {
  const t = Date.now();
  await ctx().sql.run("INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT (key) DO UPDATE SET count = CASE WHEN rate_limits.reset_at < ? THEN 1 ELSE rate_limits.count + 1 END, reset_at = CASE WHEN rate_limits.reset_at < ? THEN excluded.reset_at ELSE rate_limits.reset_at END", key, t + windowMs, t, t);
}
const clearHits = (key: string) => ctx().sql.run("DELETE FROM rate_limits WHERE key = ?", key);
const tooMany = () => new HttpError(429, "Too many attempts. Wait 15 minutes and try again.");

// ── Credentials ───────────────────────────────────────────────────────────────────────
interface Cred { user_id: string; password_hash: string | null; totp_secret: string | null; totp_pending_secret: string | null; totp_last_step: number | null; must_change_password: number }
export const getCred = (userId: string) => ctx().sql.first<Cred>("SELECT user_id, password_hash, totp_secret, totp_pending_secret, totp_last_step, must_change_password FROM credentials WHERE user_id = ?", userId);
/** Stores only a salted PBKDF2 hash. `temporary` marks a password set by the Super Admin, which must be changed at next sign-in. */
export const setPasswordStmt = async (userId: string, password: string, temporary = false) => ({
  sql: "INSERT INTO credentials (user_id, password_hash, password_changed_at, must_change_password) VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET password_hash = excluded.password_hash, password_changed_at = excluded.password_changed_at, must_change_password = excluded.must_change_password",
  params: [userId, await hashPassword(password), now(), temporary ? 1 : 0],
});
export function checkPassword(password: unknown, email: string, field = "password") {
  if (typeof password !== "string") throw invalid("Password required", [{ field, message: "Enter a password" }]);
  const p = passwordProblem(password, email);
  if (p) throw invalid(p, [{ field, message: p }]);
  return password;
}

// ── One-time tokens (MFA challenge, magic login, password reset) ─────────────────────
type TokenKind = "MFA" | "MAGIC_LOGIN" | "PASSWORD_RESET" | "PASSWORD_CHANGE";
async function issueToken(kind: TokenKind, userId: string, ttl: number, prefix: string) {
  const token = randomToken(prefix); const t = Date.now();
  await ctx().sql.run("INSERT INTO auth_tokens (token_hash, kind, user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)", await sha256Hex(token), kind, userId, t, t + ttl);
  return token;
}
async function liveToken(kind: TokenKind, token: unknown) {
  if (typeof token !== "string" || token.length < 20 || token.length > 200) return null;
  const hash = await sha256Hex(token);
  const row = await ctx().sql.first<{ token_hash: string; user_id: string; attempts: number }>("SELECT token_hash, user_id, attempts FROM auth_tokens WHERE token_hash = ? AND kind = ? AND used_at IS NULL AND expires_at > ?", hash, kind, Date.now());
  return row ?? null;
}
/** Atomically consumes a token; false if it was already used or expired. */
const consume = async (hash: string) => (await ctx().sql.run("UPDATE auth_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?", Date.now(), hash, Date.now())) === 1;

// ── Flows ─────────────────────────────────────────────────────────────────────────────
/** After the password (and any required password change): MFA for administrators, otherwise a session. */
async function afterPassword(c: RequestCtx, u: T.User): Promise<T.LoginResult> {
  if (mfaRequiredFor(c.db, u)) {
    const cred = await getCred(u.id);
    if (!cred?.totp_secret && !cred?.totp_pending_secret) await c.sql.run("UPDATE credentials SET totp_pending_secret = ? WHERE user_id = ?", newTotpSecret(), u.id);
    return { mfaChallengeId: await issueToken("MFA", u.id, MFA_TTL_MS, "mfa_") };
  }
  return { session: await completeLogin(c, u, "PASSWORD", "PASSWORD") };
}
async function completeLogin(c: RequestCtx, u: T.User, method: "PASSWORD" | "PASSWORD_MFA", label: string) {
  u.lastLoginAt = now();
  await startSession(c, u.id, method);
  c.session = buildSession(c.db, u.id, { authMethod: "PASSWORD" });
  c.pending.push(auditInsert({ id: nextId("au"), at: now(), user: u.name, userId: u.id, action: "LOGIN", entityType: "User", entityId: u.id, after: { method: label } }));
  return c.session;
}

export const authService = {
  async login(body: { email?: unknown; password?: unknown }): Promise<T.LoginResult> {
    const c = ctx(); const email = normEmail(body.email); const password = typeof body.password === "string" ? body.password : "";
    if (!EMAIL_RE.test(email) || !password) throw new HttpError(401, "Invalid email or password");
    if (await limited(`login:${email}`)) throw tooMany();
    const u = findByEmail(c, email); const cred = u ? await getCred(u.id) : undefined;
    const ok = await verifyPassword(password, cred?.password_hash);
    if (!ok || !accountUsable(c.db, u) || !isInternalOrg(orgOf(c, u))) {
      await hit(`login:${email}`);
      await auditNow("LOGIN_FAILED", "User", u?.id ?? email, { email });
      throw new HttpError(401, "Invalid email or password");
    }
    await clearHits(`login:${email}`);
    if (cred!.must_change_password) return { passwordChangeChallengeId: await issueToken("PASSWORD_CHANGE", u.id, PASSWORD_CHANGE_TTL_MS, "pc_") };
    return afterPassword(c, u);
  },

  /** Replaces a temporary password during sign-in, then continues to MFA or a session. */
  async completePasswordChange(body: { challengeId?: unknown; newPassword?: unknown }): Promise<T.LoginResult> {
    const c = ctx(); const row = await liveToken("PASSWORD_CHANGE", body.challengeId);
    const expired = () => new HttpError(401, "This step has expired. Sign in again with your temporary password.");
    if (!row || row.attempts >= MAX_FAILURES) throw expired();
    const u = c.db.users.find((x) => x.id === row.user_id);
    if (!accountUsable(c.db, u)) throw expired();
    const pw = checkPassword(body.newPassword, u.email, "newPassword");
    const cred = await getCred(u.id);
    if (await verifyPassword(pw, cred?.password_hash)) {
      await c.sql.run("UPDATE auth_tokens SET attempts = attempts + 1 WHERE token_hash = ?", row.token_hash);
      throw invalid("Choose a new password, not the temporary one", [{ field: "newPassword", message: "The new password must differ from the temporary one" }]);
    }
    if (!(await consume(row.token_hash))) throw expired();
    await c.sql.run("UPDATE credentials SET password_hash = ?, password_changed_at = ?, must_change_password = 0 WHERE user_id = ?", await hashPassword(pw), now(), u.id);
    await c.sql.run("DELETE FROM sessions WHERE user_id = ?", u.id);
    await auditNow("PASSWORD_CHANGED", "User", u.id, { via: "temporary password replaced at sign-in" }, { id: u.id, name: u.name });
    return afterPassword(c, u);
  },

  async mfaSetup(body: { challengeId?: unknown }): Promise<T.MfaSetup> {
    const row = await liveToken("MFA", body.challengeId);
    if (!row) throw new HttpError(401, "This verification has expired. Sign in again.");
    const cred = await getCred(row.user_id); const u = ctx().db.users.find((x) => x.id === row.user_id)!;
    if (cred?.totp_secret || !cred?.totp_pending_secret) return { enroll: false };
    const url = otpauthUrl(cred.totp_pending_secret, u.email);
    let qrDataUrl: string | undefined;
    try {
      const spec = "qrcode"; const q = (await import(/* @vite-ignore */ spec)) as { toString: (t: string, o: unknown) => Promise<string>; default?: { toString: (t: string, o: unknown) => Promise<string> } };
      const svg = await (q.toString ?? q.default!.toString)(url, { type: "svg", margin: 1, width: 180 });
      qrDataUrl = `data:image/svg+xml;base64,${btoa(svg)}`;
    } catch { /* QR is a convenience; the setup key works on its own */ }
    return { enroll: true, secret: cred.totp_pending_secret, otpauthUrl: url, qrDataUrl };
  },

  async verifyMfa(body: { challengeId?: unknown; code?: unknown }): Promise<T.Session> {
    const c = ctx(); const row = await liveToken("MFA", body.challengeId);
    if (!row || row.attempts >= MAX_FAILURES) throw new HttpError(401, "This verification has expired. Sign in again.");
    const u = c.db.users.find((x) => x.id === row.user_id);
    if (!accountUsable(c.db, u)) throw new HttpError(401, "This verification has expired. Sign in again.");
    const cred = (await getCred(u.id))!;
    if (cred.must_change_password) throw new HttpError(401, "This verification has expired. Sign in again."); const secret = cred.totp_secret ?? cred.totp_pending_secret;
    const code = typeof body.code === "string" ? body.code.trim() : "";
    const step = secret ? await verifyTotp(secret, code) : null;
    if (step === null || (cred.totp_last_step != null && step <= cred.totp_last_step)) {
      await c.sql.run("UPDATE auth_tokens SET attempts = attempts + 1 WHERE token_hash = ?", row.token_hash);
      await auditNow("MFA_FAILED", "User", u.id, undefined, { id: u.id, name: u.name });
      throw invalid("That code is not valid. Check your authenticator app and try again.", [{ field: "code", message: "Invalid code" }]);
    }
    if (!(await consume(row.token_hash))) throw new HttpError(401, "This verification has expired. Sign in again.");
    await c.sql.run("UPDATE credentials SET totp_secret = ?, totp_pending_secret = NULL, totp_last_step = ? WHERE user_id = ?", secret, step, u.id);
    u.mfaEnabled = true;
    return completeLogin(c, u, "PASSWORD_MFA", "PASSWORD+MFA");
  },

  /** Always succeeds outwardly, so the response never reveals which emails are registered. */
  async requestMagicLink(body: { email?: unknown }): Promise<void> {
    const c = ctx(); const email = normEmail(body.email);
    if (!EMAIL_RE.test(email) || (await limited(`magic:${email}`))) return;
    await hit(`magic:${email}`);
    const u = findByEmail(c, email);
    if (!accountUsable(c.db, u) || isInternalOrg(orgOf(c, u))) { await auditNow("MAGIC_LINK_REJECTED", "Email", email, { reason: u ? "not an active external contact" : "not registered" }); return; }
    const token = await issueToken("MAGIC_LOGIN", u.id, MAGIC_LOGIN_TTL_MS, "ml_");
    const url = `${appBaseUrl(c.origin)}/magic?token=${encodeURIComponent(token)}`;
    const r = await sendEmail({ to: u.email, subject: "Your Tortfolio sign-in link", ...linkEmail({ greeting: `Hello ${u.name},`, intro: "Use the button below to sign in to your Tortfolio portfolio. The link works once and expires in 15 minutes.", cta: "Sign in to Tortfolio", url, footer: "If you did not request this, you can ignore this email." }) });
    await auditNow("MAGIC_LINK_SENT", "User", u.id, { delivered: r.delivered, transport: r.transport }, { id: u.id, name: u.name });
  },

  async verifyMagicLink(body: { token?: unknown }): Promise<T.Session> {
    const c = ctx(); const token = typeof body.token === "string" ? body.token : "";
    if (token.startsWith("pl_")) return verifyPublishLink(c, token);
    const row = await liveToken("MAGIC_LOGIN", token);
    if (!row || !(await consume(row.token_hash))) { await auditNow("MAGIC_LINK_REJECTED", "Token", "login", { reason: "invalid, used or expired" }); throw new HttpError(401, "This sign-in link is invalid, has already been used or has expired."); }
    const u = c.db.users.find((x) => x.id === row.user_id);
    if (!accountUsable(c.db, u) || isInternalOrg(orgOf(c, u))) throw new HttpError(401, "This sign-in link is invalid or has expired.");
    u.lastLoginAt = now();
    await startSession(c, u.id, "MAGIC_LINK");
    c.session = buildSession(c.db, u.id, { authMethod: "MAGIC_LINK" });
    c.pending.push(auditInsert({ id: nextId("au"), at: now(), user: u.name, userId: u.id, action: "MAGIC_LINK_USED", entityType: "User", entityId: u.id }));
    return { ...c.session, landing: "/dashboard" };
  },

  async forgotPassword(body: { email?: unknown }): Promise<void> {
    const c = ctx(); const email = normEmail(body.email);
    if (!EMAIL_RE.test(email) || (await limited(`reset:${email}`, 3))) return;
    await hit(`reset:${email}`, 60 * MIN);
    const u = findByEmail(c, email);
    if (!accountUsable(c.db, u) || !isInternalOrg(orgOf(c, u))) return;
    const token = await issueToken("PASSWORD_RESET", u.id, RESET_TTL_MS, "pr_");
    const url = `${appBaseUrl(c.origin)}/reset-password?token=${encodeURIComponent(token)}`;
    const r = await sendEmail({ to: u.email, subject: "Reset your Tortfolio password", ...linkEmail({ greeting: `Hello ${u.name},`, intro: "Use the button below to choose a new password. The link works once and expires in 60 minutes.", cta: "Reset password", url, footer: "If you did not ask for this, your password stays unchanged." }) });
    await auditNow("PASSWORD_RESET_REQUESTED", "User", u.id, { delivered: r.delivered }, { id: u.id, name: u.name });
  },

  async resetPassword(body: { token?: unknown; password?: unknown }): Promise<void> {
    const c = ctx(); const row = await liveToken("PASSWORD_RESET", body.token);
    if (!row) throw invalid("This reset link is invalid or has expired.", [{ field: "token", message: "Request a new reset link" }]);
    const u = c.db.users.find((x) => x.id === row.user_id)!;
    const pw = checkPassword(body.password, u.email);
    if (!(await consume(row.token_hash))) throw invalid("This reset link is invalid or has expired.");
    c.pending.push(await setPasswordStmt(u.id, pw), revokeUserSessions(u.id));
    c.pending.push(auditInsert({ id: nextId("au"), at: now(), user: u.name, userId: u.id, action: "PASSWORD_RESET", entityType: "User", entityId: u.id, after: { via: "email link" } }));
  },

  async changePassword(body: { currentPassword?: unknown; newPassword?: unknown }): Promise<void> {
    const c = ctx(); const s = me();
    if (s.scope.orgType !== "CAMG") throw new HttpError(403, "Your account signs in with a magic link and has no password.");
    const key = `pw:${s.user.id}`;
    if (await limited(key)) throw tooMany();
    const cred = await getCred(s.user.id);
    if (typeof body.currentPassword !== "string" || !(await verifyPassword(body.currentPassword, cred?.password_hash))) {
      await hit(key); throw invalid("Current password is incorrect", [{ field: "currentPassword", message: "Current password is incorrect" }]);
    }
    const pw = checkPassword(body.newPassword, s.user.email, "newPassword");
    if (pw === body.currentPassword) throw invalid("Choose a different password", [{ field: "newPassword", message: "The new password must differ from the current one" }]);
    await clearHits(key);
    c.pending.push(await setPasswordStmt(s.user.id, pw), revokeUserSessions(s.user.id, c.sessionTokenHash));
    c.pending.push(auditInsert({ id: nextId("au"), at: now(), user: s.user.name, userId: s.user.id, action: "PASSWORD_CHANGED", entityType: "User", entityId: s.user.id }));
  },

  async getSession(): Promise<T.Session> { return me(); },

  async logout(): Promise<void> {
    const c = ctx();
    if (c.sessionTokenHash) c.pending.push({ sql: "DELETE FROM sessions WHERE token_hash = ?", params: [c.sessionTokenHash] });
    clearCookie(c);
  },

  async acceptDisclaimer(): Promise<T.Session> {
    const c = ctx(); const s = me();
    c.db.disclaimers[s.user.id] = now();
    c.pending.push(auditInsert({ id: nextId("au"), at: now(), user: s.user.name, userId: s.user.id, action: "ACCEPT_DISCLAIMER", entityType: "User", entityId: s.user.id, after: { at: c.db.disclaimers[s.user.id] } }));
    return buildSession(c.db, s.user.id, { authMethod: s.authMethod, linkModelId: s.linkModelId });
  },
};

async function verifyPublishLink(c: RequestCtx, token: string): Promise<T.Session> {
  const link = await c.sql.first<{ id: string; user_id: string; model_id: string; revoked_at: number | null }>("SELECT id, user_id, model_id, revoked_at FROM publish_links WHERE token_hash = ?", await sha256Hex(token));
  const u = link ? c.db.users.find((x) => x.id === link.user_id) : undefined;
  if (!link || link.revoked_at || !accountUsable(c.db, u) || isInternalOrg(orgOf(c, u))) {
    await auditNow("PUBLISH_LINK_REJECTED", "PublishLink", link?.id ?? "unknown", { reason: link?.revoked_at ? "revoked" : "invalid or account inactive" });
    throw new HttpError(401, "This link has been revoked or is no longer valid. Ask CAMG for a new one.");
  }
  const probe = buildSession(c.db, u.id, { authMethod: "MAGIC_LINK", linkModelId: link.model_id });
  const landingVersion = publishedLandingFor(probe, link.model_id);
  if (!landingVersion) { await auditNow("PUBLISH_LINK_REJECTED", "PublishLink", link.id, { reason: "model not published to this recipient" }, { id: u.id, name: u.name }); throw new HttpError(404, "This model is not currently available to you."); }
  u.lastLoginAt = now();
  c.pending.push({ sql: "UPDATE publish_links SET last_used_at = ?, use_count = use_count + 1 WHERE id = ?", params: [Date.now(), link.id] });
  await startSession(c, u.id, "MAGIC_LINK", link.id);
  c.session = probe;
  c.pending.push(auditInsert({ id: nextId("au"), at: now(), user: u.name, userId: u.id, action: "PUBLISH_LINK_USED", entityType: "PublishLink", entityId: link.id, after: { modelId: link.model_id } }));
  return { ...probe, landing: `/published/${landingVersion}` };
}
