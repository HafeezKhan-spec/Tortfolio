import { nextId, now } from "../domain/context";
import type { Sql } from "../db/driver";

const SECRET = /(password|token|secret|authorization|hash|totp|magic)/i;

export function redact(value: unknown): unknown {
  if (typeof value === "string") return SECRET.test(value) ? "[redacted]" : value.slice(0, 240);
  if (Array.isArray(value)) return value.slice(0, 20).map(redact);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = SECRET.test(k) ? "[redacted]" : redact(v);
    return out;
  }
  return value;
}

export async function logMcpActivity(sql: Sql, entry: { userId?: string; userName: string; tool: string; ok: boolean; entityType?: string; entityId?: string; detail?: unknown; confirmationId?: string }) {
  await sql.run(
    "INSERT INTO mcp_activity (id, at, user_id, user_name, tool, ok, entity_type, entity_id, detail, confirmation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    nextId("ma"), now(), entry.userId ?? null, entry.userName, entry.tool, entry.ok ? 1 : 0, entry.entityType ?? null, entry.entityId ?? null,
    entry.detail === undefined ? null : JSON.stringify(redact(entry.detail)), entry.confirmationId ?? null,
  );
}
