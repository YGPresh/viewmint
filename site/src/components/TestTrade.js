"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import TradeConnect from "./TradeConnect";
import TradeResultPop from "./TradeResultPop";
import WalletHandoffCard from "./WalletHandoffCard";
import {
  ComputeBudgetProgram,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  COIN_CREATOR,
  COIN_HOUSE,
  COIN_ID,
  PROGRAM_ID,
  TOKEN_DECIMALS,
} from "../config/testCoin";
import InteractiveChart from "./InteractiveChart";
import { useWalletSession } from "../lib/walletSession";
import { recordCoinFill } from "../lib/coinLedger";
import {
  handTransactionToPhantom,
  takePhantomSignResult,
  submitPhantomSignResult,
  readSignRetryIntent,
  takeSignRetryIntent,
} from "../lib/phantomLink";
import { coachSeen, markCoachSeen } from "../lib/coachMarks";
import { useTermsAccepted } from "./TermsTick";
import GrowFill from "./GrowFill";
import CoinBelow from "./CoinBelow";
import CoinFold from "./CoinFold";

const TOKEN_UNIT = 10 ** TOKEN_DECIMALS;
const GRADUATION_SOL = 85;
const GUARD_SECONDS = 15 * 60;

// Instruction data helpers. These mirror the trade test script in
// trading-engine/client/trade-test.js exactly: one tag byte, then an
// unsigned 64 bit number in little endian form.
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
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(
    offset,
    true
  );
}

// Coin account layout, from the program:
// 65 virtual SOL (lamports), 73 virtual tokens (base units),
// 81 real SOL (lamports), 89 tokens sold (base units), 97 graduated flag,
// 98 launch time (unix seconds, 8 bytes).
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

// Position account layout: 65 balance (base units).
function parsePosition(data) {
  return Number(readU64(data, 65)) / TOKEN_UNIT;
}

// Minimal base58 decoder, enough for instruction data in parsed
// transactions. Written here so the page needs no extra dependency.
const B58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function b58decode(str) {
  if (!str) return null;
  const bytes = [];
  for (const ch of str) {
    const val = B58_ALPHABET.indexOf(ch);
    if (val === -1) return null;
    let carry = val;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry % 256;
      carry = Math.floor(carry / 256);
    }
    while (carry > 0) {
      bytes.push(carry % 256);
      carry = Math.floor(carry / 256);
    }
  }
  let zeros = 0;
  while (zeros < str.length && str[zeros] === "1") zeros++;
  const out = new Uint8Array(zeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[zeros + i] = bytes[bytes.length - 1 - i];
  }
  return out;
}

// Curve replay, mirroring the program's own maths in integer lamports
// and base units: a 2 percent fee inside every trade (1 percent to the
// creator, 1 percent to the house), the net moving the constant product
// curve, and a sell never paying out more than the real pot holds.
// Starts from the launch state: 30 SOL virtual against 1,030,000,000
// tokens virtual.
const V_SOL_0 = 30000000000n;
const V_TOK_0 = 1030000000000000n;
const GENESIS_PRICE = 30 / 1030000000; // SOL per token at launch

function replayTrades(raw) {
  let vSol = V_SOL_0;
  let vTok = V_TOK_0;
  let realSol = 0n;
  const out = [];
  for (const t of raw) {
    let sol;
    let tokens;
    if (t.side === "buy") {
      const fee = (t.amount * 200n) / 10000n;
      const net = t.amount - fee;
      const k = vSol * vTok;
      const newVSol = vSol + net;
      const newVTok = k / newVSol;
      const tokensOut = vTok - newVTok;
      vSol = newVSol;
      vTok = newVTok;
      realSol += net;
      sol = Number(t.amount) / LAMPORTS_PER_SOL;
      tokens = Number(tokensOut) / TOKEN_UNIT;
    } else {
      const k = vSol * vTok;
      const newVTok = vTok + t.amount;
      let gross = vSol - k / newVTok;
      if (gross > realSol) gross = realSol;
      const fee = (gross * 200n) / 10000n;
      const net = gross - fee;
      vSol = vSol - gross;
      vTok = newVTok;
      realSol -= gross;
      sol = Number(net) / LAMPORTS_PER_SOL;
      tokens = Number(t.amount) / TOKEN_UNIT;
    }
    out.push({
      time: t.time,
      wallet: t.wallet,
      side: t.side,
      sol,
      tokens,
      price:
        Number(vSol) / LAMPORTS_PER_SOL / (Number(vTok) / TOKEN_UNIT),
    });
  }
  return out;
}

function fmtSol(n) {
  // Readability Wave A (Dec 4): whole numbers carry their
  // decimals like their neighbours — a bare 0 and a bare 5
  // stood among decimal rows in the trades table and read
  // as a different unit.
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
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

function fmtPrice(n) {
  if (!n) return "…";
  if (n < 0.01) return n.toFixed(10).replace(/0+$/, "").replace(/\.$/, ".0");
  return n.toFixed(6);
}

function fmtTokensCompact(n) {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(n);
}

// A raw GMT timestamp never reaches the page (free roam,
// Dec 6, 2026): a launch date stands in plain words.
function plainDate(sec) {
  if (!sec) return "";
  return new Date(sec * 1000).toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// What an amount buys, worked out from the coin's live curve
// state with the program's own maths (2 percent fee inside,
// constant product, a sell capped by the real pot). This is
// the received figure's rendering only: the trade itself is
// still built and simulated exactly as before.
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

function fmtClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function shortWallet(w) {
  return w && w.length > 10 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w;
}

function fmtTradeTime(t) {
  if (!t) return "…";
  return new Date(t * 1000).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// The coin's face, drawn from its own numbers (Dec 5, 2026,
// visual upgrade round, the board's vote on the coin
// picture): the old face carried its graduation progress as
// a lit arc on a ring, a figure a stranger had to be taught
// to read, over a hatched ground. The seats voted 6 to 2 to
// 1 for the rising fill: the emerald now rises up the disc
// from its foot, and the height of the rise IS the share of
// the 85 SOL goal collected so far, the same chain state the
// panel below prints as a number. A stranger reads a rising
// coin in one look, no legend. The V stands in the house's
// light colour, readable on the deep ground and on the fill
// alike. Pure SVG, drawn at render, nothing to load.
function CoinVisual({ pct }) {
  const lit = Math.max(0, Math.min(pct || 0, 100));
  const fillH = (44 * lit) / 100;
  return (
    <svg
      className="coin-visual"
      viewBox="0 0 48 48"
      width="48"
      height="48"
      role="img"
      aria-label={`ViewMint test coin, ${lit.toFixed(1)} percent of the way to graduation`}
    >
      <defs>
        <clipPath id="coinvisual-clip">
          <circle cx="24" cy="24" r="22" />
        </clipPath>
        <linearGradient id="coinvisual-fill" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#059669" />
          <stop offset="1" stopColor="#34d399" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="22" fill="#082e24" stroke="rgba(16, 90, 70, 0.5)" />
      <g clipPath="url(#coinvisual-clip)">
        {fillH > 0 && (
          <>
            <rect
              x="2"
              y={46 - fillH}
              width="44"
              height={fillH}
              fill="url(#coinvisual-fill)"
            />
            <rect x="2" y={46 - fillH} width="44" height="1.6" fill="#a7f3d0" opacity="0.85" />
          </>
        )}
      </g>
      <circle cx="24" cy="24" r="19.5" fill="none" stroke="rgba(16, 90, 70, 0.5)" strokeWidth="1" opacity="0.8" />
      <text x="24" y="29.5" textAnchor="middle" fontSize="13" fontWeight="800" fill="#f2f6f3">
        V
      </text>
    </svg>
  );
}

const TIMEFRAMES = [
  { id: "5m", label: "5m", seconds: 300 },
  { id: "1h", label: "1H", seconds: 3600 },
  { id: "all", label: "All", seconds: null },
];

// The genesis hash of Solana Devnet. The page checks the chain it is
// actually talking to against this, so a wrong network is named out
// loud instead of failing quietly inside the wallet.
const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

const DEVNET_HINT =
  "Check that Phantom is on Devnet: open Phantom, go to Settings, then Developer Settings, turn on Testnet Mode and pick Devnet. Then try again.";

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

// Reads ride through a short rate limit storm instead of failing
// on the first busy answer: the public endpoint often refuses a
// burst for a few seconds, and a panel that gives up at once
// blames the visitor's connection for the endpoint's mood. Only
// rate limits are retried; a real failure surfaces at once.
async function readWithRetry(fn) {
  const pauses = [1500, 3000];
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!isRateLimit(e) || attempt >= pauses.length) throw e;
      await sleep(pauses[attempt]);
    }
  }
}

// Turn a raw wallet or chain error into a plain sentence, and add the
// Devnet hint whenever the failure smells like a network mismatch
// (Phantom shows a blocked request warning in that case). No raw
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
    return `That request was blocked, which usually means the wallet is on the wrong network. ${DEVNET_HINT}`;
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
      : "There is not enough test SOL for that trade. Use the Get Free Test SOL button first.";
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

export default function TestTrade() {
  const { connection } = useConnection();
  const { publicKey, signTransaction } = useWallet();
  // One connection truth (the Safari trading cure, 2026-12-04):
  // the session's effective address is the connection every
  // surface here answers to. Reads key off it, the panels
  // open on it, the faucet sends to it. Signing splits by
  // what this browser holds: a live wallet in the page signs
  // in the page (the adapter path, untouched); a remembered
  // session with no provider hands the built transaction to
  // Phantom through the signAndSend deep link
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

  const programId = useMemo(() => new PublicKey(PROGRAM_ID), []);
  const creator = useMemo(() => new PublicKey(COIN_CREATOR), []);
  const house = useMemo(() => new PublicKey(COIN_HOUSE), []);

  const coinPda = useMemo(() => {
    const [pda] = PublicKey.findProgramAddressSync(
      [new TextEncoder().encode("coin"), creator.toBuffer(), u64le(COIN_ID)],
      programId
    );
    return pda;
  }, [creator, programId]);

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

  const [coin, setCoin] = useState(undefined); // undefined = loading, null = not live yet
  const [loadError, setLoadError] = useState("");
  const [myTokens, setMyTokens] = useState(0);
  const [mySol, setMySol] = useState(null);
  const [buyAmount, setBuyAmount] = useState("0.5");
  // One panel, one side at a time (Tear Down Pass 6.4): the
  // chips at the panel head choose the side, the one primary
  // button at its foot completes it.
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
  // the visitor with it on every later look, even under the
  // other panel's button and next to a full, valid amount.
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
  const [fees, setFees] = useState(null); // { creator, house } in SOL, from chain history
  const [trades, setTrades] = useState([]); // replayed trades, oldest first
  const [historySettled, setHistorySettled] = useState(false);
  const [historyComplete, setHistoryComplete] = useState(true);
  const [tf, setTf] = useState("all");
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [faucetMsg, setFaucetMsg] = useState("");
  const [faucetLink, setFaucetLink] = useState(false);
  const [clusterOk, setClusterOk] = useState(null); // null = checking, true = Devnet, false = wrong chain
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [isMobile, setIsMobile] = useState(false);
  const [priceFlash, setPriceFlash] = useState("");
  const prevPriceRef = useRef(null);

  // Phone browsers cannot hold a wallet connection on their own; the
  // page works inside the wallet app's own browser. Detect the phone
  // once so the connect area can say so plainly.
  useEffect(() => {
    setIsMobile(
      /Android|iPhone|iPad|iPod/i.test(window.navigator.userAgent || "")
    );
  }, []);

  // Fill an amount field with a share of a live balance (25, 50, 75
  // or 100 percent), trimmed so the field stays clean and editable.
  // The full share holds back the network fee reserve (Dec 5, 2026,
  // design upgrade round, Finance guard): filling the whole SOL
  // balance left nothing behind to pay the network fee, so the
  // trade the preset set up could not land. Part shares stay exact
  // shares of the balance. The sell road never passes through
  // here: it fills through fillShareTokens below, and its full
  // share stays whole, as Finance ruled.
  const FEE_RESERVE_SOL = 0.005;
  function fillShare(balance, share, setter) {
    if (balance === null || balance === undefined || balance <= 0) return;
    let v = balance * share;
    if (share >= 1) v = Math.max(v - FEE_RESERVE_SOL, 0);
    setter(String(parseFloat(v.toFixed(6))));
  }

  // The token share presets write the figure the way the
  // whole site prints it (fmtTokens: commas, two decimals at
  // most), never the raw digit string, and the sell field
  // parses back exactly what it shows.
  function fillShareTokens(balance, share) {
    if (balance === null || balance === undefined || balance <= 0) return;
    changeSellAmount(fmtTokens(balance * share));
  }

  const refresh = useCallback(async () => {
    try {
      setLoadError("");
      const info = await readWithRetry(() => connection.getAccountInfo(coinPda));
      const parsed = info ? parseCoin(info.data) : null;
      setCoin(parsed);
      if (readKey) {
        const bal = await readWithRetry(() => connection.getBalance(readKey));
        setMySol(bal / LAMPORTS_PER_SOL);
        if (positionPda) {
          const pos = await readWithRetry(() =>
            connection.getAccountInfo(positionPda)
          );
          setMyTokens(pos ? parsePosition(pos.data) : 0);
        }
      } else {
        setMyTokens(0);
        setMySol(null);
      }
      return parsed;
    } catch (e) {
      setLoadError(
        isRateLimit(e)
          ? "The test network is busy right now. Wait a few seconds and try again."
          : "The test network is busy just now. Nothing is wrong on your side. Try again in a moment."
      );
      return null;
    }
  }, [connection, coinPda, positionPda, readKey]);

  // One pass over the coin's transaction history feeds two things.
  // Fee counters: in every trade the program pays the creator and the
  // house their share in SOL at trade time, so the fees each wallet
  // has received across this coin's transactions are the true totals.
  // Only gains count; the rent and fees a wallet pays out are ignored.
  // Trade history: every buy and sell instruction for our program is
  // read out of the same transactions and replayed through the curve
  // maths, which gives the price after each trade for the chart and
  // the rows for the recent trades table.
  const loadHistory = useCallback(async () => {
    let historyComplete = true;
    try {
      // The signature read pages until the coin's whole history
      // is in: each page takes the largest chunk the endpoint
      // gives and the next page starts where the last one ended
      // (the `before` cursor). The old single read stopped at
      // the latest 100 trades, so the chart, the fee counters
      // and the table silently described only the newest slice
      // of the coin's life once it passed 100 trades. The page
      // cap is headroom, not a target: 40 pages of 1,000.
      const PAGE = 1000;
      const MAX_PAGES = 40;
      const sigs = [];
      let before;
      for (let page = 0; page < MAX_PAGES; page++) {
        const batch = await readWithRetry(() =>
          connection.getSignaturesForAddress(coinPda, {
            limit: PAGE,
            before,
          })
        );
        sigs.push(...batch);
        if (batch.length < PAGE) break;
        before = batch[batch.length - 1].signature;
      }
      let creatorLamports = 0;
      let houseLamports = 0;
      // The parsed transaction fetches run in parallel
      // batches of eight (Wave 3, Dec 6, 2026): the old read
      // walked the coin's whole history one transaction at a
      // time, and on a busy endpoint that walk outlasted any
      // visitor's patience, so the chart's history gate never
      // opened and the panel stood on its reading line
      // forever. Batches keep the order; only the waiting
      // changes.
      const good = sigs.filter((sg) => !sg.err);
      const perTxByIndex = new Array(good.length).fill(null);
      const BATCH = 8;
      for (let i = 0; i < good.length; i += BATCH) {
        const slice = good.slice(i, i + BATCH);
        // The same two stories cure as CoinBelow (Dec 7,
        // 2026, item 17): a failed parsed transaction fetch
        // retries before it drops, and any fetch still
        // missing after the retries marks the history
        // incomplete, so the chart waits honestly instead
        // of drawing the sparse slice as the coin's story.
        const txs = await Promise.all(
          slice.map(async (sg) => {
            for (let attempt = 0; attempt < 3; attempt++) {
              try {
                return await connection.getParsedTransaction(sg.signature, {
                  maxSupportedTransactionVersion: 0,
                });
              } catch (e) {
                await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
              }
            }
            return null;
          })
        );
        txs.forEach((tx) => {
          if (!tx) historyComplete = false;
        });
        txs.forEach((tx, j) => {
          if (!tx || !tx.meta || tx.meta.err) return;
          const keys = tx.transaction.message.accountKeys.map((k) =>
            k.pubkey.toBase58()
          );
          const ci = keys.indexOf(COIN_CREATOR);
          const hi = keys.indexOf(COIN_HOUSE);
          if (ci >= 0) {
            const d = tx.meta.postBalances[ci] - tx.meta.preBalances[ci];
            if (d > 0) creatorLamports += d;
          }
          if (hi >= 0) {
            const d = tx.meta.postBalances[hi] - tx.meta.preBalances[hi];
            if (d > 0) houseLamports += d;
          }
          const time = good[i + j].blockTime || tx.blockTime || 0;
          const txTrades = [];
          for (const ix of tx.transaction.message.instructions) {
            if (!ix.programId || ix.programId.toBase58() !== PROGRAM_ID) {
              continue;
            }
            if (!ix.data || !ix.accounts || ix.accounts.length === 0) {
              continue;
            }
            const raw = b58decode(ix.data);
            if (!raw || raw.length < 9) continue;
            const tag = raw[0];
            if (tag !== 1 && tag !== 2) continue;
            const amount = new DataView(
              raw.buffer,
              raw.byteOffset,
              raw.byteLength
            ).getBigUint64(1, true);
            txTrades.push({
              time,
              wallet: ix.accounts[0].toBase58(),
              side: tag === 1 ? "buy" : "sell",
              amount,
            });
          }
          if (txTrades.length > 0) perTxByIndex[i + j] = txTrades;
        });
      }
      const perTx = perTxByIndex.filter(Boolean);
      setFees({
        creator: creatorLamports / LAMPORTS_PER_SOL,
        house: houseLamports / LAMPORTS_PER_SOL,
      });
      const chronological = perTx.reverse().flat();
      setTrades(replayTrades(chronological));
    } catch (e) {
      // The counters and the chart simply stay unloaded if the read fails.
      historyComplete = false;
    } finally {
      setHistoryComplete(historyComplete);
      setHistorySettled(true);
      // Settled either way. The chart below renders from
      // whatever points truly stand: three or more points
      // draw the line, fewer render the chart doctrine's stat
      // form — never a reading state (Wave 3, Dec 6, 2026).
    }
  }, [connection, coinPda]);

  useEffect(() => {
    refresh();
    loadHistory();
  }, [refresh, loadHistory]);

  // A trade this panel handed to Phantom before the page
  // navigated away settles on the return landing: the sign
  // result stands in the store (lib/phantomLink), and taking
  // it here shows the receipt and refreshes every read, so
  // the returning visitor lands on the trade's outcome, not
  // on a panel that has forgotten it ever left.
  useEffect(() => {
    const result = takePhantomSignResult("test-trade");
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
      loadHistory();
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
    setRetryIntent(readSignRetryIntent("test-trade"));
  }, [session.phantomSession, session.phantomPublicKey, publicKey]);

  function onRetryIntent() {
    if (!retryIntent) return;
    const fill = retryIntent.fill;
    if (session.phantomSession) {
      const claimed = takeSignRetryIntent("test-trade");
      setRetryIntent(null);
      if (!claimed || !claimed.fill) return;
      if (claimed.fill.side === "buy") onBuy(claimed.fill.amountSol);
      else if (claimed.fill.side === "sell") onSell(claimed.fill.amountTokens);
      return;
    }
    if (fill && fill.side === "buy") onBuy(fill.amountSol);
    else if (fill && fill.side === "sell") onSell(fill.amountTokens);
  }

  // The coin card's loading face used to be a bare heading and
  // a pulsing dot: no words, no bound, no way back if the chain
  // read stalled, so the card read as an empty shell (the re
  // verification scan, Dec 3, 2026). The read itself is sound —
  // the coin account answers through the page's own endpoint —
  // so the repair is in the render: if the read has not settled
  // in 15 seconds, the card says so in words and offers the
  // read again (Fix Wave 6e, Dec 3, 2026).
  const [readStuck, setReadStuck] = useState(false);
  useEffect(() => {
    if (coin !== undefined || loadError) {
      setReadStuck(false);
      return;
    }
    const t = setTimeout(() => setReadStuck(true), 15000);
    return () => clearTimeout(t);
  }, [coin, loadError]);

  // Verify once that the connection really lands on Devnet.
  useEffect(() => {
    let live = true;
    connection
      .getGenesisHash()
      .then((hash) => {
        if (live) setClusterOk(hash === DEVNET_GENESIS);
      })
      .catch(() => {
        if (live) setClusterOk(null);
      });
    return () => {
      live = false;
    };
  }, [connection]);

  // Keep the coin state fresh while the page sits open: a light read
  // every 12 seconds, and the moment the price has moved since the
  // last poll a trade must have landed, so the trade history (and
  // with it the chart and its trade dots) is read again too. The
  // visitor's own trades refresh both at once in onBuy and onSell.
  useEffect(() => {
    const seen = { price: null, busy: false };
    const t = setInterval(async () => {
      if (seen.busy) return;
      seen.busy = true;
      try {
        const c = await refresh();
        if (c) {
          if (seen.price !== null && c.price !== seen.price) {
            await loadHistory();
          }
          seen.price = c.price;
        }
      } catch (e) {
        // A failed poll keeps the last good state on screen.
      } finally {
        seen.busy = false;
      }
    }, 12000);
    return () => clearInterval(t);
  }, [refresh, loadHistory]);

  // Auto-refresh on return: refetch on focus / visibility return.
  useEffect(() => {
    const onReturn = () => { if (document.visibilityState !== "hidden") { refresh(); } };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => { window.removeEventListener("focus", onReturn); document.removeEventListener("visibilitychange", onReturn); };
  }, [refresh]);

  // The big price flashes once when a poll or a trade moves it:
  // house green on a rise, a muted red on a fall, then back to rest.
  useEffect(() => {
    if (!coin) return;
    const prev = prevPriceRef.current;
    prevPriceRef.current = coin.price;
    if (prev === null || prev === coin.price) return;
    setPriceFlash(coin.price > prev ? "flash-up" : "flash-down");
    const t = setTimeout(() => setPriceFlash(""), 950);
    return () => clearTimeout(t);
  }, [coin]);

  // One second tick for the guard countdown.
  useEffect(() => {
    const t = setInterval(
      () => setNowSec(Math.floor(Date.now() / 1000)),
      1000
    );
    return () => clearInterval(t);
  }, []);

  // Send flow, in four calm steps. The transaction is built here with
  // a compute budget, simulated on the real chain before the wallet is
  // asked for anything, signed by the wallet alone (sign only, the
  // wallet never sends, which is the step Phantom used to block with
  // its request warning), then sent raw from this page and confirmed.
  // A rate limit that lands before any signature exists means nothing
  // was sent, so the whole send can be retried. Once a signature
  // exists the trade is never submitted twice; only the confirmation
  // wait is retried, for that same signature, and if the confirmation
  // still cannot be read the error carries the signature on
  // sentSignature so the panel can say the trade was sent.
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
            { signature: sig, blockhash: latest.blockhash, lastValidBlockHeight: latest.lastValidBlockHeight },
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

  // The session signing road: no wallet lives in this page,
  // so the transaction is built and simulated exactly as the
  // live path builds it, then handed whole to Phantom
  // through the signAndSend deep link. Phantom signs and
  // sends it after the visitor's approval tap; the signature
  // comes back with the return and the mount effect above
  // settles the panel. A rate limit before the handoff means
  // nothing was sent, so the build retries on the same
  // pauses; the handoff itself navigates the page away, so
  // this function only ever returns by throwing or by the
  // navigation beginning.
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
          context: "test-trade",
          verb: "Trade",
          returnUrl: window.location.href,
          // The trade's facts ride the handoff so a Phantom
          // internal error (-32603) can leave them behind as
          // a retry intent (lib/phantomLink).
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
    // against whatever valid amount the field was showing.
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
        coinPda: coinPda.toBase58(),
        side: "buy",
        amountIn: sol,
        amountOut: null,
        signature: sig,
      });
      setPopResult({ ok: true, verb: "Buy", signature: sig });
      await refresh();
      await loadHistory();
    } catch (e) {
      if (e && e.sentSignature) {
        // The buy was sent; only its confirmation read failed. Never
        // tell the visitor to tap again and risk a second trade.
        setStatusKind("ok");
        setStatus(
          `Trade sent. It is still confirming on the test network. Transaction ${e.sentSignature}`
        );
        await refresh();
        await loadHistory();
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
    // tap passes the click event, never an amount. The field
    // is read through parseAmountText, so the formatted
    // figure it shows is the value it parses.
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
        coinPda: coinPda.toBase58(),
        side: "sell",
        amountIn: tokens,
        amountOut: null,
        signature: sig,
      });
      setPopResult({ ok: true, verb: "Sell", signature: sig });
      await refresh();
      await loadHistory();
    } catch (e) {
      if (e && e.sentSignature) {
        // The sell was sent; only its confirmation read failed. Never
        // tell the visitor to tap again and risk a second trade.
        setStatusKind("ok");
        setStatus(
          `Trade sent. It is still confirming on the test network. Transaction ${e.sentSignature}`
        );
        await refresh();
        await loadHistory();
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

  // Free practice money. The tap first asks the test network
  // for a 2 SOL airdrop through the page's own connection.
  // That is the only in house drop left: the public Devnet
  // endpoint's own faucet is closed on this cluster (it
  // answers HTTP 410 in the cluster's own words, proven in
  // Peace's walk, Dec 5, 2026), so asking it directly only
  // ever burned the visitor's wait and ended in a "busy"
  // message that was never true. When the in house drop
  // does not land, the panel says so plainly and offers the
  // one road that works, Solana's own faucet page, as a
  // plain link the visitor taps themselves (a real new tab;
  // no code path here opens another site, because inside
  // the Phantom app browser a scripted window.open takes
  // over the single webview and the way back kills the
  // wallet session), with the wallet address copied for
  // pasting. With no wallet there is no address to send to,
  // so the panel says to connect first.
  async function onGetSol() {
    // An airdrop needs an address and nothing else: no
    // signature is ever asked for one. The session's address
    // is therefore enough, in Safari as anywhere, and the
    // connect first line below is spoken only when no
    // address stands at all.
    if (!readKey) {
      setFaucetLink(false);
      setFaucetMsg("Connect your test wallet first.");
      return;
    }
    setFaucetBusy(true);
    setFaucetLink(false);
    setFaucetMsg("Asking the test network for 2 free test SOL…");
    let landed = false;
    try {
      const sig = await connection.requestAirdrop(
        readKey,
        2 * LAMPORTS_PER_SOL
      );
      await connection.confirmTransaction(sig, "confirmed");
      landed = true;
    } catch (e) {
      landed = false;
    }
    if (landed) {
      setFaucetMsg("Done. 2 test SOL just landed in your wallet.");
      await refresh();
    } else {
      try {
        await navigator.clipboard.writeText(readKey.toBase58());
      } catch (clipErr) {
        // Only the copy shortcut is lost; the link still stands.
      }
      setFaucetMsg(
        "The test network's own drop did not land. The free test money now comes from Solana's free test SOL page: your wallet address is copied, so open the page, paste your address, and the test SOL lands in this wallet."
      );
      setFaucetLink(true);
    }
    setFaucetBusy(false);
  }

  const guardRemaining =
    coin && coin.launchTime ? coin.launchTime + GUARD_SECONDS - nowSec : null;
  const guardActive = guardRemaining !== null && guardRemaining > 0;
  const graduationPct =
    coin && coin.realSol > 0
      ? Math.min((coin.realSol / GRADUATION_SOL) * 100, 100)
      : 0;

  // Chart points: the launch point, then the price after every trade.
  // The timeframe windows end at the latest trade, so a quiet test
  // coin still shows its real shape under every button.
  const chartPoints = useMemo(() => {
    if (!coin) return [];
    const genesisT =
      coin.launchTime ||
      (trades.length > 0 ? trades[0].time : Math.floor(Date.now() / 1000));
    const genesis = { t: genesisT, price: GENESIS_PRICE };
    if (trades.length === 0) {
      return [genesis, { t: Math.floor(Date.now() / 1000), price: coin.price }];
    }
    return [genesis, ...trades.map((tr) => ({ t: tr.time, price: tr.price }))];
  }, [coin, trades]);

  const shownPoints = useMemo(() => {
    const frame = TIMEFRAMES.find((f) => f.id === tf);
    if (!frame || frame.seconds === null || chartPoints.length === 0) {
      return chartPoints;
    }
    const endT = chartPoints[chartPoints.length - 1].t;
    const start = endT - frame.seconds;
    const inside = chartPoints.filter((p) => p.t >= start);
    const before = chartPoints.filter((p) => p.t < start);
    if (before.length > 0) {
      return [
        { t: start, price: before[before.length - 1].price },
        ...inside,
      ];
    }
    return inside;
  }, [chartPoints, tf]);

  // Trade dots for the chart: every real trade inside the shown
  // window, from the same history read that feeds the trades table.
  const chartMarkers = useMemo(() => {
    if (shownPoints.length === 0) return [];
    const start = shownPoints[0].t;
    const end = shownPoints[shownPoints.length - 1].t;
    return trades
      .filter((tr) => tr.time >= start && tr.time <= end)
      .map((tr) => ({ t: tr.time, side: tr.side }));
  }, [trades, shownPoints]);

  // The change across the window on screen, first point to last.
  const windowChange = useMemo(() => {
    if (shownPoints.length < 2) return null;
    const first = shownPoints[0].price;
    const last = shownPoints[shownPoints.length - 1].price;
    if (!first) return null;
    return {
      sol: (last - first) * 1000000,
      pct: ((last - first) / first) * 100,
    };
  }, [shownPoints]);

  // The received figure (money doctrine, Tear Down 4.3): it
  // recomputes in the same instant as the amount, from the
  // curve maths above. While the field holds no amount that
  // can be computed, it holds its last true value, dimmed
  // (A8 rule 3) — never an estimate flashed for one beat.
  const buyIn = parseFloat(buyAmount);
  const sellIn = parseAmountText(sellAmount);
  const receiveText = !coin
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
  const lastAmountRef = useRef({ buy: "0.5", sell: "" });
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
      <div className="card coin-card featured">
        {loadError ? (
          <div>
            <h2 className="channel-name" style={{ marginBottom: 10 }}>
              The test coin
            </h2>
            <p className="status err">{loadError}</p>
          </div>
        ) : coin === undefined ? (
          <div>
            <h2 className="channel-name" style={{ marginBottom: 10 }}>
              The test coin
            </h2>
            {readStuck ? (
              <div>
                <p style={{ fontSize: 16, margin: "6px 0" }}>
                  The test network is taking a long time to answer.
                </p>
                <p
                  style={{
                    color: "var(--muted)",
                    fontSize: 15,
                    margin: "0 0 12px",
                  }}
                >
                  This card reads the coin straight from the chain,
                  and the read has not come back yet. Nothing is
                  wrong on your side.
                </p>
                <button
                  className="ghost"
                  onClick={() => {
                    setReadStuck(false);
                    refresh();
                  }}
                >
                  Try again
                </button>
              </div>
            ) : (
              <p className="status">
                <span className="live-dot pulse" aria-hidden="true" />{" "}
                Loading the live coin price. This takes a few seconds.
              </p>
            )}
          </div>
        ) : coin === null ? (
          <div>
            <h2 className="channel-name" style={{ marginBottom: 10 }}>
              The test coin
            </h2>
            <p style={{ fontSize: 16, margin: "6px 0" }}>
              The test coin is not on the test network yet.
            </p>
            <p style={{ color: "var(--muted)", fontSize: 15, margin: 0 }}>
              The program is written and proven, and it goes onto the test
              chain once the deployer wallet holds test SOL. This page wakes
              up on its own the moment the coin exists. Nothing is wrong,
              and there is nothing you need to fix here.
            </p>
          </div>
        ) : (
          <div>
            <div className="coin-id">
              <CoinVisual pct={graduationPct} />
              <div>
                <div className="coin-id-name">
                  ViewMint Test Coin
                  <span className="ticker-chip big">$VMINT</span>
                </div>
                <div className="coin-id-sub">
                  Demo creator coin · Price in test mode
                </div>
              </div>
              <div className="coin-goal-read">
                <span className="vm-micro coin-figure-label">Of the goal</span>
                <span className="vm-wow-row coin-goal-pct num">
                  {graduationPct.toFixed(1)}%
                </span>
                <span className="vm-small" style={{ color: "var(--ink-quiet)" }}>
                  {fmtSol(coin.realSol)} of 85 test SOL collected
                </span>
              </div>
            </div>
            <div className="chart-head">
              <h2 className="channel-name" style={{ fontSize: 16 }}>
                Price
              </h2>
              <div className="tabs" role="tablist" aria-label="Chart timeframe">
                {TIMEFRAMES.map((f) => (
                  <button
                    key={f.id}
                    className={tf === f.id ? "tab active" : "tab"}
                    onClick={() => setTf(f.id)}
                    role="tab"
                    aria-selected={tf === f.id}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="live-price-row">
              <span className="vm-micro coin-figure-label" style={{ flexBasis: "100%" }}>
                Price now
              </span>
              <span className="live-dot pulse" aria-hidden="true" />
              <span className={`big-price num ${priceFlash}`}>
                {fmtSol(coin.price * 1000000)}
              </span>
              <span className="big-price-unit">test SOL per 1M tokens</span>
              {windowChange && (
                <span
                  className={`price-change ${
                    windowChange.sol > 0
                      ? "up"
                      : windowChange.sol < 0
                        ? "down"
                        : ""
                  }`}
                >
                  {windowChange.sol >= 0 ? "+" : "-"}
                  {fmtSol(Math.abs(windowChange.sol))} (
                  {windowChange.pct >= 0 ? "+" : "-"}
                  {Math.abs(windowChange.pct).toFixed(2)}%) in this window
                </span>
              )}
            </div>
            {shownPoints.length >= 3 ? (
              <InteractiveChart
                points={shownPoints.map((p) => ({ t: p.t, v: p.price * 1000000 }))}
                markers={chartMarkers}
                format="price"
                hideTimeframes
                height={180}
              />
            ) : (
              <div className="coin-chart-stat">
                <span className="vm-wow-panel num">
                  {fmtSol(coin.price * 1000000)} test SOL
                </span>
                <p className="vm-small coin-chart-stat-line">
                  Price per 1,000,000 tokens. Counting began{" "}
                  {coin.launchTime
                    ? plainDate(coin.launchTime)
                    : "on the test network"}
                  . The price line stands here once three trades
                  have landed.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {clusterOk === false && (
        <p className="status err">Warning: this page is not reaching the Solana Devnet chain right now, so trades cannot go through.</p>
      )}
      {prepNote && (
        <p className="status" style={{ margin: "0 0 14px" }}>
          {prepNote}
        </p>
      )}

      {/* One coin panel (Wave 3, Dec 6, 2026): two side chips
          at its head choose the side, one primary button at
          its foot completes the trade carrying side and
          amount (Tear Down 6.4). Signed out, the panel keeps
          its full shape in waiting dress — price above, coin
          face, amount field standing quiet, and the button
          standing as a connect door (sheet B6) — never absent
          boxes. */}
      <div
        className={`card trade-panel vm-money coin-trade${uiConnected ? "" : " coin-waiting"}`}
        style={{ marginBottom: 16 }}
      >
        <div className="coin-panel-stack">
          {/* The chart's caption and the status row fold into
              the panel head as one small line (Dec 7, 2026,
              the founder's Test trading squeeze): the loose
              card above the panel dies, and the page reads
              identity, goal and price, chart, trade panel. */}
          {coin && (
            <p className="coin-under-line">
              Price after each trade · green dots buys, red dots sells ·{" "}
              {coin.graduated
                ? "Grown up to the open market"
                : "Trading on the price line"}
            </p>
          )}
          {uiConnected && mySol !== null && mySol <= 0 ? (
            <>
              {/* The panel's second connected state (finding
                  56, Dec 6, 2026): connected with an empty
                  purse, the panel swaps whole to its funding
                  shape — the named figures standing, no trade
                  controls, and one primary button that funds.
                  No SOL means no trade can pay its own fee, so
                  there is nothing else honest to offer here. */}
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
                Your wallet holds no test SOL, so there is
                nothing to trade with yet. Free test money
                takes a few seconds and nothing real moves.
              </p>
              <button
                type="button"
                className="action coin-action"
                onClick={onGetSol}
                disabled={faucetBusy}
              >
                <span className="coin-action-side">
                  {faucetBusy ? "Sending test SOL…" : "Get Free Test SOL"}
                </span>
              </button>
              {faucetMsg && (
                <p className="coin-note" style={{ margin: 0 }}>
                  {faucetMsg}
                  {faucetLink ? (
                    <>
                      {" "}
                      <a href={faucetLink} target="_blank" rel="noreferrer">
                        Open the test network faucet
                      </a>
                    </>
                  ) : null}
                </p>
              )}
            </>
          ) : (
          <>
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

          {/* YOUR BALANCE (Tear Down 6.3): on money ground,
              above the amount field, where the spend is
              decided. */}
          <p className="vm-small coin-balance-line">
            {uiConnected ? (
              mySol !== null ? (
                <>
                  <b>{fmtSol(mySol)} test SOL</b>
                  {"  "}· You hold <b>{fmtTokens(myTokens)}</b> tokens
                </>
              ) : (
                "Reading your balance…"
              )
            ) : (
              "Connect your test wallet and your balance stands here."
            )}
          </p>

          {side === "buy" ? (
            <div>
              <label className="field" htmlFor="buy-amount">
                Amount of test SOL to spend
              </label>
              <div className="preset-row" role="group" aria-label="Quick amounts">
                {["0.1", "0.5", "1"].map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={buyAmount === v ? "preset active" : "preset"}
                    onClick={() => changeBuyAmount(v)}
                    disabled={!uiConnected}
                  >
                    {v} SOL
                  </button>
                ))}
              </div>
              <input
                id="buy-amount"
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
              <label className="field" htmlFor="sell-amount">
                Amount of tokens to sell
              </label>
              {uiConnected && myTokens <= 0 && (
                <p className="vm-small" style={{ margin: "0 0 10px" }}>
                  You hold no test coins yet, so there is nothing to
                  sell. Buy first, and this side opens with your
                  balance standing in the field.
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
                id="sell-amount"
                className="amount"
                type="text"
                inputMode="decimal"
                value={sellAmount}
                onChange={(e) => changeSellAmount(e.target.value)}
                placeholder={
                  uiConnected ? `You hold ${fmtTokens(myTokens)}` : "Connect first"
                }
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
                        (side === "buy" ? buyIn : sellIn) > 0
                          ? undefined
                          : "amount-dim"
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
              label={
                isMobile
                  ? "Open in your wallet app to trade"
                  : "Connect Wallet to Trade"
              }
            />
          )}
          {/* The fee line seats under the button in the
              panel's small muted dress (Dec 7, 2026), its
              words unchanged. */}
          <p className="coin-under-line">Fee 2% inside the trade · 1% to the creator, 1% to ViewMint.</p>
          </>
          )}
          {!coin && uiConnected && (
            <p className="status" style={{ margin: 0 }}>
              Trading opens when the test coin is on the test network.
            </p>
          )}
          {!uiConnected && (
            <p className="status" style={{ margin: 0 }}>
              Practice money only. Connect and this panel trades
              with test money.
            </p>
          )}
          {uiConnected && (
            <p className="vm-small" style={{ margin: 0, color: "var(--ink-quiet)" }}>
              {accepted ? <><a href="/terms" target="_blank" rel="noreferrer">ViewMint terms</a></> : <><label style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} /> Accept the <a href="/terms" target="_blank" rel="noreferrer">ViewMint terms</a> to trade</label></>}
            </p>
          )}
        </div>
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

      {coin && (
        <CoinBelow
          coinPda={coinPda.toBase58()}
          programId={PROGRAM_ID}
          trades={trades}
          historyKnown={historySettled && historyComplete}
          countingSince={coin.launchTime ? plainDate(coin.launchTime) : null}
        />
      )}

      {coin && (
        <CoinFold
          name="The details"
          summary="Tokens sold, the goal and the fees"
        >
          <div className="stat-row">
            <span className="k">Tokens sold so far</span>
            <span className="v">{fmtTokens(coin.tokensSold)}</span>
          </div>
          <div className="stat-row">
            <span className="k">Real test SOL collected</span>
            <span className="v">{fmtSol(coin.realSol)}</span>
          </div>
          {/* The goal block shrinks (Rebuild Wave 2, Dec 6,
              2026): the coin card's head already carries the
              goal as its own read — percent and collected
              figure — so the big bar that repeated it here
              dies, and the goal stands inside this fold as
              one compact row. */}
          <div className="stat-row">
            <span className="k">The goal · 85 test SOL</span>
            <span className="v">
              {graduationPct.toFixed(1)}% · {fmtSol(coin.realSol)} collected
            </span>
          </div>
          <div className="stat-row">
            <span className="k">Fees paid · creator 1%</span>
            <span className="v">{fees ? `${fmtSol(fees.creator)} SOL` : "Still counting"}</span>
          </div>
          <div className="stat-row">
            <span className="k">1% max buy guard</span>
            <span className="v">{coin.launchTime === null ? "No launch time on chain" : guardActive ? `Active · ${fmtClock(guardRemaining)} left` : `Ended · launched ${plainDate(coin.launchTime)}`}</span>
          </div>
        </CoinFold>
      )}

    </div>
  );
}
