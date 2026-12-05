"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useConnectAction } from "../lib/useConnectAction";
import { useWalletSession } from "../lib/walletSession";

// The one wallet connection for the whole site, living in the
// header. Connection state is global (the providers sit in the
// root layout), so connecting here connects every page and every
// trade panel at once. The control is styled in the site's own
// design system: disconnected it reads Connect; connected it
// shows the wallet's short address with a disconnect option in
// its menu. No card anywhere renders its own connect button.
//
// The click itself is the shared connect action (see
// lib/useConnectAction): the same function every trade slot
// calls, including the Phantom phone handoff, so every connect
// surface on the site behaves identically.
//
// The remembered session (lib/walletSession) adds a third state
// between those two: a wallet that connected once on this
// browser is remembered by address, so a later visit with no
// live wallet (Safari, say) still shows whose wallet this is
// and reads its balances and positions from the chain. That
// state is honest about what it is: the chip carries a hollow
// dot, not the live dot, and its menu says the wallet is
// remembered on this device, offers the handoff to the wallet
// app for trading, and offers Forget, which clears the address
// from this browser. Disconnect on a live wallet clears the
// remembered address too, so leaving means leaving.

export default function HeaderWallet() {
  const { publicKey, connected, connecting, disconnect } = useWallet();
  const session = useWalletSession();
  const onConnect = useConnectAction();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return <span className="wallet-connect wallet-connect-idle" aria-hidden="true">Connect</span>;
  }

  if (!connected || !publicKey) {
    if (session.rememberedOnly && session.address) {
      const addr = session.address;
      const short = `${addr.slice(0, 4)}…${addr.slice(-4)}`;
      return (
        <span className="wallet-chip-wrap">
          <button
            type="button"
            className="wallet-chip wallet-chip-saved"
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={open}
            title={addr}
          >
            <span className="saved-dot" />
            <span className="num">{short}</span>
          </button>
          {open && (
            <span className="wallet-menu" role="menu">
              <span className="wallet-menu-addr num">{addr}</span>
              <span className="wallet-menu-note">
                Remembered on this device. Your balances and
                positions read from the chain; your wallet app
                opens only to confirm a trade.
              </span>
              <button
                type="button"
                className="wallet-menu-item wallet-menu-item-open"
                onClick={() => {
                  setOpen(false);
                  onConnect();
                }}
              >
                Open in your wallet app to trade
              </button>
              <button
                type="button"
                className="wallet-menu-item"
                onClick={() => {
                  setOpen(false);
                  session.forget();
                }}
              >
                Forget this wallet
              </button>
            </span>
          )}
        </span>
      );
    }
    return (
      <button
        type="button"
        className="wallet-connect"
        onClick={onConnect}
        disabled={connecting}
      >
        {connecting ? "Connecting…" : "Connect"}
      </button>
    );
  }

  const addr = publicKey.toBase58();
  const short = `${addr.slice(0, 4)}…${addr.slice(-4)}`;

  return (
    <span className="wallet-chip-wrap">
      <button
        type="button"
        className="wallet-chip"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={addr}
      >
        <span className="live-dot" />
        <span className="num">{short}</span>
      </button>
      {open && (
        <span className="wallet-menu" role="menu">
          <span className="wallet-menu-addr num">{addr}</span>
          <button
            type="button"
            className="wallet-menu-item"
            onClick={async () => {
              setOpen(false);
              session.forget();
              await disconnect();
            }}
          >
            Disconnect
          </button>
        </span>
      )}
    </span>
  );
}
