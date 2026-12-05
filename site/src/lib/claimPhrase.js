// The claim code phrase. Stateless on purpose: the phrase for a
// channel is derived from the channel ID and the day, so the server
// can re-derive the valid phrases at check time without storing
// anything. Only the channel's owner can place the phrase in the
// channel description, which is what makes it a proof of control.
// The derivation needs INTAKE_PHRASE_SECRET on the server. There
// is no fallback salt: with the secret unset, phrase generation
// refuses and phrase checks answer not valid, so a phrase nobody
// can predict is never issued from a string standing in source.
// Every claim is human reviewed before anything is granted.

import { createHash } from "node:crypto";

function salt() {
  return process.env.INTAKE_PHRASE_SECRET || null;
}

function dayStamp(offsetDays = 0) {
  const d = new Date(Date.now() - offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

export function phraseFor(channelId, offsetDays = 0) {
  const s = salt();
  if (!s) {
    throw new Error(
      "INTAKE_PHRASE_SECRET is not set; claim phrases are not issued."
    );
  }
  const h = createHash("sha256")
    .update(`${s}:${channelId}:${dayStamp(offsetDays)}`)
    .digest("hex");
  return `viewmint-claim-${h.slice(0, 4)}-${h.slice(4, 8)}`;
}

// Phrases accepted today: today's and the previous six days, so a
// creator who places the code and comes back later in the week is
// not locked out. With the secret unset the accepted set is empty.
export function validPhrases(channelId) {
  if (!salt()) return [];
  const out = [];
  for (let i = 0; i < 7; i++) out.push(phraseFor(channelId, i));
  return out;
}

export function isValidPhrase(channelId, phrase) {
  if (!salt()) return false;
  return validPhrases(channelId).includes((phrase || "").trim());
}
