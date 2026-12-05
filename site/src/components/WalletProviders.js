"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ConnectionProvider,
  WalletProvider,
  useWallet,
} from "@solana/wallet-adapter-react";
import {
  WalletModalProvider,
  useWalletModal,
} from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { WalletAdapterNetwork } from "@solana/wallet-adapter-base";
import { rpcEndpoint } from "../lib/rpcEndpoint";
import { phantomBrowseUrl } from "../lib/useConnectAction";
import { useWalletSessionKeeper } from "../lib/walletSession";
import {
  consumePhantomConnectReturn,
  consumePhantomSignReturn,
  readPhantomLinkNotice,
  clearPhantomLinkNotice,
  readPhantomSignError,
  clearPhantomSignError,
  readPhantomConnectError,
  clearPhantomConnectError,
  PHANTOM_LINK_NOTICE_EVENT,
} from "../lib/phantomLink";
import "@solana/wallet-adapter-react-ui/styles.css";

// Restores a returning visitor's wallet, and completes a
// fresh pick with the actual connection.
//
// The provider below runs with autoConnect on. On page load
// the library reads the wallet name stored from the last
// visit and asks the adapter to auto connect: for the Wallet
// Standard Phantom adapter that is a silent connect that
// only succeeds when this site was already approved in the
// wallet, so a returning visitor lands connected with no tap
// and no approval sheet, and a first time visitor (no stored
// name, or approval revoked) simply stays disconnected and
// gets the normal pick and approve flow. The same library
// path connects after a fresh pick in the modal, because a
// selection marks the wallet as user chosen and the request
// becomes a full connect.
//
// This hook covers the one case that path cannot reach: the
// library spends its auto connect attempt once per adapter,
// so when that attempt is gone (the silent restore failed
// while the wallet was still waking up, say) and the visitor
// re-picks the very same wallet in the modal, the name never
// changes, the adapter never changes, and nothing retries.
// When the picker closes with a wallet picked and no
// connection yet, or the picked wallet switches from one
// wallet to another, this hook calls connect() once.
//
// Double connecting cannot happen. Both this hook and the
// library's attempt funnel into the provider, whose connect
// path and auto connect effect share one connecting flag
// they set synchronously before awaiting the adapter:
// whichever starts first sets it, and the other stands down.
// The connected and connecting checks here are the second
// lock on the same door. A wallet that merely appears after
// mount (the stored name resolving as the wallet registers)
// is a restore, never a pick: it is left to the library's
// silent attempt alone, so no approval sheet can pop up on
// page load uninvited.
// Seeds the remembered address session (lib/walletSession):
// a live connection anywhere is what later read only visits
// restore from, so the keeper watches for it here, once, for
// the whole site.
function WalletSessionKeeper() {
  useWalletSessionKeeper();
  return null;
}

// Settles a Phantom connect deep link return (lib/phantomLink)
// once, on the first mount after the landing: Phantom returns
// the visitor to this page in this browser with an encrypted
// payload, and consuming it is what writes the remembered
// wallet session into THIS browser's storage. Runs before any
// surface can read the session, because the providers wrap the
// whole tree; the write fires the session event, so surfaces
// that mounted first still pick the address up the moment it
// lands.
//
// A return that cannot settle is not silent (the round two
// cure): the consume leaves a one shot notice, and this
// component renders it as a small bar the visitor dismisses,
// so a failed or refused connection says so in plain words in
// whichever tab the return landed in.
const LINK_NOTICES = [
  "refused",
  "failed",
  "sign-refused",
  "sign-failed",
  "sign-internal",
];

function PhantomLinkReturn() {
  const [notice, setNotice] = useState(null);
  const [signError, setSignError] = useState(null);
  const [connectError, setConnectError] = useState(null);

  useEffect(() => {
    // A sign return settles first: it answers an outstanding
    // sign request, and only a landing with no sign
    // outstanding falls through to the connect consumer.
    const signStatus = consumePhantomSignReturn();
    const status = signStatus ? null : consumePhantomConnectReturn();
    if (status === "refused" || status === "failed") {
      setNotice(status);
      setConnectError(readPhantomConnectError());
    } else if (
      signStatus === "refused" ||
      signStatus === "failed" ||
      signStatus === "internal"
    ) {
      setNotice(
        signStatus === "refused"
          ? "sign-refused"
          : signStatus === "internal"
            ? "sign-internal"
            : "sign-failed"
      );
      if (signStatus === "refused" || signStatus === "internal") {
        setSignError(readPhantomSignError());
      }
    } else {
      const stored = readPhantomLinkNotice();
      if (LINK_NOTICES.includes(stored)) setNotice(stored);
      if (stored === "sign-refused" || stored === "sign-internal") {
        setSignError(readPhantomSignError());
      }
      if (stored === "refused" || stored === "failed") {
        setConnectError(readPhantomConnectError());
      }
    }
    const onNotice = () => {
      const stored = readPhantomLinkNotice();
      if (LINK_NOTICES.includes(stored)) setNotice(stored);
    };
    window.addEventListener(PHANTOM_LINK_NOTICE_EVENT, onNotice);
    return () =>
      window.removeEventListener(PHANTOM_LINK_NOTICE_EVENT, onNotice);
  }, []);

  if (!notice) return null;
  const text =
    notice === "refused"
      ? `The wallet app sent you back without connecting. Nothing was connected.${connectError ? ` Phantom said: ${connectError}.` : ""} Tap Connect whenever you are ready to try again.`
      : notice === "sign-refused"
        ? `The wallet app sent you back without approving. Nothing was sent.${signError ? ` Phantom said: ${signError}.` : ""} When you are ready, open the trade again and approve it in your wallet app.`
        : notice === "sign-internal"
          ? `Phantom hit an internal error and sent you back. Nothing was sent.${signError ? ` Phantom said: ${signError}.` : ""} Connect your wallet again, and the trade panel will offer the same trade on the fresh connection.`
          : notice === "sign-failed"
            ? "The trade did not finish in this browser. Nothing was sent. Try the trade again."
            : `The connection did not finish in this browser. Nothing was connected.${connectError ? ` Reason: ${connectError}.` : ""} Tap Connect to try again.`;
  // The reliable iOS road (round three, 2026-12-05): a phone
  // browser with no wallet in the page, staring at a failed
  // handoff, is one tap from the road that cannot fail this
  // way, the same page inside Phantom's own browser, where
  // the wallet lives in the page and signing needs no
  // redirect round trip. The link carries this page's own
  // address, market anchor included, and it is offered only
  // where it can work: a phone, with no injected wallet.
  const ua = window.navigator.userAgent || "";
  const isPhone = /Android|iPhone|iPad|iPod/i.test(ua);
  const injected = !!(
    (window.phantom && window.phantom.solana) ||
    window.solana
  );
  const browseHref =
    isPhone && !injected
      ? phantomBrowseUrl(window.location.href, window.location.origin)
      : null;
  return (
    <div className="phantom-link-notice" role="status">
      <span>
        {text}
        {browseHref ? (
          <>
            {" "}
            <a
              href={browseHref}
              style={{
                color: "var(--accent-bright)",
                textDecoration: "underline",
                whiteSpace: "nowrap",
              }}
            >
              Open this page in the Phantom app
            </a>
          </>
        ) : null}
      </span>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          clearPhantomLinkNotice();
          clearPhantomSignError();
          clearPhantomConnectError();
          setSignError(null);
          setConnectError(null);
          setNotice(null);
        }}
      >
        ×
      </button>
    </div>
  );
}

function ConnectOnSelect() {
  const { wallet, connected, connecting, connect } = useWallet();
  const { visible } = useWalletModal();
  const prevWallet = useRef(undefined);
  const prevVisible = useRef(false);

  useEffect(() => {
    if (prevWallet.current === undefined) {
      // First run: capture whatever was restored at mount and
      // never connect on the strength of it alone.
      prevWallet.current = wallet;
      prevVisible.current = visible;
      return;
    }
    const freshPick =
      !!wallet && !!prevWallet.current && wallet !== prevWallet.current;
    const pickerJustClosed = prevVisible.current && !visible;
    prevWallet.current = wallet;
    prevVisible.current = visible;
    if ((freshPick || pickerJustClosed) && wallet && !connected && !connecting) {
      connect().catch(() => {});
    }
  }, [wallet, visible, connected, connecting, connect]);

  return null;
}

export default function WalletProviders({ children }) {
  const endpoint = useMemo(() => rpcEndpoint(), []);
  const wallets = useMemo(() => {
    // The named doors, in their ruled order: Phantom first,
    // Solflare second. On top of these, the provider itself
    // discovers every Wallet Standard wallet the visitor's
    // browser or phone already carries and folds it into the
    // same picker, and it drops a named adapter whenever the
    // same wallet also arrives through the standard, so no
    // wallet ever appears in the picker twice. Solflare is
    // told the network the site's own endpoint names, so it
    // follows the site if that endpoint ever moves.
    const network = endpoint.includes("devnet")
      ? WalletAdapterNetwork.Devnet
      : endpoint.includes("testnet")
        ? WalletAdapterNetwork.Testnet
        : WalletAdapterNetwork.Mainnet;
    return [
      new PhantomWalletAdapter(),
      new SolflareWalletAdapter({ network }),
    ];
  }, [endpoint]);
  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <ConnectOnSelect />
          <WalletSessionKeeper />
          <PhantomLinkReturn />
          {children}
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
