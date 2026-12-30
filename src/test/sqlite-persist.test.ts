// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/driver";
import { Store } from "@/server/db/store";

describe("SQLite persistence", () => {
  it("creates schema on first open and keeps existing rows across reopen", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tortfolio-sqlite-"));
    const path = join(dir, "tortfolio.sqlite");
    try {
      const first = await openDatabase({ sqlitePath: path });
      const store = new Store(first);
      expect(await store.migrate()).toBe(true);
      await first.run("INSERT INTO meta (key, value) VALUES (?, ?)", "persist_probe", "kept");
      const users = await first.first<{ n: number }>(
        "SELECT COUNT(*) AS n FROM docs WHERE collection = 'users'",
      );
      expect(users?.n).toBeGreaterThan(0);

      first.close?.();
      const second = await openDatabase({ sqlitePath: path });
      const again = new Store(second);
      expect(await again.migrate()).toBe(false);
      expect(
        (
          await second.first<{ value: string }>(
            "SELECT value FROM meta WHERE key = 'persist_probe'",
          )
        )?.value,
      ).toBe("kept");
      const usersAgain = await second.first<{ n: number }>(
        "SELECT COUNT(*) AS n FROM docs WHERE collection = 'users'",
      );
      expect(usersAgain?.n).toBe(users?.n);
      second.close?.();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("upgrades an earlier schema without losing users and seeds MCP Access once", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tortfolio-upgrade-"));
    const path = join(dir, "tortfolio.sqlite");
    try {
      const first = await openDatabase({ sqlitePath: path });
      const store = new Store(first);
      await store.migrate();
      const users = await first.first<{ n: number }>("SELECT COUNT(*) AS n FROM docs WHERE collection = 'users'");
      await first.run("UPDATE meta SET value = '2' WHERE key = 'schema_version'");
      await first.run("DELETE FROM meta WHERE key = 'mcp_access_seeded'");
      await first.exec("DROP TABLE IF EXISTS oauth_clients; DROP TABLE IF EXISTS oauth_codes; DROP TABLE IF EXISTS oauth_tokens; DROP TABLE IF EXISTS mcp_confirmations; DROP TABLE IF EXISTS mcp_activity; DROP TABLE IF EXISTS mcp_writes;");
      first.close?.();

      const second = await openDatabase({ sqlitePath: path });
      const again = new Store(second);
      expect(await again.migrate()).toBe(false);
      expect((await second.first<{ value: string }>("SELECT value FROM meta WHERE key = 'schema_version'"))?.value).toBe("4");
      expect((await second.first<{ n: number }>("SELECT COUNT(*) AS n FROM docs WHERE collection = 'users'"))?.n).toBe(users?.n);
      expect(await second.first("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'oauth_tokens'")).toBeTruthy();
      expect(await second.first("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'mcp_writes'")).toBeTruthy();
      const admin = await second.first<{ data: string }>("SELECT data FROM docs WHERE collection = 'users' AND id = 'u_admin'");
      expect(JSON.parse(admin!.data).mcpAccess).toBe(true);
      second.close?.();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
