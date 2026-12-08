import { ImageResponse } from "next/og";
import { Connection, PublicKey } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";
import { i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk/math";
import predictData from "../../../../data/predict.json";
import { MUSDC_MINT, PM_AMM_PROGRAM_ID } from "../../../../config/predict";
import { titleSegments } from "../../../../lib/questionTitles";

// The per market share picture (Dec 7, 2026, item 14, the
// founder's override): when a market is shared, its image
// shows the market itself, in the site's own dress: the
// dark ground, the short question in white with its title
// in warm gold, the counted figure against its line in
// emerald, the live Yes price read from the market account
// at crawl time, and the ViewMint mark. A price that
// cannot be read is left off the picture, never invented.

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A ViewMint Predict market";

function fmt(n) {
  return Math.round(n).toLocaleString("en-US");
}

function shortQuestion(m) {
  const by = (m.deadlineText || "").replace(/, \d{4}$/, "");
  if (m.kind === "headtohead") return `Which video gains more views by ${by}?`;
  if (m.kind === "basket" && m.threshold !== null && m.threshold !== undefined)
    return `Will these videos reach ${fmt(m.threshold)} combined views by ${by}?`;
  if (m.kind === "video" && m.threshold !== null && m.threshold !== undefined)
    return `Will this video reach ${fmt(m.threshold)} views by ${by}?`;
  return m.question;
}

async function liveYesPrice(m) {
  if (!m.onChain || !m.onChain.marketPda) return null;
  try {
    // A server side read: the public devnet endpoint
    // answers it directly, and a deployment may name its
    // own through SOLANA_RPC_URL. The browser's endpoint
    // variable is not used here; it belongs to the client.
    const url = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
    const connection = new Connection(url, "confirmed");
    const client = PmAmmClient.readOnly(
      connection,
      new PublicKey(PM_AMM_PROGRAM_ID),
      new PublicKey(MUSDC_MINT)
    );
    const acct = await client.fetchMarket(new PublicKey(m.onChain.marketPda));
    if (!acct) return null;
    const now = Math.floor(Date.now() / 1000);
    const endTs = acct.endTs.toNumber();
    const lZero = i80f48ToNumber(acct.lZero);
    const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
    const price = priceFromReserves(
      i80f48ToNumber(acct.reserveYes),
      i80f48ToNumber(acct.reserveNo),
      lEff
    );
    return typeof price === "number" && price > 0 && price < 1 ? price : null;
  } catch {
    return null;
  }
}

function countedLine(m) {
  if (m.kind === "headtohead") {
    const a = m.currentViewsA || 0;
    const b = m.currentViewsB || 0;
    const lead = Math.max(a, b);
    const trail = Math.min(a, b);
    return {
      big: fmt(lead),
      small: `counted against ${fmt(trail)} on the other lane`,
    };
  }
  if (m.threshold !== null && m.threshold !== undefined && typeof m.currentViews === "number") {
    return {
      big: fmt(m.currentViews),
      small: `of ${fmt(m.threshold)} needed`,
    };
  }
  if (typeof m.currentViews === "number") {
    return { big: fmt(m.currentViews), small: "counted so far" };
  }
  return null;
}

export default async function Image({ params }) {
  const m = (predictData.markets || []).find((x) => x.id === params.id);
  if (!m) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#070a0e",
            color: "#eef4f0",
            fontSize: 64,
            fontWeight: 800,
          }}
        >
          ViewMint Predict
        </div>
      ),
      size
    );
  }

  const price = await liveYesPrice(m);
  const counted = countedLine(m);
  const segments = titleSegments({ ...m, question: shortQuestion(m) });

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#070a0e",
          padding: "56px 64px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 54,
              height: 54,
              borderRadius: 14,
              background: "#10b981",
              color: "#04120b",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 34,
              fontWeight: 900,
            }}
          >
            V
          </div>
          <div style={{ color: "#eef4f0", fontSize: 34, fontWeight: 800 }}>
            ViewMint
          </div>
          <div
            style={{
              marginLeft: 14,
              color: "#8fa89b",
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: 3,
            }}
          >
            PREDICT
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            color: "#ffffff",
            fontSize: 58,
            fontWeight: 800,
            lineHeight: 1.18,
          }}
        >
          {segments.map((seg, i) => (
            <span
              key={i}
              style={{
                color: seg.tone === "a" ? "#fbbf24" : seg.tone === "b" ? "#f87171" : "#ffffff",
                whiteSpace: "pre-wrap",
              }}
            >
              {seg.text}
            </span>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "flex-end", gap: 48 }}>
          {counted && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ color: "#34d399", fontSize: 84, fontWeight: 900, lineHeight: 1 }}>
                {counted.big}
              </div>
              <div style={{ color: "#8fa89b", fontSize: 26, fontWeight: 600 }}>
                {counted.small}
              </div>
            </div>
          )}
          {price !== null && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ color: "#eef4f0", fontSize: 84, fontWeight: 900, lineHeight: 1 }}>
                {`${Math.round(price * 100)}%`}
              </div>
              <div style={{ color: "#8fa89b", fontSize: 26, fontWeight: 600 }}>
                say Yes right now
              </div>
            </div>
          )}
        </div>
      </div>
    ),
    size
  );
}
