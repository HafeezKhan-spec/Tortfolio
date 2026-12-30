// Server-verified confirmation for MCP writes. Claude cannot approve its own action:
// a signed-in Tortfolio user must confirm on the confirmation page.
import { randomToken, sha256Hex } from "../auth/crypto";
import { nextId } from "../domain/context";
import { HttpError } from "../errors";
import type { Sql } from "../db/driver";
import { requestOrigin } from "../oauth/origin";

const TTL_MS = 5 * 60_000;

export async function argsHash(args: unknown) {
  return sha256Hex(JSON.stringify(args ?? {}));
}

export async function createConfirmation(sql: Sql, request: Request, userId: string, tool: string, args: unknown, preview: Record<string, unknown>) {
  const id = nextId("mc");
  const token = randomToken("cf_");
  const t = Date.now();
  await sql.run(
    "INSERT INTO mcp_confirmations (id, token_hash, user_id, tool, args_hash, preview_json, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)",
    id, await sha256Hex(token), userId, tool, await argsHash(args), JSON.stringify(preview), t, t + TTL_MS,
  );
  return {
    needsConfirmation: true,
    confirmationId: id,
    confirmationToken: token,
    confirmationUrl: `${requestOrigin(request)}/mcp/confirm/${id}`,
    expiresInSeconds: Math.floor(TTL_MS / 1000),
    preview,
    message: "This action needs your confirmation in Tortfolio. Open the confirmation link, review the preview, and approve it. Claude cannot approve this action.",
  };
}

export async function loadConfirmation(sql: Sql, id: string) {
  return sql.first<{ id: string; token_hash: string; user_id: string; tool: string; args_hash: string; preview_json: string; status: string; expires_at: number; result_json: string | null }>(
    "SELECT id, token_hash, user_id, tool, args_hash, preview_json, status, expires_at, result_json FROM mcp_confirmations WHERE id = ?", id);
}

export async function approveConfirmation(sql: Sql, id: string, userId: string) {
  const row = await loadConfirmation(sql, id);
  if (!row || row.user_id !== userId) throw new HttpError(404, "Confirmation not found");
  if (row.expires_at < Date.now()) { await sql.run("UPDATE mcp_confirmations SET status = 'EXPIRED' WHERE id = ?", id); throw new HttpError(409, "This confirmation has expired"); }
  if (row.status === "USED") throw new HttpError(409, "This action has already been completed");
  if (row.status !== "PENDING" && row.status !== "APPROVED") throw new HttpError(409, "This confirmation can no longer be approved");
  await sql.run("UPDATE mcp_confirmations SET status = 'APPROVED', approved_at = ? WHERE id = ?", Date.now(), id);
  return { id, status: "APPROVED" };
}

export async function rejectConfirmation(sql: Sql, id: string, userId: string) {
  const row = await loadConfirmation(sql, id);
  if (!row || row.user_id !== userId) throw new HttpError(404, "Confirmation not found");
  if (row.status === "USED") throw new HttpError(409, "This action has already been completed");
  await sql.run("UPDATE mcp_confirmations SET status = 'REJECTED' WHERE id = ?", id);
  return { id, status: "REJECTED" };
}

export async function consumeConfirmation(sql: Sql, userId: string, tool: string, args: unknown, token: string) {
  const row = await sql.first<{ id: string; user_id: string; tool: string; args_hash: string; status: string; expires_at: number; result_json: string | null }>(
    "SELECT id, user_id, tool, args_hash, status, expires_at, result_json FROM mcp_confirmations WHERE token_hash = ?", await sha256Hex(token));
  if (!row || row.user_id !== userId || row.tool !== tool) throw new HttpError(403, "Confirmation does not match this action");
  if (row.args_hash !== await argsHash(args)) throw new HttpError(409, "The proposed action changed after the preview. Request a new confirmation.");
  if (row.status === "USED" && row.result_json) return { replay: true as const, id: row.id, result: JSON.parse(row.result_json) };
  if (row.expires_at < Date.now()) throw new HttpError(409, "This confirmation has expired");
  if (row.status !== "APPROVED") throw new HttpError(403, "Confirm this action in Tortfolio before it can run");
  const changed = await sql.run("UPDATE mcp_confirmations SET status = 'USED', used_at = ? WHERE id = ? AND status = 'APPROVED'", Date.now(), row.id);
  if (changed !== 1) throw new HttpError(409, "This confirmation was already used");
  return { replay: false as const, id: row.id };
}

export async function storeConfirmationResult(sql: Sql, id: string, result: unknown) {
  await sql.run("UPDATE mcp_confirmations SET result_json = ? WHERE id = ?", JSON.stringify(result), id);
}
