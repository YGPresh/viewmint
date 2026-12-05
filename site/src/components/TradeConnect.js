"use client";

import { useConnectAction } from "../lib/useConnectAction";
import { TRADE_CONNECT_EVENT } from "../lib/signup";
import { useWalletSession } from "../lib/walletSession";

// The in place connect action for a trade slot. One wallet
// connection serves the whole site (the header carries the
// primary control); a bet surface never renders its own separate
// connect button and never shows live looking trade buttons
// while disconnected. Instead, this single action fills the
// trade slot and calls the shared connect action, the exact
// function the header Connect calls (see lib/useConnectAction),
// including the Phantom phone handoff: on a phone with no
// injected wallet it opens this page inside Phantom's browser
// instead of opening a picker that can go nowhere. The moment
// the wallet connects the slot swaps to the real trade buttons
// that live in the same component.
//
// In the remembered state (lib/walletSession: an address is
// remembered on this device but no wallet is live in the page)
// the slot is a signing handoff, not a first connect, and it
// says so: "Open in your wallet app to confirm". The tap still
// runs the same shared connect action, which carries this page
// (market anchor included) into the wallet app; the trade
// itself is signed there, and the site reads the result back
// from the chain under the remembered address.

export default function TradeConnect({ label }) {
  const connect = useConnectAction();
  const { rememberedOnly } = useWalletSession();
  const text =
    label ||
    (rememberedOnly
      ? "Open in your wallet app to confirm"
      : "Connect Wallet to Trade");

  function onClick() {
    // Announce the tap before the connect runs: the soft signup
    // ask (components/AlertsPrompt) counts a trade connect tap
    // as one of its two triggers. The announcement changes
    // nothing about the connect itself.
    try {
      window.dispatchEvent(new Event(TRADE_CONNECT_EVENT));
    } catch {}
    connect();
  }

  return (
    <button
      type="button"
      className="action connect-action"
      onClick={onClick}
    >
      {text}
    </button>
  );
}
