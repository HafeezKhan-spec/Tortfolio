// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { handleApi, overrideDatabase } from "@/server/api";
import { openDatabase, type Sql } from "@/server/db/driver";
import { totpCode, totpStep } from "@/server/auth/crypto";

const ORIGIN = "http://localhost:8080";
const ADMIN_PW = "Bootstrap-Pass-2026";
let sql: Sql;
let cookie = "";

async function call(
  method: string,
  path: string,
  body?: BodyInit,
  headers: Record<string, string> = {},
) {
  const h: Record<string, string> = { "X-Requested-With": "tortfolio", Origin: ORIGIN, ...headers };
  if (cookie) h.Cookie = cookie;
  const res = await handleApi(new Request(ORIGIN + "/api" + path, { method, headers: h, body }));
  const set = res.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  return res;
}

async function json(method: string, path: string, body?: unknown) {
  const res = await call(
    method,
    path,
    body === undefined ? undefined : JSON.stringify(body),
    body === undefined ? {} : { "Content-Type": "application/json" },
  );
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

beforeAll(async () => {
  process.env.TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD = ADMIN_PW;
  process.env.VITEST = "true";
  overrideDatabase(async () => (sql = await openDatabase({ sqlitePath: ":memory:" })));
  let r = await json("POST", "/auth/login", { email: "dana@camg.example", password: ADMIN_PW });
  const setup = await json("POST", "/auth/mfa/setup", { challengeId: r.data.mfaChallengeId });
  const secret: string = setup.data.secret;
  await sql.run(
    "UPDATE credentials SET totp_last_step = NULL WHERE totp_secret = ? OR totp_pending_secret = ?",
    secret,
    secret,
  );
  r = await json("POST", "/auth/mfa/verify", {
    challengeId: r.data.mfaChallengeId,
    code: await totpCode(secret, totpStep()),
  });
  expect(r.status).toBe(200);
});

describe("calculations and files", () => {
  it("returns server-side calculations for an internal model version", async () => {
    const r = await json("GET", "/versions/v_1_2/calculation");
    expect(r.status).toBe(200);
    expect(r.data).toBeTruthy();
  });

  it("uploads and downloads a document from SQLite", async () => {
    const form = new FormData();
    form.set("file", new File(["tortfolio-file-probe"], "probe.txt", { type: "text/plain" }));
    form.set("kind", "OTHER");
    form.set("entityType", "TORT");
    form.set("entityId", "t_paraquat");
    const uploaded = await call("POST", "/documents", form);
    expect(uploaded.status).toBe(200);
    const doc = (await uploaded.json()) as { id: string };
    const file = await call("GET", `/documents/${doc.id}/file`);
    expect(file.status).toBe(200);
    expect(await file.text()).toBe("tortfolio-file-probe");
  });
});
