"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { useConnectAction } from "../lib/useConnectAction";
import { useWalletSession } from "../lib/walletSession";
import { useMusdcBalance, fmtTestUsdc } from "../lib/useMusdcBalance";

// The visitor's SOL balance, read the way the trade panels
// read it (connection.getBalance for the session's read key),
// so the address menu can carry the balance inside it
// (finding 56, Dec 6, 2026). Null until the first read lands
// and cleared the moment the wallet changes, so one wallet's
// money never stands over another wallet's name — the same
// discipline lib/useMusdcBalance keeps for the purse.
function useSolBalance() {
  const { connection } = useConnection();
  const { readKey } = useWalletSession();
  const [sol, setSol] = useState(null);
  const prevKeyRef = useRef(null);

  useEffect(() => {
    const k = readKey ? readKey.toBase58() : null;
    if (prevKeyRef.current !== k) {
      prevKeyRef.current = k;
      setSol(null);
    }
  }, [readKey]);

  const refresh = useCallback(async () => {
    if (!readKey) {
      setSol(null);
      return;
    }
    try {
      setSol((await connection.getBalance(readKey)) / LAMPORTS_PER_SOL);
    } catch {
      // A failed read leaves the last known figure standing.
    }
  }, [connection, readKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!readKey) return;
    const t = setInterval(refresh, 30000);
    return () => clearInterval(t);
  }, [refresh, readKey]);

  return sol;
}

function fmtSol(n) {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

// The balance lines inside the address menu (finding 56):
// test USDC from the house purse hook, test SOL from the
// read above. Each line renders only once its read has
// landed — a balance is never guessed.
function MenuBalances() {
  const { balance } = useMusdcBalance();
  const sol = useSolBalance();
  if (balance === null && sol === null) return null;
  return (
    <span className="wallet-menu-balances">
      {balance !== null && (
        <span className="wallet-menu-balance num">
          Balance · {fmtTestUsdc(balance)} test USDC
        </span>
      )}
      {sol !== null && (
        <span className="wallet-menu-balance num">
          {fmtSol(sol)} test SOL
        </span>
      )}
    </span>
  );
}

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
              <MenuBalances />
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
          <MenuBalances />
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
