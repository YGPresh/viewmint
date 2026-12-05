"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";
import { i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk/math";
import { MUSDC_MINT, PM_AMM_PROGRAM_ID } from "../config/predict";
import { fetchMarketBatch } from "./marketPrices";
import MoverThumb from "./MoverThumb";
import { localDateTime } from "./FreshLine";

// The homepage Predict strip: the three markets ending soonest,
// read live from the chain the same way the /predict panels read
// theirs (the market account itself, priced out of its own
// reserves), each card a deep link to its market on /predict.
// Until the first live read lands the strip shows its heading
// and no numbers at all; if the read fails outright the strip
// hides itself rather than showing dead numbers. Prices refresh
// on the panels' own 30 second rhythm. Wave 7 (Dec 3): the
// cards carry the short question and whole percentages, the
// same display rules as the /predict list and the hero; the
// split bar's widths stay the exact live price.

const PROGRAM_ID = new PublicKey(PM_AMM_PROGRAM_ID);
const MUSDC = new PublicKey(MUSDC_MINT);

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

// How many videos a basket market counts, from its own member
// list (six for W1, eight for D10).
function basketCount(m) {
  return (m.memberVideos && m.memberVideos.length) || m.videoIds?.length || 6;
}

const fmtInt = (n) =>
  n === null || n === undefined
    ? "…"
    : new Intl.NumberFormat("en-US").format(Math.round(n));

// The strip question (Readability Wave B, Dec 4): the short
// question WITHOUT its date tail. Each strip card carries its
// own Ends line on its media, so the date stood in two homes on
// one small card; under the one fact, one home law the date
// lives in the Ends line alone, the same ruling the compact
// cards took in the arrangement wave. The dated short question
// keeps the featured rail and the hero, and the full contract
// wording keeps the market's own view.
function stripQuestion(m) {
  if (m.kind === "headtohead") {
    return "Which video gains more views?";
  }
  if (m.kind === "basket") {
    return `Will these videos reach ${fmtInt(m.threshold)} combined views?`;
  }
  if (m.kind === "video") {
    return `Will this video reach ${m.targetText} views?`;
  }
  // Every other kind is not a views race (the upload count
  // markets today): its stored question is the only honest
  // short form, exactly as on the Predict board's list.
  return m.question;
}

function StripCard({ m, yes, mounted, flash }) {
  return (
    <Link
      href={`/predict#market-${m.id}`}
      className={flash ? "ps-card ps-flash" : "ps-card"}
    >
      {m.kind === "headtohead" && m.videoIdA && m.videoIdB ? (
        <span className="ps-media versus">
          <span className="ps-media-cell">
            <MoverThumb videoId={m.videoIdA} name={m.channelName} />
          </span>
          <span className="ps-media-cell">
            <MoverThumb videoId={m.videoIdB} name={m.channelNameB} />
          </span>
          <span className="vs-medallion">VS</span>
          <span className="ps-media-badge">{m.category}</span>
          <span className="ps-media-ends">
            Ends {mounted && m.deadlineTs ? localDateTime(m.deadlineTs) : m.deadlineText}
          </span>
        </span>
      ) : m.kind === "basket" && m.memberVideos ? (
        <span className="ps-media basket">
          {m.memberVideos.slice(0, 3).map((v) => (
            <span className="ps-media-cell" key={v.videoId}>
              <MoverThumb videoId={v.videoId} name={v.channelName} />
            </span>
          ))}
          <span className="ps-media-badge">{m.category}</span>
          <span className="ps-basket-count">{`${basketCount(m)} videos`}</span>
          <span className="ps-media-ends">
            Ends {mounted && m.deadlineTs ? localDateTime(m.deadlineTs) : m.deadlineText}
          </span>
        </span>
      ) : m.videoId ? (
        <span className="ps-media">
          <MoverThumb videoId={m.videoId} name={m.channelName} />
          <span className="ps-media-badge">{m.category}</span>
          <span className="ps-media-ends">
            Ends {mounted && m.deadlineTs ? localDateTime(m.deadlineTs) : m.deadlineText}
          </span>
        </span>
      ) : null}
      <span className="ps-body">
        <span className="ps-question">{stripQuestion(m)}</span>
        <span className="ps-split">
          <span className="ps-seg yes" style={{ width: `${yes * 100}%` }}>
            <span className="ps-seg-label">Yes</span>
            <span className="ps-seg-v num">{Math.round(yes * 100)}%</span>
          </span>
          <span className="ps-seg no" style={{ width: `${(1 - yes) * 100}%` }}>
            <span className="ps-seg-label">No</span>
            <span className="ps-seg-v num">{100 - Math.round(yes * 100)}%</span>
          </span>
        </span>
      </span>
    </Link>
  );
}

export default function PredictStrip({ markets }) {
  const { connection } = useConnection();
  const picks = useMemo(
    () =>
      (markets || [])
        .filter((m) => m.onChain && m.onChain.marketPda && m.deadlineTs)
        .sort((a, b) => a.deadlineTs - b.deadlineTs)
        .slice(0, 3),
    [markets]
  );
  const readClient = useMemo(
    () => PmAmmClient.readOnly(connection, PROGRAM_ID, MUSDC),
    [connection]
  );
  const [prices, setPrices] = useState(null); // null: no live read yet
  const [failed, setFailed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const hasPricedRef = useRef(false);
  // Presentation only: the ids whose price moved on the latest
  // refresh flash once, so a change is felt as well as read. The
  // price maths and the read rhythm are untouched.
  const prevPricesRef = useRef({});
  const flashTimersRef = useRef({});
  const [flashIds, setFlashIds] = useState({});

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (picks.length === 0) {
      setFailed(true);
      return;
    }
    let live = true;
    async function read() {
      const out = {};
      try {
        // Fix Wave 6f: the strip's three markets are read in
        // ONE batched call (a single getMultipleAccountsInfo,
        // decoded by the shared helper), not three fetchMarket
        // calls racing the same rate limited endpoint.
        const accounts = await fetchMarketBatch(
          connection,
          readClient,
          picks.map((m) => m.onChain.marketPda)
        );
        for (const m of picks) {
          const acct = accounts.get(m.onChain.marketPda);
          if (acct) out[m.id] = marketPrice(acct);
        }
      } catch {
        // The whole batch failed: the failure handling below
        // treats it exactly as it treated three failed reads.
      }
      if (!live) return;
      if (Object.keys(out).length > 0) {
        hasPricedRef.current = true;
        const prev = prevPricesRef.current;
        const moved = Object.keys(out).filter(
          (id) =>
            typeof prev[id] === "number" &&
            Math.abs(out[id] - prev[id]) > 0.00005
        );
        prevPricesRef.current = { ...prev, ...out };
        if (moved.length > 0) {
          setFlashIds((f) => {
            const next = { ...f };
            moved.forEach((id) => {
              next[id] = true;
            });
            return next;
          });
          moved.forEach((id) => {
            clearTimeout(flashTimersRef.current[id]);
            flashTimersRef.current[id] = setTimeout(() => {
              setFlashIds((f) => {
                const next = { ...f };
                delete next[id];
                return next;
              });
            }, 1150);
          });
        }
        setPrices(out);
        setFailed(false);
      } else if (!hasPricedRef.current) {
        // No live price has ever landed: hide rather than
        // show dead numbers.
        setFailed(true);
      }
    }
    read();
    const t = setInterval(read, 30000);
    return () => {
      live = false;
      clearInterval(t);
      Object.values(flashTimersRef.current).forEach(clearTimeout);
      flashTimersRef.current = {};
    };
  }, [picks, readClient, connection]);

  if (failed) return null;

  return (
    <section className="section-lg predict-strip">
      <h2 className="t-title section-head">Live on Predict</h2>
      <p className="section-sub">
        Pick a side on real videos. Free to try, test money only.
      </p>
      {prices && (
        <div className="ps-grid">
          {picks
            .filter((m) => typeof prices[m.id] === "number")
            .map((m) => (
              <StripCard
                key={m.id}
                m={m}
                yes={prices[m.id]}
                mounted={mounted}
                flash={!!flashIds[m.id]}
              />
            ))}
        </div>
      )}
    </section>
  );
}
