"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMusdcBalance, fmtTestUsdc } from "../lib/useMusdcBalance";
import { useWalletSession } from "../lib/walletSession";

// The header's balance pill (finding 56, Dec 6, 2026; the
// balance twice law's header half, Tear Down Pass 6.3/6.4):
// a connected visitor's standing, carried in the header on
// every surface — his test USDC figure, read by the house
// purse hook (lib/useMusdcBalance) for the session's
// effective address, so a remembered wallet shows its purse
// exactly as a live one does. The pill is a door to
// Positions and reads as one: the whole pill is one target,
// a Link, never a dead label standing beside the wallet
// chip. Signed out, or before the first read lands, it
// renders nothing and the header's Connect action stands
// alone — a balance is never guessed.

export default function HeaderBalance() {
  const { address } = useWalletSession();
  const { balance } = useMusdcBalance();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  // While a wallet stands, the header carries the
  // wallet-on mark so the phone dress (globals.css) can
  // price the connected row to fit: brand mark, bell,
  // balance pill and address chip on one line.
  useEffect(() => {
    const head = document.querySelector(".site-head");
    if (!head) return undefined;
    head.classList.toggle("wallet-on", !!address);
    return () => head.classList.remove("wallet-on");
  }, [address]);

  if (!mounted || !address || balance === null) {
    return null;
  }

  return (
    <Link
      href="/positions"
      className="predict-balance header-balance num"
      title="Your balance: the test USDC your wallet holds. Opens your positions."
    >
      {/* One text run (Index wave task 3, Dec 6, 2026): the
          figure and its unit stood as two flex children with
          a JSX space between them, and the flex pill ate the
          space — the header read "6,760test USDC". One run
          cannot lose its space. */}
      <span className="hb-figure">{`${fmtTestUsdc(balance)} test USDC`}</span>
    </Link>
  );
}
