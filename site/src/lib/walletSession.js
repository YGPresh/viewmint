"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";

// The wallet session: the site remembers a connected wallet's
// ADDRESS on this device and browser, and, when the connection
// was made through the Phantom deep link (lib/phantomLink),
// the protocol's session token and Phantom's encryption
// public key beside it. That token is a revocable permission
// slip, not a key: it names this browser as an approved
// caller, it lives only in this browser's local storage,
// Phantom can revoke it at any time, and it signs nothing —
// every trade still needs the visitor's own approval tap
// inside Phantom. It exists so a trade built in a plain
// browser (Safari above all) can be handed to Phantom through
// the signAndSendTransaction deep link and sent by Phantom
// itself, instead of the page having no signing road at all.
//
// Why this exists. Until now every personal read on the site
// keyed off the wallet adapter's live publicKey. That key exists
// only while a wallet is actually attached to the page: inside
// Phantom's own browser the adapter's silent restore brings it
// back, but in a normal phone browser (Safari above all) there
// is no wallet in the page at all, so the header fell back to
// Connect, the balances vanished and My Positions rendered
// nothing, even though everything those surfaces show is public
// chain data that needs no wallet to read. The visitor had to
// re enter Phantom for so much as a balance check.
//
// The pattern now: connect once, anywhere, and the address is
// remembered here (localStorage, the same storage family the
// terms consent record uses). Later visits in the same browser
// restore a READ state from the remembered address alone: the
// header shows whose wallet this is, balances and positions are
// read from the chain for that address through the site's own
// RPC path, and no wallet is called. Signing never happens from
// a remembered address: a trade tap in that state hands off to
// the wallet app for the one signature, exactly the deep link
// route the connect action already drives. No private keys, no
// signing in the site, nothing custodial: an address is public
// data, and the wallet still signs everything.

const KEY = "viewmint-wallet-v1";
export const WALLET_SESSION_EVENT = "viewmint:wallet-session";

function notify() {
  try {
    window.dispatchEvent(new Event(WALLET_SESSION_EVENT));
  } catch {
    // No window, no listeners: nothing to notify.
  }
}

export function readRememberedSession() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const addr = parsed && typeof parsed.address === "string" ? parsed.address : null;
    if (!addr) return null;
    // A stored value that is not a real address is no session.
    new PublicKey(addr);
    return {
      address: addr,
      phantomSession:
        typeof parsed.phantomSession === "string" ? parsed.phantomSession : null,
      phantomPublicKey:
        typeof parsed.phantomPublicKey === "string"
          ? parsed.phantomPublicKey
          : null,
      dappPublicKey:
        typeof parsed.dappPublicKey === "string" ? parsed.dappPublicKey : null,
    };
  } catch {
    return null;
  }
}

export function readRememberedAddress() {
  const session = readRememberedSession();
  return session ? session.address : null;
}

export function rememberWalletAddress(address) {
  if (!address) return;
  try {
    // The same address standing already keeps whatever
    // permission slip the record carries; a live adapter
    // connect must never wipe the deep link credentials the
    // Safari signing road depends on.
    if (readRememberedAddress() === address) return;
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ address, at: new Date().toISOString() })
    );
    notify();
  } catch {
    // Storage refused (private browsing): the live connection
    // still works for this visit; nothing is remembered.
  }
}

// The deep link connect's write: the address plus the
// protocol's session token and Phantom's encryption public
// key, the two values the signAndSendTransaction round trip
// needs. Called only by lib/phantomLink when a connect return
// settles, never by the live adapter path (which holds no
// token to store).
export function rememberWalletSession({ address, session, phantomPublicKey, dappPublicKey }) {
  if (!address) return;
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        address,
        phantomSession: session || null,
        phantomPublicKey: phantomPublicKey || null,
        dappPublicKey: dappPublicKey || null,
        at: new Date().toISOString(),
      })
    );
    notify();
  } catch {
    // Storage refused: the visit still reads as connected
    // through the live state; nothing is remembered.
  }
}

// Drop only the permission slip, keeping the remembered
// address: used when Phantom answers a sign request with a
// session error, which marks the stored token as dead. The
// next trade tap then asks for a fresh connect (which mints
// a fresh slip) instead of failing the same way forever.
export function forgetPhantomLinkCredentials() {
  try {
    const existing = readRememberedSession();
    if (!existing) return;
    if (!existing.phantomSession && !existing.phantomPublicKey) return;
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        address: existing.address,
        at: new Date().toISOString(),
      })
    );
    notify();
  } catch {
    // Nothing to drop if storage itself is refused.
  }
}

export function forgetWalletAddress() {
  try {
    window.localStorage.removeItem(KEY);
    notify();
  } catch {
    // Nothing to forget if storage itself is refused.
  }
}

// Mounted inside the wallet providers: the moment a wallet is
// live, its address joins the remembered session, so the very
// first connect anywhere seeds every later read state.
export function useWalletSessionKeeper() {
  const { publicKey, connected } = useWallet();
  useEffect(() => {
    if (connected && publicKey) {
      rememberWalletAddress(publicKey.toBase58());
    }
  }, [connected, publicKey]);
}

// The one session hook every personal surface reads through.
// live: a wallet is attached to this page right now.
// rememberedOnly: no live wallet, but an address is remembered;
//   reads work, signing must hand off to the wallet app.
// address: the effective address (live first, remembered second).
// readKey: that address as a PublicKey, for chain reads.
// phantomSession / phantomPublicKey: the deep link permission
//   slip stored beside the remembered address, exposed only
//   when the record's address is the effective address; the
//   Safari signing road (lib/phantomLink) reads them.
export function useWalletSession() {
  const { publicKey, connected } = useWallet();
  const [record, setRecord] = useState(null);

  useEffect(() => {
    const sync = () => setRecord(readRememberedSession());
    sync();
    window.addEventListener(WALLET_SESSION_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(WALLET_SESSION_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const liveAddress =
    connected && publicKey ? publicKey.toBase58() : null;
  const remembered = record ? record.address : null;
  const address = liveAddress || remembered;
  const readKey = useMemo(() => {
    if (!address) return null;
    try {
      return new PublicKey(address);
    } catch {
      return null;
    }
  }, [address]);

  const forget = useCallback(() => {
    forgetWalletAddress();
    setRecord(null);
  }, []);

  const slipStands = !!record && record.address === address;

  return {
    live: !!liveAddress,
    rememberedOnly: !liveAddress && !!remembered,
    address,
    readKey,
    phantomSession: slipStands ? record.phantomSession : null,
    phantomPublicKey: slipStands ? record.phantomPublicKey : null,
    forget,
  };
}
