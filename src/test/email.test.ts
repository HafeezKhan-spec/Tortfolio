// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildRawMessage,
  overrideEmailProduction,
  overrideEmailSender,
  sendEmail,
  type EmailMessage,
} from "@/server/email";

afterEach(() => {
  overrideEmailSender(null);
  overrideEmailProduction(null);
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  delete process.env.GOOGLE_REFRESH_TOKEN;
  delete process.env.GMAIL_USER;
  delete process.env.EMAIL_FROM;
});

describe("Gmail API email", () => {
  it("builds a base64url payload without putting secrets in the raw message helper", () => {
    const raw = buildRawMessage(
      { to: "pat@firm.example", subject: "Sign in", text: "Hello", html: "<p>Hello</p>" },
      "Tortfolio <mail@example.com>",
    );
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
    const decoded = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(
      "utf8",
    );
    expect(decoded).toContain("To: pat@firm.example");
    expect(decoded).toContain("Subject: Sign in");
    expect(decoded).not.toContain("GOOGLE_REFRESH_TOKEN");
  });

  it("sends through the mocked Gmail transport when credentials are present", async () => {
    process.env.GOOGLE_CLIENT_ID = "client-id";
    process.env.GOOGLE_CLIENT_SECRET = "client-secret";
    process.env.GOOGLE_REFRESH_TOKEN = "refresh-token";
    process.env.GMAIL_USER = "mail@example.com";
    const send = vi.fn(async (_msg: EmailMessage, _from: string) => undefined);
    overrideEmailSender(send);
    const result = await sendEmail({
      to: "pat@firm.example",
      subject: "Your Tortfolio sign-in link",
      text: "Use the button",
      html: "<p>Use the button</p>",
    });
    expect(result).toEqual({ delivered: true, transport: "gmail" });
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[0].to).toBe("pat@firm.example");
    expect(send.mock.calls[0]?.[1]).toContain("mail@example.com");
  });

  it("rejects invalid recipients before calling Gmail", async () => {
    const send = vi.fn(async () => undefined);
    overrideEmailSender(send);
    const result = await sendEmail({ to: "not-an-email", subject: "Nope", text: "Nope" });
    expect(result.delivered).toBe(false);
    expect(result.error).toBe("Recipient email is invalid");
    expect(send).not.toHaveBeenCalled();
  });

  it("handles Gmail authorization failures without throwing", async () => {
    overrideEmailSender(async () => {
      const err = Object.assign(new Error("invalid_grant"), { code: 401 });
      throw err;
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await sendEmail({
      to: "pat@firm.example",
      subject: "Link",
      text: "https://example.test/magic?token=secret-token",
    });
    expect(result).toEqual({
      delivered: false,
      transport: "gmail",
      error: "Email authorization failed",
    });
    expect(spy.mock.calls.flat().join(" ")).not.toContain("secret-token");
    expect(spy.mock.calls.flat().join(" ")).not.toContain("refresh-token");
    spy.mockRestore();
  });

  it("reports a missing transport in production without sending", async () => {
    overrideEmailProduction(true);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await sendEmail({ to: "pat@firm.example", subject: "Link", text: "body" });
    expect(result).toEqual({
      delivered: false,
      transport: "none",
      error: "Email is not configured",
    });
    spy.mockRestore();
  });
});
