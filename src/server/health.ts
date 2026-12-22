// Unauthenticated liveness check for Railway. Confirms the process is up and SQLite can be opened.
import { pingDatabase } from "./api";

export async function handleHealth(): Promise<Response> {
  try {
    await pingDatabase();
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  } catch {
    return new Response(JSON.stringify({ ok: false }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }
}
