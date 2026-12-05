"use client";

import { useEffect, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import TradeConnect from "./TradeConnect";
import { MUSDC_MINT } from "../config/predict";
import { signalMusdcBalance } from "../lib/useMusdcBalance";
import { useWalletSession } from "../lib/walletSession";

// The one click tester money slot on /predict. The promise is
// the 1,000 test mUSDC: it comes from the pm-AMM mock USDC
// faucet, the same POST the hackathon client tooling makes
// (body { wallet: <address> }). The faucet's own answer says
// what it sent: the mUSDC, and a small test SOL drip beside it
// when its SOL reserve stands. That SOL is not decoration: a
// wallet that has never received anything has no account on
// the chain at all, and no trade can pay its fee until the
// SOL lands.
//
// The faucet serves one wallet per window. A wallet it has
// already served is refused inside the window with its own
// words ("already used the faucet"), and that refusal used to
// be read here as a plain rate limit, telling a wallet that
// already held its 1,000 test USDC that the test USDC could
// not be sent. The slot now reads the wallet's purse from the
// chain beside the faucet's answer and words its result from
// both truths: an already served wallet that holds its test
// USDC is told it holds it, and when the one missing piece is
// the little test SOL for the chain fee, the slot first asks
// the house drip (/api/sol-drip, the route that serves
// exactly that missing leg) and otherwise names the two roads
// that bring test SOL: the free test SOL page, and the
// faucet's next serving when its window opens. The page's old
// RPC airdrop leg stays gone: the cluster's RPC faucet is
// closed (it answers 410, gone), so that leg only ever failed
// in silence.
//
// With no wallet connected the slot follows the standing rule and
// shows the shared Connect Wallet to Trade action, never a dead
// button of its own.
//
// Redesign Wave 3 (Plan v2, Movement 4 and 5): the panel this
// slot used to wear — its title and its paragraph of copy — is
// gone. What remains is the one action itself, named "Try with
// free test money", plus the status line the action earns when
// it is used. It stands at the head of the markets on the
// board and inside a trade panel whose wallet cannot trade yet.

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
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  // The button confesses its own state: while the request is in
  // flight it says Sending with animated dots, and when a send
  // lands it holds a Sent state with a check for a few
  // seconds before returning to idle. No countdown anywhere:
  // sends are event driven, not clock driven.
  const [sent, setSent] = useState(false);
  const [dots, setDots] = useState(0);
  const sentTimer = useRef(null);

  useEffect(() => {
    if (!busy) {
      setDots(0);
      return;
    }
    const t = setInterval(() => setDots((d) => (d + 1) % 4), 400);
    return () => clearInterval(t);
  }, [busy]);

  useEffect(
    () => () => {
      if (sentTimer.current) clearTimeout(sentTimer.current);
    },
    []
  );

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
    setSent(true);
    if (sentTimer.current) clearTimeout(sentTimer.current);
    sentTimer.current = setTimeout(() => setSent(false), 4000);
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

  async function onGet() {
    if (!address) return;
    setBusy(true);
    setSent(false);
    if (sentTimer.current) clearTimeout(sentTimer.current);
    setMsg("Asking for your free test money…");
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
      setMsg(
        "The free test money could not be reached from this browser, so nothing was sent. Check your connection and tap again."
      );
      setBusy(false);
      return;
    }

    if (res.ok) {
      // The faucet's answer names its own SOL drip: a number
      // when the drip rode along, and a skip note when its
      // reserve held the SOL back. The slot words its result
      // from that answer, never from a guess.
      const solDrip = body && typeof body.sol === "number" ? body.sol : 0;
      const amount =
        body && typeof body.amount === "number" ? body.amount : 1000;
      const musdcNote = `${amount.toLocaleString("en-US")} test USDC is on its way to your wallet${
        solDrip
          ? `, and a small test SOL drip of ${solDrip} SOL came with it`
          : ""
      }.`;
      if (solDrip) {
        setMsg(`Done. ${musdcNote} You can trade on any market here.`);
      } else {
        // The mUSDC landed but the SOL drip was skipped: the
        // wallet can hold test USDC and still be unable to
        // trade, because a trade's chain fee is paid in test
        // SOL. Give the house drip a moment to read the landed
        // purse and serve the missing leg; if it cannot, say
        // exactly what is missing and name the page that
        // sends test SOL.
        await new Promise((r) => setTimeout(r, 3000));
        const dripped = await tryHouseDrip();
        if (dripped) {
          setMsg(
            `Done. ${musdcNote} The faucet skipped its test SOL drip, so the house drip just sent the missing piece: a little test SOL for the chain fee. You can trade in a few seconds.`
          );
        } else {
          setMsg(
            `${musdcNote} The test SOL drip was skipped this time, and a trade needs a little test SOL for the chain fee. The free test SOL page will send you some: ${DEVNET_FAUCET}`
          );
        }
      }
      markSent();
      setBusy(false);
      return;
    }

    const errText = (body && body.error) || "";
    const alreadyServed = /already (used|claimed|received)/i.test(errText);
    const wait = waitMinutes(res, errText);

    if (alreadyServed) {
      // The faucet already served this wallet inside its
      // window, so nothing about this refusal is a missing
      // test USDC send. Read the purse and say the true state.
      const purse = await readPurse();
      if (purse && purse.musdc > 0 && purse.sol >= FEE_SOL_MIN) {
        setMsg(
          `This wallet already holds its free test money: ${purse.musdc.toLocaleString("en-US")} test USDC, and test SOL for the chain fee beside it, so it can trade now. The faucet serves one wallet at a time${
            wait ? ` and opens to this wallet again in about ${wait} minutes` : ""
          }.`
        );
        setBusy(false);
        return;
      }
      if (purse && purse.musdc > 0) {
        // The state from Dec 4, 2026: the test USDC stands in
        // the wallet and the only missing piece is the little
        // test SOL for the chain fee. Ask the house drip for
        // that leg first; if it cannot serve, name the two
        // roads that bring test SOL, in plain words.
        const dripped = await tryHouseDrip();
        if (dripped) {
          setMsg(
            `Done. Your wallet already held its ${purse.musdc.toLocaleString("en-US")} test USDC, and the one missing piece, a little test SOL for the chain fee, is on its way from the house drip. You can trade in a few seconds.`
          );
          markSent();
        } else {
          setMsg(
            `Your wallet already holds its ${purse.musdc.toLocaleString("en-US")} test USDC, so the test USDC is not the missing piece. The missing piece is a little test SOL for the chain fee, and this wallet holds none yet. The free test SOL page sends test SOL to any wallet: ${DEVNET_FAUCET} . Or tap here again${
              wait ? ` in about ${wait} minutes` : " shortly"
            }, when the faucet's next serving brings the test SOL with it.`
          );
        }
        setBusy(false);
        return;
      }
      // The purse read found no test USDC (or could not read):
      // keep the faucet's own truth, that this wallet was
      // already served, with its wait when it named one.
      setMsg(
        `The faucet already served this wallet${wait ? `, and its next serving opens in about ${wait} minutes` : " a short while ago"}. If your test USDC is not showing yet, give the chain a few seconds and check your wallet again.`
      );
      setBusy(false);
      return;
    }

    if (status === 429) {
      setMsg(
        `The free test money is rate limited right now, so nothing was sent this minute.${
          wait
            ? ` Give it about ${wait} minutes and tap again.`
            : " Give it a short while and tap again."
        }`
      );
    } else {
      setMsg(
        `The free test money could not send this time (${errText || "unknown error"}). Tap again in a moment.`
      );
    }
    setBusy(false);
  }

  return (
    <div className="predict-faucet">
      {address ? (
        <button
          type="button"
          className="action tester-action"
          onClick={onGet}
          disabled={busy}
        >
          {busy
            ? `Sending${".".repeat(dots)}`
            : sent
              ? "✓ Sent"
              : "Try with free test money"}
        </button>
      ) : (
        <TradeConnect />
      )}
      {msg && <p className="status tester-status">{msg}</p>}
    </div>
  );
}
