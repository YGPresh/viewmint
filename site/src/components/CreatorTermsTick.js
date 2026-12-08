"use client";

import Link from "next/link";
import { useTermsConsent } from "../lib/termsConsent";

// The Creator Terms tick for claims. The words are Part B of the
// terms, the creator agreement, and the claim record itself still
// carries the acceptance. The consent behind it is the same
// shared record the trading tick writes (lib/termsConsent): a
// wallet that agreed at any trade surface is not asked again
// here, and a wallet whose first agreement happens here is not
// asked again at the trade surfaces. A wallet that has not
// agreed yet still meets the tick here first.
// The terms links carry no target="_blank" (Wave B, Dec 5,
// 2026): phone in app browsers give a blank target tap no
// window to open and swallow it, the house finding recorded
// in SiteHead.js, so the Terms open in place like the
// Telegram link does.

export function useCreatorTermsAccepted(walletAddress) {
  return useTermsConsent(walletAddress);
}

export default function CreatorTermsTick({ accepted, onChange }) {
  if (accepted) {
    return (
      <p className="terms-tick settled">
        <span>
          You have accepted the{" "}
          <Link href="/terms">
            ViewMint Creator Terms (Part B)
          </Link>{" "}
          with this wallet.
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
        <Link href="/terms">
          ViewMint Creator Terms (Part B)
        </Link>
        : claiming links my wallet to the page as creator of record,
        the creator allocation stays locked as the terms describe,
        and no fee income is promised.
      </span>
    </label>
  );
}
