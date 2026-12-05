"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useWalletSession } from "./walletSession";
import { startPhantomConnect } from "./phantomLink";

// The one connect action for the whole site. The header control
// and every trade slot call this same function, so every connect
// surface behaves identically and there is exactly one global
// wallet connection behind all of them.
//
// Phone handoff: a normal phone browser holds no wallet of its
// own. What the tap does depends on what this browser already
// knows, and the wallet session (lib/walletSession) is what it
// knows:
//
// - A wallet is REMEMBERED here (its address stands in this
//   browser, read state live): the tap's job is a signature,
//   so the action opens the current page inside Phantom's own
//   browser through Phantom's browse deep link, where the live
//   wallet waits. This is the remembered state's "Open in your
//   wallet app to confirm" route, unchanged.
// - NO wallet is known here yet: the tap's job is to establish
//   the session in THIS browser, so the action runs the
//   Phantom CONNECT deep link (lib/phantomLink): Phantom
//   approves and returns the visitor to this same page in
//   this same browser, and the return writes the remembered
//   address into this browser's own storage. Before this
//   split existed, every phone connect rode the browse link,
//   so the connection and the memory both landed inside
//   Phantom's browser and Safari, where the visitor actually
//   was, kept nothing (the fault hunt of 2026-12-04).
//
// Where a wallet is already present in the page (a desktop
// extension, or the visitor is inside a wallet browser), the
// action opens the wallet picker as usual.

export function phantomBrowseUrl(href, origin) {
  return `https://phantom.app/ul/browse/${encodeURIComponent(
    href
  )}?ref=${encodeURIComponent(origin)}`;
}

export function useConnectAction() {
  const { wallets } = useWallet();
  const { setVisible } = useWalletModal();
  const session = useWalletSession();

  return function connect() {
    const ua = window.navigator.userAgent || "";
    const isPhone = /Android|iPhone|iPad|iPod/i.test(ua);
    const injected =
      wallets.some((w) => w.readyState === WalletReadyState.Installed) ||
      !!((window.phantom && window.phantom.solana) || window.solana);
    if (isPhone && !injected) {
      if (session.address) {
        window.location.href = phantomBrowseUrl(
          window.location.href,
          window.location.origin
        );
      } else {
        startPhantomConnect(window.location.href);
      }
      return;
    }
    setVisible(true);
  };
}
