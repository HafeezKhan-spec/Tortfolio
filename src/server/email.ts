// Outbound email through the Gmail API over HTTPS (OAuth 2.0). Railway Free and Hobby block SMTP,
// so delivery uses Google's official client and the gmail.send scope only. Credentials come from
// server environment variables and never reach the browser, the repository, or the logs.
import { EMAIL_RE } from "@/lib/rules";
import { envVar, isProduction } from "./env";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}
export type EmailResult = {
  delivered: boolean;
  transport: "gmail" | "dev-log" | "none";
  error?: string;
};

/** Messages captured when no transport is configured outside production (tests and local dev). */
export const devOutbox: EmailMessage[] = [];

const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

type GmailSender = { send(raw: string): Promise<void> };
type EmailSenderOverride = (msg: EmailMessage, from: string) => Promise<void>;

let gmailClient: Promise<GmailSender> | null = null;
let senderOverride: EmailSenderOverride | null = null;
let productionOverride: boolean | null = null;

/** Test hook: replace the Gmail API call. Pass null to restore the real client. */
export function overrideEmailSender(sender: EmailSenderOverride | null) {
  senderOverride = sender;
  gmailClient = null;
}

/** Test hook: force production-style missing-transport behaviour. */
export function overrideEmailProduction(value: boolean | null) {
  productionOverride = value;
}

function gmailConfigured() {
  return !!(
    envVar("GOOGLE_CLIENT_ID") &&
    envVar("GOOGLE_CLIENT_SECRET") &&
    envVar("GOOGLE_REFRESH_TOKEN") &&
    envVar("GMAIL_USER")
  );
}

function fromAddress() {
  const user = envVar("GMAIL_USER") ?? "";
  return envVar("EMAIL_FROM") ?? (user ? `Tortfolio <${user}>` : "Tortfolio");
}

function treatAsProduction() {
  if (productionOverride !== null) return productionOverride;
  return isProduction() || envVar("NODE_ENV") === "production";
}

function utf8Base64(value: string) {
  if (typeof Buffer !== "undefined") return Buffer.from(value, "utf8").toString("base64");
  const bytes = new TextEncoder().encode(value);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function utf8Base64Url(value: string) {
  return utf8Base64(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function encodeHeader(value: string) {
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  return `=?UTF-8?B?${utf8Base64(value)}?=`;
}

function wrapBase64(value: string) {
  return utf8Base64(value)
    .replace(/.{1,76}/g, (line) => `${line}\r\n`)
    .trimEnd();
}

/** RFC 2822 payload accepted by Gmail `users.messages.send`. */
export function buildRawMessage(msg: EmailMessage, from: string) {
  const headers = [
    `From: ${from}`,
    `To: ${msg.to}`,
    `Subject: ${encodeHeader(msg.subject)}`,
    "MIME-Version: 1.0",
  ];
  if (msg.html) {
    const boundary = `tortfolio_${Date.now().toString(36)}`;
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    const body = [
      `--${boundary}`,
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      wrapBase64(msg.text),
      `--${boundary}`,
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      wrapBase64(msg.html),
      `--${boundary}--`,
      "",
    ].join("\r\n");
    return utf8Base64Url(`${headers.join("\r\n")}\r\n\r\n${body}`);
  }
  headers.push("Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64");
  return utf8Base64Url(`${headers.join("\r\n")}\r\n\r\n${wrapBase64(msg.text)}\r\n`);
}

function statusOf(error: unknown) {
  if (!error || typeof error !== "object") return undefined;
  const e = error as { code?: unknown; status?: unknown; response?: { status?: unknown } };
  const status = e.response?.status ?? e.status ?? e.code;
  return typeof status === "number" || typeof status === "string" ? String(status) : undefined;
}

function isAuthFailure(error: unknown) {
  const status = statusOf(error);
  if (status === "401" || status === "403" || status === "invalid_grant") return true;
  const message = error instanceof Error ? error.message : "";
  return /invalid_grant|unauthorized|invalid_client|access.?denied/i.test(message);
}

async function gmailSender(): Promise<GmailSender> {
  const spec = "googleapis";
  const mod = (await import(/* @vite-ignore */ spec)) as {
    google: {
      auth: {
        OAuth2: new (
          id: string,
          secret: string,
        ) => { setCredentials(c: { refresh_token: string; scope?: string }): void };
      };
      gmail: (o: { version: "v1"; auth: unknown }) => {
        users: {
          messages: {
            send: (a: { userId: string; requestBody: { raw: string } }) => Promise<unknown>;
          };
        };
      };
    };
  };
  const auth = new mod.google.auth.OAuth2(
    envVar("GOOGLE_CLIENT_ID")!,
    envVar("GOOGLE_CLIENT_SECRET")!,
  );
  auth.setCredentials({ refresh_token: envVar("GOOGLE_REFRESH_TOKEN")!, scope: GMAIL_SEND_SCOPE });
  const gmail = mod.google.gmail({ version: "v1", auth });
  return {
    async send(raw: string) {
      await gmail.users.messages.send({ userId: "me", requestBody: { raw } });
    },
  };
}

async function deliverWithGmail(msg: EmailMessage, from: string) {
  if (senderOverride) {
    await senderOverride(msg, from);
    return;
  }
  gmailClient ??= gmailSender();
  await (await gmailClient).send(buildRawMessage(msg, from));
}

export async function sendEmail(msg: EmailMessage): Promise<EmailResult> {
  const to = msg.to.trim();
  if (!EMAIL_RE.test(to)) {
    console.error("[email] Refusing to send: recipient address is invalid.");
    return {
      delivered: false,
      transport: gmailConfigured() || senderOverride ? "gmail" : "none",
      error: "Recipient email is invalid",
    };
  }
  const outbound = { ...msg, to };

  if (senderOverride || gmailConfigured()) {
    try {
      await deliverWithGmail(outbound, fromAddress());
      return { delivered: true, transport: "gmail" };
    } catch (e) {
      gmailClient = null;
      const auth = isAuthFailure(e);
      console.error(
        auth ? "[email] Gmail authorization failed." : "[email] Gmail API send failed.",
        statusOf(e) ?? "",
      );
      return {
        delivered: false,
        transport: "gmail",
        error: auth ? "Email authorization failed" : "Email could not be sent",
      };
    }
  }

  if (!treatAsProduction()) {
    devOutbox.push(outbound);
    if (devOutbox.length > 50) devOutbox.shift();
    if (envVar("VITEST") !== "true")
      console.info(
        `[email:dev] Gmail API is not configured — message to ${outbound.to} was not sent.`,
      );
    return { delivered: false, transport: "dev-log" };
  }
  console.error(
    "[email] No email transport configured (set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN and GMAIL_USER).",
  );
  return { delivered: false, transport: "none", error: "Email is not configured" };
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
export function linkEmail(o: {
  greeting: string;
  intro: string;
  cta: string;
  url: string;
  footer: string;
}) {
  return {
    text: `${o.greeting}\n\n${o.intro}\n\n${o.cta}: ${o.url}\n\n${o.footer}`,
    html: `<p>${esc(o.greeting)}</p><p>${esc(o.intro)}</p><p><a href="${esc(o.url)}" style="display:inline-block;padding:10px 16px;background:#3a3a3a;color:#fff;border-radius:6px;text-decoration:none">${esc(o.cta)}</a></p><p style="color:#666;font-size:12px">${esc(o.footer)}</p>`,
  };
}
