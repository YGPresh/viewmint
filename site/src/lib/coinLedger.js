"use client";

// The coin fill ledger's browser side (Dec 7, 2026, item 18):
// the Predict fill ledger's sibling for coin trades. A coin
// trade panel that settles a trade records the fill here
// (coin, side, amount in, amount out, transaction), through
// the same intake store the Predict fills write to, and My
// Positions reads the same wallet's coin fills back, so a
// coin row can state what was put in. Before this ledger no
// panel recorded a coin trade anywhere the Positions page
// could read, so every coin row stood on Not recorded.

export function recordCoinFill(fill) {
  try {
    fetch("/api/trades/coin-record", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(fill),
      keepalive: true,
    }).catch(() => {
      // The ledger is a record, not a gate: a failed write
      // leaves the trade standing, and the Positions page's
      // chain backfill rebuilds the fill from the confirmed
      // transaction itself.
    });
  } catch {
    // No fetch at all: same answer as above.
  }
}

export async function recordCoinFillAsync(fill) {
  try {
    const res = await fetch("/api/trades/coin-record", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(fill),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchCoinFillHistory(address) {
  if (!address) return [];
  try {
    const res = await fetch(
      `/api/trades/coin-history?wallet=${encodeURIComponent(address)}`
    );
    if (!res.ok) return [];
    const body = await res.json().catch(() => null);
    return body && Array.isArray(body.fills) ? body.fills : [];
  } catch {
    return [];
  }
}
