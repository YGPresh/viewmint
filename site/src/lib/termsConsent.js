"use client";

import { useEffect, useRef, useState } from "react";

// One consent record for the whole site. A wallet agrees once, and
// that single agreement covers every surface: Predict trades, the
// test coin, the format coins and creator claims. The record is
// keyed by wallet address and carries the terms version it agreed
// to; when TERMS_VERSION moves, every wallet is asked once more,
// and only once more.
//
// Before this file, the trading tick and the creator tick kept
// separate device wide keys (viewmint-terms-test-v1 and
// viewmint-creator-terms-v1), neither of them keyed by wallet and
// neither carrying a version. An agreement already given under
// either old key is honoured once, for the first wallet seen
// after this change, and the old keys are then retired, so a
// second wallet still agrees for itself.

export const TERMS_VERSION = "terms-v1";

const KEY = "viewmint-consent-v1";
const LEGACY_KEYS = ["viewmint-terms-test-v1", "viewmint-creator-terms-v1"];

function readStore() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { wallets: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.wallets) {
      return { wallets: {} };
    }
    return parsed;
  } catch {
    return { wallets: {} };
  }
}

function writeStore(store) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Storage refused (private browsing): consent then holds only
    // in page state for this visit, as it did before.
  }
}

function retireLegacyKeys() {
  try {
    for (const k of LEGACY_KEYS) window.localStorage.removeItem(k);
  } catch {
    // Nothing to retire if storage itself is refused.
  }
}

export function hasTermsConsent(address) {
  if (!address) return false;
  const store = readStore();
  const rec = store.wallets[address];
  if (rec && rec.v === TERMS_VERSION) return true;
  // Migration, once: an agreement given under either old device
  // wide key counts for the wallet now in use, recorded against
  // that wallet at the current version.
  try {
    for (const k of LEGACY_KEYS) {
      if (window.localStorage.getItem(k) === "yes") {
        store.wallets[address] = {
          v: TERMS_VERSION,
          at: new Date().toISOString(),
          migratedFrom: k,
        };
        writeStore(store);
        retireLegacyKeys();
        return true;
      }
    }
  } catch {
    // Fall through: no stored agreement found.
  }
  return false;
}

export function recordTermsConsent(address) {
  if (!address) return;
  const store = readStore();
  store.wallets[address] = {
    v: TERMS_VERSION,
    at: new Date().toISOString(),
  };
  writeStore(store);
  retireLegacyKeys();
}

export function removeTermsConsent(address) {
  if (!address) return;
  const store = readStore();
  delete store.wallets[address];
  writeStore(store);
  retireLegacyKeys();
}

// Shared hook behind both tick components. Pass the connected
// wallet address (or null). The tick a visitor makes before the
// wallet connects is held in page state and bound to the wallet
// when it connects in the same session.
export function useTermsConsent(address) {
  const [accepted, setAcceptedState] = useState(false);
  const tickedRef = useRef(false);
  useEffect(() => {
    if (!address) {
      setAcceptedState(tickedRef.current);
      return;
    }
    if (hasTermsConsent(address)) {
      tickedRef.current = true;
      setAcceptedState(true);
      return;
    }
    if (tickedRef.current) {
      recordTermsConsent(address);
      setAcceptedState(true);
      return;
    }
    setAcceptedState(false);
  }, [address]);
  const set = (v) => {
    tickedRef.current = v;
    setAcceptedState(v);
    if (!address) return;
    if (v) recordTermsConsent(address);
    else removeTermsConsent(address);
  };
  return [accepted, set];
}
