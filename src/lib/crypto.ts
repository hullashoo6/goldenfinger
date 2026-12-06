/**
 * Thin wrappers over Web Crypto (available in Cloudflare Workers and Node >= 20).
 * No custom primitives: SHA-256, HMAC-SHA-256 and PBKDF2-SHA-256 only.
 */
const enc = new TextEncoder();

export function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64url(s: string): Uint8Array {
  const padded = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

/** High-entropy URL-safe token (default 32 bytes = 256 bits). */
export function randomToken(bytes = 32): string {
  return base64url(randomBytes(bytes));
}

const ID_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz"; // Crockford-style base32 (32 symbols, so b % 32 is unbiased)
export function randomId(prefix: string, length = 20): string {
  const bytes = randomBytes(length);
  let out = "";
  for (const b of bytes) out += ID_ALPHABET[b % 32];
  return `${prefix}_${out}`;
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data = typeof input === "string" ? enc.encode(input) : input;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret) as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function hmacSign(secret: string, message: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(message) as BufferSource);
  return base64url(new Uint8Array(sig));
}

/** Constant-time verification via crypto.subtle.verify. */
export async function hmacVerify(secret: string, message: string, signature: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(signature)) return false;
  return crypto.subtle.verify("HMAC", await hmacKey(secret), fromBase64url(signature) as BufferSource, enc.encode(message) as BufferSource);
}

/**
 * Password hashing with PBKDF2-SHA-256. Cloudflare Workers caps PBKDF2 at 100,000 iterations,
 * which is below the current OWASP recommendation for PBKDF2 (see docs/security/threat-model.md).
 */
export const PBKDF2_ITERATIONS = 100_000;

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = randomBytes(16);
  const hash = await pbkdf2(password, salt, iterations);
  return `pbkdf2_sha256$${iterations}$${base64url(salt)}$${base64url(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, saltB64, hashB64] = stored.split("$");
  if (scheme !== "pbkdf2_sha256" || !iter || !saltB64 || !hashB64) return false;
  const expected = fromBase64url(hashB64);
  const actual = await pbkdf2(password, fromBase64url(saltB64), Number(iter));
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= (actual[i] as number) ^ (expected[i] as number);
  return diff === 0;
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password) as BufferSource, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

/** Deterministic JSON with sorted object keys, used for content hashing. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v === undefined ? null : v)).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}
