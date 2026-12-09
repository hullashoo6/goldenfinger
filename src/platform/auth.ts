import { hashPassword, randomId, randomToken, sha256Hex, verifyPassword } from "../lib/crypto.ts";
import type { Db } from "../lib/db.ts";
import { AppError } from "./config.ts";
import type { PlanId } from "./entitlements.ts";

/** Who is acting. Every protected resource is checked against principal.workspace_id. */
export interface Principal {
  kind: "user" | "anonymous" | "api_key";
  workspace_id: string;
  plan: PlanId;
  user_id: string | null;
  email: string | null;
  api_key_id: string | null;
  scopes: string[];
  csrf: string | null;
}

export const SESSION_TTL_MS = 14 * 24 * 3600 * 1000;
export const ANON_TTL_MS = 3 * 24 * 3600 * 1000;
export const API_SCOPES = ["runs:read", "runs:write"] as const;

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export async function signup(db: Db, emailRaw: string, password: string): Promise<{ user_id: string; token: string }> {
  const email = emailRaw.trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) throw new AppError(400, "invalid_email", "Enter a valid email address.");
  if (password.length < 10 || password.length > 200) throw new AppError(400, "weak_password", "Use a password of at least 10 characters.");
  const exists = await db.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (exists) throw new AppError(409, "email_taken", "An account with this email already exists. Try signing in.");
  const now = Date.now();
  const userId = randomId("usr");
  const wsId = randomId("ws");
  const hash = await hashPassword(password);
  try {
    await db.batch([
      db.prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)").bind(userId, email, hash, now),
      db.prepare("INSERT INTO workspaces (id, name, kind, plan, anon_token_hash, created_at, last_seen_at) VALUES (?, ?, 'user', 'free', NULL, ?, ?)").bind(wsId, "Personal workspace", now, now),
      db.prepare("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, 'owner')").bind(wsId, userId),
    ]);
  } catch {
    throw new AppError(409, "email_taken", "An account with this email already exists. Try signing in.");
  }
  return { user_id: userId, token: await createSession(db, userId) };
}

/** Password hash stored for accounts created through Google: no password can ever match it. */
export const OAUTH_ONLY_HASH = "oauth$google";

/**
 * Sign in with a provider-verified email (Google). An existing account with the same email signs in (Google has
 * verified the address); otherwise a new account and personal workspace are created with no usable password.
 */
export async function oauthSignIn(db: Db, emailRaw: string): Promise<{ token: string; created: boolean }> {
  const email = emailRaw.trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) throw new AppError(400, "invalid_email", "Google did not give us a usable email address.");
  const existing = await db.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: string }>();
  if (existing) return { token: await createSession(db, existing.id), created: false };
  const now = Date.now();
  const userId = randomId("usr");
  const wsId = randomId("ws");
  try {
    await db.batch([
      db.prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)").bind(userId, email, OAUTH_ONLY_HASH, now),
      db.prepare("INSERT INTO workspaces (id, name, kind, plan, anon_token_hash, created_at, last_seen_at) VALUES (?, ?, 'user', 'free', NULL, ?, ?)").bind(wsId, "Personal workspace", now, now),
      db.prepare("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, 'owner')").bind(wsId, userId),
    ]);
  } catch {
    // Created concurrently by another request: sign in to that account instead.
    const again = await db.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: string }>();
    if (!again) throw new AppError(500, "internal_error", "Could not create the account. Please try again.");
    return { token: await createSession(db, again.id), created: false };
  }
  return { token: await createSession(db, userId), created: true };
}

const DUMMY_HASH = "pbkdf2_sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export async function login(db: Db, emailRaw: string, password: string): Promise<string | null> {
  const email = emailRaw.trim().toLowerCase();
  const user = await db.prepare("SELECT id, password_hash FROM users WHERE email = ?").bind(email).first<{ id: string; password_hash: string }>();
  const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH); // equalize timing for unknown emails
  if (!user || !ok) return null;
  return createSession(db, user.id);
}

export async function createSession(db: Db, userId: string): Promise<string> {
  const token = randomToken(32);
  const now = Date.now();
  await db.prepare("INSERT INTO sessions (token_hash, user_id, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256Hex(token), userId, randomToken(24), now, now + SESSION_TTL_MS).run();
  return token;
}

export async function sessionPrincipal(db: Db, token: string): Promise<Principal | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const row = await db.prepare(
    `SELECT s.user_id, s.csrf_token, u.email, w.id AS workspace_id, w.plan FROM sessions s
     JOIN users u ON u.id = s.user_id JOIN workspace_members m ON m.user_id = u.id AND m.role = 'owner' JOIN workspaces w ON w.id = m.workspace_id
     WHERE s.token_hash = ? AND s.expires_at > ? LIMIT 1`,
  ).bind(await sha256Hex(token), Date.now()).first<{ user_id: string; csrf_token: string; email: string; workspace_id: string; plan: PlanId }>();
  if (!row) return null;
  return { kind: "user", workspace_id: row.workspace_id, plan: row.plan, user_id: row.user_id, email: row.email, api_key_id: null, scopes: ["runs:read", "runs:write"], csrf: row.csrf_token };
}

export async function logout(db: Db, token: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
}

/** Anonymous demo workspace bound to an opaque cookie. Strict quotas apply (see entitlements). */
export async function anonPrincipal(db: Db, token: string | null, create: boolean): Promise<{ principal: Principal; token: string } | null> {
  const now = Date.now();
  if (token && /^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    const h = await sha256Hex(token);
    const ws = await db.prepare("SELECT id, last_seen_at FROM workspaces WHERE anon_token_hash = ? AND kind = 'anonymous'").bind(h).first<{ id: string; last_seen_at: number }>();
    if (ws && ws.last_seen_at > now - ANON_TTL_MS) {
      if (ws.last_seen_at < now - 3600_000) await db.prepare("UPDATE workspaces SET last_seen_at = ? WHERE id = ?").bind(now, ws.id).run();
      return { token, principal: { kind: "anonymous", workspace_id: ws.id, plan: "anonymous", user_id: null, email: null, api_key_id: null, scopes: ["runs:read", "runs:write"], csrf: (await sha256Hex(`csrf:${token}`)).slice(0, 32) } };
    }
  }
  if (!create) return null;
  const fresh = randomToken(32);
  const id = randomId("ws");
  await db.prepare("INSERT INTO workspaces (id, name, kind, plan, anon_token_hash, created_at, last_seen_at) VALUES (?, 'Anonymous demo', 'anonymous', 'anonymous', ?, ?, ?)")
    .bind(id, await sha256Hex(fresh), now, now).run();
  return { token: fresh, principal: { kind: "anonymous", workspace_id: id, plan: "anonymous", user_id: null, email: null, api_key_id: null, scopes: ["runs:read", "runs:write"], csrf: (await sha256Hex(`csrf:${fresh}`)).slice(0, 32) } };
}

// ---------------------------------------------------------------- API keys (stored only as SHA-256 hashes)
export async function createApiKey(db: Db, workspaceId: string, name: string, scopes: string[] = [...API_SCOPES]) {
  const clean = name.trim().slice(0, 60) || "API key";
  const count = await db.prepare("SELECT COUNT(*) AS n FROM api_keys WHERE workspace_id = ? AND revoked_at IS NULL").bind(workspaceId).first<{ n: number }>();
  if ((count?.n ?? 0) >= 10) throw new AppError(409, "too_many_keys", "Revoke an existing key before creating more than 10.");
  for (const s of scopes) if (!(API_SCOPES as readonly string[]).includes(s)) throw new AppError(400, "invalid_scope", `Unknown scope ${s}.`);
  const secret = `gf_live_${randomToken(24)}`;
  const id = randomId("key");
  await db.prepare("INSERT INTO api_keys (id, workspace_id, name, prefix, key_hash, scopes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, workspaceId, clean, secret.slice(0, 14), await sha256Hex(secret), scopes.join(" "), Date.now()).run();
  return { id, name: clean, prefix: secret.slice(0, 14), secret, scopes };
}

export async function apiKeyPrincipal(db: Db, secret: string): Promise<Principal | null> {
  if (!/^gf_live_[A-Za-z0-9_-]{30,40}$/.test(secret)) return null;
  const row = await db.prepare(
    `SELECT k.id, k.workspace_id, k.scopes, k.last_used_at, w.plan FROM api_keys k JOIN workspaces w ON w.id = k.workspace_id
     WHERE k.key_hash = ? AND k.revoked_at IS NULL`,
  ).bind(await sha256Hex(secret)).first<{ id: string; workspace_id: string; scopes: string; last_used_at: number | null; plan: PlanId }>();
  if (!row) return null;
  const now = Date.now();
  if (!row.last_used_at || row.last_used_at < now - 300_000) await db.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").bind(now, row.id).run();
  return { kind: "api_key", workspace_id: row.workspace_id, plan: row.plan, user_id: null, email: null, api_key_id: row.id, scopes: row.scopes.split(" "), csrf: null };
}

export async function listApiKeys(db: Db, workspaceId: string) {
  return (await db.prepare("SELECT id, name, prefix, scopes, created_at, last_used_at, revoked_at FROM api_keys WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 50").bind(workspaceId).all<{ id: string; name: string; prefix: string; scopes: string; created_at: number; last_used_at: number | null; revoked_at: number | null }>()).results;
}

export async function revokeApiKey(db: Db, workspaceId: string, keyId: string): Promise<boolean> {
  const r = await db.prepare("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND revoked_at IS NULL").bind(Date.now(), keyId, workspaceId).run();
  return r.meta.changes > 0;
}

/** Deletes the user, their owned workspaces and (by cascade) all runs, evidence, reports and keys. */
export async function deleteAccount(db: Db, userId: string): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM workspaces WHERE id IN (SELECT workspace_id FROM workspace_members WHERE user_id = ? AND role = 'owner')").bind(userId),
    db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId),
    db.prepare("DELETE FROM users WHERE id = ?").bind(userId),
  ]);
}
