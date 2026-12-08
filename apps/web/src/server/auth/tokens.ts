/**
 * 01 §4 R5 / 03 §4 R1 — opaque token helpers.
 *
 * Security tokens never leave the server in plaintext except in the cookie or
 * the one-time string handed to an operator. Only their SHA-256 digest is
 * persisted, so a database read cannot replay a session or reset code.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const RESET_CODE_LENGTH = 12;
export const RESET_CODE_TTL_MINUTES = 15;
export const RESET_CODE_TTL_MS = RESET_CODE_TTL_MINUTES * 60 * 1000;
/** Ambiguous glyphs (`0/O`, `1/I`) are omitted so a code can be read aloud. */
export const RESET_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const INBOX_RSS_TOKEN_BYTES = 32;
export const INVITE_CODE_MIN_LENGTH = 4;
export const INVITE_CODE_MAX_LENGTH = 64;

export function randomUrlSafeToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

export function constantTimeStringEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Uppercase and strip spaces/hyphens — "abcd-efgh ijkl" → "ABCDEFGHIJKL". */
export function normalizeResetCode(raw: string): string {
  return raw
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[\s-]+/gu, "");
}

export function isWellFormedResetCode(raw: string): boolean {
  const code = normalizeResetCode(raw);
  if (code.length !== RESET_CODE_LENGTH) return false;
  for (const character of code) {
    if (!RESET_CODE_ALPHABET.includes(character)) return false;
  }
  return true;
}

export function generateResetCode(): string {
  let code = "";
  for (let index = 0; index < RESET_CODE_LENGTH; index += 1) {
    code += RESET_CODE_ALPHABET[randomInt(0, RESET_CODE_ALPHABET.length)];
  }
  return code;
}

export function hashResetCode(raw: string): string {
  return sha256Hex(normalizeResetCode(raw));
}

export function generateInboxRssToken(): string {
  return randomUrlSafeToken(INBOX_RSS_TOKEN_BYTES);
}

/** Raised when the deployment cannot prove where the client IP came from. */
export const UNTRUSTED_CLIENT_IP = "untrusted";
/** Stable bucket key for every request whose client IP cannot be trusted. */
export const UNTRUSTED_IP_HASH = sha256Hex(`ps-ip:${UNTRUSTED_CLIENT_IP}`);

/**
 * M14 — `x-vercel-forwarded-for` / `x-real-ip` are trustworthy only when the
 * platform itself overwrites them. On Vercel that is `VERCEL=1`; a self-hosted
 * deployment behind its own proxy can opt in with `PS_TRUST_PROXY_IP=1` only
 * when that proxy strips client-supplied copies. Everywhere else the headers
 * are attacker-controlled, so all requests collapse into one honest,
 * rate-limited bucket instead of granting a fresh bucket per rotated header.
 */
export function isPlatformClientIpTrusted(): boolean {
  return process.env.VERCEL === "1" || process.env.PS_TRUST_PROXY_IP === "1";
}

/**
 * IP only comes from trusted platform forwarding headers (01 §4 R5).
 * Anything malformed collapses to a single bucket; the hash keeps addresses
 * out of the limiter table and out of logs.
 */
export function clientIpFromHeaders(headers: Headers): string {
  if (!isPlatformClientIpTrusted()) return UNTRUSTED_CLIENT_IP;
  const forwarded = headers.get("x-vercel-forwarded-for") ?? headers.get("x-real-ip");
  if (!forwarded) return "unknown";
  const candidate = (forwarded.split(",")[0] ?? "").trim();
  if (!/^[0-9a-fA-F:.]{3,45}$/.test(candidate)) return "unknown";
  return candidate.toLowerCase();
}

export function hashIp(ip: string): string {
  return sha256Hex(`ps-ip:${ip}`);
}
