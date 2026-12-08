"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import PredictPositions, { FillRow } from "./PredictPositions";
import CoinPositions from "./CoinPositions";
import { useWalletSession } from "../lib/walletSession";
import { useConnectAction } from "../lib/useConnectAction";
import { useMusdcBalance, fmtTestUsdc } from "../lib/useMusdcBalance";

// The Positions page, rebuilt as the visitor's whole pocket
// (Visual Rebuild Wave 5B, Dec 6, 2026; teardown pass ruling
// 6.2, governing in full):
//
//   - The summary band at the head totals across ALL
//     families — Predict, channel coins, format coins, the
//     test coin inside its family — with the parts shown in
//     Small under the total. Its total figure carries "ALL
//     YOUR POSITIONS, WORTH NOW" above it (Part 4.5).
//   - Three family sections in order (Predict, Channel
//     coins, Format coins), each head carrying the family's
//     count and total; rows in the slim dress with YOU PUT
//     IN and WORTH NOW named and the change in words beside
//     it. A holding with no live price shows its amount and
//     "no price yet" — never zero.
//   - The history stands as ONE fold at the foot across all
//     families, its header carrying the whole settled story
//     in one line; inside, family by family in the same
//     order.
//   - Empty states per family; the signed out state is ONE
//     screenful — one mark, one line, one connect door,
//     centred in the space the list will take. The two
//     stacked connect panels the sections used to render
//     are gone.
//
// The aggregation is built from the two standing
// components' own outputs and nothing else: PredictPositions
// and CoinPositions keep their reads exactly as they were
// (the market accounts, the token balances, the fill
// ledger; the coin position accounts and reserve prices)
// and report what they already compute through onData. No
// read is rewritten, added or duplicated here.
//
// Two honest limits stand in the open, named where they
// land rather than papered over:
//   - Units. Predict positions are worth test USDC; coin
//     positions are worth test SOL, priced from the coins'
//     own reserves. No rate between the two test currencies
//     stands anywhere in the house's data, so the band
//     totals each unit on its own figure instead of adding
//     unlike units into one invented number. The parts line
//     under the figures names every family's share.
//   - Coin put-in (closed Dec 7, 2026, item 18). Coin
//     trades now record into the coin fill ledger at trade
//     time, and the Positions backfill rebuilds any missed
//     fill from the wallet's own confirmed transactions,
//     so a coin row states what was put in wherever a buy
//     truly stands. "Not recorded" remains only where no
//     buy stands at all.
//
// The balance agreement (teardown 6.3): the band's YOUR
// BALANCE line and the header pill both read through the
// one purse hook, lib/useMusdcBalance — the same token
// account, the same connection, the same poll and purse
// signal — so the two figures are the same read and cannot
// disagree in construction.

const fmtSol = (n) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });

const fmtUsdc = (n) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);

const fmtTokens = (n) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });

function FamilyHead({ name, line }) {
  return (
    <div className="w5b-family-head">
      <h2 className="vm-sectionhead">{name}</h2>
      <span className="vm-small w5b-family-line">{line}</span>
    </div>
  );
}

function EmptyFamily({ line, doorHref, doorLabel }) {
  return (
    <div className="vm-quiet w5b-empty">
      <span className="w5b-empty-art" aria-hidden="true">Vm</span>
      <div className="w5b-empty-main">
        <p className="vm-small w5b-empty-line">{line}</p>
        <Link href={doorHref} className="w5b-empty-btn">
          {doorLabel}
        </Link>
      </div>
    </div>
  );
}

// One coin holding in the slim dress. The test coin stands
// in the format family (the ruling: it stands inside the
// coin families like any other coin, marked as the test
// coin it is) — the coin universe this page reads is the
// test coin and the format coins; channel coins have not
// launched, so no channel coin row can exist yet.
function CoinBoardRow({ row }) {
  return (
    <a className="w5b-pos-card" href={row.href}>
      <span className="w5b-pos-main">
        <span>
          <b>{fmtTokens(row.amount)}</b> {row.name}
          {row.ticker ? (
            <>
              {" "}
              <span className="ticker-chip">{row.ticker}</span>
            </>
          ) : null}
        </span>
      </span>
      <span className="w5b-pos-figs">
        <span className="w5b-pos-fig">
          <span className="vm-micro w5b-pos-k">You put in</span>
          <span className="w5b-pos-v">
            {typeof row.putIn === "number"
              ? `${fmtSol(row.putIn)} test SOL`
              : "Not recorded"}
          </span>
        </span>
        <span className="w5b-pos-fig">
          <span className="vm-micro w5b-pos-k">Worth now</span>
          <span className="w5b-pos-v num">
            {row.worth !== null
              ? `${fmtSol(row.worth)} test SOL`
              : "No price yet"}
          </span>
        </span>
      </span>
      <span className="w5b-pos-meta">
        {row.key === "test-coin"
          ? "The test coin from Test trading · "
          : ""}
        {row.worth !== null ? (
          <>
            Price {fmtSol(row.price * 1000000)} test SOL per 1M
            coins ·{" "}
          </>
        ) : null}
        <span className="pos-open">Open this coin ↓</span>
      </span>
    </a>
  );
}

export default function PositionsBoard({ markets, coins }) {
  const { address } = useWalletSession();
  const connect = useConnectAction();
  const { balance } = useMusdcBalance();
  const [mounted, setMounted] = useState(false);
  const [pred, setPred] = useState(null);
  const [coin, setCoin] = useState(null);

  useEffect(() => setMounted(true), []);

  const onPred = useCallback((d) => setPred(d), []);
  const onCoin = useCallback((d) => setCoin(d), []);

  if (!mounted) return null;

  if (!address) {
    // The signed out state is ONE screenful (ruling 6.2,
    // spec 5.5): one mark, one line, one connect door,
    // centred in the space the list will take. The data
    // components stand mounted beneath nothing — with no
    // wallet known their reads do not run and they render
    // nothing in board mode.
    return (
      <div className="w5b-signedout">
        <div className="vm-quiet w5b-signedout-card">
          <span className="w5b-empty-art w5b-signedout-mark" aria-hidden="true">
            Vm
          </span>
          <p className="w5b-signedout-line">
            Connect the wallet you trade with, and everything
            you hold — Predict shares, channel coins and format
            coins — will stand on this page.
          </p>
          <button
            type="button"
            className="w5b-connect-door"
            onClick={connect}
          >
            Connect wallet
          </button>
        </div>
        <div hidden>
          <PredictPositions markets={markets} boardMode onData={onPred} />
          <CoinPositions coins={coins} boardMode onData={onCoin} />
        </div>
      </div>
    );
  }

  const coinRows = coin && coin.loaded ? coin.rows : [];
  const heldCoins = coinRows.filter((r) => r.amount > 0);
  const formatCoins = heldCoins.filter(
    (r) => r.key.startsWith("format-") || r.key === "test-coin"
  );
  const channelCoins = heldCoins.filter(
    (r) => !r.key.startsWith("format-") && r.key !== "test-coin"
  );
  const coinWorthOf = (list) =>
    list.reduce((n, r) => n + (r.worth !== null ? r.worth : 0), 0);
  const formatWorth = coinWorthOf(formatCoins);
  const channelWorth = coinWorthOf(channelCoins);
  const unpriced = heldCoins.filter((r) => r.worth === null).length;

  const predLoaded = Boolean(pred && pred.loaded);
  const coinLoaded = Boolean(coin && coin.loaded);
  const anyWorth =
    (predLoaded && pred.openCount > 0) || heldCoins.length > 0;

  const settledHeader = !predLoaded
    ? "Settled · reading your history"
    : pred.settledCount === 0 && (pred.fills || []).length === 0
      ? "Settled · nothing finished yet"
      : pred.settledOut !== null && pred.settledIn !== null
        ? `Settled · ${pred.settledCount} finished · ${fmtUsdc(pred.settledIn)} test USDC in became ${fmtUsdc(pred.settledOut)} test USDC out`
        : pred.settledIn !== null
          ? `Settled · ${pred.settledCount} finished · ${fmtUsdc(pred.settledIn)} test USDC went in`
          : `Settled · ${pred.settledCount} finished`;

  const marketById = new Map((markets || []).map((m) => [m.id, m]));

  return (
    <div className="w5b-positions">
      {/* The summary band: the pocket's total at the head,
          its parts in Small under it, and the wallet balance
          on the same purse read the header pill carries. */}
      <section className="vm-statband w5b-summary" aria-label="All your positions, worth now">
        <span className="vm-micro w5b-summary-k">
          All your positions, worth now
        </span>
        {!predLoaded && !coinLoaded ? (
          <p className="status">
            <span className="live-dot pulse" aria-hidden="true" />
          </p>
        ) : anyWorth ? (
          <span className="w5b-summary-figs">
            {predLoaded && pred.openCount > 0 && (
              <span className="vm-wow-panel num w5b-summary-fig">
                {fmtUsdc(pred.openWorth)}{" "}
                <span className="w5b-summary-unit">test USDC</span>
              </span>
            )}
            {heldCoins.length > 0 && (
              <span className="vm-wow-panel num w5b-summary-fig">
                {fmtSol(formatWorth + channelWorth)}{" "}
                <span className="w5b-summary-unit">test SOL</span>
              </span>
            )}
          </span>
        ) : (
          <span className="vm-wow-panel w5b-summary-none">
            Nothing held yet
          </span>
        )}
        <p className="vm-small w5b-summary-parts">
          {predLoaded
            ? `Predict: ${
                pred.openCount > 0
                  ? `${fmtUsdc(pred.openWorth)} test USDC across ${pred.openCount} position${pred.openCount === 1 ? "" : "s"}`
                  : "nothing held"
              }`
            : "Predict: reading"}
          {" · "}
          {coinLoaded
            ? `Channel coins: ${
                channelCoins.length > 0
                  ? `${fmtSol(channelWorth)} test SOL`
                  : "none yet"
              }`
            : "Channel coins: reading"}
          {" · "}
          {coinLoaded
            ? `Format coins: ${
                formatCoins.length > 0
                  ? `${fmtSol(formatWorth)} test SOL`
                  : "none yet"
              }`
            : "Format coins: reading"}
        </p>
        {unpriced > 0 && (
          <p className="vm-small w5b-summary-note">
            {unpriced} holding{unpriced === 1 ? " has" : "s have"} no
            price yet, so {unpriced === 1 ? "it is" : "they are"} not
            counted in these totals.
          </p>
        )}
        {balance !== null && (
          <p className="vm-small w5b-summary-balance">
            <span className="vm-micro w5b-pos-k">Your balance</span>{" "}
            {fmtTestUsdc(balance)} test USDC in your wallet, beside
            what you hold above.
          </p>
        )}
      </section>

      {/* Family one: Predict. The standing component renders
          its open rows in board dress and reports its
          aggregates; settled rows ride the history fold. */}
      <section className="w5b-family">
        <FamilyHead
          name="Predict"
          line={
            predLoaded
              ? pred.openCount > 0
                ? `${pred.openCount} open position${pred.openCount === 1 ? "" : "s"} · ${fmtUsdc(pred.openWorth)} test USDC`
                : "Nothing open"
              : "Reading your markets…"
          }
        />
        <PredictPositions markets={markets} boardMode onData={onPred} />
      </section>

      {/* Family two: channel coins. No channel coin stands
          in the coin universe yet — channel coins have not
          launched — so until one does, this section stands
          in the one empty pattern rather than in silence. */}
      <section className="w5b-family">
        <FamilyHead
          name="Channel coins"
          line={
            coinLoaded
              ? channelCoins.length > 0
                ? `${channelCoins.length} held · ${fmtSol(channelWorth)} test SOL`
                : "None held"
              : "Reading your coins…"
          }
        />
        {coinLoaded &&
          (channelCoins.length > 0 ? (
            <div className="w5b-pos-list">
              {channelCoins.map((r) => (
                <CoinBoardRow key={r.key} row={r} />
              ))}
            </div>
          ) : (
            <EmptyFamily
              line="No channel coins yet. Channel coins have not launched; when they do, what you hold will stand here."
              doorHref="/#board"
              doorLabel="See the board"
            />
          ))}
      </section>

      {/* Family three: format coins, the test coin inside
          the family, marked as itself on its row. Coin
          trades record no put-in anywhere this page can
          read, so the family carries that limit in one line
          under its rows rather than inventing figures. */}
      <section className="w5b-family">
        <FamilyHead
          name="Format coins"
          line={
            coinLoaded
              ? formatCoins.length > 0
                ? `${formatCoins.length} held · ${fmtSol(formatWorth)} test SOL`
                : "None held"
              : "Reading your coins…"
          }
        />
        {coinLoaded &&
          (formatCoins.length > 0 ? (
            <>
              <div className="w5b-pos-list">
                {formatCoins.map((r) => (
                  <CoinBoardRow key={r.key} row={r} />
                ))}
              </div>
              <p className="vm-small w5b-family-note">
                Put in for coin trades comes from the coin fill
                ledger: panels record each settled trade, and this
                page rebuilds any missed fill from your own confirmed
                transactions, so a coin row shows what you put in
                wherever a buy truly stands.
              </p>
            </>
          ) : (
            <EmptyFamily
              line="No format coins yet. Buy a format coin and what you hold will stand here."
              doorHref="/coins"
              doorLabel="See the coins"
            />
          ))}
        <CoinPositions coins={coins} boardMode onData={onCoin} />
      </section>

      {/* The history: ONE fold at the foot across all
          families, family by family in the same order. */}
      <details className="w5b-fold w5b-history">
        <summary className="w5b-fold-head">
          <span className="w5b-fold-text">
            <span className="vm-cardtitle w5b-fold-name">Settled</span>
            <span className="vm-small w5b-fold-summary">
              {settledHeader.replace(/^Settled · /, "")}
            </span>
          </span>
          <span className="w5b-fold-chevron" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        </summary>
        <div className="w5b-fold-body">
          <p className="vm-micro w5b-history-k">Predict</p>
          {predLoaded && pred.settledRows.length > 0 ? (
            <div className="w5b-pos-list">
              {pred.settledRows.map((r) => (
                <div className="w5b-pos-card is-static" key={r.id}>
                  <span className="w5b-pos-main">
                    <span>
                      <b>{r.name}</b>
                    </span>
                  </span>
                  <span className="w5b-pos-figs">
                    <span className="w5b-pos-fig">
                      <span className="vm-micro w5b-pos-k">You put in</span>
                      <span className="w5b-pos-v num">
                        {r.putIn !== null
                          ? `${fmtUsdc(r.putIn)} test USDC`
                          : "Not recorded"}
                      </span>
                    </span>
                    <span className="w5b-pos-fig">
                      <span className="vm-micro w5b-pos-k">Worth now</span>
                      <span className="w5b-pos-v num">
                        {fmtUsdc(r.heldWinner)} test USDC
                      </span>
                    </span>
                  </span>
                  <span className="w5b-pos-meta">
                    Settled · {r.winner} won · you hold{" "}
                    {r.heldWinner.toFixed(2)} winning shares. Claim
                    your winnings in this market's panel on Predict.
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="vm-small w5b-history-line">
              No settled Predict positions stand here.
            </p>
          )}
          {predLoaded && (pred.fills || []).length > 0 && (
            <>
              <p className="vm-micro w5b-history-k">
                Trades the panels recorded
              </p>
              <div className="pos-list">
                {pred.fills.map((fill) => (
                  <FillRow
                    key={fill.id || fill.signature}
                    fill={fill}
                    market={marketById.get(fill.marketId)}
                  />
                ))}
              </div>
            </>
          )}
          <p className="vm-micro w5b-history-k">Coins</p>
          <p className="vm-small w5b-history-line">
            Coin trades keep no history on this page yet: a coin
            trade is written to the chain alone, and no ledger on
            this site records it. Your coin holdings above are
            read from the chain itself.
          </p>
        </div>
      </details>
    </div>
  );
}
