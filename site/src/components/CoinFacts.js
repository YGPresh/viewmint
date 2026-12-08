"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { TOKEN_DECIMALS } from "../config/testCoin";
import GrowFill from "./GrowFill";

// The one live coin's facts, stated plainly on the /coins
// feature page (Redesign Plan v2, R9 and Movement 5): the
// price, the coins sold and the growth, in one compact lane
// at the head (Dec 7, 2026, items 16 and 21). The figures
// are read from the coin account itself, by the same read
// path and the same account layout the trade panel below
// uses, so the facts and the trade box can never disagree.
// Presentation only: these components read, they never
// write, and the trade panel's behaviour is untouched.

const TOKEN_UNIT = 10 ** TOKEN_DECIMALS;
const GRADUATION_SOL = 85;

function readU64(data, offset) {
  return new DataView(
    data.buffer,
    data.byteOffset,
    data.byteLength
  ).getBigUint64(offset, true);
}

// Coin account layout, same as the trade panels: 65 virtual SOL,
// 73 virtual tokens, 81 real SOL, 89 tokens sold, 97 graduated
// flag.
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

function fmtSol(n) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function fmtTokens(n) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function useCoinRead(coinData) {
  const { connection } = useConnection();
  const coinPda = useMemo(
    () => new PublicKey(coinData.coin_pda),
    [coinData.coin_pda]
  );
  const [coin, setCoin] = useState(undefined); // undefined = reading
  const [loadError, setLoadError] = useState("");
  const [readStuck, setReadStuck] = useState(false);

  const refresh = useCallback(async () => {
    // The same retry rhythm the trade panel uses: the public
    // test endpoint rate limits in bursts, and a fact that hangs
    // on its reading state reads as a coin that does not exist.
    for (let attempt = 0; ; attempt++) {
      try {
        const info = await connection.getAccountInfo(coinPda);
        setCoin(info ? parseCoin(info.data) : null);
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
  }, [connection, coinPda]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 30000);
    return () => clearInterval(t);
  }, [refresh]);

  // The standing patience, the same 15 seconds the /test card
  // allows its read (Readability Wave A, Dec 4): a read still
  // open past it, or one that has failed, offers the Try again
  // road instead of resting on a silent blank bar.
  useEffect(() => {
    if (coin !== undefined || loadError) {
      setReadStuck(false);
      return;
    }
    const t = setTimeout(() => setReadStuck(true), 15000);
    return () => clearTimeout(t);
  }, [coin, loadError]);

  return { coin, loadError, readStuck, setLoadError, setReadStuck, refresh };
}

export default function CoinFacts({ coinData }) {
  const { coin, loadError, readStuck, setLoadError, setReadStuck, refresh } =
    useCoinRead(coinData);

  const graduationPct =
    coin && coin.realSol > 0
      ? Math.min((coin.realSol / GRADUATION_SOL) * 100, 100)
      : 0;

  return (
    <div>
      {loadError && <p className="status err">{loadError}</p>}
      {(loadError || readStuck) && coin === undefined && (
        <p className="status">
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setLoadError("");
              setReadStuck(false);
              refresh();
            }}
          >
            Try again
          </button>
        </p>
      )}
      {/* The coin facts lane (Dec 7, 2026, items 16 and 21,
          the founder's sharpening): the three stat boxes
          that stacked the page long are ONE lane now, a
          single row of three equal segments at one height.
          No segment wraps to its own row or takes full
          width. Every figure stands exact: the price for a
          million coins, the coins sold, and the growth
          count against the 85 test SOL line, its hairline
          bar and percent riding inside the third segment.
          The growth box that stood between the chart and
          the trade panel is gone; the growth rides here,
          so the chart and the panel stand together. */}
      <div className="coin-facts-lane">
        <div className="coin-fact-seg">
          <div className="k">Price · 1M coins</div>
          <div className="v num">
            {coin ? (
              fmtSol(coin.price * 1000000)
            ) : (
              <span className="fact-reading">Loading</span>
            )}
          </div>
          <div className="coin-fact-sub">test SOL</div>
        </div>
        <div className="coin-fact-seg">
          <div className="k">Coins sold</div>
          <div className="v num">
            {coin ? (
              fmtTokens(coin.tokensSold)
            ) : (
              <span className="fact-reading">Loading</span>
            )}
          </div>
          <div className="coin-fact-sub">so far</div>
        </div>
        <div className="coin-fact-seg">
          <div className="k">Growth</div>
          <div className="v num">
            {coin ? (
              fmtSol(coin.realSol)
            ) : (
              <span className="fact-reading">Loading</span>
            )}
          </div>
          <div className="coin-fact-sub">of 85 test SOL</div>
          {coin && (
            <div className="coin-lane-bar">
              <span className="coin-lane-track">
                <GrowFill
                  className="coin-lane-fill"
                  pct={Math.max(graduationPct, coin.realSol > 0 ? 1.5 : 0)}
                />
              </span>
              <span className="coin-lane-pct num">
                {`${graduationPct.toFixed(1)}%`}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
