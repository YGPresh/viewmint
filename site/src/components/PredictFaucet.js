"use client";

import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import TradeConnect from "./TradeConnect";
import { MUSDC_MINT } from "../config/predict";
import { signalMusdcBalance } from "../lib/useMusdcBalance";
import { useWalletSession } from "../lib/walletSession";

// The free test money button process (founder's crown, Dec 6,
// 2026; built Dec 7, 2026). What stands on the page is ONE
// button, "Try with free test money", and no paragraph: the
// teaching moved inside the card the button opens. One tap
// opens ONE card over the page, every time, for every visitor,
// and the card opens on the visitor's own state: a wallet that
// already claimed sees its balance and that it already claimed,
// a fresh wallet sees the short honest ask. The card's button
// reads Confirm; on Confirm the claim runs and the SAME card
// shows the result, naming exactly what landed, never more.
// States change in place inside the one card; it is a button
// process, never a walk through screens. It stands at the head
// of the markets on the board and inside a trade panel whose
// wallet cannot trade yet.
//
// The claim roads stand exactly as proven. The promise is the
// 1,000 test mUSDC: it comes from the pm-AMM mock USDC faucet,
// the same POST the hackathon client tooling makes (body
// { wallet: <address> }). The faucet's own answer says what it
// sent: the mUSDC, and a small test SOL drip beside it when its
// SOL reserve stands. That SOL is not decoration: a wallet that
// has never received anything has no account on the chain at
// all, and no trade can pay its fee until the SOL lands.
//
// The faucet serves one wallet per window. A wallet it has
// already served is refused inside the window with its own
// words ("already used the faucet"). The card words its result
// from the faucet's answer and the wallet's purse read from
// the chain: an already served wallet that holds its test USDC
// is told it holds it, and when the one missing piece is the
// little test SOL for the chain fee, the house drip
// (/api/sol-drip, the route that serves exactly that missing
// leg) is asked first, and otherwise the free test SOL page is
// named. The page's old RPC airdrop leg stays gone: the
// cluster's RPC faucet is closed (it answers 410, gone), so
// that leg only ever failed in silence.
//
// With no wallet connected the slot follows the standing rule
// and shows the shared Connect Wallet to Trade action, never a
// dead button of its own.

const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
const DEVNET_FAUCET = "https://faucet.solana.com";
// Under this much test SOL a wallet cannot pay a trade's chain
// fee plus the token account rents a first trade opens, so the
// SOL leg counts as missing. The faucet's drip (and the house
// drip) carries 0.2 test SOL, far above the line.
const FEE_SOL_MIN = 0.01;

export default function PredictFaucet() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  // One connection truth (the Safari trading cure, 2026-12-04):
  // the faucet sends TO an address and never asks for a
  // signature, so the session's effective address is all it
  // needs. A remembered wallet in a plain browser gets its
  // test money here exactly as a live wallet does; the
  // Connect action stands only when no address stands at all.
  const session = useWalletSession();
  const address = publicKey ? publicKey.toBase58() : session.address;

  const [open, setOpen] = useState(false);
  // The card's one face at a time: "ask" (a fresh wallet),
  // "claimed" (the wallet already holds its test money), or
  // "result" (exactly what the last claim landed). While a
  // claim runs, busy holds the current face with its Confirm
  // disabled and reading Sending.
  const [view, setView] = useState("ask");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dots, setDots] = useState(0);
  // The wallet's purse, read when the address stands, so the
  // card opens on the wallet's own state with no wait inside
  // it. Undefined while unread; null when the read failed.
  const [purse, setPurse] = useState(undefined);

  useEffect(() => {
    if (!busy) {
      setDots(0);
      return;
    }
    const t = setInterval(() => setDots((d) => (d + 1) % 4), 400);
    return () => clearInterval(t);
  }, [busy]);

  // Escape closes the card, the same door the filter sheet
  // keeps (ruling 7).
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy]);

  // The wallet's purse, read from the chain: its test USDC and
  // its test SOL. Null when the read itself fails, so a failed
  // read never invents a balance or blocks the claim.
  async function readPurse() {
    try {
      const owner = new PublicKey(address);
      const ata = getAssociatedTokenAddressSync(
        new PublicKey(MUSDC_MINT),
        owner
      );
      let musdc = 0;
      try {
        const bal = await connection.getTokenAccountBalance(ata);
        musdc = Number(bal.value.uiAmount) || 0;
      } catch {
        musdc = 0;
      }
      const lamports = await connection.getBalance(owner);
      return { musdc, sol: lamports / 1e9 };
    } catch {
      return null;
    }
  }

  // Read the purse as the wallet stands, and keep it fresh for
  // the card's state aware open.
  useEffect(() => {
    let live = true;
    if (!address) {
      setPurse(undefined);
      return undefined;
    }
    setPurse(undefined);
    readPurse().then((p) => {
      if (live) setPurse(p);
    });
    return () => {
      live = false;
    };
    // readPurse closes over this render's connection and
    // address; the address is the trigger that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);

  // The house drip: the site's own route for the one state the
  // sponsor faucet cannot serve inside its window, a wallet
  // holding test USDC whose test SOL leg is missing. True only
  // when the drip actually sent; every other answer (the route
  // not switched on, the state not matching, a send failure)
  // folds back to the caller's other roads without a word.
  async function tryHouseDrip() {
    try {
      const res = await fetch("/api/sol-drip", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: address }),
      });
      const body = await res.json().catch(() => ({}));
      return !!(res.ok && body && body.ok);
    } catch {
      return false;
    }
  }

  function markSent() {
    // The purse displays (header and trade panels) re-read at
    // once, and once more a few seconds on, when the send has
    // landed on the chain.
    signalMusdcBalance();
    setTimeout(signalMusdcBalance, 5000);
  }

  // The wait the faucet itself names, in whole minutes: from
  // its Retry-After header when the browser may read it, else
  // from the minutes inside its own error words, else null.
  function waitMinutes(res, errText) {
    try {
      const ra = res.headers.get("retry-after");
      const secs = ra ? Number(ra) : NaN;
      if (Number.isFinite(secs) && secs > 0) return Math.ceil(secs / 60);
    } catch {
      // The header is not readable from this browser.
    }
    const m = /(\d+)\s*min/i.exec(errText || "");
    return m ? Number(m[1]) : null;
  }

  const hasUsdc = purse != null && purse.musdc > 0;
  const hasSol = purse != null && purse.sol >= FEE_SOL_MIN;

  function openCard() {
    setResult(null);
    // A wallet already holding its test USDC opens on its own
    // claimed state; anything else opens on the ask. A purse
    // that could not be read opens on the ask too: the claim
    // flow reads the truth from the faucet's own answer.
    setView(hasUsdc ? "claimed" : "ask");
    setOpen(true);
  }

  function finish(next) {
    setResult(next);
    setView("result");
    setBusy(false);
  }

  // The claimed face's Confirm: the wallet holds its test USDC
  // and the one missing piece is the little test SOL. Re-read
  // the purse first (the SOL may have landed since the card
  // opened), then ask the house drip for the leg.
  async function claimMissingSol() {
    setBusy(true);
    const fresh = await readPurse();
    if (fresh) setPurse(fresh);
    if (fresh && fresh.sol >= FEE_SOL_MIN) {
      setBusy(false);
      return;
    }
    const held = (fresh && fresh.musdc) || (purse && purse.musdc) || 0;
    const dripped = await tryHouseDrip();
    if (dripped) {
      markSent();
      const after = await readPurse();
      if (after) setPurse(after);
      finish({
        kind: "sent",
        title: "Sent",
        lines: [
          "A little test SOL for the chain fee.",
          `Your ${held.toLocaleString("en-US")} test USDC was already in this wallet. You can trade in a few seconds.`,
        ],
      });
    } else {
      finish({
        kind: "info",
        title: "One piece missing",
        lines: [
          `This wallet already holds ${held.toLocaleString("en-US")} test USDC.`,
          "The missing piece is a little test SOL for the chain fee, and this wallet holds none yet.",
          "The free test SOL page sends test SOL to any wallet.",
        ],
        link: { href: DEVNET_FAUCET, label: "faucet.solana.com" },
      });
    }
  }

  async function onConfirm() {
    if (!address || busy) return;
    if (view === "claimed") {
      claimMissingSol();
      return;
    }
    setBusy(true);
    let status = 0;
    let body = {};
    let res = null;
    let reached = true;
    try {
      res = await fetch(FAUCET_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: address }),
      });
      status = res.status;
      body = await res.json().catch(() => ({}));
    } catch {
      reached = false;
    }

    if (!reached) {
      finish({
        kind: "none",
        title: "Nothing sent",
        lines: [
          "The free test money could not be reached from this browser, so nothing was sent.",
          "Check your connection and try again.",
        ],
      });
      return;
    }

    if (res.ok) {
      // The faucet's answer names its own SOL drip: a number
      // when the drip rode along, and a skip note when its
      // reserve held the SOL back. The card words its result
      // from that answer, never from a guess.
      const solDrip = body && typeof body.sol === "number" ? body.sol : 0;
      const amount =
        body && typeof body.amount === "number" ? body.amount : 1000;
      const amountText = amount.toLocaleString("en-US");
      if (solDrip) {
        markSent();
        const fresh = await readPurse();
        if (fresh) setPurse(fresh);
        finish({
          kind: "sent",
          title: "Sent",
          lines: [`${amountText} test USDC and test SOL for fees.`],
        });
      } else {
        // The mUSDC landed but the SOL drip was skipped: the
        // wallet can hold test USDC and still be unable to
        // trade, because a trade's chain fee is paid in test
        // SOL. Give the house drip a moment to read the landed
        // purse and serve the missing leg; if it cannot, say
        // exactly what is missing and name the page that sends
        // test SOL.
        await new Promise((r) => setTimeout(r, 3000));
        const dripped = await tryHouseDrip();
        markSent();
        const fresh = await readPurse();
        if (fresh) setPurse(fresh);
        if (dripped) {
          finish({
            kind: "sent",
            title: "Sent",
            lines: [
              `${amountText} test USDC and test SOL for fees.`,
              "The chain fee piece came from the house drip this time.",
            ],
          });
        } else {
          finish({
            kind: "sent",
            title: "Sent",
            lines: [
              `${amountText} test USDC.`,
              "The test SOL did not land this time. A trade pays its chain fee in test SOL.",
              "The free test SOL page sends it.",
            ],
            link: { href: DEVNET_FAUCET, label: "faucet.solana.com" },
          });
        }
      }
      return;
    }

    const errText = (body && body.error) || "";
    const alreadyServed = /already (used|claimed|received)/i.test(errText);
    const wait = waitMinutes(res, errText);

    if (alreadyServed) {
      // The faucet already served this wallet inside its
      // window, so nothing about this refusal is a missing
      // test USDC send. Read the purse and say the true state.
      const p = await readPurse();
      if (p) setPurse(p);
      if (p && p.musdc > 0 && p.sol >= FEE_SOL_MIN) {
        finish({
          kind: "info",
          title: "Already claimed",
          lines: [
            `This wallet already holds its free test money: ${p.musdc.toLocaleString("en-US")} test USDC, and test SOL for the chain fee beside it, so it can trade now.`,
            ...(wait
              ? [
                  `The free test money opens to this wallet again in about ${wait} minutes.`,
                ]
              : []),
          ],
        });
        return;
      }
      if (p && p.musdc > 0) {
        // The state from Dec 4, 2026: the test USDC stands in
        // the wallet and the only missing piece is the little
        // test SOL for the chain fee. Ask the house drip for
        // that leg first; if it cannot serve, name the road
        // that brings test SOL, in plain words.
        const dripped = await tryHouseDrip();
        if (dripped) {
          markSent();
          const after = await readPurse();
          if (after) setPurse(after);
          finish({
            kind: "sent",
            title: "Sent",
            lines: [
              "A little test SOL for the chain fee.",
              `Your ${p.musdc.toLocaleString("en-US")} test USDC was already in this wallet. You can trade in a few seconds.`,
            ],
          });
        } else {
          finish({
            kind: "info",
            title: "One piece missing",
            lines: [
              `This wallet already holds ${p.musdc.toLocaleString("en-US")} test USDC.`,
              "The missing piece is a little test SOL for the chain fee, and this wallet holds none yet.",
              "The free test SOL page sends test SOL to any wallet.",
            ],
            link: { href: DEVNET_FAUCET, label: "faucet.solana.com" },
          });
        }
        return;
      }
      // The purse read found no test USDC (or could not read):
      // keep the faucet's own truth, that this wallet was
      // already served, with its wait when it named one.
      finish({
        kind: "info",
        title: "Already claimed",
        lines: [
          "Free test money already went to this wallet.",
          "If your test USDC is not showing yet, give the chain a few seconds and check your wallet again.",
          ...(wait
            ? [`Its next serving opens in about ${wait} minutes.`]
            : []),
        ],
      });
      return;
    }

    if (status === 429) {
      finish({
        kind: "none",
        title: "Nothing sent",
        lines: [
          "The free test money is rate limited right now, so nothing was sent this minute.",
          wait
            ? `Give it about ${wait} minutes and tap again.`
            : "Give it a short while and tap again.",
        ],
      });
    } else {
      finish({
        kind: "none",
        title: "Nothing sent",
        lines: [
          "The free test money could not send this time.",
          "Tap again in a moment.",
        ],
      });
    }
  }

  if (!address) return <TradeConnect />;

  return (
    <div className="predict-faucet">
      <button
        type="button"
        className="action tester-action"
        onClick={openCard}
      >
        Try with free test money
      </button>

      {open && (
        <div
          className="claim-card-backdrop"
          role="presentation"
          onClick={() => {
            if (!busy) setOpen(false);
          }}
        >
          <div
            className="claim-card"
            role="dialog"
            aria-modal="true"
            aria-label="Free test money"
            onClick={(e) => e.stopPropagation()}
          >
            {view === "result" && result ? (
              <>
                {result.kind === "sent" && (
                  <span className="claim-card-check" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      width="24"
                      height="24"
                      fill="none"
                    >
                      <path
                        d="M5 12.5l4.5 4.5L19 7.5"
                        stroke="currentColor"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                )}
                <h3 className="claim-card-title">{result.title}</h3>
                {result.lines.map((line, i) => (
                  <p className="claim-card-line" key={i}>
                    {line}
                  </p>
                ))}
                {result.link && (
                  <p className="claim-card-line">
                    <a
                      href={result.link.href}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {result.link.label}
                    </a>
                  </p>
                )}
                {result.kind === "none" ? (
                  <>
                    <button
                      type="button"
                      className="action claim-card-confirm"
                      onClick={() => {
                        setResult(null);
                        setView(hasUsdc ? "claimed" : "ask");
                      }}
                    >
                      Try again
                    </button>
                    <button
                      type="button"
                      className="claim-card-quiet"
                      onClick={() => setOpen(false)}
                    >
                      Done
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="action claim-card-confirm"
                    onClick={() => setOpen(false)}
                  >
                    Done
                  </button>
                )}
              </>
            ) : view === "claimed" ? (
              <>
                <h3 className="claim-card-title">Free test money</h3>
                <p className="claim-card-line">
                  This wallet already claimed its free test money.
                </p>
                <p className="claim-card-line">
                  It holds{" "}
                  <strong>
                    {purse.musdc.toLocaleString("en-US")} test USDC
                  </strong>
                  {hasSol ? " and test SOL for the chain fee." : "."}
                </p>
                {!hasSol && (
                  <p className="claim-card-line">
                    The one piece still missing is{" "}
                    <strong>a little test SOL</strong> for the chain
                    fee.
                  </p>
                )}
                {hasSol ? (
                  <button
                    type="button"
                    className="action claim-card-confirm"
                    onClick={() => setOpen(false)}
                  >
                    Done
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="action claim-card-confirm"
                      onClick={onConfirm}
                      disabled={busy}
                    >
                      {busy
                        ? `Sending${".".repeat(dots)}`
                        : "Confirm"}
                    </button>
                    <button
                      type="button"
                      className="claim-card-quiet"
                      onClick={() => setOpen(false)}
                      disabled={busy}
                    >
                      Not now
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                <h3 className="claim-card-title">Free test money</h3>
                <p className="claim-card-line">
                  One tap asks for two things:
                </p>
                <p className="claim-card-line">
                  <strong>1,000 test USDC</strong> for trading
                </p>
                <p className="claim-card-line">
                  <strong>A little test SOL</strong> for the chain fee
                </p>
                <p className="claim-card-line">
                  Either part can land without the other.
                </p>
                <p className="claim-card-line">
                  If the service is busy, neither may land.
                </p>
                <p className="claim-card-line">
                  This card will say exactly what arrived.
                </p>
                <button
                  type="button"
                  className="action claim-card-confirm"
                  onClick={onConfirm}
                  disabled={busy}
                >
                  {busy ? `Sending${".".repeat(dots)}` : "Confirm"}
                </button>
                <button
                  type="button"
                  className="claim-card-quiet"
                  onClick={() => setOpen(false)}
                  disabled={busy}
                >
                  Not now
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
