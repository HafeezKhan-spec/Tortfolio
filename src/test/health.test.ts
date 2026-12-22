// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { overrideDatabase } from "@/server/api";
import { openDatabase } from "@/server/db/driver";
import { handleHealth } from "@/server/health";

beforeAll(() => {
  process.env.VITEST = "true";
  process.env.TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD = "Bootstrap-Pass-2026";
  overrideDatabase(() => openDatabase({ sqlitePath: ":memory:" }));
});

describe("health check", () => {
  it("returns 200 when the database is available", async () => {
    const res = await handleHealth();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
