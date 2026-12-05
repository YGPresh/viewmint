"use client";

import Link from "next/link";
import { useTermsConsent } from "../lib/termsConsent";

// The trading terms tick. One acceptance per wallet, held in the
// shared consent record (lib/termsConsent), covers every trade
// surface: the test coin, the format coins and Predict, and the
// creator claim as well. A wallet that has already agreed sees
// the settled line instead of the box, and nothing gates its
// trades again until the terms version changes.

export function useTermsAccepted(walletAddress) {
  return useTermsConsent(walletAddress);
}

export default function TermsTick({ accepted, onChange }) {
  if (accepted) {
    return (
      <p className="terms-tick settled">
        <span>
          You have accepted the{" "}
          <Link href="/terms" target="_blank">
            ViewMint terms
          </Link>{" "}
          for test phase trading with this wallet.
        </span>
      </p>
    );
  }
  return (
    <label className="terms-tick">
      <input
        type="checkbox"
        checked={accepted}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        I have read and accept the{" "}
        <Link href="/terms" target="_blank">
          ViewMint terms
        </Link>{" "}
        for test phase trading. Test money only, and I can lose what I
        trade.
      </span>
    </label>
  );
}
