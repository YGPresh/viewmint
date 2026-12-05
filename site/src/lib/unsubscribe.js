// The leave link token for alert signups. Stateless on purpose,
// like the claim phrase: the token for an address is an HMAC over
// the address itself, so the server can re-derive and check it at
// leave time without storing anything per person. Only someone
// holding the link from an email we sent can leave that address;
// the link names one address and can touch no other.
//
// The HMAC needs UNSUBSCRIBE_SECRET on the server, with
// INTAKE_PHRASE_SECRET as its stand in when only that one is set.
// There is no fixed fallback salt: with neither secret set, token
// generation refuses and token checks answer not valid, so no
// leave link can ever be derived from a string standing in
// source. Changing the secret later invalidates links already
// sent, so set it once before the first alert email goes out and
// keep it.

import { createHmac, timingSafeEqual } from "node:crypto";

function secret() {
  return (
    process.env.UNSUBSCRIBE_SECRET ||
    process.env.INTAKE_PHRASE_SECRET ||
    null
  );
}

export function normaliseEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function unsubscribeToken(email) {
  const s = secret();
  if (!s) {
    throw new Error(
      "UNSUBSCRIBE_SECRET is not set; leave link tokens are not issued."
    );
  }
  return createHmac("sha256", s)
    .update(normaliseEmail(email))
    .digest("hex")
    .slice(0, 32);
}

export function isValidUnsubscribeToken(email, token) {
  const addr = normaliseEmail(email);
  const given = typeof token === "string" ? token.trim() : "";
  if (!addr || !given) return false;
  if (!secret()) return false;
  const expected = unsubscribeToken(addr);
  if (given.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  } catch {
    return false;
  }
}

// The path a future alert email carries for this address.
export function unsubscribePath(email) {
  const addr = normaliseEmail(email);
  return `/unsubscribe?e=${encodeURIComponent(addr)}&t=${unsubscribeToken(addr)}`;
}
