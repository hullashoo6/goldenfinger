/**
 * Sign in with Google (OAuth 2.0 authorization code flow with PKCE and a state cookie).
 * On only when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set (docs/deployment: "Google sign-in").
 * The ID token comes straight from Google's token endpoint over TLS in exchange for a one-time code, so it is
 * trusted without a separate signature check (as Google's OpenID Connect guide allows); issuer, audience, expiry
 * and email_verified are still checked. This file and billing.ts are the only places allowed to call fetch, and
 * only fixed provider hosts.
 */
import { base64url, randomToken } from "../lib/crypto.ts";
import type { Bindings } from "./config.ts";

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

export const googleEnabled = (b: Bindings): boolean => Boolean(b.GOOGLE_CLIENT_ID && b.GOOGLE_CLIENT_SECRET);
export const googleRedirectUri = (b: Bindings) => `${b.CONTROL_ORIGIN}/auth/google/callback`;

/** A fresh state value and PKCE pair for one sign-in attempt. */
export async function googleStart(b: Bindings): Promise<{ url: string; state: string; verifier: string }> {
  const state = randomToken(24);
  const verifier = randomToken(48);
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const q = new URLSearchParams({
    client_id: b.GOOGLE_CLIENT_ID as string, redirect_uri: googleRedirectUri(b), response_type: "code", scope: "openid email profile",
    state, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account",
  });
  return { url: `${GOOGLE_AUTH_URL}?${q.toString()}`, state, verifier };
}

type Exchange = (b: Bindings, code: string, verifier: string) => Promise<{ id_token?: string }>;
const realExchange: Exchange = async (b, code, verifier) => {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: b.GOOGLE_CLIENT_ID as string, client_secret: b.GOOGLE_CLIENT_SECRET as string, redirect_uri: googleRedirectUri(b), grant_type: "authorization_code", code_verifier: verifier }),
  });
  if (!res.ok) throw new Error(`google token exchange failed: HTTP ${res.status}`);
  return (await res.json()) as { id_token?: string };
};
let exchange: Exchange = realExchange;
/** Tests replace the network call to Google's token endpoint. */
export const googleTesting = { setExchange: (fn: Exchange) => { exchange = fn; }, reset: () => { exchange = realExchange; } };

/** Exchanges the code and returns the verified Google account's email, or null when anything does not check out. */
export async function googleIdentity(b: Bindings, code: string, verifier: string, now = Date.now()): Promise<{ email: string; sub: string } | null> {
  const tok = await exchange(b, code, verifier);
  const part = tok.id_token?.split(".")[1];
  if (!part) return null;
  let claims: { iss?: string; aud?: string; exp?: number; email?: string; email_verified?: boolean | string; sub?: string };
  try {
    claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=")), (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
  const issOk = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  const verified = claims.email_verified === true || claims.email_verified === "true";
  if (!issOk || claims.aud !== b.GOOGLE_CLIENT_ID || !claims.exp || claims.exp * 1000 < now || !verified || !claims.email || !claims.sub) return null;
  return { email: claims.email.toLowerCase(), sub: claims.sub };
}
