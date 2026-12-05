"use client";

import { useEffect, useState } from "react";
import { useMusdcBalance, fmtTestUsdc } from "../lib/useMusdcBalance";
import { useWalletSession } from "../lib/walletSession";

// The Predict purse beside the wallet pill, Predict only. A
// visitor who connects and buys should see what is left in the
// purse they trade from without opening a market panel: the
// mUSDC balance, in the page's plain voice, sitting in the
// header next to the wallet chip. It reads for the session's
// effective address, so a remembered wallet (lib/walletSession)
// shows its purse on a later visit with no live wallet in the
// page. With no address at all it renders nothing, and the
// header's Connect state stands exactly as it does elsewhere.

export default function PredictBalance() {
  const { address } = useWalletSession();
  const { balance } = useMusdcBalance();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted || !address || balance === null) {
    return null;
  }

  return (
    <span
      className="predict-balance num"
      title="Your Predict purse: the test USDC your connected wallet holds"
    >
      {fmtTestUsdc(balance)} test USDC
    </span>
  );
}
