"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PmAmmClient } from "@pm-amm/sdk";
import { i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk/math";
import { MUSDC_MINT, PM_AMM_PROGRAM_ID } from "../config/predict";
import { useWalletSession } from "../lib/walletSession";
import { fetchFillHistory } from "../lib/fillLedger";
import { localDateTime } from "./FreshLine";

// Your positions: the connected wallet's home on /predict. Until
// now a holding lived only inside its own market's panel, so a
// trader who bought on several markets had to remember which
// ones he touched and open each panel to see where he stood.
// This section reads every market the same way the trade panels
// read theirs (the market account itself for the live price and
// the settlement state, the wallet's YES and NO token accounts
// for the holdings) and lists, in one place, every market where
// the wallet holds more than zero of either side, with the live
// prices beside it. It refreshes on the panels' own slow rhythm:
// the same 30 second poll, plus the purse signal a trade panel
// fires when a trade or a claim completes, so a position taken
// below shows up here without a page reload.
//
// With no wallet known the section renders nothing at all.
// The reads key off the session's effective address
// (lib/walletSession), so a remembered wallet sees its whole
// position list on a later visit with no live wallet in the
// page: holdings are public chain data and need no signature
// to read. A wallet that holds nothing sees one plain line.
//
// Under the positions stands the wallet's trade history, read
// from the fill ledger (lib/fillLedger): one row per trade a
// panel on this site recorded at trade time. The ledger is
// the whole source — a trade no panel recorded is not in it,
// and the history begins at the wallet's first recorded
// trade. Nothing is reconstructed from the chain to fill the
// time before the ledger existed.
//
// The closed bar (Dec 5, 2026, the founder's ruling from his
// phone exercise): the section stood open on the page and
// grew longer with every market he traded, stretching the
// page under the markets he came to trade on. It now stands
// closed as one compact bar — the section's name, the count
// of positions held and the count of markets they stand on —
// and one tap opens the whole section exactly as it read
// before, positions and trade history together; one more tap
// closes it. Nothing about the reads or the rows changed:
// only the section's standing height on the page went away.
// And each position row is now itself the tap target to its
// market's own view, not only the small line at its foot.

const PROGRAM_ID = new PublicKey(PM_AMM_PROGRAM_ID);
const MUSDC = new PublicKey(MUSDC_MINT);

// The purse signal from lib/useMusdcBalance: fired by the
// faucet and by every trade panel after a trade or a claim, so
// listening for it keeps this section in step with the page.
const MUSDC_BALANCE_EVENT = "viewmint:musdc-balance";

// The same price maths the trade panels use: the live YES price
// out of the market account's own reserves.
function marketPrice(m) {
  const now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  return priceFromReserves(x, y, lEff);
}

// The same position read the trade panels use: the wallet's
// token balance for one mint, 0 when the account does not exist.
async function tokenUiBalance(connection, mint, owner) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try {
    const bal = await connection.getTokenAccountBalance(ata);
    return Number(bal.value.uiAmount);
  } catch {
    return 0;
  }
}

// The short name a position row carries. A head to head names
// both channels; a basket drops the counting words in brackets;
// a single video market is its channel's name.
function shortName(m) {
  if (m.kind === "headtohead" && m.channelNameB) {
    return `${m.channelName} vs ${m.channelNameB}`;
  }
  return (m.channelName || m.question || m.id).replace(/\s*\(.*\)\s*$/, "");
}

function winnerOf(row) {
  if (!row.resolved) return null;
  return row.winningSide === 1 || row.winningSide === "yes" ? "Yes" : "No";
}

function PositionRow({ row, mounted }) {
  const m = row.market;
  const winner = winnerOf(row);
  const ended = row.endTs * 1000 <= Date.now();
  const heldWinner =
    winner === "Yes" ? row.yes : winner === "No" ? row.no : 0;

  // The whole row is the tap target (Dec 5, 2026): the row
  // itself is the link to the market's own view, so a tap
  // anywhere on it lands there. The two lines that were
  // links of their own — the claim pointer and the open
  // line — are spans now, in their old dress: nested links
  // are not allowed, and both pointed at this same market
  // anyway (the claim is taken in that market's own panel,
  // exactly as the claim line says).
  return (
    <a
      className="pos-row channel-row pos-row-link"
      href={`/predict#market-${m.id}`}
    >
      <div className="pos-main-wrap">
      {row.yes > 0 && (
        <p className="pos-main">
          <b>
            {row.yes.toFixed(2)} YES
          </b>{" "}
          on {shortName(m)}
        </p>
      )}
      {row.no > 0 && (
        <p className="pos-main">
          <b>
            {row.no.toFixed(2)} NO
          </b>{" "}
          on {shortName(m)}
        </p>
      )}
      <p className="pos-meta">
        Yes price {(row.price * 100).toFixed(1)}% · No price{" "}
        {((1 - row.price) * 100).toFixed(1)}% ·{" "}
        {row.resolved ? (
          <>Settled · {winner} won</>
        ) : ended ? (
          <>
            Ended {mounted ? localDateTime(row.endTs) : m.deadlineText} ·
            settling from the recorded count
          </>
        ) : (
          <>Ends {mounted ? localDateTime(row.endTs) : m.deadlineText}</>
        )}
      </p>
      {row.resolved && heldWinner > 0 ? (
        <p className="pos-meta">
          <span className="pos-claim">
            You hold the winning side. Claim your winnings in this
            market's panel ↓
          </span>
        </p>
      ) : (
        <p className="pos-meta">
          <span className="pos-open">Open this market ↓</span>
        </p>
      )}
      </div>
    </a>
  );
}

function FillRow({ fill, market }) {
  const sideWord = fill.side === "no" ? "NO" : "YES";
  const sidePrice =
    typeof fill.priceYes === "number"
      ? fill.side === "no"
        ? 1 - fill.priceYes
        : fill.priceYes
      : null;
  const when = fill.createdAt ? new Date(fill.createdAt) : null;
  return (
    <div className="pos-row channel-row">
      <div className="pos-main-wrap">
        <p className="pos-main">
          <b>Bought {sideWord}</b> on{" "}
          {market ? shortName(market) : fill.question || fill.marketId}
        </p>
        <p className="pos-meta">
          {Number(fill.amountIn).toFixed(2)} test USDC in
          {typeof fill.amountOut === "number" && (
            <> · {fill.amountOut.toFixed(2)} shares out</>
          )}
          {sidePrice !== null && (
            <> · at {(sidePrice * 100).toFixed(0)}%</>
          )}
          {when && !Number.isNaN(when.getTime()) && (
            <>
              {" "}
              ·{" "}
              {when.toLocaleString([], {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </>
          )}{" "}
          ·{" "}
          <a
            href={`https://solscan.io/tx/${fill.signature}?cluster=devnet`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Receipt
          </a>
        </p>
      </div>
    </div>
  );
}

export default function PredictPositions({ markets }) {
  const { connection } = useConnection();
  const { readKey: publicKey, address } = useWalletSession();
  const [mounted, setMounted] = useState(false);
  // The section's closed bar (Dec 5, 2026): closed until the
  // visitor opens it; the reads above run either way, so the
  // bar's counts are live the moment the first read lands.
  const [open, setOpen] = useState(false);
  // The recorded fills for this wallet: undefined while the
  // first read is in flight, then the ledger's own rows.
  const [fills, setFills] = useState(undefined);
  // undefined while the first read is in flight, then one entry
  // per market that could be read. A market whose read fails
  // keeps its last known entry rather than vanishing.
  const [rows, setRows] = useState(undefined);
  const rowsRef = useRef(undefined);
  rowsRef.current = rows;

  const readClient = useMemo(
    () => PmAmmClient.readOnly(connection, PROGRAM_ID, MUSDC),
    [connection]
  );
  const onChainMarkets = useMemo(
    () => (markets || []).filter((m) => m.onChain),
    [markets]
  );

  useEffect(() => setMounted(true), []);

  const refresh = useCallback(async () => {
    if (!publicKey || onChainMarkets.length === 0) return;
    const prev = new Map(
      (rowsRef.current || []).map((r) => [r.market.id, r])
    );
    const read = await Promise.all(
      onChainMarkets.map(async (m) => {
        const marketPk = new PublicKey(m.onChain.marketPda);
        try {
          const acct = await readClient.fetchMarket(marketPk);
          if (!acct) return prev.get(m.id) || null;
          const [yes, no] = await Promise.all([
            tokenUiBalance(connection, readClient.yesMint(marketPk), publicKey),
            tokenUiBalance(connection, readClient.noMint(marketPk), publicKey),
          ]);
          return {
            market: m,
            price: marketPrice(acct),
            resolved: acct.resolved,
            winningSide: acct.winningSide,
            endTs: acct.endTs.toNumber(),
            yes,
            no,
          };
        } catch {
          // A failed read keeps the last known row standing.
          return prev.get(m.id) || null;
        }
      })
    );
    setRows(read.filter(Boolean));
  }, [connection, publicKey, readClient, onChainMarkets]);

  useEffect(() => {
    if (!publicKey) {
      setRows(undefined);
      return;
    }
    refresh();
    const t = setInterval(refresh, 30000);
    window.addEventListener(MUSDC_BALANCE_EVENT, refresh);
    return () => {
      clearInterval(t);
      window.removeEventListener(MUSDC_BALANCE_EVENT, refresh);
    };
  }, [publicKey, refresh]);

  const loadFills = useCallback(async () => {
    if (!address) return;
    const list = await fetchFillHistory(address);
    setFills(list);
  }, [address]);

  useEffect(() => {
    if (!address) {
      setFills(undefined);
      return;
    }
    loadFills();
    window.addEventListener(MUSDC_BALANCE_EVENT, loadFills);
    return () => window.removeEventListener(MUSDC_BALANCE_EVENT, loadFills);
  }, [address, loadFills]);

  if (!mounted || !address || !publicKey) return null;

  const held = (rows || []).filter((r) => r.yes > 0 || r.no > 0);
  const marketById = new Map((markets || []).map((m) => [m.id, m]));
  // The bar's counts: a position is one held side (a wallet
  // holding YES and NO on one market holds two positions on
  // one market), and the markets count is the held rows
  // themselves. While the first read is in flight the bar
  // carries the pulse, never a guessed number.
  const heldSides = held.reduce(
    (n, r) => n + (r.yes > 0 ? 1 : 0) + (r.no > 0 ? 1 : 0),
    0
  );

  return (
    <section className="panel positions-panel">
      <button
        type="button"
        className="positions-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="positions-toggle-title">Your positions</span>
        <span className="positions-toggle-count">
          {rows === undefined ? (
            <span className="live-dot pulse" aria-hidden="true" />
          ) : held.length === 0 ? (
            "Nothing held yet"
          ) : (
            `${heldSides} position${heldSides === 1 ? "" : "s"} · ${held.length} market${held.length === 1 ? "" : "s"}`
          )}
        </span>
        <span
          className={`positions-chevron${open ? " open" : ""}`}
          aria-hidden="true"
        >
          ▾
        </span>
      </button>
      {open && (
        <>
          {rows === undefined ? (
            <p className="status">
              <span className="live-dot pulse" aria-hidden="true" />
            </p>
          ) : held.length === 0 ? (
            <p className="status">
              You hold nothing yet. Pick any market below and buy Yes or
              No, and what you hold will live here.
            </p>
          ) : (
            <div className="pos-list">
              {held.map((row) => (
                <PositionRow key={row.market.id} row={row} mounted={mounted} />
              ))}
            </div>
          )}

          <h3 className="panel-title" style={{ marginTop: 22 }}>
            Your trade history
          </h3>
          {fills === undefined ? (
            <p className="status">
              <span className="live-dot pulse" aria-hidden="true" />
            </p>
          ) : fills.length === 0 ? (
            <p className="status">
              No trades recorded yet. Every trade you settle from now
              on is written here at trade time, starting with your
              first one.
            </p>
          ) : (
            <div className="pos-list">
              {fills.map((fill) => (
                <FillRow
                  key={fill.id || fill.signature}
                  fill={fill}
                  market={marketById.get(fill.marketId)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
