// Outbound email through Nodemailer over Gmail SMTP. Credentials come only from server environment
// variables (GMAIL_USER, GMAIL_APP_PASSWORD) and never reach the browser or the repository.
// Nodemailer needs TCP sockets, so this works on Node hosts (including local development);
// Cloudflare Workers cannot open SMTP connections.
import { envVar, isProduction } from "./env";

export interface EmailMessage { to: string; subject: string; text: string; html?: string }
export type EmailResult = { delivered: boolean; transport: "gmail" | "dev-log" | "none"; error?: string };

/** Messages captured when no transport is configured outside production (tests and local dev). */
export const devOutbox: EmailMessage[] = [];

type Transport = { sendMail(m: Record<string, unknown>): Promise<unknown> };
let transport: Promise<Transport> | null = null;

async function gmailTransport(user: string, pass: string): Promise<Transport> {
  const spec = "nodemailer";
  const mod = (await import(/* @vite-ignore */ spec)) as { default?: { createTransport: (o: unknown) => Transport }; createTransport?: (o: unknown) => Transport };
  const create = mod.createTransport ?? mod.default!.createTransport;
  return create({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } });
}

export async function sendEmail(msg: EmailMessage): Promise<EmailResult> {
  const user = envVar("GMAIL_USER"), pass = envVar("GMAIL_APP_PASSWORD");
  if (user && pass) {
    try {
      transport ??= gmailTransport(user, pass);
      const from = envVar("EMAIL_FROM") ?? `Tortfolio <${user}>`;
      await (await transport).sendMail({ from, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html });
      return { delivered: true, transport: "gmail" };
    } catch (e) {
      transport = null;
      console.error("[email] Gmail SMTP send failed:", e instanceof Error ? e.message : e);
      return { delivered: false, transport: "gmail", error: "Email could not be sent" };
    }
  }
  if (!isProduction()) {
    devOutbox.push(msg);
    if (devOutbox.length > 50) devOutbox.shift();
    if (envVar("VITEST") !== "true") console.info(`\n[email:dev] GMAIL_USER / GMAIL_APP_PASSWORD not set — not sent.\nTo: ${msg.to}\nSubject: ${msg.subject}\n${msg.text}\n`);
    return { delivered: false, transport: "dev-log" };
  }
  console.error("[email] No email transport configured (set GMAIL_USER and GMAIL_APP_PASSWORD).");
  return { delivered: false, transport: "none", error: "Email is not configured" };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export function linkEmail(o: { greeting: string; intro: string; cta: string; url: string; footer: string }) {
  return {
    text: `${o.greeting}\n\n${o.intro}\n\n${o.cta}: ${o.url}\n\n${o.footer}`,
    html: `<p>${esc(o.greeting)}</p><p>${esc(o.intro)}</p><p><a href="${esc(o.url)}" style="display:inline-block;padding:10px 16px;background:#3a3a3a;color:#fff;border-radius:6px;text-decoration:none">${esc(o.cta)}</a></p><p style="color:#666;font-size:12px">${esc(o.footer)}</p>`,
  };
}
