"use client";

// The Predict fill ledger's browser side. A trade panel that
// settles a trade records the fill here (market, side, amount,
// price, transaction), through the same intake store the
// submissions, claims and signups already write to, and My
// Positions reads the same wallet's fills back for its history.
//
// Recording is best effort and silent: the trade itself is the
// chain's business and never waits on this write. A fill that
// cannot be recorded is simply absent from the history — the
// history never invents one to fill the gap, and it starts at
// the first fill that truly recorded.

export function recordFill(fill) {
  try {
    fetch("/api/trades/record", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(fill),
      keepalive: true,
    }).catch(() => {
      // The ledger is a record, not a gate: a failed write
      // leaves the trade standing and the history shorter.
    });
  } catch {
    // No fetch at all: same answer as above.
  }
}

// The awaited form (Dec 7, 2026, item 18): the Positions
// backfill posts rebuilt fills one by one and needs to
// know each one landed before it reads the ledger back.
export async function recordFillAsync(fill) {
  try {
    const res = await fetch("/api/trades/record", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(fill),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchFillHistory(address) {
  if (!address) return [];
  try {
    const res = await fetch(
      `/api/trades/history?wallet=${encodeURIComponent(address)}`
    );
    if (!res.ok) return [];
    const body = await res.json().catch(() => null);
    return body && Array.isArray(body.fills) ? body.fills : [];
  } catch {
    return [];
  }
}
