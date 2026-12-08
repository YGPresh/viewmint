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
import { recordCoinFill } from "../lib/coinLedger";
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
import { useTermsAccepted } from "./TermsTick";
import GrowFill from "./GrowFill";
import CoinBelow from "./CoinBelow";
import Link from "next/link";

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
  const launchTime = Number(readU64(data, 98));
  return {
    vSol,
    vTok,
    realSol,
    tokensSold,
    graduated: data[97] === 1,
    launchTime: launchTime > 0 ? launchTime : null,
    price: vTok > 0 ? vSol / vTok : 0,
  };
}

// A launch date stands in plain words, never a raw GMT
// timestamp (free roam, Dec 6, 2026).
function plainDate(sec) {
  if (!sec) return "";
  return new Date(sec * 1000).toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// What an amount buys, from the coin's live curve state with
// the program's own maths — the received figure's rendering
// only; trades still build and simulate exactly as before.
function estimateBuyTokens(coin, sol) {
  const net = sol * 0.98;
  const k = coin.vSol * coin.vTok;
  const newVTok = k / (coin.vSol + net);
  return Math.max(coin.vTok - newVTok, 0);
}

function estimateSellSol(coin, tokens) {
  const k = coin.vSol * coin.vTok;
  const newVTok = coin.vTok + tokens;
  let gross = coin.vSol - k / newVTok;
  if (gross > coin.realSol) gross = coin.realSol;
  return Math.max(gross * 0.98, 0);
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
function friendlyTradeError(e, leg) {
  const raw = (e && e.message ? e.message : String(e || "")).trim();
  if (isRateLimit(e)) {
    return "The test network is busy right now. Wait a few seconds and tap again.";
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
  if (/reject|declined|cancel/i.test(raw)) {
    return "The wallet declined the request, so nothing was sent.";
  }
  if (/walletnotready|not installed|no wallet/i.test(raw)) {
    return "No wallet was found in this browser. Install a Solana wallet like Phantom, then come back and connect.";
  }
  if (/walletnotconnected|wallet not connected|not connected/i.test(raw)) {
    return "Connect your wallet first, then try again.";
  }
  if (/insufficient|not enough/i.test(raw)) {
    // The short leg is named (Dec 7, 2026): a sell that
    // cannot cover names the coin, a buy names the SOL.
    return leg === "coin"
      ? "There is not enough of this coin in your wallet to sell that much."
      : "There is not enough test SOL for that trade. Get free test SOL on the test trading page first.";
  }
  if (/failed to fetch|fetch failed|load failed|network|timeout|timed out|socket|econn|bad gateway|gateway timeout|service unavailable|\b502\b|\b503\b|\b504\b/i.test(raw)) {
    return "No connection to the test network right now. Check your network and try again. Nothing was sent.";
  }
  if (
    e &&
    (e.name === "SendTransactionError" ||
      e.transactionMessage ||
      Array.isArray(e.logs))
  ) {
    return "It failed on the test network, and your money did not move.";
  }
  // The honest fallback (Dec 7, 2026, the founder's error
  // line ruling): never invent a cause.
  return "Something went wrong on our side. Your money did not move. Try again.";
}

export default function FormatTrade({ coinData, formatName, factsAbove = false, showChart = false }) {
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
  // One panel, one side at a time (Tear Down Pass 6.4).
  const [side, setSide] = useState("buy");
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
            "The test network is busy just now. Nothing is wrong on your side. Try again in a moment."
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
    const onReturn = () => { if (document.visibilityState !== "hidden") refresh(); };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => { clearInterval(t); window.removeEventListener("focus", onReturn); document.removeEventListener("visibilitychange", onReturn); };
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

  // The full share holds back the network fee reserve (Dec 5,
  // 2026, design upgrade round, Finance guard): filling the
  // whole SOL balance left nothing behind to pay the network
  // fee, so the trade the preset set up could not land. Part
  // shares stay exact shares of the balance. The sell road
  // never passes through here: it fills through
  // fillShareTokens below, and its full share stays whole,
  // as Finance ruled.
  const FEE_RESERVE_SOL = 0.005;
  function fillShare(balance, share, setter) {
    if (balance === null || balance === undefined || balance <= 0) return;
    let v = balance * share;
    if (share >= 1) v = Math.max(v - FEE_RESERVE_SOL, 0);
    setter(String(parseFloat(v.toFixed(6))));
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
        setStatus("The test network is busy right now. Trying your trade again…");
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
        setStatus("The test network is busy right now. Trying your trade again…");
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
    setStatus("Sending your buy to the test network…");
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
        await sendViaLink(ix, "Sending your buy to the test network…", {
          side: "buy",
          amountSol: sol,
        });
        return;
      }
      const sig = await sendAndWait(ix, "Sending your buy to the test network…");
      setStatusKind("ok");
      setStatus(`Buy done. Transaction ${sig}`);
      // The coin fill ledger (Dec 7, 2026, item 18): the
      // confirmed buy records at its confirmation, so the
      // Positions page can state what was put in. The
      // wallet app road and any missed record are rebuilt
      // by the Positions chain backfill.
      recordCoinFill({
        wallet: effectiveAddress,
        coinPda: coinData.coin_pda,
        side: "buy",
        amountIn: sol,
        amountOut: null,
        signature: sig,
      });
      setPopResult({ ok: true, verb: "Buy", signature: sig });
      await refresh();
    } catch (e) {
      if (e && e.sentSignature) {
        // The buy was sent; only its confirmation read failed. Never
        // tell the visitor to tap again and risk a second trade.
        setStatusKind("ok");
        setStatus(
          `Trade sent. It is still confirming on the test network. Transaction ${e.sentSignature}`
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
    setStatus("Sending your sell to the test network…");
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
        await sendViaLink(ix, "Sending your sell to the test network…", {
          side: "sell",
          amountTokens: tokens,
        });
        return;
      }
      const sig = await sendAndWait(ix, "Sending your sell to the test network…");
      setStatusKind("ok");
      setStatus(`Sell done. Transaction ${sig}`);
      recordCoinFill({
        wallet: effectiveAddress,
        coinPda: coinData.coin_pda,
        side: "sell",
        amountIn: tokens,
        amountOut: null,
        signature: sig,
      });
      setPopResult({ ok: true, verb: "Sell", signature: sig });
      await refresh();
    } catch (e) {
      if (e && e.sentSignature) {
        // The sell was sent; only its confirmation read failed. Never
        // tell the visitor to tap again and risk a second trade.
        setStatusKind("ok");
        setStatus(
          `Trade sent. It is still confirming on the test network. Transaction ${e.sentSignature}`
        );
        await refresh();
      } else {
        setStatusKind("err");
        setStatus(`Sell did not go through. ${friendlyTradeError(e, "coin")}`);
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

  // The received figure: recomputes in the same instant as
  // the amount; while the field holds no computable amount
  // it holds its last true value, dimmed (A8 rule 3).
  const buyIn = parseFloat(buyAmount);
  const sellIn = parseAmountText(sellAmount);
  const receiveText =
    !coin || coin === null
      ? null
      : side === "buy"
        ? buyIn > 0
          ? `${fmtTokens(estimateBuyTokens(coin, buyIn))} tokens`
          : null
        : sellIn > 0
          ? `${fmtSol(estimateSellSol(coin, sellIn))} test SOL`
          : null;
  // The held receipt belongs to its side: a buy receipt
  // (tokens) must never stand on the sell panel, whose
  // receipt is test SOL (head phone roam, Dec 6, 2026).
  const lastReceiveRef = useRef({ side: "", text: "" });
  useEffect(() => {
    if (receiveText) lastReceiveRef.current = { side, text: receiveText };
  }, [receiveText, side]);
  const lastAmountRef = useRef({ buy: "0.2", sell: "" });
  useEffect(() => {
    if (buyIn > 0) lastAmountRef.current.buy = buyAmount;
  }, [buyAmount, buyIn]);
  useEffect(() => {
    if (sellIn > 0) lastAmountRef.current.sell = sellAmount;
  }, [sellAmount, sellIn]);

  return (
    <div>
      <TradeResultPop result={popResult} onClose={() => setPopResult(null)} />
      <WalletHandoffCard
        open={!!handoffCard}
        kind={handoffCard ? handoffCard.kind : "trade"}
        onAcknowledge={acknowledgeHandoff}
        onCancel={cancelHandoff}
      />
      <div className={`coin-panel-stack${uiConnected ? "" : " coin-waiting"}`}>
      {coin === undefined ? (
        loadError ? (
          <p className="status err">{loadError}</p>
        ) : (
          <p className="status">
            <span className="live-dot pulse" aria-hidden="true" />{" "}
            Loading the live coin price. This takes a few seconds.
          </p>
        )
      ) : coin === null ? (
        <p className="status err">
          This coin could not be read from the test network just now.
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
              <div>
                <span className="vm-micro coin-figure-label">Price now</span>
                <span className="vm-wow-panel num" style={{ display: "block" }}>
                  {fmtSol(coin.price * 1000000)} test SOL
                </span>
                <span className="vm-small" style={{ color: "var(--ink-quiet)" }}>
                  Price per 1,000,000 tokens
                </span>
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
          {!factsAbove && (
            <div style={{ marginTop: 14 }}>
              <span className="vm-micro coin-figure-label">Of the goal</span>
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

      {prepNote && (
        <p className="status" style={{ marginTop: 12 }}>
          {prepNote}
        </p>
      )}

      {uiConnected && mySol !== null && mySol <= 0 ? (
        <>
          {/* The panel's second connected state (finding 56,
              Dec 6, 2026): connected with an empty purse, the
              trade controls swap whole to the funding shape —
              the named figures standing and one primary door
              to the free test money, which lives on the test
              trading page (this panel's own standing words). */}
          <div className="coin-stack-block">
            <span className="coin-stack-label">Your balance</span>
            <p className="coin-balance-line num">
              <b>0 test SOL</b>
              <span className="coin-balance-sep" aria-hidden="true">·</span>
              <span>
                You hold{" "}
                <b>
                  {myTokens !== null && myTokens > 0
                    ? `${fmtTokens(myTokens)} tokens`
                    : "nothing yet"}
                </b>
              </span>
            </p>
          </div>
          <p className="vm-small" style={{ margin: 0 }}>
            Your wallet holds no test SOL, so there is nothing
            to trade with yet. Free test money stands on the
            test trading page and takes a few seconds.
          </p>
          <Link href="/test" className="action coin-action">
            <span className="coin-action-side">Get Free Test SOL</span>
            <span className="coin-action-amount">
              on the test trading page
            </span>
          </Link>
        </>
      ) : (
      <>
      {/* One panel (Wave 3, Dec 6, 2026): side chips at the
          head, one primary button at the foot carrying side
          and amount (Tear Down 6.4). Signed out, the panel
          keeps its full shape in waiting dress and the button
          stands as a connect door (sheet B6). */}
      <div className="coin-side-chips" role="group" aria-label="Choose a side">
        <button
          type="button"
          className={side === "buy" ? "coin-side-chip on" : "coin-side-chip"}
          onClick={() => setSide("buy")}
          aria-pressed={side === "buy"}
        >
          Buy
        </button>
        <button
          type="button"
          className={side === "sell" ? "coin-side-chip on" : "coin-side-chip"}
          onClick={() => setSide("sell")}
          aria-pressed={side === "sell"}
        >
          Sell
        </button>
      </div>

      {/* YOUR BALANCE (Tear Down 6.3; compressed Dec 7, 2026,
          the founder's coin panel squeeze): one line, the
          test SOL balance and the holding. The wallet address
          is not repeated; the site header already shows it. */}
      <p className="vm-small coin-balance-line">
        {session.address ? (
          mySol !== null ? (
            <>
              <b>{fmtSol(mySol)} test SOL</b>
              {" "}· You hold <b>{fmtTokens(myTokens)}</b> of this coin
            </>
          ) : (
            <>
              You hold <b>{fmtTokens(myTokens)}</b> of this coin
            </>
          )
        ) : (
          "Connect your test wallet and your balance stands here."
        )}
      </p>

      {side === "buy" ? (
        <div>
          <label className="field" htmlFor="fmt-buy">
            Buy with test SOL
          </label>
          <div className="preset-row" role="group" aria-label="Quick amounts">
            {["0.1", "0.5", "1"].map((v) => (
              <button key={v} type="button" className={buyAmount === v ? "preset active" : "preset"} onClick={() => changeBuyAmount(v)} disabled={!uiConnected}>{v} SOL</button>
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
            disabled={!uiConnected}
          />
        </div>
      ) : (
        <div>
          <label className="field" htmlFor="fmt-sell">
            Sell tokens
          </label>
          {uiConnected && myTokens <= 0 && (
            <p className="vm-small" style={{ margin: "0 0 10px" }}>
              You hold none of this coin yet, so there is nothing to
              sell. Buy first, and this side opens with your balance
              standing in the field.
            </p>
          )}
          <div className="preset-row" role="group" aria-label="Share of your token balance">
            {[
              { label: "25%", share: 0.25 },
              { label: "50%", share: 0.5 },
              { label: "75%", share: 0.75 },
              { label: "Max", share: 1 },
            ].map((pr) => (
              <button
                key={pr.label}
                type="button"
                className="preset"
                disabled={!uiConnected || myTokens <= 0}
                onClick={() => fillShareTokens(myTokens, pr.share)}
              >
                {pr.label}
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
            disabled={!uiConnected}
          />
        </div>
      )}

      <div>
        <span className="vm-micro coin-figure-label">You receive</span>
        <span className="vm-wow-panel coin-receive-figure num">
          {receiveText || (
            <span className="amount-dim">
              {lastReceiveRef.current.side === side
                ? lastReceiveRef.current.text
                : "—"}
            </span>
          )}
        </span>
      </div>

      {uiConnected ? (
        <button
          className="action coin-action"
          onClick={side === "buy" ? onBuy : onSell}
          disabled={!uiConnected || !coin || busy || !accepted}
        >
          {busy ? (
            "Working…"
          ) : (
            <>
              <span className="coin-action-side">
                {side === "buy" ? "Buy" : "Sell"}
              </span>
              <span aria-hidden="true">·</span>
              <span className="coin-action-amount num">
                <span
                  className={
                    (side === "buy" ? buyIn : sellIn) > 0 ? undefined : "amount-dim"
                  }
                >
                  {(side === "buy" ? buyIn : sellIn) > 0
                    ? side === "buy"
                      ? buyAmount
                      : sellAmount
                    : side === "buy"
                      ? lastAmountRef.current.buy
                      : lastAmountRef.current.sell || "0"}
                </span>{" "}
                {side === "buy" ? "test SOL" : "tokens"}
              </span>
            </>
          )}
        </button>
      ) : (
        <TradeConnect
          label={isMobile ? "Open in your wallet app to trade" : undefined}
        />
      )}
      {/* The fee line and the pool line seat under the
          button (Dec 7, 2026, the founder's coin panel
          squeeze): the fee keeps its exact words, and the
          pool block that stood at the panel's top becomes
          one small muted line beside it. The creator share
          builds up in the locked pool for the format's
          creators, never to one channel. */}
      <p className="coin-under-line">Fee 2% inside the trade · 1% to the format creators' pool, 1% to ViewMint.</p>
      <p className="coin-under-line">Creator fees collect in The Format Contributors Pool · {shortWallet(coinData.creator_claim_pool)}</p>
      </>
      )}
      {!uiConnected && (
        <p className="status" style={{ margin: 0 }}>
          Connect once and this panel trades with test money.
          {isMobile &&
            " On a phone, connect inside your wallet app's browser."}
        </p>
      )}
      {uiConnected && (
        <p className="vm-small" style={{ margin: 0, color: "var(--ink-quiet)" }}>
          {accepted ? <><a href="/terms" target="_blank" rel="noreferrer">ViewMint terms</a></> : <><label style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} /> Accept the <a href="/terms" target="_blank" rel="noreferrer">ViewMint terms</a> to trade</label></>}
        </p>
      )}

      </div>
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
        This runs with test money, not real money.{" "}
        <a
          href={`https://solscan.io/account/${coinData.coin_pda}?cluster=devnet`}
          target="_blank"
          rel="noopener noreferrer"
        >
          See this coin on Solscan
        </a>
      </p>

      <CoinBelow
        coinPda={coinData.coin_pda}
        programId={coinData.program}
        showChart={showChart}
        pricePerMillion={coin ? coin.price * 1000000 : null}
        countingSince={
          coin && coin.launchTime ? plainDate(coin.launchTime) : null
        }
      />
    </div>
  );
}
