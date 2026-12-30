// /api entry point. Every request: CSRF/origin check → route match → resolve the session from the
// database → run the handler (which enforces permissions) → commit changes atomically → respond.
import { openDatabase, type Sql } from "./db/driver";
import { Store } from "./db/store";
import { bootstrapSuperAdmin } from "./bootstrap";
import { envVar } from "./env";
import { HttpError } from "./errors";
import { setCtx, type RequestCtx } from "./domain/context";
import { resolveSession } from "./auth/sessions";
import { matchRoute } from "./http/routes";

export const API_PREFIX = "/api";
const MAX_BODY = 6 * 1024 * 1024;

let ready: Promise<Store> | null = null;
/** Opens and migrates the database once per isolate. Tests may inject their own. */
export function overrideDatabase(open: () => Promise<Sql>) { ready = (async () => { const sql = await open(); const store = new Store(sql); await store.migrate(); await bootstrapSuperAdmin(sql); return store; })(); }
function store() { if (!ready) overrideDatabase(() => openDatabase()); const p = ready!; p.catch(() => { if (ready === p) ready = null; }); return p; }
/** Shared database handle for /api, /mcp and OAuth. */
export const getStore = () => store();
/** Opens, migrates and probes the database. Used by GET /health. */
export async function pingDatabase() {
  const st = await store();
  await st.sql.first("SELECT 1 AS ok");
}

// Requests run one at a time per isolate: the domain operates on one loaded state, then commits.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> { const run = queue.then(fn, fn); queue = run.catch(() => undefined); return run; }
/** MCP and OAuth share the same one-at-a-time queue as /api so SQLite writes cannot race. */
export const serialRequest = serial;

const securityHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin" };
function json(status: number, body: unknown, extra: Record<string, string> = {}) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { ...securityHeaders, ...(status === 204 ? {} : { "Content-Type": "application/json" }), ...extra } });
}

/** Public origin behind Railway's proxy. Falls back to the request URL for local development. */
export function publicOrigin(request: Request, url: URL) {
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (host && proto) return `${proto}://${host}`;
  const configured = envVar("APP_BASE_URL")?.replace(/\/+$/, "");
  if (configured) return configured;
  return url.origin;
}

export async function handleApi(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.slice(API_PREFIX.length) || "/";
  const method = request.method.toUpperCase();
  const siteOrigin = publicOrigin(request, url);

  // CSRF: state-changing requests must come from this origin and carry the app's custom header,
  // which browsers will not attach cross-site without a CORS preflight (and none is granted).
  if (method !== "GET" && method !== "HEAD") {
    const origin = request.headers.get("origin");
    const allowed = origin === siteOrigin || origin === url.origin;
    if (request.headers.get("x-requested-with") !== "tortfolio" || (origin && !allowed)) return json(403, { message: "Request blocked" });
  }
  const match = matchRoute(method, path);
  if (!match) return json(404, { message: "Not found" });
  if ("allowed" in match) return json(405, { message: "Method not allowed" }, { Allow: match.allowed.join(", ") });

  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) return json(413, { message: "Upload is too large (6 MB maximum)" });
  let body: Record<string, unknown> = {}; let form: FormData | undefined;
  try {
    const type = request.headers.get("content-type") ?? "";
    if (type.includes("multipart/form-data")) form = await request.formData();
    else if (type.includes("application/json")) { const t = await request.text(); if (t.length > MAX_BODY) return json(413, { message: "Request is too large" }); body = t ? JSON.parse(t) : {}; if (Array.isArray(body)) body = body as never; }
  } catch { return json(400, { message: "Malformed request body" }); }

  let st: Store;
  try { st = await store(); } catch (e) { console.error("[api] database unavailable:", e); return json(503, { message: e instanceof Error ? e.message : "Database unavailable" }); }

  return serial(async () => {
    const c: RequestCtx = { db: await st.load(), sql: st.sql, session: null, origin: siteOrigin, pending: [] };
    const cookies = (): Record<string, string> => (c.setCookie ? { "Set-Cookie": c.setCookie } : {});
    setCtx(c);
    try {
      await resolveSession(c, request.headers.get("cookie"));
      if (!match.route.public && !c.session) return json(401, { message: "Not signed in" }, cookies());
      const result = await match.route.handler({ params: match.params, query: url.searchParams, body, form });
      await st.save(c.db, c.pending);
      if (result === undefined) return json(204, null, cookies());
      if (result instanceof Blob) return new Response(result, { status: 200, headers: { ...securityHeaders, "Content-Type": result.type || "application/octet-stream", ...cookies() } });
      if (result && typeof result === "object" && "bytes" in result && (result as { bytes: unknown }).bytes instanceof Uint8Array) {
        const f = result as { name: string; type: string; bytes: Uint8Array };
        return new Response(f.bytes as Uint8Array<ArrayBuffer>, { status: 200, headers: { ...securityHeaders, "Content-Type": f.type, "Content-Disposition": `attachment; filename="${f.name.replace(/[^\w.\- ]/g, "_")}"`, ...cookies() } });
      }
      return json(200, result, cookies());
    } catch (e) {
      st.invalidate();
      if (e instanceof HttpError) return json(e.status, { message: e.message, errors: e.errors }, cookies());
      console.error("[api]", method, path, e);
      return json(500, { message: "Something went wrong. Please try again." }, cookies());
    } finally { setCtx(null); }
  });
}
