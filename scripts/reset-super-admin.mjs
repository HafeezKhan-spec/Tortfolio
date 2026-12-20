// Local recovery for the seeded Super Admin (dana@camg.example) on a Node / SQLite setup.
// Sets the password from TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD (in .env or the environment), clears the
// enrolled authenticator so a new one is set up at next sign-in, and signs that account out everywhere.
// Usage: npm run admin:reset          (safe while the dev server runs; nothing else is changed)
import { existsSync, unlinkSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { hashPassword, randomId } from "../src/server/auth/crypto.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const password = process.env.TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD;
const dbPath = process.env.TORTFOLIO_DB_PATH || ".data/tortfolio.sqlite";
const fail = (m) => { console.error(`reset-super-admin: ${m}`); process.exit(1); };

if (!password) fail("set TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD in .env first.");
if (password.length < 8 || password.length > 128 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
  fail("TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD needs 8–128 characters with at least one letter and one number.");
if (/^dana/i.test(password)) fail("the password must not contain the account's email name.");
if (!existsSync(dbPath)) fail(`no database at ${dbPath}. Start the app once (npm run dev); it creates the Super Admin from .env.`);

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA busy_timeout = 5000");
const row = db.prepare("SELECT data FROM docs WHERE collection = 'users' AND id = 'u_admin'").get();
if (!row) fail("the seeded Super Admin (u_admin) is not in this database.");
const user = JSON.parse(row.data);
const now = new Date().toISOString();
const hash = await hashPassword(password);

db.exec("BEGIN IMMEDIATE");
try {
  db.prepare(`INSERT INTO credentials (user_id, password_hash, password_changed_at, totp_secret, totp_pending_secret, totp_last_step)
    VALUES ('u_admin', ?, ?, NULL, NULL, NULL)
    ON CONFLICT (user_id) DO UPDATE SET password_hash = excluded.password_hash, password_changed_at = excluded.password_changed_at,
      totp_secret = NULL, totp_pending_secret = NULL, totp_last_step = NULL`).run(hash, now);
  const cols = db.prepare("SELECT name FROM pragma_table_info('credentials')").all().map((c) => c.name);
  if (cols.includes("must_change_password")) db.prepare("UPDATE credentials SET must_change_password = 0 WHERE user_id = 'u_admin'").run();
  db.prepare("DELETE FROM sessions WHERE user_id = 'u_admin'").run();
  db.prepare("DELETE FROM auth_tokens WHERE user_id = 'u_admin'").run();
  db.prepare("DELETE FROM rate_limits WHERE key LIKE ?").run(`%${user.email}%`);
  user.mfaEnabled = false;
  db.prepare("UPDATE docs SET data = ? WHERE collection = 'users' AND id = 'u_admin'").run(JSON.stringify(user));
  db.prepare("UPDATE meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'rev'").run();
  db.prepare("INSERT INTO audit_log (id, at, user_id, user_name, action, entity_type, entity_id, before_json, after_json) VALUES (?, ?, NULL, 'System', 'PASSWORD_RESET', 'User', 'u_admin', NULL, ?)")
    .run(randomId("a"), now, JSON.stringify({ by: "reset-super-admin script", mfa: "cleared" }));
  db.exec("COMMIT");
} catch (e) { db.exec("ROLLBACK"); fail(e instanceof Error ? e.message : String(e)); }
db.close();

if (existsSync(".data/bootstrap-admin.local.txt")) unlinkSync(".data/bootstrap-admin.local.txt");
console.log(`Super Admin ${user.email} reset: password set from TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD, authenticator cleared, sessions signed out.`);
console.log("Sign in at your app's /login and scan the new QR code with your authenticator app.");
