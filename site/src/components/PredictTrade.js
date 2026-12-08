"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import TradeConnect from "./TradeConnect";
import {
  ComputeBudgetProgram,
  PublicKey,
  Transaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { AnchorProvider, utils } from "@anchor-lang/core";
import { PmAmmClient, PROTOCOL_DAO } from "@pm-amm/sdk";
import { i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk/math";
import { MUSDC_MINT, PM_AMM_PROGRAM_ID } from "../config/predict";
import { signalMusdcBalance } from "../lib/useMusdcBalance";
import { useWalletSession, readRememberedSession } from "../lib/walletSession";
import { coachSeen, markCoachSeen } from "../lib/coachMarks";
import {
  handTransactionToPhantom,
  takePhantomSignResult,
  submitPhantomSignResult,
  classifySendError,
  readSignRetryIntent,
  takeSignRetryIntent,
  saveSignRetryIntent,
} from "../lib/phantomLink";
import TradeResultPop from "./TradeResultPop";
import WalletHandoffCard from "./WalletHandoffCard";
import PredictFaucet from "./PredictFaucet";
import SharePick, { SettlementReceipt } from "./SharePick";
import { recordFill } from "../lib/fillLedger";
import { useConnectAction } from "../lib/useConnectAction";
import { PICK_EVENT, raisePick, readPick } from "../lib/pickSide";
import TermsTick, { useTermsAccepted } from "./TermsTick";

// One market's live chain panel: the current YES price read from the
// market account itself, and Buy Yes / Buy No in Devnet test mode.
// Trades are composed the same way the sponsor's reference app
// composes them: the swap is quoted by simulation first (minOutput
// 0, read the output account's post balance), then sent with a 1
// percent slippage bound under the quote.

const PROGRAM_ID = new PublicKey(PM_AMM_PROGRAM_ID);
const MUSDC = new PublicKey(MUSDC_MINT);
// Under this much test SOL a wallet cannot pay a trade's chain
// fee plus the token account rents a first trade opens, so the
// SOL leg counts as missing. The faucet's drip (and the house
// drip) carries 0.2 test SOL, far above the line.
const FEE_SOL_MIN = 0.01;

function ataIx(payer, owner, mint, offCurve = false) {
  const ata = getAssociatedTokenAddressSync(mint, owner, offCurve);
  return createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint);
}

function marketPrice(m) {
  const now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  return priceFromReserves(x, y, lEff);
}

async function tokenUiBalance(connection, mint, owner) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try {
    const bal = await connection.getTokenAccountBalance(ata);
    return Number(bal.value.uiAmount);
  } catch {
    return 0;
  }
}

// The pinned head's market identity (Dec 5, 2026): the short
// name the positions list carries and the short question the
// board's cards ask, derived here in miniature. The board's
// own copies live in PredictBoard and PredictPositions, and
// this panel cannot import from either without a circle, so
// the derivations stand here too, kept line for line the
// same: a head to head names both channels, a basket drops
// the counting words in brackets, a single video market is
// its channel's name; the question asks only the contest and
// the date, and a market that is not a views race keeps its
// stored question whole rather than an invented one.
function tradeShortName(m) {
  if (m.kind === "headtohead" && m.channelNameB) {
    return `${m.channelName} vs ${m.channelNameB}`;
  }
  return (m.channelName || m.question || m.id).replace(/\s*\(.*\)\s*$/, "");
}

const fmtViews = (n) =>
  n === null || n === undefined
    ? "…"
    : new Intl.NumberFormat("en-US").format(n);

function tradeShortQuestion(m) {
  const by = (m.deadlineText || "").replace(/, \d{4}$/, "");
  if (m.kind === "headtohead")
    return `Which video gains more views by ${by}?`;
  if (m.kind === "basket" && m.threshold !== null && m.threshold !== undefined)
    return `Will these videos reach ${fmtViews(m.threshold)} combined views by ${by}?`;
  if (m.kind === "video" && m.threshold !== null && m.threshold !== undefined)
    return `Will this video reach ${fmtViews(m.threshold)} views by ${by}?`;
  return m.question;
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

// A transport hiccup: the request itself failed on the way to
// the endpoint (a dropped connection, a timeout, a gateway
// error), as opposed to the chain answering with a refusal.
// Before any signature exists a transport failure means
// nothing was sent, so the trade path may pause and retry it
// like a rate limit. A SendTransactionError is never read as
// transport: its preflight verdict is a chain answer, and the
// send path already handles it on its own terms.
function isTransportError(e) {
  if (e && e.name === "SendTransactionError") return false;
  const raw = (e && e.message ? e.message : String(e || "")).toLowerCase();
  // "load failed" is WebKit's wording for the same fetch
  // failure Chrome calls "failed to fetch": Safari and
  // Phantom's iOS in app browser reject a dropped request
  // with exactly that message. Until 2026-12-05 this list
  // never learned the WebKit wording, so on iPhone a dropped
  // connection during trade preparation was classed as a
  // real answer, never retried, and surfaced raw in the
  // panel's Details line.
  return /failed to fetch|fetch failed|load failed|network|timeout|timed out|socket|econn|request failed|bad gateway|gateway timeout|service unavailable|\b502\b|\b503\b|\b504\b/.test(
    raw
  );
}

function friendlyError(e) {
  const raw = (e && e.message ? e.message : String(e || "")).trim();
  if (isRateLimit(e)) {
    return "The test network is busy right now. Wait a few seconds and tap again.";
  }
  if (/invalid arguments/i.test(raw)) {
    return "That trade could not be put together. Nothing was sent, so try again in a moment.";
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
    return "There is not enough test money for that trade. Claim free test USDC first, and keep a little test SOL for fees.";
  }
  if (
    e &&
    (e.name === "SendTransactionError" ||
      e.transactionMessage ||
      Array.isArray(e.logs))
  ) {
    // The chain itself answered with a failure: the trade was
    // sent and refused, and no money moved.
    return "It failed on the test network, and your money did not move.";
  }
  if (/blockhash not found|blockhashnotfound|blockheight exceeded/i.test(raw)) {
    // The chain window class, named before the market ended
    // branch below can swallow the word "expired": a trade
    // whose blockhash aged out was never sent and never
    // charged, and it is not a market that ended. The send
    // path rebuilds once on this class before it can surface;
    // a surface here means the rebuild's window closed too.
    return "The trade's chain window expired before it could be sent. Nothing was sent and nothing was charged. Tap Buy again: a fresh window is fetched at the tap, and approving promptly keeps it open.";
  }
  if (/accountnotfound|invalidaccountforfee|account not found/i.test(raw)) {
    // The fee payer family: the wallet itself has no account
    // on the chain yet, because no test SOL ever landed in it.
    // The purse gate below stops a fresh wallet before the
    // quote; this line is the belt for any road that still
    // reaches the error, in plain words instead of the raw
    // chain name.
    return "Your wallet has no test SOL yet, so the chain cannot take its fee. Get free test money first: it may bring a little test SOL with it, and if that part does not land, the free test money line will say what to do next.";
  }
  if (/expired/i.test(raw) && !/blockheight/i.test(raw)) {
    return "This market has ended, so trading is closed. Resolution comes from the data engine's recorded check at the deadline.";
  }
  if (isTransportError(e)) {
    // A dropped connection during preparation (the market
    // read, the chain window fetch, or the pre send check):
    // the send loop already retried it on the pause ladder,
    // so a surface here means the connection stayed down.
    // Name the true step in plain words; the raw browser
    // wording ("Load failed" on WebKit) never reaches the
    // panel.
    return "The connection dropped while your trade was being prepared, before anything reached your wallet. Nothing was sent, so check the connection and tap Buy again.";
  }
  // The honest fallback (Dec 7, 2026, the founder's error
  // line ruling): never invent a cause.
  return "Something went wrong on our side. Your money did not move. Try again.";
}

// The return landing's failure words, one per true class of
// send failure (classifySendError in lib/phantomLink). Until
// 2026-12-05 every failure on this road wore the same guessed
// sentence ("It may have expired while you were in the wallet
// app"), whether the chain had refused the trade outright or
// the connection had simply dropped. Each class now carries
// its own plain words and its own next step, and the classes
// that cannot prove nothing landed (transport, unknown) say
// exactly that instead of promising nothing was charged.
function returnFailureCopy(cls, verb, wasRebuilt) {
  const act = verb === "Claim" ? "Claim" : "Buy";
  if (cls === "expired") {
    return wasRebuilt
      ? "The rebuilt trade's chain window expired too, before it could be sent. Nothing was sent and nothing was charged. Tap " +
          act +
          " again and approve in the wallet promptly: a fresh window is fetched at the tap, and it stays open only a short while."
      : "The signed " +
          verb.toLowerCase() +
          " could not be sent: its chain window expired while you were in the wallet app. Nothing was sent and nothing was charged. Tap " +
          act +
          " again and approve in the wallet promptly: a fresh window is fetched at the tap.";
  }
  if (cls === "ratelimit") {
    return "The test network is busy right now and did not take the signed trade. Nothing was sent. Wait a few seconds and tap " + act + " again.";
  }
  if (cls === "simulation") {
    return "The chain refused the signed trade in its final check before broadcast, so nothing was sent and nothing was charged. Tap " + act + " again; if it refuses twice, the market's own state has changed and the panel will show it.";
  }
  if (cls === "declined") {
    return "The wallet declined the request, so nothing was sent.";
  }
  // transport and unknown: the broadcast's answer was lost, so
  // this panel cannot honestly say nothing landed.
  return "The connection to the test network dropped while the signed trade was being sent, so this panel cannot confirm whether it landed. Nothing more will be charged from here. Check the transaction receipt before tapping again, so the trade is never doubled.";
}

// Plain amount formatting for the payout preview: whole numbers
// carry no decimal, small amounts keep one decimal place.
function fmtAmt(n) {
  const r = n >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export default function PredictTrade({ market, hero = false, inCard = false, detail = false }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { publicKey, signTransaction } = wallet;
  const connect = useConnectAction();
  // One connection truth (the Safari trading cure, 2026-12-04):
  // the session's effective address is the trader every read
  // and gate here answers to. A live wallet in the page signs
  // in the page (the adapter path below, untouched); a
  // remembered session with no provider hands the built swap
  // to Phantom through the signAndSend deep link
  // (lib/phantomLink), and Phantom signs and sends it after
  // the visitor's own approval tap there.
  const session = useWalletSession();
  const traderKey = publicKey || session.readKey;
  const effectiveAddress = publicKey
    ? publicKey.toBase58()
    : session.address;
  const [accepted, setAccepted] = useTermsAccepted(effectiveAddress);

  const marketPk = useMemo(
    () => (market.onChain ? new PublicKey(market.onChain.marketPda) : null),
    [market]
  );
  const readClient = useMemo(
    () => PmAmmClient.readOnly(connection, PROGRAM_ID, MUSDC),
    [connection]
  );

  const [chain, setChain] = useState(undefined); // undefined loading, null missing
  const [flash, setFlash] = useState(""); // "up", "down" or ""
  const prevPriceRef = useRef(null);
  // The last quote failure's own short message. quoteOutput
  // answers null for almost every failure, so without this the
  // cause of an empty quote is destroyed before the trade path
  // can show it (diagnosis, Dec 3, 2026).
  const lastQuoteErrorRef = useRef("");

  // When a fresh read lands on a different price, the price flashes
  // once in the direction of the move, green up and red down, then
  // rests. A price that did not move never flashes.
  useEffect(() => {
    if (!chain || typeof chain.price !== "number") return;
    const prev = prevPriceRef.current;
    prevPriceRef.current = chain.price;
    if (prev === null || prev === chain.price) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setFlash(chain.price > prev ? "up" : "down");
    const t = setTimeout(() => setFlash(""), 950);
    return () => clearTimeout(t);
  }, [chain]);
  const [balances, setBalances] = useState({ musdc: 0, yes: 0, no: 0 });
  // The purse gate's read (Dec 4, 2026): whether the trader's
  // own account exists on the chain at all, beside the purse
  // balance the refresh already reads. A brand new wallet has
  // no account until some test SOL lands in it, and in that
  // state every quote simulation dies on the missing fee
  // payer. null until the first read lands.
  const [walletState, setWalletState] = useState(null);
  const [amount, setAmount] = useState("10");
  // The last true amount (A8 rule 3, Wave 2 item 12): while the
  // field holds no amount that can be computed, the buttons
  // keep this figure, dimmed, and never flash an estimate.
  const lastAmountRef = useRef("10");
  useEffect(() => {
    if (parseFloat(amount) > 0) lastAmountRef.current = amount;
  }, [amount]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [statusKind, setStatusKind] = useState("");
  // Amount error discipline (2026-12-05): the amount error
  // is raised only by a trade tap on an invalid amount, and
  // it is cleared the moment the amount changes, so it can
  // never stand on the page beside a field that now holds a
  // good amount. Before this, a tap's error lived in the
  // status line forever, and the panel accused the visitor
  // with it on every later look at the card.
  const AMOUNT_ERROR = "Enter an amount of test USDC above zero.";
  function clearAmountError() {
    if (statusKind === "err" && status === AMOUNT_ERROR) {
      setStatus("");
      setStatusKind("");
    }
  }
  function changeAmount(v) {
    setAmount(v);
    clearAmountError();
  }
  const [popResult, setPopResult] = useState(null);
  // The receipt for the last transaction this panel sent. Whenever
  // a signature exists the panel shows a Solscan link for that
  // exact signature, on success and on uncertain outcomes alike,
  // so a visitor never has to take the panel's word for whether a
  // trade was sent. It stays empty only when no signature exists,
  // which is the only case where the copy may say nothing was sent.
  const [receiptSig, setReceiptSig] = useState("");

  // The wallet handoff card and the preparation line (Bami's
  // rulings, 2026-12-05). The Phantom preview warning no
  // longer stands in this panel as permanent text: when a
  // trade or claim is about to be handed to the Phantom app
  // (the session road, no wallet in the page) and this
  // wallet has never acknowledged the instruction card, the
  // tap pauses on WalletHandoffCard; acknowledging records
  // the wallet in the coach store and the tap proceeds
  // exactly as it would have, and backing out cancels the
  // tap with nothing started. While a handoff is being
  // prepared (quote, build, simulation), prepNote speaks at
  // once and again if the wait runs past a few seconds, so
  // the stretch between the tap and the wallet opening is
  // never silent; workingAction names the tapped button so
  // it can show it is working.
  const [handoffCard, setHandoffCard] = useState(null); // { kind, proceed } | null
  const [prepNote, setPrepNote] = useState("");
  const [workingAction, setWorkingAction] = useState(null); // "yes" | "no" | "claim" | null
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

  function startPrep(verb) {
    setPrepNote(
      verb === "claim"
        ? "Preparing your claim. Your wallet app will open in a moment."
        : "Preparing your trade. Your wallet app will open in a moment."
    );
    if (prepTimer.current) clearTimeout(prepTimer.current);
    prepTimer.current = setTimeout(() => {
      setPrepNote(
        verb === "claim"
          ? "Still preparing your claim. Your wallet app will open in a moment."
          : "Still preparing your trade. Your wallet app will open in a moment."
      );
    }, 3500);
  }

  function stopPrep() {
    if (prepTimer.current) clearTimeout(prepTimer.current);
    prepTimer.current = null;
    setPrepNote("");
  }
  // The visible steps of a trade in flight: 0 Quoting, 1 Opening
  // your wallet, 2 Confirming on the chain, 3 Done, and -1 when no
  // trade is in flight. The gap between tapping Buy and Phantom
  // opening used to be long and silent, so a tap looked dead; the
  // steps light as each stage is reached so the wait explains
  // itself. Steps only, never a percentage or a progress bar. They
  // clear shortly after the result panel takes over.
  const [step, setStep] = useState(-1);
  const stepTimer = useRef(null);

  // The side pick (Dec 4): the YES and NO boxes rendered as
  // big inviting buttons and did nothing when tapped — a
  // button that lies. Now a box tap acts. On a featured rail
  // card (hero) the tap carries the visitor to this market's
  // own view with the side carried along (the pick handoff in
  // lib/pickSide); on the market's own view the tap either
  // starts the one connect action when no wallet is connected,
  // or preselects the side here: the picked Buy button wears
  // the ring and the actions row scrolls into view. A pick
  // made elsewhere for this market is taken on mount (the
  // stored entry) and live (the window event), the coach
  // card's own pattern.
  const [picked, setPicked] = useState(null); // "yes" | "no" | null
  // The side of the last trade this panel settled, kept so the
  // share card can be offered on the trade as well as the pick.
  const [lastTrade, setLastTrade] = useState(null); // "yes" | "no" | null
  const rootRef = useRef(null);
  const actionsRef = useRef(null);

  const scrollToActions = useCallback(() => {
    requestAnimationFrame(() => {
      const el = actionsRef.current || rootRef.current;
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, []);

  useEffect(() => {
    const stored = readPick(market.id);
    if (stored) {
      setPicked(stored);
      const t = setTimeout(scrollToActions, 400);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [market.id, scrollToActions]);

  useEffect(() => {
    function onPick(e) {
      const d = e.detail || {};
      if (d.marketId !== market.id) return;
      if (d.side !== "yes" && d.side !== "no") return;
      setPicked(d.side);
      scrollToActions();
    }
    window.addEventListener(PICK_EVENT, onPick);
    return () => window.removeEventListener(PICK_EVENT, onPick);
  }, [market.id, scrollToActions]);

  function onBox(side) {
    if (hero) {
      // A featured card's tap belongs to the market's own
      // view: carry the side, then open that view.
      raisePick(market.id, side);
      window.location.hash = `market-${market.id}`;
      return;
    }
    if (!traderKey) {
      connect();
      return;
    }
    setPicked(side);
    scrollToActions();
  }

  useEffect(
    () => () => {
      if (stepTimer.current) clearTimeout(stepTimer.current);
      if (prepTimer.current) clearTimeout(prepTimer.current);
    },
    []
  );

  function finishSteps() {
    setStep(3);
    if (stepTimer.current) clearTimeout(stepTimer.current);
    stepTimer.current = setTimeout(() => setStep(-1), 1600);
  }

  const refresh = useCallback(async () => {
    if (!marketPk) return;
    try {
      const m = await readClient.fetchMarket(marketPk);
      if (!m) {
        setChain(null);
        return;
      }
      setChain({
        price: marketPrice(m),
        resolved: m.resolved,
        winningSide: m.winningSide,
        endTs: m.endTs.toNumber(),
      });
      if (traderKey) {
        const [musdc, yes, no, acct] = await Promise.all([
          tokenUiBalance(connection, MUSDC, traderKey),
          tokenUiBalance(connection, readClient.yesMint(marketPk), traderKey),
          tokenUiBalance(connection, readClient.noMint(marketPk), traderKey),
          connection.getAccountInfo(traderKey),
        ]);
        setBalances({ musdc, yes, no });
        setWalletState({
          accountExists: !!acct,
          musdc,
          sol: acct ? acct.lamports / 1e9 : 0,
        });
      } else {
        setBalances({ musdc: 0, yes: 0, no: 0 });
        setWalletState(null);
      }
    } catch (e) {
      // The panel simply stays as it was if a read fails.
    }
  }, [connection, marketPk, traderKey, readClient]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 30000);
    return () => clearInterval(t);
  }, [refresh]);

  // A faucet drip anywhere on the page signals the purse
  // displays; this panel re-reads on the same signal, so a
  // wallet the gate is holding is released seconds after its
  // free test money lands, with no reload.
  useEffect(() => {
    const onSignal = () => refresh();
    window.addEventListener("viewmint:musdc-balance", onSignal);
    return () => window.removeEventListener("viewmint:musdc-balance", onSignal);
  }, [refresh]);

  // A trade or claim this panel handed to Phantom before the
  // page navigated away settles on the return landing: the
  // sign result stands in the store (lib/phantomLink), tagged
  // with this market, and taking it here shows the receipt
  // and refreshes the reads, so the returning visitor lands
  // on the outcome instead of a panel that forgot it left.
  //
  // The expired window cure (2026-12-05). The signed trade
  // carries the blockhash fetched before the wallet trip; a
  // round trip that outlasts that window (about 150 block
  // heights) comes home unsendable, and until today the
  // landing could only apologise. Now an expired TRADE with
  // its facts still on it is rebuilt once, here, before any
  // failure is shown: the identical trade (same market, same
  // side, same amount) is re quoted and rebuilt on a fresh
  // blockhash and handed to Phantom for one fresh signature,
  // with the panel saying plainly that it is doing so. The
  // rebuild carries a "rebuilt" mark, so it can never loop.
  // If the fresh quote has moved materially against the
  // trader (they would receive over 2 percent less for the
  // same money, or the YES price has run over 3 points
  // against their side), the rebuild does NOT go to the
  // wallet: the trader is told the price moved and asked to
  // tap Buy again, never signed blind. Every other failure
  // class is answered in its own words (returnFailureCopy),
  // and the classes that cannot prove nothing landed check
  // the signature's chain truth before choosing their words.
  useEffect(() => {
    const result = takePhantomSignResult(market.id);
    if (!result) return;
    let live = true;
    const settleWallet =
      effectiveAddress ||
      (readRememberedSession() || {}).address ||
      null;
    const settleSuccess = (signature) => {
      setReceiptSig(signature);
      setStatusKind("ok");
      setStatus(`${result.verb} sent. Transaction ${signature}`);
      setPopResult({ ok: true, verb: result.verb, signature });
      if (result.verb === "Trade" && result.fill) {
        // The fill the handoff carried home: record it in
        // the history ledger. The shares received are not
        // known on this road, so they record as absent,
        // never as a guess.
        setLastTrade(result.fill.side || null);
        recordFill({
          wallet: settleWallet,
          marketId: market.id,
          side: result.fill.side,
          amountIn: result.fill.amountIn,
          amountOut: null,
          priceYes:
            typeof result.fill.priceYes === "number"
              ? result.fill.priceYes
              : null,
          signature,
        });
      }
    };
    (async () => {
      try {
        const signature = await submitPhantomSignResult(connection, result);
        if (!live) return;
        settleSuccess(signature);
      } catch (e) {
        if (!live) return;
        const cls = (e && e.sendClass) || classifySendError(e);
        // The answer was lost on the wire: the trade may have
        // landed anyway. Ask the chain about the signature
        // the signed bytes carry before any words are chosen.
        if ((cls === "transport" || cls === "unknown") && e && e.signature) {
          let landed = false;
          try {
            const st = await connection.getSignatureStatus(e.signature);
            landed = !!(st && st.value && !st.value.err);
          } catch {
            landed = false;
          }
          if (!live) return;
          if (landed) {
            settleSuccess(e.signature);
            refresh();
            signalMusdcBalance();
            return;
          }
        }
        // The one rebuild: an expired trade whose facts rode
        // home, never yet rebuilt.
        const fill = result.fill;
        if (
          cls === "expired" &&
          result.verb === "Trade" &&
          fill &&
          !fill.rebuilt &&
          (fill.side === "yes" || fill.side === "no") &&
          typeof fill.amountIn === "number" &&
          fill.amountIn > 0
        ) {
          const remembered = readRememberedSession();
          const key =
            publicKey ||
            session.readKey ||
            (remembered ? new PublicKey(remembered.address) : null);
          if (key) {
            const direction = fill.side === "yes" ? "usdcToYes" : "usdcToNo";
            const amountIn = Math.round(fill.amountIn * 1_000_000);
            let requoted = null;
            let requoteRateLimited = false;
            try {
              requoted = await quoteOutput(direction, amountIn, key);
            } catch (quoteErr) {
              requoted = null;
              requoteRateLimited = isRateLimit(quoteErr);
            }
            if (!live) return;
            if (requoteRateLimited) {
              const copy = returnFailureCopy("ratelimit", result.verb, false);
              setStatusKind("err");
              setStatus(copy);
              setPopResult({ ok: false, message: copy });
              refresh();
              signalMusdcBalance();
              return;
            }
            if (requoted !== null) {
              // Material move guard: never sign the trader
              // blind into a worse trade than the one approved.
              let moved = false;
              if (
                typeof fill.quotedOut === "number" &&
                fill.quotedOut > 0 &&
                requoted < fill.quotedOut * 0.98
              ) {
                moved = true;
              }
              if (!moved && typeof fill.priceYes === "number") {
                try {
                  const mNow = await readClient.fetchMarket(marketPk);
                  if (mNow) {
                    const pNow = marketPrice(mNow);
                    if (
                      (fill.side === "yes" && pNow > fill.priceYes + 0.03) ||
                      (fill.side === "no" && pNow < fill.priceYes - 0.03)
                    ) {
                      moved = true;
                    }
                  }
                } catch {
                  // The price read failed: the output guard
                  // above still stands, and the rebuilt
                  // trade's own slippage bound protects the
                  // rest.
                }
              }
              if (!live) return;
              if (moved) {
                const sideWord = fill.side === "yes" ? "YES" : "NO";
                const nowLine = `about ${(requoted / 1_000_000).toFixed(2)} ${sideWord}`;
                const msg =
                  typeof fill.quotedOut === "number" && fill.quotedOut > 0
                    ? `The price moved while your wallet was open, so the same ${fill.amountIn} test USDC would now buy ${nowLine} instead of about ${(fill.quotedOut / 1_000_000).toFixed(2)} ${sideWord}. Nothing was sent and nothing was charged. Tap Buy again to take the trade at the new price.`
                    : `The price moved while your wallet was open, so this trade would now fill at a worse price than the one you approved. Nothing was sent and nothing was charged. Tap Buy again to see the new price and take the trade there.`;
                setStatusKind("err");
                setStatus(msg);
                setPopResult({ ok: false, message: msg });
                refresh();
                signalMusdcBalance();
                return;
              }
              // Rebuild the identical trade on a fresh window
              // and hand it to the wallet once more.
              try {
                setStatus(
                  "The wallet round trip outlasted the chain window, so the signed trade could not be sent and nothing was charged. Rebuilding the same trade (same market, same side, same amount) with a fresh window and opening your wallet once more…"
                );
                const minOut = Math.floor(requoted * 0.99);
                const ixs = await swapIxSet(
                  readClient,
                  direction,
                  amountIn,
                  minOut,
                  key
                );
                const fresh = await connection.getLatestBlockhash("confirmed");
                const tx = new Transaction().add(
                  ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
                  ...ixs
                );
                tx.recentBlockhash = fresh.blockhash;
                tx.feePayer = key;
                const sim = await connection.simulateTransaction(tx);
                if (sim.value.err) {
                  throw new Error("The rebuilt trade failed its check.");
                }
                handTransactionToPhantom({
                  transaction: tx,
                  context: market.id,
                  verb: "Trade",
                  returnUrl: window.location.href,
                  fill: { ...fill, quotedOut: requoted, rebuilt: true },
                });
                return;
              } catch {
                // The rebuild itself failed: fall through to
                // the expired class's words below.
              }
            }
          }
        }
        if (!live) return;
        const copy = returnFailureCopy(
          cls,
          result.verb,
          !!(fill && fill.rebuilt)
        );
        setStatusKind("err");
        setStatus(copy);
        setPopResult({
          ok: false,
          message: copy,
          signature:
            (cls === "transport" || cls === "unknown") && e && e.signature
              ? e.signature
              : undefined,
        });
      }
      refresh();
      signalMusdcBalance();
    })();
    return () => {
      live = false;
    };
    // Mount only: the result is a one shot landing receipt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The internal error retry (2026-12-05). When Phantom's app
  // errored inside itself on a sign request (-32603) and sent
  // the trader back, the sign consumer kept the trade's facts
  // as a retry intent and dropped the permission slip, so the
  // retry belongs on a fresh session. This effect is that
  // offer: while no fresh session stands, the panel names
  // what happened and the intent waits; the moment a fresh
  // session stands (the reconnect's return fires the session
  // event and this effect runs again), the identical trade is
  // rebuilt once, same market, same side, same amount, on a
  // fresh window, under the same price move guard as the
  // expired rebuild, and handed to Phantom once more. The
  // retried fill carries its mark, so a trade is never auto
  // retried twice; a second internal error lands on the
  // words, and the trader's own tap decides from there.
  const retryFiredRef = useRef(false);
  useEffect(() => {
    if (retryFiredRef.current) return;
    if (publicKey) return;
    const intent = readSignRetryIntent(market.id);
    if (!intent) return;
    const fill = intent.fill;
    const retryable =
      intent.verb === "Trade" &&
      fill &&
      !fill.retried &&
      (fill.side === "yes" || fill.side === "no") &&
      typeof fill.amountIn === "number" &&
      fill.amountIn > 0;
    if (!retryable) {
      takeSignRetryIntent(market.id);
      setStatusKind("err");
      setStatus(
        "Phantom hit an internal error and sent you back before that trade could be signed. Nothing was sent and nothing was charged. Tap Buy again to make the trade."
      );
      return;
    }
    if (!session.phantomSession) {
      setStatusKind("err");
      setStatus(
        "Phantom hit an internal error and sent you back, so that trade was never signed and nothing was charged. Connect your wallet again: on the fresh connection, this same trade will be rebuilt and offered here, with nothing to retype."
      );
      return;
    }
    // Claim the intent before any async work, so a second
    // panel showing this same market can never fire it too.
    const claimed = takeSignRetryIntent(market.id);
    if (!claimed) return;
    retryFiredRef.current = true;
    let live = true;
    (async () => {
      const key = session.readKey;
      if (!key) return;
      const direction = fill.side === "yes" ? "usdcToYes" : "usdcToNo";
      const amountIn = Math.round(fill.amountIn * 1_000_000);
      let requoted = null;
      let requoteRateLimited = false;
      try {
        requoted = await quoteOutput(direction, amountIn, key);
      } catch (quoteErr) {
        requoted = null;
        requoteRateLimited = isRateLimit(quoteErr);
      }
      if (!live) return;
      if (requoteRateLimited) {
        // Not terminal: hand the intent back and let a later
        // session change or a reload fire the retry again.
        saveSignRetryIntent(claimed);
        retryFiredRef.current = false;
        setStatusKind("err");
        setStatus(returnFailureCopy("ratelimit", "Trade", false));
        return;
      }
      if (requoted === null) {
        setStatusKind("err");
        setStatus(
          "Phantom hit an internal error on the earlier trip, and the retry of the same trade could not be priced just now. Nothing was sent. Tap Buy again to make the trade."
        );
        return;
      }
      // The price move guard, the expired rebuild's own: the
      // retry is never signed blind into a worse trade than
      // the one the trader approved.
      let moved = false;
      if (
        typeof fill.quotedOut === "number" &&
        fill.quotedOut > 0 &&
        requoted < fill.quotedOut * 0.98
      ) {
        moved = true;
      }
      if (!moved && typeof fill.priceYes === "number") {
        try {
          const mNow = await readClient.fetchMarket(marketPk);
          if (mNow) {
            const pNow = marketPrice(mNow);
            if (
              (fill.side === "yes" && pNow > fill.priceYes + 0.03) ||
              (fill.side === "no" && pNow < fill.priceYes - 0.03)
            ) {
              moved = true;
            }
          }
        } catch {
          // The price read failed: the output guard above
          // still stands, and the rebuilt trade's own
          // slippage bound protects the rest.
        }
      }
      if (!live) return;
      if (moved) {
        const sideWord = fill.side === "yes" ? "YES" : "NO";
        const msg =
          typeof fill.quotedOut === "number" && fill.quotedOut > 0
            ? `The price moved since the trade Phantom errored on, so the same ${fill.amountIn} test USDC would now buy about ${(requoted / 1_000_000).toFixed(2)} ${sideWord} instead of about ${(fill.quotedOut / 1_000_000).toFixed(2)} ${sideWord}. Nothing was sent and nothing was charged. Tap Buy again to take the trade at the new price.`
            : `The price moved since the trade Phantom errored on, so the retry would fill at a worse price than the one you approved. Nothing was sent and nothing was charged. Tap Buy again to see the new price and take the trade there.`;
        setStatusKind("err");
        setStatus(msg);
        setPopResult({ ok: false, message: msg });
        refresh();
        signalMusdcBalance();
        return;
      }
      try {
        setStatus(
          "Phantom hit an internal error on this trade's first trip, so nothing was sent. On the fresh connection the same trade (same market, same side, same amount) has been rebuilt with a fresh window, and your wallet is opening once more…"
        );
        const minOut = Math.floor(requoted * 0.99);
        const ixs = await swapIxSet(readClient, direction, amountIn, minOut, key);
        const fresh = await connection.getLatestBlockhash("confirmed");
        const tx = new Transaction().add(
          ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
          ...ixs
        );
        tx.recentBlockhash = fresh.blockhash;
        tx.feePayer = key;
        const sim = await connection.simulateTransaction(tx);
        if (sim.value.err) {
          throw new Error("The retried trade failed its check.");
        }
        handTransactionToPhantom({
          transaction: tx,
          context: market.id,
          verb: "Trade",
          returnUrl: window.location.href,
          fill: { ...fill, quotedOut: requoted, retried: true },
        });
      } catch {
        if (!live) return;
        setStatusKind("err");
        setStatus(
          "The retry of the same trade could not be built just now. Nothing was sent. Tap Buy again to make the trade."
        );
      }
    })();
    return () => {
      live = false;
    };
    // Runs when the session's slip changes: the fresh
    // connection landing is what arms the retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.phantomSession, session.phantomPublicKey, publicKey, market.id]);

  if (!market.onChain) {
    return (
      <p className="format-recipe">
        This market is designed and measured, and its listing on the test
        chain is the next step, so no price is shown yet.
      </p>
    );
  }

  const ended = chain && chain.endTs * 1000 <= Date.now();
  // Crossed markets close (Rebuild Wave 2, Dec 6, 2026; the
  // founder's ruling settling gate item 6): the moment the
  // counted figure the page already carries passes the
  // market's target, this panel stops taking picks — the
  // boxes stop being buttons, the connect door and the
  // funding gates step aside, and the amount field and Buy
  // buttons never render. Settlement still happens on the
  // count at the deadline, and a resolved market's claim
  // road below is untouched by this state.
  // The line this panel reads against (Dec 7, 2026): an
  // upload market with no threshold is a one post market
  // by its own question, so its line is one post — the
  // same reading the board's sorts and crossed state use.
  // Without it a decided one post market (L8) kept taking
  // picks against a call that had already landed.
  const line =
    typeof market.threshold === "number"
      ? market.threshold
      : market.kind === "upload"
        ? 1
        : null;
  const crossed =
    line !== null &&
    typeof market.currentViews === "number" &&
    market.currentViews >= line;
  const tradingOpen = !chain?.resolved && !ended && !crossed;
  const winner =
    chain && chain.resolved
      ? chain.winningSide === 1 || chain.winningSide === "yes"
        ? "Yes"
        : "No"
      : null;
  const myWinning =
    chain && chain.resolved
      ? winner === "Yes"
        ? balances.yes
        : balances.no
      : 0;

  // The trader key is a parameter (defaulting to this panel's)
  // because the return landing's expired trade rebuild runs on
  // mount, where the session's address is read straight from
  // the session store rather than from this render's state.
  async function swapIxSet(client, direction, amountIn, minOut, key = traderKey) {
    const m = await client.fetchMarket(marketPk);
    if (!m) throw new Error("Market not found on the test network.");
    const authority = m.authority;
    const ixs = [
      ataIx(key, key, client.yesMint(marketPk)),
      ataIx(key, key, client.noMint(marketPk)),
      ataIx(key, key, MUSDC),
      ataIx(key, PROTOCOL_DAO, MUSDC, true),
    ];
    if (!authority.equals(key)) {
      ixs.push(ataIx(key, authority, MUSDC, true));
    }
    ixs.push(
      await client.ix.swap({
        signer: key,
        market: marketPk,
        direction,
        amountIn,
        minOutput: minOut,
        creatorAuthority: authority,
      })
    );
    return ixs;
  }

  // The one simulation quote every number in this panel comes from:
  // build the swap with minOutput 0, simulate it, and read the
  // output account's balance change. Returns raw output units, or
  // null when the quote cannot be fetched. Never the SDK's
  // estimateSwapOutput, which overstates the true output.
  async function quoteOutput(direction, amountIn, key = traderKey) {
    try {
      const outMint =
        direction === "usdcToYes"
          ? readClient.yesMint(marketPk)
          : readClient.noMint(marketPk);
      const outAta = getAssociatedTokenAddressSync(outMint, key);
      // The instruction build, the balance read and the
      // blockhash fetch owe each other nothing, so they run
      // together (the 2026-12-05 silent gap trim: three
      // serial round trips became one step). The simulation
      // below still waits for all three, and every value it
      // reads is the same as the serial order produced.
      const [quoteIxs, pre, { blockhash }] = await Promise.all([
        swapIxSet(readClient, direction, amountIn, 0, key),
        (async () => {
          try {
            return Number(
              (await connection.getTokenAccountBalance(outAta)).value
                .amount
            );
          } catch {
            return 0;
          }
        })(),
        connection.getLatestBlockhash("confirmed"),
      ]);
      const simTx = new Transaction().add(
        ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
        ...quoteIxs
      );
      simTx.recentBlockhash = blockhash;
      simTx.feePayer = key;
      // Legacy transaction simulation: web3.js throws "Invalid
      // arguments" when a legacy Transaction is paired with a config
      // object, so the signers slot stays undefined (the browser
      // wallet cannot sign a quote anyway) and the output account
      // rides in the third argument, the includeAccounts form the
      // proven client scripts use.
      const sim = await connection.simulateTransaction(simTx, undefined, [
        outAta,
      ]);
      if (sim.value.err) {
        lastQuoteErrorRef.current =
          `Quote simulation failed: ${JSON.stringify(sim.value.err)}`.slice(
            0,
            160
          );
        return null;
      }
      const acct = sim.value.accounts && sim.value.accounts[0];
      if (!acct || !acct.data) return null;
      const post = Number(
        Buffer.from(acct.data[0], "base64").readBigUInt64LE(64)
      );
      const quoted = post - pre;
      return quoted > 0 ? quoted : null;
    } catch (e) {
      // A rate limit is not an empty quote: it goes back to the
      // caller so the trade path can pause and retry it.
      if (isRateLimit(e)) throw e;
      // Every other failure becomes a null quote, but its own
      // message is kept first, so an empty quote can still
      // name what emptied it.
      lastQuoteErrorRef.current = (e && e.message
        ? e.message
        : String(e || "")
      )
        .trim()
        .slice(0, 160);
      return null;
    }
  }

  // The purse gate, in its three true states (Dec 4, 2026):
  // "lacksSol" — the wallet holds test USDC and its only
  // missing piece is the little test SOL for the chain fee
  // (the state the old single gate misnamed as no test money:
  // a wallet can hold 1,000 test USDC in a token account while
  // its own account does not exist at all, because the faucet's
  // SOL drip was skipped and its next serving sits inside the
  // faucet's per wallet window); "empty" — no account and no
  // test USDC, a brand new wallet; "lacksUsdc" — the account
  // stands (it holds test SOL) but the purse holds no test
  // USDC. Quoting in any of these states can only die (the
  // simulation needs a fee payer and a funded purse), so the
  // panel does not quote at all: it shows the free test money
  // action instead, worded for the state it is in, and the
  // trade tap is stopped by the same read made fresh inside
  // onTrade.
  const gateState =
    !!traderKey && walletState
      ? walletState.musdc > 0 && walletState.sol < FEE_SOL_MIN
        ? "lacksSol"
        : walletState.musdc <= 0 &&
            !walletState.accountExists &&
            walletState.sol < FEE_SOL_MIN
          ? "empty"
          : walletState.musdc <= 0
            ? "lacksUsdc"
            : null
      : null;
  const purseEmpty = gateState !== null;

  // Payout preview: what the entered amount buys on each side, from
  // the same simulation quote the swap uses. While a fresh quote is
  // loading the line shows nothing rather than a stale number, and
  // when no quote can be fetched it hides quietly.
  const [preview, setPreview] = useState(null);
  const previewSeq = useRef(0);
  useEffect(() => {
    const human = parseFloat(amount);
    if (!traderKey || !marketPk || !human || human <= 0 || purseEmpty) {
      setPreview(null);
      return;
    }
    const seq = ++previewSeq.current;
    setPreview(null);
    const t = setTimeout(async () => {
      const amountIn = Math.round(human * 1_000_000);
      const settle = (p) => p.catch(() => null);
      const [yes, no] = await Promise.all([
        settle(quoteOutput("usdcToYes", amountIn)),
        settle(quoteOutput("usdcToNo", amountIn)),
      ]);
      if (previewSeq.current !== seq) return;
      if (yes === null && no === null) {
        setPreview(null);
        return;
      }
      setPreview({
        amount: human,
        yes: yes === null ? null : yes / 1_000_000,
        no: no === null ? null : no / 1_000_000,
      });
    }, 600);
    return () => clearTimeout(t);
    // quoteOutput and swapIxSet are stable in practice for a given
    // market and wallet; the listed inputs are what retrigger a quote.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, traderKey, marketPk, chain, purseEmpty]);

  // The swap is sent the way the coin panels send theirs: this page
  // sets a fresh blockhash itself, simulates the exact transaction,
  // asks the wallet only to sign it, then broadcasts the signed
  // bytes itself and confirms against the blockhash's validity
  // window. The adapter's one shot sendTransaction used to hand the
  // broadcast to the wallet (Phantom's signAndSendTransaction, on a
  // blockhash the adapter fetched before the confirm sheet opened);
  // on 2026-12-02 a signed M1 swap died in that handoff after the
  // sheet was confirmed, no signature ever came back, and nothing
  // reached the chain. A rate limit that lands before any signature
  // exists means nothing was sent, so the quote and send can be
  // retried whole. The same holds for a transient quote failure:
  // an empty quote or a transport hiccup inside the quote, market
  // or blockhash fetches retries on the same pause ladder, because
  // on Dec 3, 2026 a single such hiccup killed a real trade on
  // its first attempt. Once a signature exists the swap is never
  // submitted twice; only the confirmation wait is retried, for
  // that same signature, and if the confirmation still cannot be
  // read the error carries the signature on sentSignature so the
  // panel can say the trade was sent. One more cure rides with
  // this (2026-12-05): a send refused because the blockhash
  // window closed (a slow wallet sheet is enough, and on the
  // deep link road a whole app round trip) is rebuilt ONCE —
  // the identical trade re quoted and rebuilt on a fresh
  // blockhash, signed once more — and a fresh quote materially
  // worse than the approved one is never signed blind; it
  // surfaces as a price move and the trader taps again. The
  // deep link road's return landing runs the same cure in the
  // mount effect above.
  async function sendSwap(direction, amountIn) {
    const pauses = [1500, 3000];
    let sig = null;
    let quoted = 0;
    let latest = null;
    for (let attempt = 0; attempt <= pauses.length; attempt++) {
      if (attempt > 0) {
        setStatus("The test network is busy right now. Trying your trade again…");
        await sleep(pauses[attempt - 1]);
        setStatus("Quoting your trade on the test network…");
      }
      setStep(0);
      try {
        // The trade transaction's blockhash owes the quote
        // and the instruction build nothing, so its fetch
        // starts with the attempt and runs beside them (the
        // 2026-12-05 silent gap trim: one serial round trip
        // removed from the tap to wallet stretch). It is
        // still a tap time blockhash, and the expired window
        // rebuild further down stands behind it as before.
        // The catch guard only keeps a failed fetch from
        // surfacing as an unhandled rejection when the quote
        // throws first; awaiting the promise itself still
        // delivers the failure into this attempt's hands.
        const blockhashPromise =
          connection.getLatestBlockhash("confirmed");
        blockhashPromise.catch(() => {});
        // Quote by simulation, the reference app's method, through
        // the same helper the payout preview reads.
        const quotedRaw = await quoteOutput(direction, amountIn);
        if (quotedRaw === null) {
          // An empty quote is a transient until proven otherwise:
          // the hiccup that emptied it (a dropped request, a
          // timeout, a gateway error inside the quote's own
          // fetches) is exactly the failure that killed a real
          // trade on Dec 3, 2026 with no retry. It is marked
          // retryable so the loop below pauses and quotes again
          // on the same ladder as a rate limit, and it carries
          // the swallowed cause so a quote that stays empty can
          // still name what emptied it.
          const quoteErr = new Error("The quote came back empty.");
          quoteErr.retryableQuote = true;
          if (lastQuoteErrorRef.current) {
            quoteErr.details = `Quote read failed: ${lastQuoteErrorRef.current}`;
          }
          throw quoteErr;
        }
        quoted = quotedRaw;
        const minOut = Math.floor(quoted * 0.99);

        const ixs = await swapIxSet(readClient, direction, amountIn, minOut);
        latest = await blockhashPromise;
        const tx = new Transaction().add(
          ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
          ...ixs
        );
        tx.recentBlockhash = latest.blockhash;
        tx.feePayer = traderKey;

        const sim = await connection.simulateTransaction(tx);
        if (sim.value.err) {
          throw new Error("Simulation failed before anything was sent.");
        }

        if (!publicKey) {
          // The session road: no wallet lives in this page,
          // so the built and simulated swap is handed whole
          // to Phantom through the signAndSend deep link.
          // Phantom signs and sends it; the signature returns
          // with the landing and the mount effect above
          // settles this panel. The handoff navigates the
          // page away, so the trade leaves through a marked
          // error the caller recognises and stays quiet on.
          setStep(1);
          setStatus("Opening your wallet app to approve the trade…");
          handTransactionToPhantom({
            transaction: tx,
            context: market.id,
            verb: "Trade",
            returnUrl: window.location.href,
            // The trade's facts ride the handoff so the
            // return landing can record the fill (see the
            // mount effect at the top of this panel). The
            // quoted output rides too: if the signed trade
            // comes home expired, the landing's one rebuild
            // compares its fresh quote against this one and
            // refuses to sign the trader blind into a
            // materially worse fill.
            fill: {
              side: direction === "usdcToYes" ? "yes" : "no",
              amountIn: amountIn / 1_000_000,
              quotedOut: quoted,
              priceYes:
                chain && typeof chain.price === "number" ? chain.price : null,
            },
          });
          const handedOff = new Error("Handed to the wallet app.");
          handedOff.handedOff = true;
          throw handedOff;
        }
        if (!signTransaction) {
          throw new Error("This wallet cannot sign transactions here.");
        }

        setStatus("Sending your trade…");
        setStep(1);
        // Sign and broadcast one built transaction. A send
        // failure whose answer was lost is rescued by the
        // signature the signed bytes already carry: if that
        // signature is on the chain, the trade was sent.
        const signAndSend = async (txToSend) => {
          const signedTx = await signTransaction(txToSend);
          try {
            return await connection.sendRawTransaction(signedTx.serialize(), {
              skipPreflight: false,
              preflightCommitment: "confirmed",
            });
          } catch (sendErr) {
            // A preflight refusal means the endpoint rejected the
            // transaction before broadcasting it, and a rate limit
            // means it never took the request, so both errors stand
            // as nothing sent. Any other send failure leaves it
            // possible the network took the transaction before the
            // answer was lost, so read the truth from the signature
            // the signed transaction already carries: if that
            // signature is on the chain, the trade was sent.
            if (
              (sendErr && sendErr.name === "SendTransactionError") ||
              isRateLimit(sendErr)
            ) {
              throw sendErr;
            }
            const derived = utils.bytes.bs58.encode(signedTx.signature);
            let onChain = false;
            try {
              const st = await connection.getSignatureStatus(derived);
              onChain = !!(st && st.value);
            } catch {
              // The read failed too: assume it may have been sent.
              onChain = true;
            }
            if (!onChain) throw sendErr;
            return derived;
          }
        };
        try {
          sig = await signAndSend(tx);
        } catch (sendErr) {
          // The one rebuild, on the expired window class only:
          // the blockhash aged out between building and
          // broadcast (a slow wallet sheet is enough), and an
          // expired blockhash means the chain refused the
          // transaction before broadcast, so nothing was sent.
          // The identical trade (same direction, same amount)
          // is re quoted, rebuilt on a fresh blockhash and
          // signed once more. A fresh quote materially worse
          // than the approved one (over 2 percent less for the
          // same money) is never signed blind: it surfaces as
          // a price move and the trader taps again.
          if (classifySendError(sendErr) !== "expired") throw sendErr;
          setStatus(
            "The chain window closed before your trade could be sent. Rebuilding the same trade with a fresh window…"
          );
          const requoted = await quoteOutput(direction, amountIn);
          if (requoted === null) throw sendErr;
          if (requoted < quoted * 0.98) {
            const movedErr = new Error(
              `The price moved while your wallet was open: the same amount would now buy about ${(requoted / 1_000_000).toFixed(2)} instead of about ${(quoted / 1_000_000).toFixed(2)}. Nothing was sent. Tap Buy again to take the trade at the new price.`
            );
            movedErr.priceMoved = true;
            throw movedErr;
          }
          quoted = requoted;
          const minOut2 = Math.floor(quoted * 0.99);
          const ixs2 = await swapIxSet(readClient, direction, amountIn, minOut2);
          const fresh = await connection.getLatestBlockhash("confirmed");
          const tx2 = new Transaction().add(
            ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
            ...ixs2
          );
          tx2.recentBlockhash = fresh.blockhash;
          tx2.feePayer = traderKey;
          const sim2 = await connection.simulateTransaction(tx2);
          if (sim2.value.err) throw sendErr;
          latest = fresh;
          sig = await signAndSend(tx2);
        }
        setStep(2);
        break;
      } catch (e) {
        // Retried on the pause ladder, with nothing sent: rate
        // limits, empty quotes, and transport hiccups out of
        // the quote, market and blockhash fetches. Anything
        // else (a simulation verdict, a wallet answer, a chain
        // refusal) is a real answer and surfaces at once.
        const retryable =
          isRateLimit(e) ||
          (e && e.retryableQuote) ||
          isTransportError(e);
        if (sig || !retryable || attempt === pauses.length) throw e;
        // Transient failure with nothing sent: the loop pauses and retries.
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
    return { sig, quoted };
  }

  async function onTrade(direction) {
    const human = parseFloat(amount);
    if (!traderKey) return;
    if (!accepted) {
      setStatusKind("err");
      setStatus("Tick the terms box first, then the trade can go through.");
      return;
    }
    if (!human || human <= 0) {
      setStatusKind("err");
      setStatus(AMOUNT_ERROR);
      return;
    }
    // The purse gate, read fresh at the tap (Dec 4, 2026): a
    // wallet with no account on the chain, or nothing in its
    // purse, is stopped here, before any quote is attempted,
    // with the plain road to free test money. Tonight a brand
    // new wallet walked past this point and the quote died
    // inside the simulation with the chain's raw AccountNotFound
    // for its missing fee payer; that error can never reach a
    // visitor from this panel again. A gate read that itself
    // fails does not block: the trade path keeps its own
    // answers for that case.
    try {
      const [acct, bal] = await Promise.all([
        connection.getAccountInfo(traderKey),
        tokenUiBalance(connection, MUSDC, traderKey),
      ]);
      const sol = acct ? acct.lamports / 1e9 : 0;
      if (bal > 0 && sol < FEE_SOL_MIN) {
        // The wallet holds its test USDC and the only missing
        // piece is the chain fee's test SOL. Name that piece,
        // never the purse that is standing full.
        setStatusKind("err");
        setStatus(
          `You hold ${bal.toLocaleString("en-US")} test USDC, so your test money is already in this wallet. The one piece missing is a little test SOL for the chain fee, and this wallet holds none yet. The free test money action at the head of the markets brings that piece, and this panel opens the moment it lands.`
        );
        return;
      }
      if (!acct || bal <= 0) {
        setStatusKind("err");
        setStatus(
          !acct
            ? "Your wallet has no test money yet, so there is nothing to trade with. Get free test money first: it takes a few seconds, and it may bring a little test SOL for the chain fee with it. If that part does not land, the free test money line will say what to do next."
            : "Your wallet has no test USDC yet, so there is nothing to trade with. Get free test money first: it takes a few seconds, and it may bring a little test SOL for the chain fee with it. If that part does not land, the free test money line will say what to do next."
        );
        return;
      }
      if (human > bal) {
        setStatusKind("err");
        setStatus(
          `You hold ${bal.toLocaleString("en-US")} test USDC, so that amount is more than your purse carries. Lower the amount, or get free test money to top it up.`
        );
        return;
      }
    } catch {
      // The gate read failed: fall through to the trade path.
    }
    // The handoff card gate: a first ever Phantom handoff
    // for this wallet pauses the tap here, before anything
    // is quoted or built; acknowledging runs this same
    // handler again with the card remembered, and backing
    // out leaves the panel exactly as it stood.
    if (gateHandoff("trade", () => onTrade(direction))) return;
    if (!publicKey) startPrep("trade");
    setWorkingAction(direction === "usdcToYes" ? "yes" : "no");
    setBusy(true);
    setStatusKind("");
    setReceiptSig("");
    if (stepTimer.current) clearTimeout(stepTimer.current);
    setStep(0);
    setStatus("Quoting your trade on the test network…");
    // Wave 7: a buy tap raises the coach event. PredictCoach
    // decides whether its wallet approval card is still owed
    // (first buy tap ever) and shows it beside the trade; the
    // trade itself is untouched, and the card never sits on
    // the wallet's own confirmation sheet.
    try {
      window.dispatchEvent(new CustomEvent("viewmint-first-buy"));
    } catch {
      // No coach listening: the trade carries on regardless.
    }
    try {
      const amountIn = Math.round(human * 1_000_000);
      const { sig, quoted } = await sendSwap(direction, amountIn);
      setReceiptSig(sig);
      // Read the resulting position back from the chain so the
      // panel ends on a checked truth, not on the quote's promise.
      // If the read itself fails the sentence is left out rather
      // than guessed.
      let heldLine = "";
      try {
        const outMint =
          direction === "usdcToYes"
            ? readClient.yesMint(marketPk)
            : readClient.noMint(marketPk);
        const bal = await connection.getTokenAccountBalance(
          getAssociatedTokenAddressSync(outMint, traderKey)
        );
        heldLine = ` You now hold ${Number(bal.value.uiAmount).toFixed(2)} ${direction === "usdcToYes" ? "YES" : "NO"} on this market.`;
      } catch {
        heldLine = "";
      }
      setStatusKind("ok");
      setStatus(
        `Trade done. You received about ${(quoted / 1_000_000).toFixed(2)} ${direction === "usdcToYes" ? "YES" : "NO"} tokens.${heldLine} Transaction ${sig}`
      );
      setLastTrade(direction === "usdcToYes" ? "yes" : "no");
      recordFill({
        wallet: effectiveAddress,
        marketId: market.id,
        side: direction === "usdcToYes" ? "yes" : "no",
        amountIn: human,
        amountOut: quoted / 1_000_000,
        priceYes:
          chain && typeof chain.price === "number" ? chain.price : null,
        signature: sig,
      });
      finishSteps();
      await refresh();
      signalMusdcBalance();
    } catch (e) {
      if (e && e.handedOff) {
        // The swap is with the wallet app now; the page is
        // navigating to it. The status line already says so,
        // and the return landing settles the panel. Nothing
        // here is an error and nothing was left half said.
        if (stepTimer.current) clearTimeout(stepTimer.current);
        setStep(-1);
        return;
      }
      if (e && e.priceMoved) {
        // The send path's one rebuild refused a materially
        // worse quote: the error's own words are the whole
        // answer, with no generic sentence wrapped around
        // them and no Details suffix repeating them.
        setStatusKind("err");
        setStatus(e.message);
      } else if (e && e.sentSignature) {
        // The swap was sent; only its confirmation read failed. Never
        // tell the visitor to tap again and risk a second trade.
        setReceiptSig(e.sentSignature);
        setStatusKind("ok");
        setStatus(
          `Trade sent. It is still confirming on the test network. Transaction ${e.sentSignature}`
        );
        setLastTrade(direction === "usdcToYes" ? "yes" : "no");
        // The hardened record (Dec 7, 2026, item 18): this
        // road used to record at send time with the shares
        // out unknown, a record that could never state the
        // put-in and might never have confirmed. Now the
        // fill is written from the confirmed transaction
        // itself: the road waits for the confirmation,
        // reads the shares that truly arrived out of the
        // transaction's own balances, and records that. If
        // the confirmation cannot be read, nothing records
        // here and the Positions backfill rebuilds the fill
        // from the chain on the next visit.
        (async () => {
          try {
            let confirmed = false;
            for (let i = 0; i < 30 && !confirmed; i++) {
              const st = await connection.getSignatureStatus(
                e.sentSignature
              );
              const v = st && st.value;
              if (v && v.err) return;
              if (
                v &&
                (v.confirmationStatus === "confirmed" ||
                  v.confirmationStatus === "finalized")
              ) {
                confirmed = true;
              } else {
                await new Promise((r) => setTimeout(r, 1500));
              }
            }
            if (!confirmed) return;
            const tx = await connection.getParsedTransaction(
              e.sentSignature,
              { maxSupportedTransactionVersion: 0 }
            );
            if (!tx || !tx.meta) return;
            const outMint = (
              direction === "usdcToYes"
                ? readClient.yesMint(marketPk)
                : readClient.noMint(marketPk)
            ).toBase58();
            let before = 0;
            let after = 0;
            for (const b of tx.meta.preTokenBalances || []) {
              if (b.owner === effectiveAddress && b.mint === outMint) {
                before = b.uiTokenAmount.uiAmount || 0;
              }
            }
            for (const b of tx.meta.postTokenBalances || []) {
              if (b.owner === effectiveAddress && b.mint === outMint) {
                after = b.uiTokenAmount.uiAmount || 0;
              }
            }
            const received = after - before;
            if (!(received > 0)) return;
            recordFill({
              wallet: effectiveAddress,
              marketId: market.id,
              side: direction === "usdcToYes" ? "yes" : "no",
              amountIn: human,
              amountOut: Math.round(received * 1e6) / 1e6,
              priceYes:
                chain && typeof chain.price === "number" ? chain.price : null,
              signature: e.sentSignature,
            });
          } catch {
            // The backfill on the Positions page rebuilds
            // any fill this road could not record.
          }
        })();
        finishSteps();
        await refresh();
        signalMusdcBalance();
      } else {
        // The step the trade reached stays lit, and the
        // failure shows as the one plain sentence for its
        // true class (Dec 7, 2026, the founder's error line
        // ruling): no raw wallet, chain or browser error
        // text ever reaches the visitor, so the old Details
        // suffix that carried the raw message is gone. The
        // error is still logged for the house.
        console.error("Predict trade failed:", e);
        const friendly = friendlyError(e);
        setStatusKind("err");
        setStatus(`Trade did not go through. ${friendly}`);
      }
    } finally {
      stopPrep();
      setWorkingAction(null);
      setBusy(false);
    }
  }

  async function onClaim() {
    if (!traderKey) return;
    // The handoff card gate, the trade gate's twin: a first
    // ever Phantom handoff for this wallet pauses the claim
    // tap before anything is built.
    if (gateHandoff("claim", () => onClaim())) return;
    if (!publicKey) startPrep("claim");
    setWorkingAction("claim");
    setBusy(true);
    setStatusKind("");
    setReceiptSig("");
    setStatus("Claiming your winnings…");
    try {
      if (!publicKey) {
        // The session road: the claim is built from the same
        // instruction set the SDK's own send path composes
        // (the three idempotent token accounts, then the
        // claim instruction), simulated, and handed whole to
        // Phantom through the signAndSend deep link. The
        // return landing settles this panel.
        // The blockhash fetch runs beside the claim
        // instruction build (the 2026-12-05 silent gap
        // trim); the instructions keep their exact order
        // in the transaction.
        const blockhashPromise =
          connection.getLatestBlockhash("confirmed");
        blockhashPromise.catch(() => {});
        const ixs = [
          ataIx(traderKey, traderKey, readClient.yesMint(marketPk)),
          ataIx(traderKey, traderKey, readClient.noMint(marketPk)),
          ataIx(traderKey, traderKey, MUSDC),
          await readClient.ix.claimWinnings({
            signer: traderKey,
            market: marketPk,
            collateralMint: MUSDC,
          }),
        ];
        const latest = await blockhashPromise;
        const tx = new Transaction().add(
          ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
          ...ixs
        );
        tx.recentBlockhash = latest.blockhash;
        tx.feePayer = traderKey;
        const sim = await connection.simulateTransaction(tx);
        if (sim.value.err) {
          throw new Error("Simulation failed before anything was sent.");
        }
        setStatus("Opening your wallet app to approve the claim…");
        handTransactionToPhantom({
          transaction: tx,
          context: market.id,
          verb: "Claim",
          returnUrl: window.location.href,
        });
        return;
      }
      const provider = new AnchorProvider(connection, wallet, {
        commitment: "confirmed",
      });
      const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, MUSDC);
      const sig = await client.send.claimWinnings(marketPk);
      setReceiptSig(sig);
      setStatusKind("ok");
      setStatus(`Winnings claimed. Transaction ${sig}`);
      await refresh();
      signalMusdcBalance();
    } catch (e) {
      setStatusKind("err");
      setStatus(`Claim did not go through. ${friendlyError(e)}`);
    } finally {
      stopPrep();
      setWorkingAction(null);
      setBusy(false);
    }
  }

  return (
    <div className="predict-trade vm-money" ref={rootRef}>
      <TradeResultPop result={popResult} onClose={() => setPopResult(null)} />
      <WalletHandoffCard
        open={!!handoffCard}
        kind={handoffCard ? handoffCard.kind : "trade"}
        onAcknowledge={acknowledgeHandoff}
        onCancel={cancelHandoff}
      />
      {/* The pinned market head (Dec 5, 2026, the founder's
          phone exercise): he was trading inside a card,
          scrolled, and lost the market he was trading on —
          the panel in view named no market at all, only the
          amount, while the positions under it named a
          different market at different prices. This strip
          stands at the panel's head and pins there (the
          sticky rule lives in leap-predict.css), so while
          any part of the panel is on screen the amount and
          the Buy buttons always carry the name of the market
          they belong to. It renders in every panel state,
          loading and unread included: the identity comes
          from the market itself, never from the chain read.
          The card merge (Dec 5, 2026, the founder's second
          phone exercise the same day): the panel's only home
          is inside a market card, and that card asks the
          question itself, in full, a short scroll above the
          panel — so inside a card the head carries the name
          alone and the question stands exactly once on the
          card. The name strip keeps its pinning job: a
          trader deep in the panel still sees whose market
          the amount and the Buy buttons belong to. */}
      {chain === undefined ? (
        <p className="status">
          <span className="live-dot pulse" aria-hidden="true" />
        </p>
      ) : chain === null ? (
        <p className="status err">
          This market could not be read from the test network just now.
        </p>
      ) : (
        <>
          <div className={`predict-price${flash ? ` flash-${flash}` : ""}`}>
            {/* The price family's name, carried once at the
                panel's head (Tear Down Pass, Part 4.2): PRICE
                NOW. On the opened market (detail) this head is
                the pair's only name and the pair itself exists
                only as the panel's Buy buttons below — the
                boxes and their probability bar are cut from
                the opened view at the root, so one view can
                never wear two price pairs again (Part 1.3).
                On the board's cards the boxes stand under
                this same name. */}
            {/* Index wave task 3 (Dec 6, 2026; the founder's
                panel ruling and tile anatomy): on the opened
                market the price head, the status, the balance
                and the holdings stop stacking as prose in one
                long column and stand as compact stat tiles —
                since the founder's compression (Dec 7, 2026)
                one row of four, the coin page's standing
                treatment, the holdings tile reading on one
                line in compact form with its worth figure
                kept. Every tile the same anatomy: the
                label on top, a hairline margin line under
                the label, the value under the line. No tile
                label carries "your" or "you": the balance
                tile's label is "USDC" with the bare amount
                under the line, the holdings tile's label is
                "Holdings" with its numbers only under the
                line. The board's cards keep their boxes under
                the PRICE NOW head below, untouched. */}
            {detail ? (
              <div className="trade-tiles">
                <div className="trade-tile">
                  <span className="tt-k">Price now</span>
                  <span className="tt-v num">
                    Yes {Math.round(chain.price * 100)}% · No{" "}
                    {Math.round((1 - chain.price) * 100)}%
                  </span>
                </div>
                <div className="trade-tile">
                  <span className="tt-k">Status</span>
                  <span className="tt-v">
                    {chain.resolved
                      ? `Settled ${winner}`
                      : ended
                        ? "Ended"
                        : crossed
                          ? "Target reached"
                          : "Open"}
                  </span>
                </div>
                {traderKey && walletState && (
                  <div className="trade-tile">
                    <span className="tt-k">USDC</span>
                    <span className="tt-v num">
                      {balances.musdc.toLocaleString("en-US")}
                    </span>
                  </div>
                )}
                {!(traderKey && walletState === null) && (
                  <div className="trade-tile">
                    <span className="tt-k">Holdings</span>
                    <span className="tt-v num hold">
                      {!traderKey || (balances.yes === 0 && balances.no === 0)
                        ? "0 YES · 0 NO"
                        : balances.yes > 0 && balances.no > 0
                          ? `${balances.yes.toFixed(2)} YES · ${balances.no.toFixed(2)} NO · ${(
                              balances.yes * chain.price +
                              balances.no * (1 - chain.price)
                            ).toFixed(2)} USDC`
                          : balances.yes > 0
                            ? `${balances.yes.toFixed(2)} YES · ${(
                                balances.yes * chain.price +
                                balances.no * (1 - chain.price)
                              ).toFixed(2)} USDC`
                            : `${balances.no.toFixed(2)} NO · ${(
                                balances.yes * chain.price +
                                balances.no * (1 - chain.price)
                              ).toFixed(2)} USDC`}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <>
            <span className="vm-micro mkt-figure-label price-now-label">
              Price now
            </span>
            {/* R1 (Redesign Wave 3): the Yes and No boxes are
                equal width at every split, so a percentage
                always prints whole inside its box, from 1/99
                to 99/1; the proportion itself rides on the
                thin probability bar under the boxes, which
                carries no words at all. Fix Wave 6: the card
                face prints WHOLE percentages (80%, never
                80.1 or 64.0); the trade panel below keeps
                its full precision. */}
            <div className="leap-boxes">
              {["yes", "no"].map((side) => {
                const share = side === "yes" ? chain.price : 1 - chain.price;
                const inner = (
                  <>
                    <span className="leap-seg-label">
                      {side === "yes" ? "Yes" : "No"}
                    </span>
                    <span className="leap-seg-num num">
                      {Math.round(share * 100)}%
                    </span>
                  </>
                );
                // While trading stands open the boxes are real
                // buttons and a tap acts (see onBox); once the
                // market has ended, settled, or crossed its
                // target they go back to plain display, beside
                // the status line that says so, and promise
                // nothing.
                return tradingOpen ? (
                  <button
                    key={side}
                    type="button"
                    className={`leap-box ${side}`}
                    onClick={() => onBox(side)}
                    aria-pressed={picked === side}
                  >
                    {inner}
                  </button>
                ) : (
                  <div key={side} className={`leap-box ${side}`}>
                    {inner}
                  </div>
                );
              })}
            </div>
            <div
              className="leap-prob"
              role="img"
              aria-label={`Yes ${Math.round(chain.price * 100)} percent, No ${Math.round((1 - chain.price) * 100)} percent`}
            >
              <span
                className="leap-prob-seg yes"
                style={{ width: `${chain.price * 100}%` }}
              />
              <span
                className="leap-prob-seg no"
                style={{ width: `${(1 - chain.price) * 100}%` }}
              />
            </div>
            {hero ? (
              <p className="vm-small price-pair-line">
                Yes and No always add to 100, because they are
                two halves of one call.
              </p>
            ) : (
              <p className="vm-small price-pair-line">
                The percent on each side is the chance this market
                gives that side of being right.
              </p>
            )}
              </>
            )}
            {/* The status paragraph stands on the board's
                cards only: on the opened market the word
                lives in the Status tile above (task 3). */}
            {!detail && (
              <p className="leap-status">
                <span>
                  <b>{chain.resolved ? `Settled ${winner}` : ended ? "Ended" : crossed ? "Target reached" : "Open"}</b>
                  On the test network
                </span>
              </p>
            )}
            {/* The crossed state's plain sentence (Rebuild
                Wave 2, Dec 6, 2026; the founder's crossed
                markets close ruling replaces the old stays
                open paragraph whole): the target has been
                reached, this market is closed for new picks,
                and winners collect after the deadline count
                is recorded. The trade controls below never
                render in this state (tradingOpen), so this
                line is the whole of the panel's offer. */}
            {detail && crossed && !chain.resolved && !ended && (
                <p className="vm-small trade-crossed">
                  {market.kind === "basket"
                    ? "These videos have passed their combined target. "
                    : market.kind === "video"
                      ? "This video has passed its target. "
                      : "This market has passed its target. "}
                  This market is closed for new picks. Winners collect
                  after the count at the deadline,{" "}
                  {(market.deadlineText || "").replace(/, \d{4}$/, "")},
                  is recorded.
                </p>
              )}
          </div>

          {/* The balance and the standing line (Index wave
              task 3, Dec 6, 2026): on the opened market both
              live in the stat tiles at the panel's head now —
              the USDC tile under the balance paragraph's exact
              old condition (a true read only, never a guessed
              zero), the Holdings tile under the standing
              line's exact old condition. The prose paragraphs
              stand on the board's cards only. */}
          {!detail &&
            (traderKey && walletState === null ? null : (
              <p className="status vm-small trade-standing">
                {!traderKey || (balances.yes === 0 && balances.no === 0) ? (
                  "You hold nothing in this market yet."
                ) : (
                  <>
                    You hold <b>{balances.yes.toFixed(2)} YES</b> and{" "}
                    <b>{balances.no.toFixed(2)} NO</b> on this market, worth
                    about{" "}
                    <b>
                      {(
                        balances.yes * chain.price +
                        balances.no * (1 - chain.price)
                      ).toFixed(2)}{" "}
                      test USDC
                    </b>{" "}
                    at the prices above.
                  </>
                )}
              </p>
            ))}

          {/* Fix Wave 6: the connect prompt stands on the
              hero card only (and in the guide strip below the
              markets). On every other card it repeated the
              same two lines ten times down the page; those
              cards now carry their prices and status alone
              until a wallet connects. */}
          {/* Density pass (Dec 6, 2026): the featured card
              that carried this slot on the list is gone, so
              the opened market's panel carries the connect
              door itself — a signed out visitor meets it
              inside the decision block, not nowhere. */}
          {tradingOpen && !traderKey && (hero || detail) && (
            <div className="connect-slot">
              <TradeConnect />
              <p className="status">
                Connect your test wallet and the trade buttons open
                here.
              </p>
            </div>
          )}

          {tradingOpen && traderKey && gateState === "lacksSol" && (
            <div className="predict-gate">
              <p className="status">
                You hold {balances.musdc.toLocaleString("en-US")} test
                USDC, so your test money is already in this wallet.
                The one piece missing is a little test SOL for the
                chain fee: every trade pays its fee in test SOL, and
                this wallet holds none yet. The action below brings
                that missing piece.
              </p>
              <PredictFaucet />
            </div>
          )}

          {tradingOpen && traderKey && gateState === "lacksUsdc" && (
            <div className="predict-gate">
              <p className="status">
                Your wallet holds test SOL for the chain fee, but no
                test USDC yet, so there is nothing to trade with.
                Free test money takes a few seconds.
              </p>
              <PredictFaucet />
            </div>
          )}

          {tradingOpen && traderKey && gateState === "empty" && (
            <div className="predict-gate">
              <p className="status">
                Your wallet has no test money yet, so there is
                nothing to trade with. Free test money takes a
                few seconds, and it brings a little test SOL for
                the chain fee with it.
              </p>
              <PredictFaucet />
            </div>
          )}

          {tradingOpen && traderKey && !purseEmpty && (
            <>
              <label className="field" htmlFor={`amt-${market.id}`}>
                Amount of test USDC to trade
              </label>
              <div className="preset-row" role="group" aria-label="Quick amounts">
                {["5", "10", "25"].map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={amount === v ? "preset active" : "preset"}
                    onClick={() => changeAmount(v)}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <input
                id={`amt-${market.id}`}
                className="amount"
                type="number"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => changeAmount(e.target.value)}
              />
              {/* The accepted terms panel dies once accepted
                  (Dec 7, 2026, the founder's compression):
                  on the opened market an accepted wallet
                  renders nothing here, a full panel saved on
                  every visit; the unaccepted state keeps its
                  panel and its accept action exactly. */}
              {(!detail || !accepted) && (
                <TermsTick accepted={accepted} onChange={setAccepted} />
              )}
              {/* YOU RECEIVE (Part 4.2): the received figure
                  carries its name above it on the opened
                  view, once, over the preview lines that
                  state what the amount buys on each side. */}
              {detail && preview && (preview.yes !== null || preview.no !== null) && (
                <p className="status receive-line">
                  You receive about{" "}
                  <b>
                    {fmtAmt(picked === "no" ? preview.no : preview.yes)}{" "}
                    {picked === "no" ? "NO" : "YES"}
                  </b>
                  {" · "}pays the same in test USDC if that side wins
                </p>
              )}
              {!detail && preview && preview.yes !== null && (
                <p className="status">
                  {fmtAmt(preview.amount)} test USDC buys about{" "}
                  {fmtAmt(preview.yes)} YES. If YES wins, it pays about{" "}
                  {fmtAmt(preview.yes)} test USDC.
                </p>
              )}
              {!detail && preview && preview.no !== null && (
                <p className="status">
                  {fmtAmt(preview.amount)} test USDC buys about{" "}
                  {fmtAmt(preview.no)} NO. If NO wins, it pays about{" "}
                  {fmtAmt(preview.no)} test USDC.
                </p>
              )}
              <div className="predict-actions" ref={actionsRef}>
                {/* The pair's buttons, rebuilt (top priority
                    fault fix, Dec 6, 2026): the one line label
                    — side, amount and percent in a row — ran
                    off both edges of the connected panel at
                    phone width and collided in the middle. Each
                    button now stands on two lines: the side on
                    line one, the amount on line two, both whole
                    at Button size at every amount length; the
                    percent stands named at the panel's PRICE
                    NOW head (the opened view) or in the boxes
                    under it (the board's cards). The money
                    doctrine stands: the label carries its side
                    and its amount, and both buttons stay
                    equal. */}
                <button
                  className={`action yes btn-primary trade-action${picked === "yes" ? " picked" : ""}`}
                  onClick={() => onTrade("usdcToYes")}
                  disabled={!traderKey || busy || !accepted}
                >
                  {busy && workingAction === "yes" ? (
                    "Working…"
                  ) : (
                    <>
                      <span className="trade-action-side">Buy Yes</span>
                      <span className="trade-action-amount num">
                        <span className={parseFloat(amount) > 0 ? undefined : "amount-dim"}>
                          {parseFloat(amount) > 0 ? amount : lastAmountRef.current}
                        </span>{" "}
                        test USDC
                      </span>
                    </>
                  )}
                </button>
                <button
                  className={`action no btn-secondary trade-action${picked === "no" ? " picked" : ""}`}
                  onClick={() => onTrade("usdcToNo")}
                  disabled={!traderKey || busy || !accepted}
                >
                  {busy && workingAction === "no" ? (
                    "Working…"
                  ) : (
                    <>
                      <span className="trade-action-side">Buy No</span>
                      <span className="trade-action-amount num">
                        <span className={parseFloat(amount) > 0 ? undefined : "amount-dim"}>
                          {parseFloat(amount) > 0 ? amount : lastAmountRef.current}
                        </span>{" "}
                        test USDC
                      </span>
                    </>
                  )}
                </button>
              </div>
              {/* The fee line under the buttons (Dec 7, 2026,
                  the founder's compression): out of the
                  middle of the trade block, in the panel's
                  smaller muted style, its words exactly as
                  they stood. */}
              <p className="fee-line">
                Fee: 2 percent on each trade: 1 percent to the market creator, 1 percent to the protocol. ViewMint takes no part.
              </p>
            </>
          )}

          {chain.resolved && traderKey && myWinning > 0 && (
            <button className="action btn-primary" onClick={onClaim} disabled={busy}>
              {busy && workingAction === "claim"
                ? "Working…"
                : `Claim ${myWinning.toFixed(2)} winning tokens`}
            </button>
          )}
          {chain.resolved && winner && (
            <div style={{ marginTop: 12 }}>
              <SettlementReceipt
                market={market}
                winnerSide={winner === "Yes" ? "yes" : "no"}
                priceYes={chain.price}
                myWinning={myWinning}
              />
            </div>
          )}
          {ended && !chain.resolved && (
            <p className="status">
              Trading has ended. The market resolves from the data
              engine's recorded check at the deadline, and winners claim
              here afterwards.
            </p>
          )}

          {prepNote && <p className="status">{prepNote}</p>}

          {step >= 0 && (
            <div
              aria-live="polite"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "6px 14px",
                margin: "10px 0 2px",
                fontSize: "13px",
              }}
            >
              {[
                "Quoting",
                "Opening your wallet",
                "Confirming on the chain",
                "Done",
              ].map((label, i) => (
                <span
                  key={label}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    color:
                      i < step || step === 3
                        ? "var(--accent-bright)"
                        : i === step
                          ? "var(--text)"
                          : "var(--faint)",
                    fontWeight: i === step ? 700 : 400,
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: "16px",
                      height: "16px",
                      borderRadius: "50%",
                      border: "1px solid currentColor",
                      fontSize: "10px",
                      lineHeight: 1,
                      ...(i === step && step < 3
                        ? { animation: "pulse 1s ease-in-out infinite" }
                        : {}),
                    }}
                  >
                    {i < step || step === 3 ? "✓" : i + 1}
                  </span>
                  {label}
                </span>
              ))}
            </div>
          )}

          {status && <p className={`status ${statusKind}`}>{status}</p>}

          {(lastTrade || picked) && chain && (
            <div style={{ marginTop: 12 }}>
              <SharePick
                market={market}
                side={lastTrade || picked}
                priceYes={chain.price}
              />
            </div>
          )}

          {receiptSig && (
            <div className="format-members mkt-foot-links">
              <a
                href={`https://solscan.io/tx/${receiptSig}?cluster=devnet`}
                target="_blank"
                rel="noopener noreferrer"
              >
                See the receipt on Solscan
              </a>
            </div>
          )}

          {!detail && (
          <div className="format-members mkt-foot-links">
            <a
              href={`https://solscan.io/account/${market.onChain.marketPda}?cluster=devnet`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Market on Solscan
            </a>
          </div>
          )}
        </>
      )}
    </div>
  );
}
