// First-run setup: the seeded Super Admin needs a password to sign in. It is never hard-coded:
//  • TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD, if set, becomes the Super Admin's initial password; otherwise
//  • on Node (local development) a random password is generated and written to
//    .data/bootstrap-admin.local.txt (git-ignored), never to the logs.
// Other seeded internal accounts get passwords from the Super Admin through User Management.
import type { Sql } from "./db/driver";
import { envVar, isProduction } from "./env";
import { hashPassword, randomToken } from "./auth/crypto";

const SEEDED_SUPER_ADMIN = { id: "u_admin", email: "dana@camg.example" };

export async function bootstrapSuperAdmin(sql: Sql) {
  const has = await sql.first("SELECT user_id FROM credentials WHERE password_hash IS NOT NULL LIMIT 1");
  if (has) return;
  let password = envVar("TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD");
  let file: string | undefined;
  if (!password) {
    const hosted = isProduction() || envVar("NODE_ENV") === "production" || !!envVar("RAILWAY_ENVIRONMENT") || !!envVar("RAILWAY_PROJECT_ID");
    if (sql.kind !== "sqlite" || hosted) { console.warn("[tortfolio] No account has a password yet. Set TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD to create the Super Admin's first password."); return; }
    password = `${randomToken("", 12)}9a`;
    try {
      const fsSpec = "node:fs"; const fs: { mkdirSync(p: string, o: object): void; writeFileSync(p: string, d: string, o: object): void } = await import(/* @vite-ignore */ fsSpec);
      fs.mkdirSync(".data", { recursive: true });
      file = ".data/bootstrap-admin.local.txt";
      fs.writeFileSync(file, `Tortfolio first-run Super Admin sign-in\nEmail: ${SEEDED_SUPER_ADMIN.email}\nPassword: ${password}\n\nSign in, scan the authenticator QR code, then change this password from My profile and delete this file.\n`, { mode: 0o600 });
    } catch { console.warn("[tortfolio] Could not write the bootstrap password file."); return; }
  }
  await sql.run("INSERT INTO credentials (user_id, password_hash, password_changed_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET password_hash = excluded.password_hash", SEEDED_SUPER_ADMIN.id, await hashPassword(password), new Date().toISOString());
  if (file && envVar("VITEST") !== "true") console.info(`[tortfolio] Super Admin first-run credentials written to ${file}`);
}
