"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import TradeConnect from "./TradeConnect";
import {
  ComputeBudgetProgram,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { COIN_HOUSE, TOKEN_DECIMALS } from "../config/testCoin";
import { useWalletSession } from "../lib/walletSession";
import {
  handTransactionToPhantom,
  takePhantomSignResult,
  submitPhantomSignResult,
  readSignRetryIntent,
  takeSignRetryIntent,
} from "../lib/phantomLink";
import TradeResultPop from "./TradeResultPop";
import WalletHandoffCard from "./WalletHandoffCard";
import { coachSeen, markCoachSeen } from "../lib/coachMarks";
import TermsTick, { useTermsAccepted } from "./TermsTick";
import GrowFill from "./GrowFill";

// The trade panel for a format coin that already stands on the test
// chain. Same shape as the test coin panel: live state read from the
// coin account itself, buy and sell in Devnet test mode, and the
// terms tick before any trade can be sent. The creator of a format
// coin is its Format Contributors Pool wallet, so the creator
// share of every fee collects there and stays locked: no single
// creator can claim a whole format pool alone.

const TOKEN_UNIT = 10 ** TOKEN_DECIMALS;
const GRADUATION_SOL = 85;

function u64le(value) {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(value), true);
  return bytes;
}

function ixData(tag, value) {
  const payload = u64le(value);
  const out = new Uint8Array(1 + payload.length);
  out[0] = tag;
  out.set(payload, 1);
  return out;
}

function readU64(data, offset) {
  return new DataView(
    data.buffer,
    data.byteOffset,
    data.byteLength
  ).getBigUint64(offset, true);
}

// Coin account layout, same as the test coin: 65 virtual SOL,
// 73 virtual tokens, 81 real SOL, 89 tokens sold, 97 graduated flag.
function parseCoin(data) {
  const vSol = Number(readU64(data, 65)) / LAMPORTS_PER_SOL;
  const vTok = Number(readU64(data, 73)) / TOKEN_UNIT;
  const realSol = Number(readU64(data, 81)) / LAMPORTS_PER_SOL;
  const tokensSold = Number(readU64(data, 89)) / TOKEN_UNIT;
  return {
    realSol,
    tokensSold,
    graduated: data[97] === 1,
    price: vTok > 0 ? vSol / vTok : 0,
  };
}

function parsePosition(data) {
  return Number(readU64(data, 65)) / TOKEN_UNIT;
}

function fmtSol(n) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function fmtTokens(n) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

// The token amount field shows the site's formatted figure
// (commas, two decimals at most), so what it parses back is
// exactly what it displays: strip the grouping commas and
// read the number that stands on the page.
function parseAmountText(v) {
  return parseFloat(String(v).replace(/,/g, ""));
}

function shortWallet(w) {
  return w && w.length > 10 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The public Devnet endpoint answers HTTP 429 ("Connection rate
// limits exceeded") when too many requests land at once. That is a
// busy signal, not a refused trade, and it is safe to retry while no
// signature exists yet.
function isRateLimit(e) {
  const raw = (e && e.message ? e.message : String(e || "")).toLowerCase();
  return (
    (e && e.code === 429) || raw.includes("429") || raw.includes("rate limit")
  );
}

// Turn a raw wallet or chain error into a plain sentence. No raw
// error text, code or JSON ever reaches the page.
function friendlyTradeError(e) {
  const raw = (e && e.message ? e.message : String(e || "")).trim();
  if (isRateLimit(e)) {
    return "The test chain is busy right now. Wait a few seconds and tap again.";
  }
  if (/invalid arguments/i.test(raw)) {
    return "That trade could not be put together. Nothing was sent, so try again in a moment.";
  }
  if (/block|network|cluster|genesis|wrong chain/i.test(raw)) {
    return "That request was blocked, which usually means the wallet is on the wrong network. Check that Phantom is on Devnet: Settings, then Developer Settings, turn on Testnet Mode and pick Devnet. Then try again.";
  }
  if (/reject|declined|cancel/i.test(raw)) {
    return "The wallet declined the request, so nothing was sent.";
  }
  if (/insufficient|not enough/i.test(raw)) {
    return "There is not enough test SOL for that trade. Get free test SOL on the test trading page first.";
  }
  return "Something went wrong on the test chain. Nothing was sent, so try again in a moment.";
}

export default function FormatTrade({ coinData, formatName, factsAbove = false }) {
  const { connection } = useConnection();
  const { publicKey, signTransaction } = useWallet();
  // One connection truth (the Safari trading cure, 2026-12-04):
  // reads key off the session's effective address, so a
  // remembered wallet (lib/walletSession) sees its balance and
  // holding here with no live wallet in the page, and the
  // panels open on that same address. Signing splits by what
  // this browser holds: a live wallet signs in the page
  // (untouched); a remembered session hands the built
  // transaction to Phantom through the signAndSend deep link
  // (lib/phantomLink), and Phantom signs and sends it after
  // the visitor's own approval tap there.
  const session = useWalletSession();
  const readKey = session.readKey;
  const traderKey = publicKey || readKey;
  const effectiveAddress = publicKey
    ? publicKey.toBase58()
    : session.address;
  const uiConnected = !!traderKey;
  const [accepted, setAccepted] = useTermsAccepted(effectiveAddress);

  const programId = useMemo(
    () => new PublicKey(coinData.program),
    [coinData.program]
  );
  const creator = useMemo(
    () => new PublicKey(coinData.creator_claim_pool),
    [coinData.creator_claim_pool]
  );
  const house = useMemo(() => new PublicKey(COIN_HOUSE), []);
  const coinPda = useMemo(
    () => new PublicKey(coinData.coin_pda),
    [coinData.coin_pda]
  );

  const positionPda = useMemo(() => {
    if (!readKey) return null;
    const [pda] = PublicKey.findProgramAddressSync(
      [
        new TextEncoder().encode("position"),
        coinPda.toBuffer(),
        readKey.toBuffer(),
      ],
      programId
    );
    return pda;
  }, [coinPda, readKey, programId]);

  const [coin, setCoin] = useState(undefined);
  const [loadError, setLoadError] = useState("");
  const [myTokens, setMyTokens] = useState(0);
  const [mySol, setMySol] = useState(null);
  const [buyAmount, setBuyAmount] = useState("0.2");
  const [sellAmount, setSellAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [statusKind, setStatusKind] = useState("");
  // Amount error discipline (2026-12-05): an amount error is
  // raised only by a buy or sell tap on an invalid amount,
  // and it is cleared the moment that field's amount changes,
  // so it can never stand on the page beside a field that now
  // holds a good amount. Before this, a tap's error lived in
  // the one shared status line forever, and the panel accused
  // the visitor with it on every later look, even next to a
  // full, valid amount the share presets had just filled in.
  const AMOUNT_ERRORS = {
    buy: "Enter an amount of test SOL above zero.",
    sell: "Enter an amount of tokens above zero.",
  };
  function clearAmountError(field) {
    if (statusKind === "err" && status === AMOUNT_ERRORS[field]) {
      setStatus("");
      setStatusKind("");
    }
  }
  function changeBuyAmount(v) {
    setBuyAmount(v);
    clearAmountError("buy");
  }
  function changeSellAmount(v) {
    setSellAmount(v);
    clearAmountError("sell");
  }
  const [popResult, setPopResult] = useState(null);

  // The wallet handoff card and the preparation line (Bami's
  // rulings, 2026-12-05), the Predict panel's pattern: a
  // first ever Phantom handoff for this wallet pauses the
  // tap on WalletHandoffCard before anything is built;
  // acknowledgement is remembered per wallet in the coach
  // store, and backing out cancels the tap with nothing
  // started. While a handoff is being prepared, prepNote
  // speaks at once and again if the wait runs long, so the
  // stretch between the tap and the wallet opening is never
  // silent; workingAction names the tapped button so it can
  // show it is working.
  const [handoffCard, setHandoffCard] = useState(null); // { kind, proceed } | null
  const [prepNote, setPrepNote] = useState("");
  const [workingAction, setWorkingAction] = useState(null); // "buy" | "sell" | null
  const prepTimer = useRef(null);
  const handoffCoachId = effectiveAddress
    ? `handoff:${effectiveAddress}`
    : null;

  // Returns true when the tap was paused on the card.
  function gateHandoff(kind, proceed) {
    if (publicKey || !handoffCoachId) return false;
    if (coachSeen(handoffCoachId)) return false;
    setHandoffCard({ kind, proceed });
    return true;
  }

  function acknowledgeHandoff() {
    if (handoffCoachId) markCoachSeen(handoffCoachId);
    const proceed = handoffCard && handoffCard.proceed;
    setHandoffCard(null);
    if (proceed) proceed();
  }

  function cancelHandoff() {
    setHandoffCard(null);
  }

  function startPrep() {
    setPrepNote(
      "Preparing your trade. Your wallet app will open in a moment."
    );
    if (prepTimer.current) clearTimeout(prepTimer.current);
    prepTimer.current = setTimeout(() => {
      setPrepNote(
        "Still preparing your trade. Your wallet app will open in a moment."
      );
    }, 3500);
  }

  function stopPrep() {
    if (prepTimer.current) clearTimeout(prepTimer.current);
    prepTimer.current = null;
    setPrepNote("");
  }
  const [isMobile, setIsMobile] = useState(false);

  // Phone browsers cannot hold a wallet connection on their own; the
  // page works inside the wallet app's own browser. Detect the phone
  // once so the connect slot can say so plainly, the same line the
  // test trading page carries.
  useEffect(() => {
    setIsMobile(
      /Android|iPhone|iPad|iPod/i.test(window.navigator.userAgent || "")
    );
  }, []);

  const refresh = useCallback(async () => {
    // The public Devnet endpoint rate limits in bursts, and a
    // failed read used to be swallowed whole here: on a first read
    // the panel then hung on its reading line forever with the
    // trade buttons dead and no word why, which reads to a visitor
    // as a coin that cannot be traded. Retry the pass a few times
    // with the same pauses the send path uses, and if the chain
    // still cannot be reached, say so plainly, the same line the
    // test coin panel carries. A later pass that succeeds clears
    // the line again.
    for (let attempt = 0; ; attempt++) {
      try {
        const info = await connection.getAccountInfo(coinPda);
        setCoin(info ? parseCoin(info.data) : null);
        if (readKey && positionPda) {
          const bal = await connection.getBalance(readKey);
          setMySol(bal / LAMPORTS_PER_SOL);
          const pos = await connection.getAccountInfo(positionPda);
          setMyTokens(pos ? parsePosition(pos.data) : 0);
        } else {
          setMyTokens(0);
          setMySol(null);
        }
        setLoadError("");
        return;
      } catch (e) {
        if (attempt >= 2) {
          setLoadError(
            "The test chain is busy just now. Nothing is wrong on your side. Try again in a moment."
          );
          return;
        }
        await sleep([1500, 3000][attempt]);
      }
    }
  }, [connection, coinPda, positionPda, readKey]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 30000);
    return () => clearInterval(t);
  }, [refresh]);

  // A trade this panel handed to Phantom before the page
  // navigated away settles on the return landing: the sign
  // result stands in the store (lib/phantomLink), tagged
  // with this coin, and taking it here shows the receipt and
  // refreshes the reads.
  useEffect(() => {
    const result = takePhantomSignResult(`format:${coinData.coin_pda}`);
    if (!result) return;
    let live = true;
    (async () => {
      try {
        const signature = await submitPhantomSignResult(connection, result);
        if (!live) return;
        setStatusKind("ok");
        setStatus(`${result.verb} sent. Transaction ${signature}`);
        setPopResult({ ok: true, verb: result.verb, signature });
      } catch {
        if (!live) return;
        setStatusKind("err");
        setStatus(
          "The signed trade could not be sent. It may have expired while you were in the wallet app. Nothing was charged. Open the trade and try again."
        );
        setPopResult({
          ok: false,
          message:
            "The signed trade could not be sent. It may have expired while you were in the wallet app. Nothing was charged. Open the trade and try again.",
        });
      }
      refresh();
    })();
    return () => {
      live = false;
    };
    // Mount only: the result is a one shot landing receipt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The internal error retry (2026-12-05), the Predict
  // panel's pattern in this panel's shape: when Phantom's app
  // errored inside itself on a sign request (-32603), the
  // sign consumer kept the trade's facts as a retry intent
  // and dropped the slip, so the retry belongs on a fresh
  // session. The intent is peeked, never taken, until the
  // trader taps the retry: with the fresh session standing
  // the tap claims the intent and fires the identical trade
  // through this panel's own handlers; without it, the tap
  // starts the reconnect (the sign road falls back to a
  // connect) and the intent waits for the return landing.
  const [retryIntent, setRetryIntent] = useState(null);
  useEffect(() => {
    if (publicKey) return;
    setRetryIntent(readSignRetryIntent(`format:${coinData.coin_pda}`));
  }, [session.phantomSession, session.phantomPublicKey, publicKey, coinData.coin_pda]);

  function onRetryIntent() {
    if (!retryIntent) return;
    const fill = retryIntent.fill;
    if (session.phantomSession) {
      const claimed = takeSignRetryIntent(`format:${coinData.coin_pda}`);
      setRetryIntent(null);
      if (!claimed || !claimed.fill) return;
      if (claimed.fill.side === "buy") onBuy(claimed.fill.amountSol);
      else if (claimed.fill.side === "sell") onSell(claimed.fill.amountTokens);
      return;
    }
    if (fill && fill.side === "buy") onBuy(fill.amountSol);
    else if (fill && fill.side === "sell") onSell(fill.amountTokens);
  }

  function fillShare(balance, share, setter) {
    if (balance === null || balance === undefined || balance <= 0) return;
    setter(String(parseFloat((balance * share).toFixed(6))));
  }

  // The token share presets write the figure the way the
  // whole site prints it (fmtTokens: commas, two decimals at
  // most), never the raw digit string the SOL road writes,
  // and the sell field parses back exactly what it shows.
  function fillShareTokens(balance, share) {
    if (balance === null || balance === undefined || balance <= 0) return;
    changeSellAmount(fmtTokens(balance * share));
  }

  // A rate limit that lands before any signature exists means
  // nothing was sent, so the whole send can be retried. Once a
  // signature exists the trade is never submitted twice; only the
  // confirmation wait is retried, for that same signature, and if
  // the confirmation still cannot be read the error carries the
  // signature on sentSignature so the panel can say the trade was
  // sent.
  async function sendAndWait(ix, sendingStatus) {
    if (!signTransaction) {
      throw new Error("This wallet cannot sign transactions here.");
    }
    const pauses = [1500, 3000];
    let sig = null;
    let latest = null;
    for (let attempt = 0; attempt <= pauses.length; attempt++) {
      if (attempt > 0) {
        setStatus("The test chain is busy right now. Trying your trade again…");
        await sleep(pauses[attempt - 1]);
        setStatus(sendingStatus);
      }
      try {
        latest = await connection.getLatestBlockhash("confirmed");
        const tx = new Transaction();
        tx.add(
          ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }),
          ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }),
          ix
        );
        tx.recentBlockhash = latest.blockhash;
        tx.feePayer = publicKey;
        const sim = await connection.simulateTransaction(tx);
        if (sim.value.err) {
          throw new Error("Simulation failed before anything was sent.");
        }
        const signed = await signTransaction(tx);
        sig = await connection.sendRawTransaction(signed.serialize(), {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });
        break;
      } catch (e) {
        if (sig || !isRateLimit(e) || attempt === pauses.length) throw e;
        // Rate limited with nothing sent: the loop pauses and retries.
      }
    }
    // Confirm the one signature that was sent, retrying the wait
    // itself when the endpoint rate limits the confirmation read.
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await connection.confirmTransaction(
            {
              signature: sig,
              blockhash: latest.blockhash,
              lastValidBlockHeight: latest.lastValidBlockHeight,
            },
            "confirmed"
          );
          break;
        } catch (e) {
          if (!isRateLimit(e) || attempt >= pauses.length) throw e;
          await sleep(pauses[Math.min(attempt, pauses.length - 1)]);
        }
      }
    } catch (e) {
      // The trade was sent; only its confirmation read failed. Never
      // let the panel invite a second tap on a trade already sent.
      const sent = new Error(
        "The trade was sent but its confirmation could not be read."
      );
      sent.sentSignature = sig;
      throw sent;
    }
    return sig;
  }

  // The session signing road, the test coin panel's pattern:
  // build and simulate exactly as the live path does, then
  // hand the transaction whole to Phantom through the
  // signAndSend deep link; the return landing settles the
  // panel through the mount effect above.
  async function sendViaLink(ix, sendingStatus, fill) {
    const pauses = [1500, 3000];
    for (let attempt = 0; attempt <= pauses.length; attempt++) {
      if (attempt > 0) {
        setStatus("The test chain is busy right now. Trying your trade again…");
        await sleep(pauses[attempt - 1]);
        setStatus(sendingStatus);
      }
      try {
        const latest = await connection.getLatestBlockhash("confirmed");
        const tx = new Transaction();
        tx.add(
          ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }),
          ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }),
          ix
        );
        tx.recentBlockhash = latest.blockhash;
        tx.feePayer = traderKey;
        const sim = await connection.simulateTransaction(tx);
        if (sim.value.err) {
          throw new Error("Simulation failed before anything was sent.");
        }
        setStatus("Opening your wallet app to approve the trade…");
        handTransactionToPhantom({
          transaction: tx,
          context: `format:${coinData.coin_pda}`,
          verb: "Trade",
          returnUrl: window.location.href,
          // The trade's facts ride the handoff so a Phantom
          // internal error (-32603) can leave them behind as
          // a retry intent (lib/phantomLink), the Predict
          // panel's pattern.
          fill: fill || null,
        });
        return;
      } catch (e) {
        if (!isRateLimit(e) || attempt === pauses.length) throw e;
        // Rate limited with nothing sent: pause and rebuild.
      }
    }
  }

  async function onBuy(amountOverride) {
    // A plain button tap hands this handler the click event
    // as its first argument; only a number or a string is a
    // real amount override (the retry and handoff roads pass
    // numbers), anything else means read the field. Before
    // this guard, a tap parsed the event itself, read it as
    // no amount at all, and raised the above zero error
    // against whatever valid amount the field was showing:
    // the exact accusation in Bami's 2026-12-05 screenshot, a
    // full Max amount standing over the error line.
    const hasOverride =
      typeof amountOverride === "number" ||
      typeof amountOverride === "string";
    const sol = parseFloat(hasOverride ? amountOverride : buyAmount);
    if (!traderKey) return;
    if (!accepted) {
      setStatusKind("err");
      setStatus("Tick the terms box first, then the buy can go through.");
      return;
    }
    if (!sol || sol <= 0) {
      setStatusKind("err");
      setStatus(AMOUNT_ERRORS.buy);
      return;
    }
    // The handoff card gate: a first ever Phantom handoff
    // for this wallet pauses the tap here, before anything
    // is built; acknowledging runs this same handler again
    // with the card remembered.
    if (gateHandoff("trade", () => onBuy(amountOverride))) return;
    if (!publicKey) startPrep();
    setWorkingAction("buy");
    setBusy(true);
    setStatusKind("");
    setStatus("Sending your buy to the test chain…");
    try {
      const lamports = BigInt(Math.round(sol * LAMPORTS_PER_SOL));
      const ix = new TransactionInstruction({
        programId,
        keys: [
          { pubkey: traderKey, isSigner: true, isWritable: true },
          { pubkey: coinPda, isSigner: false, isWritable: true },
          { pubkey: positionPda, isSigner: false, isWritable: true },
          { pubkey: creator, isSigner: false, isWritable: true },
          { pubkey: house, isSigner: false, isWritable: true },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        data: ixData(1, lamports),
      });
      if (!publicKey) {
        await sendViaLink(ix, "Sending your buy to the test chain…", {
          side: "buy",
          amountSol: sol,
        });
        return;
      }
      const sig = await sendAndWait(ix, "Sending your buy to the test chain…");
      setStatusKind("ok");
      setStatus(`Buy done. Transaction ${sig}`);
      await refresh();
    } catch (e) {
      if (e && e.sentSignature) {
        // The buy was sent; only its confirmation read failed. Never
        // tell the visitor to tap again and risk a second trade.
        setStatusKind("ok");
        setStatus(
          `Trade sent. It is still confirming on the test chain. Transaction ${e.sentSignature}`
        );
        await refresh();
      } else {
        setStatusKind("err");
        setStatus(`Buy did not go through. ${friendlyTradeError(e)}`);
      }
    } finally {
      stopPrep();
      setWorkingAction(null);
      setBusy(false);
    }
  }

  async function onSell(amountOverride) {
    // The buy handler's guard, for the same reason: a plain
    // tap passes the click event, never an amount.
    const hasOverride =
      typeof amountOverride === "number" ||
      typeof amountOverride === "string";
    const tokens = parseAmountText(hasOverride ? amountOverride : sellAmount);
    if (!traderKey) return;
    if (!accepted) {
      setStatusKind("err");
      setStatus("Tick the terms box first, then the sell can go through.");
      return;
    }
    if (!tokens || tokens <= 0) {
      setStatusKind("err");
      setStatus(AMOUNT_ERRORS.sell);
      return;
    }
    // The handoff card gate, the buy gate's twin.
    if (gateHandoff("trade", () => onSell(amountOverride))) return;
    if (!publicKey) startPrep();
    setWorkingAction("sell");
    setBusy(true);
    setStatusKind("");
    setStatus("Sending your sell to the test chain…");
    try {
      const baseUnits = BigInt(Math.round(tokens * TOKEN_UNIT));
      const ix = new TransactionInstruction({
        programId,
        keys: [
          { pubkey: traderKey, isSigner: true, isWritable: true },
          { pubkey: coinPda, isSigner: false, isWritable: true },
          { pubkey: positionPda, isSigner: false, isWritable: true },
          { pubkey: creator, isSigner: false, isWritable: true },
          { pubkey: house, isSigner: false, isWritable: true },
        ],
        data: ixData(2, baseUnits),
      });
      if (!publicKey) {
        await sendViaLink(ix, "Sending your sell to the test chain…", {
          side: "sell",
          amountTokens: tokens,
        });
        return;
      }
      const sig = await sendAndWait(ix, "Sending your sell to the test chain…");
      setStatusKind("ok");
      setStatus(`Sell done. Transaction ${sig}`);
      await refresh();
    } catch (e) {
      if (e && e.sentSignature) {
        // The sell was sent; only its confirmation read failed. Never
        // tell the visitor to tap again and risk a second trade.
        setStatusKind("ok");
        setStatus(
          `Trade sent. It is still confirming on the test chain. Transaction ${e.sentSignature}`
        );
        await refresh();
      } else {
        setStatusKind("err");
        setStatus(`Sell did not go through. ${friendlyTradeError(e)}`);
      }
    } finally {
      stopPrep();
      setWorkingAction(null);
      setBusy(false);
    }
  }

  const graduationPct =
    coin && coin.realSol > 0
      ? Math.min((coin.realSol / GRADUATION_SOL) * 100, 100)
      : 0;

  return (
    <div>
      <TradeResultPop result={popResult} onClose={() => setPopResult(null)} />
      <WalletHandoffCard
        open={!!handoffCard}
        kind={handoffCard ? handoffCard.kind : "trade"}
        onAcknowledge={acknowledgeHandoff}
        onCancel={cancelHandoff}
      />
      <div className="wallet-box" style={{ marginBottom: 14 }}>
        <div style={{ color: "var(--muted)", fontSize: 14 }}>
          {session.address
            ? `Wallet ${shortWallet(session.address)} · ${mySol !== null ? `${fmtSol(mySol)} test SOL` : ""} · You hold ${fmtTokens(myTokens)} of this coin`
            : "Connect your test wallet to trade with fake money."}
        </div>
      </div>

      {coin === undefined ? (
        loadError ? (
          <p className="status err">{loadError}</p>
        ) : (
          <p className="status">
            <span className="live-dot pulse" aria-hidden="true" />{" "}
            Reading the coin from the test chain…
          </p>
        )
      ) : coin === null ? (
        <p className="status err">
          This coin could not be read from the test chain just now.
        </p>
      ) : (
        <>
          {/* Fix Wave 6: on /coins the CoinFacts panel above
              already states the price, the tokens sold and
              the graduation progress, so the trade box does
              not restate them there (factsAbove). The format
              page renders this box without CoinFacts and
              keeps every line. The creator fees row and the
              whole trade itself stand either way. */}
          {!factsAbove && (
            <>
              <div className="stat-row">
                <span className="k">Price per 1M tokens</span>
                <span className="v">{fmtSol(coin.price * 1000000)} test SOL</span>
              </div>
              <div className="stat-row">
                <span className="k">Tokens sold so far</span>
                <span className="v">{fmtTokens(coin.tokensSold)}</span>
              </div>
              <div className="stat-row">
                <span className="k">Real test SOL collected</span>
                <span className="v">{fmtSol(coin.realSol)}</span>
              </div>
            </>
          )}
          <div className="stat-row">
            <span className="k">Creator fees collect in</span>
            <span className="v">
              The Format Contributors Pool · {shortWallet(coinData.creator_claim_pool)}
            </span>
          </div>
          {!factsAbove && (
            <div style={{ marginTop: 14 }}>
              <div className="bigbar">
                <GrowFill
                  className="bigbar-fill"
                  pct={Math.max(graduationPct, coin.realSol > 0 ? 1.5 : 0)}
                />
              </div>
              <div className="bar-caption">
                <span>
                  Growing up to the open market · {fmtSol(coin.realSol)} of 85 SOL
                  collected
                </span>
                <span>{graduationPct.toFixed(1)}%</span>
              </div>
            </div>
          )}
        </>
      )}

      {loadError && coin !== undefined && (
        <p className="status err">{loadError}</p>
      )}

      {!session.address && (
        <div className="connect-panel">
          <TradeConnect />
          <p className="status">
            Connect once and the buy and sell boxes open here.
            {isMobile &&
              " On a phone, connect inside your wallet app's browser."}
          </p>
        </div>
      )}

      {uiConnected && (
        <div style={{ marginTop: 16 }}>
          <TermsTick accepted={accepted} onChange={setAccepted} />
        </div>
      )}

      {prepNote && (
        <p className="status" style={{ marginTop: 12 }}>
          {prepNote}
        </p>
      )}

      {uiConnected && (
      <div className="grid two" style={{ marginTop: 6 }}>
        <div>
          <label className="field" htmlFor="fmt-buy">
            Buy with test SOL
          </label>
          <div className="preset-row" role="group" aria-label="Share of your test SOL balance">
            {[
              { label: "25%", share: 0.25 },
              { label: "50%", share: 0.5 },
              { label: "75%", share: 0.75 },
              { label: "Max", share: 1 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                className="preset"
                disabled={!uiConnected || mySol === null || mySol <= 0}
                onClick={() => fillShare(mySol, p.share, changeBuyAmount)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <input
            id="fmt-buy"
            className="amount"
            type="number"
            min="0"
            step="0.1"
            value={buyAmount}
            onChange={(e) => changeBuyAmount(e.target.value)}
          />
          <button
            className="action"
            onClick={onBuy}
            disabled={!uiConnected || !coin || busy || !accepted}
          >
            {busy && workingAction === "buy"
              ? "Working…"
              : `Buy the ${formatName} coin`}
          </button>
        </div>
        <div>
          <label className="field" htmlFor="fmt-sell">
            Sell tokens
          </label>
          <div className="preset-row" role="group" aria-label="Share of your token balance">
            {[
              { label: "25%", share: 0.25 },
              { label: "50%", share: 0.5 },
              { label: "75%", share: 0.75 },
              { label: "Max", share: 1 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                className="preset"
                disabled={!uiConnected || myTokens <= 0}
                onClick={() => fillShareTokens(myTokens, p.share)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <input
            id="fmt-sell"
            className="amount"
            type="text"
            inputMode="decimal"
            value={sellAmount}
            onChange={(e) => changeSellAmount(e.target.value)}
            placeholder={`You hold ${fmtTokens(myTokens)}`}
          />
          <button
            className="action"
            onClick={onSell}
            disabled={!uiConnected || !coin || busy || !accepted}
          >
            {busy && workingAction === "sell" ? "Working…" : "Sell"}
          </button>
        </div>
      </div>
      )}

      {uiConnected && !accepted && (
        <p className="status">Tick the terms box to open the trade buttons.</p>
      )}
      {retryIntent && (
        <div className="wallet-box" style={{ marginBottom: 14 }}>
          <p className="status err" style={{ margin: "0 0 10px" }}>
            Phantom hit an internal error and sent you back, so that trade
            was never signed and nothing was charged.
            {retryIntent.fill
              ? retryIntent.fill.side === "buy"
                ? ` Your buy of ${retryIntent.fill.amountSol} test SOL is kept.`
                : ` Your sell of ${retryIntent.fill.amountTokens} tokens is kept.`
              : ""}
            {session.phantomSession
              ? " It can go again on the fresh connection."
              : " Connect your wallet again first, then retry it here."}
          </p>
          <button
            type="button"
            className="action"
            onClick={onRetryIntent}
            disabled={busy}
          >
            {session.phantomSession
              ? "Retry the same trade"
              : "Reconnect and retry this trade"}
          </button>
        </div>
      )}
      {status && <p className={`status ${statusKind}`}>{status}</p>}

      <p className="status">
        This is practice. The money is fake.{" "}
        <a
          href={`https://solscan.io/account/${coinData.coin_pda}?cluster=devnet`}
          target="_blank"
          rel="noopener noreferrer"
        >
          See this coin on Solscan
        </a>
      </p>
    </div>
  );
}
