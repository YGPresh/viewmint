"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import {
  getMarketPriceEntry,
  subscribeMarketPrice,
} from "./marketPrices";

// One market's live YES price for the compact list cards,
// backed since Fix Wave 6f by the shared price store
// (marketPrices.js): every card on the page subscribes to ONE
// batched read, so the whole list's prices land together in a
// single answer instead of trickling in card by card through a
// dozen competing RPC calls. The price itself is the same one
// the trade panels read, priced out of the market account's own
// reserves by the same maths.
//
// Until the first read lands the price is null and the card
// shows its loading face rather than a dead number. When a
// fresh read lands on a different price, the flash names the
// direction once, the way the trade panel's price flash does; a
// price that did not move never flashes.

export default function useMarketPrice(market) {
  const { connection } = useConnection();
  const pda =
    market && market.onChain && market.onChain.marketPda
      ? market.onChain.marketPda
      : null;

  const subscribe = useCallback(
    (cb) => subscribeMarketPrice(connection, pda, cb),
    [connection, pda]
  );
  const entry = useSyncExternalStore(
    subscribe,
    () => getMarketPriceEntry(connection, pda),
    () => null
  );

  const price = entry ? entry.price : null;
  const resolved = entry ? entry.resolved : false;

  const [flash, setFlash] = useState("");
  const prevRef = useRef(null);
  useEffect(() => {
    if (price === null) return;
    const prev = prevRef.current;
    prevRef.current = price;
    if (
      prev !== null &&
      prev !== price &&
      typeof window !== "undefined" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setFlash(price > prev ? "up" : "down");
      const t = setTimeout(() => setFlash(""), 950);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [price]);

  return { price, resolved, flash };
}
