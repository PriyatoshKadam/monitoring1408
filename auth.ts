// Stateless session tokens signed with HMAC-SHA256, verified via Web
// Crypto (crypto.subtle) rather than Node's crypto module — this works in
// both the Edge runtime (where middleware.ts runs) and the Node runtime
// (API routes), so the exact same functions work everywhere without a
// runtime-specific branch.
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error(
      "SESSION_SECRET is not set. Generate one with `openssl rand -hex 32` and set it as an environment variable before this app can issue or verify login sessions."
    );
  }
  return secret;
}

async function hmac(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return Buffer.from(sig).toString("base64url");
}

export async function createSessionToken(): Promise<string> {
  const issuedAt = Date.now().toString();
  const sig = await hmac(`admin.${issuedAt}`, getSecret());
  return `admin.${issuedAt}.${sig}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [user, issuedAt, sig] = parts;
  if (user !== "admin") return false;

  const issuedAtNum = Number(issuedAt);
  if (!Number.isFinite(issuedAtNum) || Date.now() - issuedAtNum > SESSION_MAX_AGE_MS) return false;

  try {
    const expected = await hmac(`${user}.${issuedAt}`, getSecret());
    // Constant-time-ish comparison — lengths are fixed (both base64url
    // HMAC-SHA256 output), so a simple loop compare doesn't leak much via
    // timing, unlike a naive === on attacker-influenced-length strings.
    if (expected.length !== sig.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) {
      diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}

// Signed OAuth state — closes a real CSRF hole: the raw siteId used to be
// passed as the state param directly, unsigned. An attacker could start
// their own OAuth flow, capture the callback, and replay a crafted
// callback that attaches their tokens to a victim's siteId. Signing state
// with a secret only this server knows means an attacker cannot produce a
// state that will verify successfully for ANY siteId, including a
// victim's, without already having the secret.
const OAUTH_STATE_MAX_AGE_MS = 10 * 60 * 1000; // 10 minutes — this flow should complete in under a minute normally

export async function signOAuthState(siteId: string): Promise<string> {
  const issuedAt = Date.now().toString();
  const payload = `${siteId}.${issuedAt}`;
  const sig = await hmac(payload, getSecret());
  return `${payload}.${sig}`;
}

export async function verifyOAuthState(state: string | undefined | null): Promise<string | null> {
  if (!state) return null;
  const parts = state.split(".");
  if (parts.length !== 3) return null;
  const [siteId, issuedAt, sig] = parts;

  const issuedAtNum = Number(issuedAt);
  if (!Number.isFinite(issuedAtNum) || Date.now() - issuedAtNum > OAUTH_STATE_MAX_AGE_MS) return null;

  try {
    const expected = await hmac(`${siteId}.${issuedAt}`, getSecret());
    if (expected.length !== sig.length) return null;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) {
      diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
    }
    return diff === 0 ? siteId : null;
  } catch {
    return null;
  }
}
