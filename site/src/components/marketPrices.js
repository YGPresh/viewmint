"use client";

import { PublicKey } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";
import { i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk/math";
import { MUSDC_MINT, PM_AMM_PROGRAM_ID } from "../config/predict";

// The shared market price store (Fix Wave 6f, Dec 4, 2026).
//
// Before this store, every price on a page was read by its own
// component through its own client: each compact list card
// mounted its own useMarketPrice, built its own PmAmmClient and
// fired its own fetchMarket, and the homepage strip fired three
// more. A dozen independent RPC calls raced one rate limited
// test endpoint, so the prices trickled in one by one and the
// pills sat on a placeholder for about ten seconds on a fresh
// load — the first impression the post Wave 7 scan named.
//
// Now there is ONE read for the whole page: the first subscriber
// starts a loop that fetches every wanted market account in a
// single getMultipleAccountsInfo call, decodes each account
// with the sponsor coder (the same decode fetchMarket runs),
// prices it with the same reserve maths every panel uses, and
// notifies every subscriber at once. The prices arrive together
// because they are, literally, one answer. The loop refreshes
// on the panels' own 30 second rhythm and stops when the last
// subscriber leaves.

const PROGRAM_ID = new PublicKey(PM_AMM_PROGRAM_ID);
const MUSDC = new PublicKey(MUSDC_MINT);

// The same price maths the trade panels use: the live YES
// price out of the market account's own reserves.
export function priceFromAccount(m) {
  const now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  return priceFromReserves(x, y, lEff);
}

// One batched read of many market accounts: a single
// getMultipleAccountsInfo for the whole list, each account
// decoded with the sponsor's coder. An account whose decode
// fails falls back to the client's own fetchMarket for that
// one account, so a layout surprise degrades to the old read
// for one market, never to a dead page. Returns a Map of
// pda string to the decoded account.
export async function fetchMarketBatch(connection, client, pdaStrings) {
  const out = new Map();
  if (!pdaStrings || pdaStrings.length === 0) return out;
  const keys = pdaStrings.map((p) => new PublicKey(p));
  const infos = await connection.getMultipleAccountsInfo(keys);
  await Promise.all(
    pdaStrings.map(async (pda, i) => {
      const info = infos ? infos[i] : null;
      if (!info) return;
      let acct = null;
      try {
        acct = client.program.coder.accounts.decode("market", info.data);
      } catch {
        acct = null;
      }
      if (!acct) {
        try {
          acct = await client.fetchMarket(new PublicKey(pda));
        } catch {
          acct = null;
        }
      }
      if (acct) out.set(pda, acct);
    })
  );
  return out;
}

const stores = new Map(); // rpc endpoint -> store

function getStore(connection) {
  const key = connection.rpcEndpoint;
  let s = stores.get(key);
  if (!s) {
    s = {
      connection,
      client: PmAmmClient.readOnly(connection, PROGRAM_ID, MUSDC),
      wanted: new Map(), // pda string -> subscriber count
      entries: new Map(), // pda string -> { price, resolved }
      listeners: new Set(),
      timer: null,
      reading: false,
    };
    stores.set(key, s);
  }
  return s;
}

async function readAll(s) {
  if (s.reading || s.wanted.size === 0) return;
  s.reading = true;
  const genAtStart = s.gen || 0;
  try {
    const accounts = await fetchMarketBatch(
      s.connection,
      s.client,
      [...s.wanted.keys()]
    );
    let changed = false;
    for (const [pda, acct] of accounts) {
      const entry = {
        price: priceFromAccount(acct),
        resolved: Boolean(acct.resolved),
      };
      const prev = s.entries.get(pda);
      if (
        !prev ||
        prev.price !== entry.price ||
        prev.resolved !== entry.resolved
      ) {
        s.entries.set(pda, entry);
        changed = true;
      }
    }
    if (changed) {
      for (const fn of [...s.listeners]) fn();
    }
  } catch {
    // A failed cycle keeps the last reads; the next one retries.
  }
  s.reading = false;
  // Cards mount in a storm: the first subscriber starts a read
  // with only its own market wanted, and the rest join while
  // that read is in flight. If the wanted set grew during the
  // read, read again at once for the joiners instead of
  // leaving them to wait for the 30 second tick.
  if ((s.gen || 0) !== genAtStart && s.listeners.size > 0) {
    setTimeout(() => readAll(s), 0);
  }
}

// Subscribe to one market's shared price. The listener fires
// whenever any entry in the store changes; the caller reads
// its own market's entry back with getMarketPriceEntry, whose
// object identity changes only when that market's price or
// resolved flag actually moved.
export function subscribeMarketPrice(connection, pda, listener) {
  if (!connection || !pda) return () => {};
  const s = getStore(connection);
  if (!s.wanted.has(pda)) s.gen = (s.gen || 0) + 1;
  s.wanted.set(pda, (s.wanted.get(pda) || 0) + 1);
  s.listeners.add(listener);
  if (!s.timer) {
    readAll(s);
    s.timer = setInterval(() => readAll(s), 30000);
  } else if (!s.entries.has(pda)) {
    // A market that joined after the loop started reads now,
    // not at the next 30 second tick.
    readAll(s);
  }
  return () => {
    s.listeners.delete(listener);
    const n = (s.wanted.get(pda) || 1) - 1;
    if (n <= 0) s.wanted.delete(pda);
    else s.wanted.set(pda, n);
    if (s.listeners.size === 0 && s.timer) {
      clearInterval(s.timer);
      s.timer = null;
    }
  };
}

export function getMarketPriceEntry(connection, pda) {
  if (!connection || !pda) return null;
  const s = stores.get(connection.rpcEndpoint);
  if (!s) return null;
  return s.entries.get(pda) || null;
}
