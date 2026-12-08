"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { TOKEN_DECIMALS } from "../config/testCoin";
import CoinFold from "./CoinFold";
import InteractiveChart from "./InteractiveChart";

// What stands below a coin panel (Transformation Spec 2.7):
// the price chart where the surface carries one (the Coins
// page, finding 49), then the folds — how the price is set,
// the lock and the pool, and the trade history. The history
// is read from the chain the same way the test panel reads
// it: every trade instruction replayed through the program's
// own curve maths. The parsed transaction fetches run in
// parallel batches, so the read finishes in seconds instead
// of walking the coin's whole life one transaction at a time.
//
// Props:
//   coinPda        the coin account address (string)
//   programId      the program address (string)
//   trades         optional replayed trades from the parent
//                  panel ([{ time, wallet, side, sol, tokens,
//                  price }], oldest first); when given, no
//                  second history read runs here
//   showChart      render the price chart above the folds
//   chartOnly      render ONLY the price chart (Rebuild Wave
//                  2, Dec 6, 2026: on the coin page the chart
//                  stands above the trade panel now, mounted
//                  by the page itself, while this component's
//                  folds instance stands below the panel; the
//                  module level history cache below means the
//                  two instances share one chain read)
//   pricePerMillion  current price, SOL per 1M tokens, for
//                  the chart doctrine's stat form
//   countingSince  plain words date counting began, for the
//                  stat form's one line

// One history read per coin per page load, however many
// instances ask for it: the replayed trades are a fact
// about the chain, and two mounts reading the same fact
// twice only double the wait and the rate limit pressure.
const historyCache = new Map();

const TOKEN_UNIT = 10 ** TOKEN_DECIMALS;
const V_SOL_0 = 30000000000n;
const V_TOK_0 = 1030000000000000n;
const GENESIS_PRICE = 30 / 1030000000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
      price: Number(vSol) / LAMPORTS_PER_SOL / (Number(vTok) / TOKEN_UNIT),
    });
  }
  return out;
}

function fmtSol(n) {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

function fmtTokens(n) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function shortWallet(w) {
  return w && w.length > 10 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w;
}

function fmtTradeTime(t) {
  if (!t) return "";
  return new Date(t * 1000).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CoinBelow({
  coinPda,
  programId,
  trades: tradesProp = null,
  historyKnown: historyKnownProp = null,
  showChart = false,
  chartOnly = false,
  pricePerMillion = null,
  countingSince = null,
}) {
  const { connection } = useConnection();
  const [loaded, setLoaded] = useState(null); // replayed trades, oldest first
  const [ready, setReady] = useState(false);
  const [incomplete, setIncomplete] = useState(false);

  const load = useCallback(async () => {
    if (tradesProp) return;
    const cacheKey = `${coinPda}|${programId}`;
    if (historyCache.has(cacheKey)) {
      try {
        const cached = await historyCache.get(cacheKey);
        if (cached && cached.complete) {
          setLoaded(cached.trades);
          setReady(true);
        } else {
          historyCache.delete(cacheKey);
          setIncomplete(true);
          setReady(true);
        }
      } catch (e) {
        setIncomplete(true);
        setReady(true);
      }
      return;
    }
    const job = (async () => {
    try {
      const pda = new PublicKey(coinPda);
      const PAGE = 1000;
      const MAX_PAGES = 10;
      const sigs = [];
      let before;
      for (let page = 0; page < MAX_PAGES; page++) {
        const batch = await connection.getSignaturesForAddress(pda, {
          limit: PAGE,
          before,
        });
        sigs.push(...batch);
        if (batch.length < PAGE) break;
        before = batch[batch.length - 1].signature;
      }
      const good = sigs.filter((s) => !s.err);
      const perTx = new Array(good.length).fill(null);
      // The two stories fault (Dec 7, 2026, item 17): a
      // parsed transaction fetch that failed was dropped in
      // silence, so a rate limited load replayed only the
      // trades it happened to catch, and the price line drew
      // that sparse slice as if it were the coin's history,
      // a different story in every load. Now a failed fetch
      // retries before it drops, and any fetch still missing
      // after the retries marks the whole load incomplete:
      // an incomplete load never draws the line and never
      // settles into the shared cache, so the next mount
      // reads again instead of inheriting the sparse slice.
      let complete = true;
      const fetchTx = async (signature) => {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            return await connection.getParsedTransaction(signature, {
              maxSupportedTransactionVersion: 0,
            });
          } catch (e) {
            await sleep(600 * (attempt + 1));
          }
        }
        return null;
      };
      const BATCH = 8;
      for (let i = 0; i < good.length; i += BATCH) {
        const slice = good.slice(i, i + BATCH);
        const txs = await Promise.all(
          slice.map((s) => fetchTx(s.signature))
        );
        txs.forEach((tx) => {
          if (!tx) complete = false;
        });
        txs.forEach((tx, j) => {
          if (!tx || !tx.meta || tx.meta.err) return;
          const time = good[i + j].blockTime || tx.blockTime || 0;
          const txTrades = [];
          for (const ix of tx.transaction.message.instructions) {
            if (!ix.programId || ix.programId.toBase58() !== programId) {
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
          if (txTrades.length > 0) perTx[i + j] = txTrades;
        });
      }
      const chronological = perTx.filter(Boolean).reverse().flat();
      return { trades: replayTrades(chronological), complete };
    } catch (e) {
      return { trades: [], complete: false };
    }
    })();
    historyCache.set(cacheKey, job);
    try {
      const result = await job;
      if (result && result.complete) {
        setLoaded(result.trades);
      } else {
        // An incomplete read leaves the cache, so the next
        // mount reads the series again whole.
        historyCache.delete(cacheKey);
        setIncomplete(true);
      }
    } catch (e) {
      historyCache.delete(cacheKey);
      setIncomplete(true);
    } finally {
      setReady(true);
    }
  }, [connection, coinPda, programId, tradesProp]);

  useEffect(() => {
    load();
  }, [load]);

  const trades = tradesProp || loaded || [];
  const historyKnown =
    historyKnownProp !== null ? historyKnownProp : ready && !incomplete;

  const chartPoints = useMemo(() => {
    if (!showChart || trades.length === 0) return [];
    const genesisT = trades[0].time || Math.floor(Date.now() / 1000);
    return [
      { t: genesisT, price: GENESIS_PRICE },
      ...trades.map((tr) => ({ t: tr.time, price: tr.price })),
    ];
  }, [showChart, trades]);

  const latest = trades.slice(-5).reverse();

  return (
    <div className="coin-below">
      {/* The honest waiting state (Dec 7, 2026, item 17):
          while the coin's one recorded trade series loads,
          or when a load could not finish, the chart shows
          these words instead of any line. A partial series
          never draws. */}
      {showChart && !historyKnown && (
        <div className="coin-chart-block">
          <span className="vm-micro coin-chart-k">Price line · from this coin's trades</span>
          <div className="coin-chart-stat">
            <span className="vm-small">
              {incomplete
                ? "The price line could not finish loading from this coin's trades."
                : "The price line is loading from this coin's trades."}
            </span>
            {incomplete && (
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setIncomplete(false);
                  setReady(false);
                  load();
                }}
              >
                Try again
              </button>
            )}
          </div>
        </div>
      )}
      {showChart && historyKnown && (
        <div className="coin-chart-block">
          <span className="vm-micro coin-chart-k">Price line · from this coin's trades</span>
          {chartPoints.length >= 3 ? (
            <InteractiveChart
              points={chartPoints.map((p) => ({
                t: p.t,
                v: p.price * 1000000,
              }))}
              format="price"
              height={180}
            />
          ) : (
            <div className="coin-chart-stat">
              {pricePerMillion !== null && (
                <span className="vm-wow-panel num">
                  {fmtSol(pricePerMillion)} test SOL
                </span>
              )}
              <p className="vm-small coin-chart-stat-line">
                Price per 1,000,000 coins.
                {countingSince
                  ? ` Counting began ${countingSince}. The price line stands here once three trades have landed.`
                  : " The price line stands here once three trades have landed."}
              </p>
            </div>
          )}
        </div>
      )}

      {!chartOnly && (
      <div className="coin-folds">
        {/* Rebuild Wave 1 (Dec 6, 2026): the "How the price
            is set" and "The lock and the pool" folds are gone
            from the coin surfaces — how the price is made and
            how the pool is held are the house's workings, and
            their terms live in the Terms. What stands here is
            the coin's own record: its price line and its
            trades. */}

        {historyKnown &&
          (trades.length > 0 ? (
            <CoinFold
              name="Trade history"
              summary={`Trades on this coin · latest first · ${trades.length} ${
                trades.length === 1 ? "trade" : "trades"
              }`}
            >
              <div className="trades-wrap">
                <table className="trades">
                  <thead>
                    <tr>
                      <th>Wallet</th>
                      <th>Side</th>
                      <th>SOL</th>
                      <th>Tokens</th>
                      <th>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {latest.map((tr, i) => (
                      <tr key={`${tr.time}-${i}`}>
                        <td>{shortWallet(tr.wallet)}</td>
                        <td className={tr.side === "buy" ? "side-buy" : "side-sell"}>
                          {tr.side === "buy" ? "Buy" : "Sell"}
                        </td>
                        <td>{fmtSol(tr.sol)}</td>
                        <td>{fmtTokens(tr.tokens)}</td>
                        <td>{fmtTradeTime(tr.time)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                The latest five trades, read from this coin's
                transaction history. For a sell, the SOL shown
                is what the seller received after the fee.
              </p>
            </CoinFold>
          ) : (
            <div className="coin-empty">
              <p className="vm-small">
                No trades yet on this coin. The trade panel above
                is where the first one lands.
              </p>
            </div>
          ))}
      </div>
      )}
    </div>
  );
}
