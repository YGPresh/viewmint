"use client";

// The side pick handoff (Dec 4): a tap on a YES or NO box
// anywhere — the homepage hero, a featured card, a compact
// list pill — carries a side with it to that market's own
// view, where the trade panel opens with the side already
// chosen. Two carriers, following the coach card's pattern:
// a window event for a panel already mounted on this page,
// and a session entry for the panel that mounts after a
// navigation. The pick names its market, so a panel only
// ever takes a pick that was made for its own market.

const PICK_KEY = "viewmint-pick";
export const PICK_EVENT = "viewmint-pick-side";

export function raisePick(marketId, side) {
  try {
    sessionStorage.setItem(PICK_KEY, JSON.stringify({ marketId, side }));
  } catch {
    // Storage closed: the event below still serves a panel
    // mounted on this page.
  }
  try {
    window.dispatchEvent(
      new CustomEvent(PICK_EVENT, { detail: { marketId, side } })
    );
  } catch {
    // No listener: the stored pick is read on mount instead.
  }
}

export function readPick(marketId) {
  try {
    const raw = sessionStorage.getItem(PICK_KEY);
    if (!raw) return null;
    const pick = JSON.parse(raw);
    if (pick && pick.marketId === marketId && (pick.side === "yes" || pick.side === "no")) {
      return pick.side;
    }
  } catch {
    // A pick that cannot be read is no pick.
  }
  return null;
}
