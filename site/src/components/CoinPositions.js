"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { TOKEN_DECIMALS } from "../config/testCoin";
import { useWalletSession } from "../lib/walletSession";
import { fetchCoinFillHistory } from "../lib/coinLedger";
import { backfillCoinFills } from "../lib/fillBackfill";
import { useConnectAction } from "../lib/useConnectAction";

// Your coins: the connected wallet's coin holdings, standing
// beside its Predict positions on the Positions page (Dec 6,
// 2026, the founder's own finding: the page showed Predict
// markets only, while its promise is everything a visitor
// holds). A coin holding does not live in a token account and
// no panel records it in any local ledger: it lives on the
// chain, in the coin program's own position account for this
// wallet and this coin — the very account the trade panels
// (TestTrade, FormatTrade) read as "You hold" and write on
// every buy and sell. This section reads that same account
// for every coin that stands today, exactly the way the
// panels read theirs: position PDA from the seeds
// ["position", coin, wallet], the balance as the unsigned
// 64 bit number at offset 65, the live price out of the coin
// account's own virtual reserves (offsets 65 and 73). A coin
// whose read fails keeps its last known row rather than
// vanishing, the Predict section's own rule. Read only: this
// section never builds or sends a trade.

const TOKEN_UNIT = 10 ** TOKEN_DECIMALS;

function readU64(data, offset) {
  return new DataView(
    data.buffer,
    data.byteOffset,
    data.byteLength
  ).getBigUint64(offset, true);
}

// Coin account layout, the panels' own: 65 virtual SOL,
// 73 virtual tokens. The price is the reserves' ratio.
function parseCoinPrice(data) {
  const vSol = Number(readU64(data, 65)) / LAMPORTS_PER_SOL;
  const vTok = Number(readU64(data, 73)) / TOKEN_UNIT;
  return vTok > 0 ? vSol / vTok : 0;
}

// Position account layout, the panels' own: 65 balance.
function parsePosition(data) {
  return Number(readU64(data, 65)) / TOKEN_UNIT;
}

function fmtTokens(n) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function fmtSol(n) {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

function CoinRow({ row }) {
  const worth =
    typeof row.price === "number" ? row.amount * row.price : null;
  return (
    <a
      className="pos-row channel-row pos-row-link"
      href={row.coin.href}
    >
      <div className="pos-main-wrap">
        <p className="pos-main">
          <b>{fmtTokens(row.amount)}</b> {row.coin.name}
          {row.coin.ticker ? (
            <>
              {" "}
              <span className="ticker-chip">{row.coin.ticker}</span>
            </>
          ) : null}
        </p>
        <p className="pos-meta">
          {worth !== null ? (
            <>
              Worth about {fmtSol(worth)} test SOL · Price{" "}
              {fmtSol(row.price * 1000000)} test SOL per 1M coins
              {" · "}
            </>
          ) : null}
          <span className="pos-open">Open this coin ↓</span>
        </p>
      </div>
    </a>
  );
}

export default function CoinPositions({ coins, boardMode = false, onData }) {
  const { connection } = useConnection();
  const { readKey, address } = useWalletSession();
  const connect = useConnectAction();
  const [mounted, setMounted] = useState(false);
  // undefined while the first read is in flight, then one
  // entry per coin that could be read.
  const [rows, setRows] = useState(undefined);
  // The coin fill ledger (Dec 7, 2026, item 18): this
  // wallet's recorded coin fills, read back from the coin
  // ledger, with the chain backfill run once per visit to
  // rebuild any fill the panels missed. Put-in per coin is
  // the sum of its recorded buys, in test SOL.
  const [coinFills, setCoinFills] = useState(undefined);
  const backfillRan = useRef(false);

  const coinList = useMemo(() => coins || [], [coins]);

  useEffect(() => setMounted(true), []);

  const refresh = useCallback(async () => {
    if (!readKey || coinList.length === 0) return;
    const read = await Promise.all(
      coinList.map(async (coin) => {
        try {
          const programId = new PublicKey(coin.program);
          const coinPda = new PublicKey(coin.coinPda);
          const [positionPda] = PublicKey.findProgramAddressSync(
            [
              new TextEncoder().encode("position"),
              coinPda.toBuffer(),
              readKey.toBuffer(),
            ],
            programId
          );
          const [posInfo, coinInfo] = await Promise.all([
            connection.getAccountInfo(positionPda),
            connection.getAccountInfo(coinPda),
          ]);
          return {
            coin,
            amount: posInfo ? parsePosition(posInfo.data) : 0,
            price: coinInfo ? parseCoinPrice(coinInfo.data) : null,
          };
        } catch {
          // A failed read keeps the coin off this pass rather
          // than inventing a holding; the next poll reads again.
          return null;
        }
      })
    );
    setRows((prev) => {
      const prevByKey = new Map((prev || []).map((r) => [r.coin.key, r]));
      return coinList.map((coin) => {
        const fresh = read.find((r) => r && r.coin.key === coin.key);
        return fresh || prevByKey.get(coin.key) || { coin, amount: 0, price: null };
      });
    });
  }, [connection, readKey, coinList]);

  useEffect(() => {
    if (!readKey) {
      setRows(undefined);
      return;
    }
    refresh();
    const t = setInterval(refresh, 30000);
    return () => clearInterval(t);
  }, [readKey, refresh]);

  useEffect(() => {
    if (!address || coinList.length === 0) {
      setCoinFills(undefined);
      return;
    }
    let live = true;
    (async () => {
      const list = await fetchCoinFillHistory(address);
      if (!live) return;
      setCoinFills(list);
      if (!backfillRan.current) {
        backfillRan.current = true;
        try {
          const { posted } = await backfillCoinFills({
            connection,
            address,
            coins: coinList.map((c) => ({
              coinPda: c.coinPda,
              program: c.program,
            })),
            existingFills: list,
          });
          if (posted.length > 0 && live) {
            setCoinFills(await fetchCoinFillHistory(address));
          }
        } catch {
          // The backfill is a repair, not a gate.
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [address, coinList, connection]);

  // The Positions board's aggregation feed (Wave 5B, ruling
  // 6.2): the page builds its coin family sections and its
  // summary band from this section's standing outputs — the
  // same position accounts and the same reserve prices this
  // component already reads, no read added and none
  // changed. In board mode this component renders nothing:
  // the page owns the sections' heads, rows and empty
  // states, so the two coin families can stand apart.
  useEffect(() => {
    if (!boardMode || !onData) return;
    if (rows === undefined) {
      onData({ loaded: false, rows: [] });
      return;
    }
    const putInByCoin = new Map();
    for (const f of coinFills || []) {
      if (f.side === "buy" && typeof f.amountIn === "number") {
        putInByCoin.set(
          f.coinPda,
          (putInByCoin.get(f.coinPda) || 0) + f.amountIn
        );
      }
    }
    onData({
      loaded: true,
      rows: rows.map((r) => ({
        key: r.coin.key,
        name: r.coin.name,
        ticker: r.coin.ticker,
        href: r.coin.href,
        amount: r.amount,
        price: r.price,
        worth:
          typeof r.price === "number" ? r.amount * r.price : null,
        putIn: putInByCoin.has(r.coin.coinPda)
          ? putInByCoin.get(r.coin.coinPda)
          : null,
      })),
    });
  }, [boardMode, onData, rows, coinFills]);

  if (boardMode) return null;

  if (!mounted) return null;

  if (!address || !readKey) {
    // The standing empty pattern: a mark, one line, one door.
    return (
      <section className="panel positions-panel">
        <h2 className="panel-title">Your coins</h2>
        <p style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 700 }}>
          ◈
        </p>
        <p
          style={{
            margin: "0 0 14px",
            color: "var(--muted)",
            lineHeight: 1.55,
          }}
        >
          Connect the wallet you trade with, and every coin you
          hold will stand here with what it is worth now.
        </p>
        <button type="button" className="action" onClick={connect}>
          Connect wallet
        </button>
      </section>
    );
  }

  const held = (rows || []).filter((r) => r.amount > 0);

  return (
    <section className="panel positions-panel">
      <h2 className="panel-title">Your coins</h2>
      {rows === undefined ? (
        <p className="status">
          <span className="live-dot pulse" aria-hidden="true" />
        </p>
      ) : held.length === 0 ? (
        <p className="status">
          You hold no coins yet. Buy a coin on the Coins page or
          the test trading page, and what you hold will live here.
        </p>
      ) : (
        <div className="pos-list">
          {held.map((row) => (
            <CoinRow key={row.coin.key} row={row} />
          ))}
        </div>
      )}
    </section>
  );
}
