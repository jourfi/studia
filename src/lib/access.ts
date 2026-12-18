/* The password at the door. Set STUDIA_PASSWORD in .env.local; without it, Studia is open.
   Unlocking sets a cookie holding a keyed hash of the password (never the password itself),
   checked by src/proxy.ts on every request. */

export const ACCESS_COOKIE = "studia_access";
/** Asked once per browser: the cookie lasts a year. */
export const ACCESS_MAX_AGE = 60 * 60 * 24 * 365;

export const accessPassword = () => process.env.STUDIA_PASSWORD || null;

/** What the cookie must hold: HMAC-SHA256 of a fixed label, keyed by the password. */
export async function accessToken(password: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("studia-access-v1"));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares without leaking where the strings differ. */
export function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
