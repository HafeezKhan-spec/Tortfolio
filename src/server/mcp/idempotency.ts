// Replay protection for MCP writes. An identical retry returns the stored result instead of running again.
import { sha256Hex } from "../auth/crypto";
import { nextId } from "../domain/context";
import type { Sql, Stmt } from "../db/driver";

const WINDOW_MS = 2 * 60_000;

export async function argsHash(args: unknown) {
  return sha256Hex(JSON.stringify(args ?? {}));
}

export async function runWriteOnce(sql: Sql, pending: Stmt[], userId: string, tool: string, args: unknown, run: () => Promise<unknown>) {
  const hash = await argsHash(args);
  const since = Date.now() - WINDOW_MS;
  const existing = await sql.first<{ result_json: string }>(
    "SELECT result_json FROM mcp_writes WHERE user_id = ? AND tool = ? AND args_hash = ? AND created_at > ? ORDER BY created_at DESC",
    userId, tool, hash, since,
  );
  if (existing) return JSON.parse(existing.result_json);
  const result = await run();
  pending.push({
    sql: "INSERT INTO mcp_writes (id, user_id, tool, args_hash, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    params: [nextId("mw"), userId, tool, hash, JSON.stringify(result ?? null), Date.now()],
  });
  return result;
}
