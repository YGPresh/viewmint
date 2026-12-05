"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MUSDC_MINT } from "../config/predict";
import { useWalletSession } from "./walletSession";

// The one Predict purse: the connected wallet's test mUSDC
// balance, read from the chain through the page's own connection
// (the connection the wallet provider built from
// lib/rpcEndpoint). Predict trades from this purse and no other,
// so this is the only balance Predict ever shows: beside the
// wallet pill in the header and inside each trade panel near the
// amount chips. A wallet that has no mUSDC token account yet
// reads as 0, not as an error.
//
// The number refreshes on connect, on a slow 30 second poll (the
// same interval the trade panels already poll their reads on),
// and whenever a part of the page that moves the purse calls
// signalMusdcBalance: the faucet after a claim lands, and a trade
// panel after a trade or a winnings claim completes.

const MUSDC = new PublicKey(MUSDC_MINT);

const MUSDC_BALANCE_EVENT = "viewmint:musdc-balance";

export function signalMusdcBalance() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(MUSDC_BALANCE_EVENT));
  }
}

// The ruled label shape: the number with commas, then the words
// test USDC. Whole numbers carry no decimals; a fraction keeps
// up to two.
export function fmtTestUsdc(n) {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n);
}

export function useMusdcBalance() {
  const { connection } = useConnection();
  // The read keys off the session's effective address, not the
  // live wallet: a remembered address (lib/walletSession) reads
  // its purse from the chain exactly as a live wallet does,
  // because the balance is public data and needs no signature.
  const { readKey } = useWalletSession();
  // null until the first read lands, so no surface ever flashes
  // a guessed number.
  const [balance, setBalance] = useState(null);

  // One true source (Dec 4, 2026): the moment the read key
  // changes, the standing number belongs to the wallet that
  // just left, so it is cleared before the new wallet's read
  // lands. Tonight the header chip flipped to a brand new
  // wallet while the purse beside it still showed the previous
  // wallet's figure, and the two disagreed until a later read
  // caught up. A surface may show nothing for a breath; it may
  // never show one wallet's money over another wallet's name.
  const prevKeyRef = useRef(null);
  useEffect(() => {
    const k = readKey ? readKey.toBase58() : null;
    if (prevKeyRef.current !== k) {
      prevKeyRef.current = k;
      setBalance(null);
    }
  }, [readKey]);

  const refresh = useCallback(async () => {
    if (!readKey) {
      setBalance(null);
      return;
    }
    try {
      const ata = getAssociatedTokenAddressSync(MUSDC, readKey);
      const info = await connection.getAccountInfo(ata);
      if (!info) {
        // No token account yet: the purse is empty, honestly 0.
        setBalance(0);
        return;
      }
      const bal = await connection.getTokenAccountBalance(ata);
      setBalance(Number(bal.value.uiAmount));
    } catch {
      // A failed read leaves the last known number standing
      // rather than inventing a 0 the chain never said.
    }
  }, [connection, readKey]);

  // On connect, and whenever the wallet changes.
  useEffect(() => {
    refresh();
  }, [refresh]);

  // The slow poll, the same 30 seconds the trade panels use.
  useEffect(() => {
    if (!readKey) return;
    const t = setInterval(refresh, 30000);
    return () => clearInterval(t);
  }, [refresh, readKey]);

  // A faucet claim or a completed trade anywhere on the page.
  useEffect(() => {
    window.addEventListener(MUSDC_BALANCE_EVENT, refresh);
    return () => window.removeEventListener(MUSDC_BALANCE_EVENT, refresh);
  }, [refresh]);

  return { balance, refresh };
}
