// Server-only configuration. Values come from the hosting env bindings (Cloudflare) or process.env (Node).
// Nothing here is ever sent to the browser.

let bound: Record<string, unknown> | undefined;

/** Called by the server entry with the platform env (Cloudflare bindings), if any. */
export function bindEnv(env: unknown) {
  if (env && typeof env === "object") bound = env as Record<string, unknown>;
}

// On Node (local dev), read a git-ignored .env file once so Google OAuth and friends work without exporting them.
let dotenvTried = false;
function loadDotenv() {
  dotenvTried = true;
  const proc = typeof process !== "undefined" ? (process as unknown as { loadEnvFile?: (path?: string) => void; env?: Record<string, string> }) : undefined;
  if (!proc?.loadEnvFile || proc.env?.VITEST === "true") return;
  try { proc.loadEnvFile(".env"); } catch { /* no .env file */ }
}

export function envVar(name: string): string | undefined {
  if (!dotenvTried) loadDotenv();
  const v = bound?.[name];
  if (typeof v === "string" && v) return v;
  const p = typeof process !== "undefined" ? process.env?.[name] : undefined;
  return p || undefined;
}

export function envBinding<T>(name: string): T | undefined {
  return bound?.[name] as T | undefined;
}

export const isProduction = () => envVar("NODE_ENV") === "production" && !import.meta.env?.DEV;

/** Base URL used in emailed and copied links. Set APP_BASE_URL in production; falls back to the request origin. */
export function appBaseUrl(requestOrigin: string) {
  return (envVar("APP_BASE_URL") ?? requestOrigin).replace(/\/+$/, "");
}
