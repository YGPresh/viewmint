// The coach marks: which of the Predict instruction cards this
// browser has already dismissed. One small device record, the
// same shape of memory the terms consent keeps (a JSON object in
// localStorage, written only when something is earned). A card
// whose id stands in this record never shows again; a card that
// was merely seen and left alone is not recorded, because leaving
// is not dismissing.
//
// PredictCoach writes its own ids; SurfaceCoach (the Dec 4
// completeness wave's sibling sets for Coins, Test Trading,
// Claim and Formats) writes ids of the shape surface:<name>
// into the same store. PredictTrade never touches this store:
// it raises a window event on a buy tap and the coach decides
// whether its card is still owed.

const KEY = "viewmint-coach-v1";

function readStore() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed;
  } catch {
    return {};
  }
}

export function coachSeen(id) {
  try {
    return Boolean(readStore()[id]);
  } catch {
    return false;
  }
}

export function markCoachSeen(id) {
  try {
    const store = readStore();
    if (store[id]) return;
    store[id] = new Date().toISOString();
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Storage refused (private browsing): the card then holds
    // only in page state for this visit, as consent did before
    // its store existed.
  }
}
