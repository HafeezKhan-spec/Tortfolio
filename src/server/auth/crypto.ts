// Cryptographic primitives on WebCrypto so they run unchanged on Node and Cloudflare Workers.
const enc = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;

export function randomBytes(n: number): Uint8Array<ArrayBuffer> { const b = new Uint8Array(n); globalThis.crypto.getRandomValues(b); return b; }
export function b64url(bytes: Uint8Array) {
  let s = ""; bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const fromB64url = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Opaque, URL-safe random token (256 bits by default). */
export const randomToken = (prefix = "", bytes = 32) => prefix + b64url(randomBytes(bytes));
export const randomId = (prefix: string) => `${prefix}_${b64url(randomBytes(9)).replace(/[-_]/g, "x")}`;

/** Tokens are stored only as SHA-256 hashes. */
export async function sha256Hex(s: string) { return hex(await subtle().digest("SHA-256", enc.encode(s))); }
/** PKCE S256 challenge: BASE64URL(SHA256(verifier)). */
export async function sha256B64url(s: string) { return b64url(new Uint8Array(await subtle().digest("SHA-256", enc.encode(s)))); }

export function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Passwords: PBKDF2-HMAC-SHA256 with a per-password 16-byte salt. 100,000 iterations is the maximum
// Cloudflare Workers allows; the iteration count is stored with the hash so it can be raised later.
const PBKDF2_ITERATIONS = 100_000;
async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await subtle().importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${b64url(salt)}$${b64url(await pbkdf2(password, salt, PBKDF2_ITERATIONS))}`;
}
export async function verifyPassword(password: string, stored: string | null | undefined) {
  if (!stored) { await pbkdf2(password, randomBytes(16), PBKDF2_ITERATIONS); return false; } // equalise timing
  const [alg, iter, salt, hash] = stored.split("$");
  if (alg !== "pbkdf2-sha256" || !iter || !salt || !hash) return false;
  return timingSafeEqual(b64url(await pbkdf2(password, fromB64url(salt), Number(iter))), hash);
}

// TOTP (RFC 6238): 6 digits, 30-second step, SHA-1, as used by common authenticator apps.
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(bytes: Uint8Array) {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Uint8Array<ArrayBuffer> {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, ""); let bits = 0, value = 0; const out: number[] = [];
  for (const c of clean) { value = (value << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
export const newTotpSecret = () => base32Encode(randomBytes(20));
export const totpStep = (nowMs = Date.now()) => Math.floor(nowMs / 30_000);

export async function totpCode(secret: string, step: number) {
  const key = await subtle().importKey("raw", base32Decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const msg = new Uint8Array(8); let s = step;
  for (let i = 7; i >= 0; i--) { msg[i] = s & 0xff; s = Math.floor(s / 256); }
  const h = new Uint8Array(await subtle().sign("HMAC", key, msg));
  const o = h[h.length - 1] & 0xf;
  const bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 1_000_000).padStart(6, "0");
}
/** Returns the matching time step (±1 step of drift), or null. */
export async function verifyTotp(secret: string, code: string, nowMs = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const now = totpStep(nowMs);
  for (const step of [now, now - 1, now + 1]) if (timingSafeEqual(await totpCode(secret, step), code)) return step;
  return null;
}
export const otpauthUrl = (secret: string, account: string, issuer = "Tortfolio") =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
