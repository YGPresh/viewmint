"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { titleSegments, TITLE_TONE_COLORS } from "../lib/questionTitles";

// The pick and settlement cards (Dec 4 completeness wave, from
// the outside review's kept list, the receipt added the same
// evening on Bami's ruling). Two cards, one family, one set of
// machinery: the deep ground, the fine diagonal grain, the
// emerald ring and the wordmark are painted by the same hands,
// and the save and share road is the same road.
//
// The pick card: once a visitor has picked a side on a Predict
// market, the pick itself becomes a card they can carry out of
// the site — the market's question, their side, the price that
// side stood at when they picked it, and the ViewMint name.
//
// The settlement receipt: when a market settles, the same card
// returns as the receipt for the winning side — the question,
// the side the chain itself recorded as the winner, the final
// prices the market closed at, and, for a visitor holding the
// winning side, their own winning shares. A receipt exists
// only where the caller passes a settled market: the panel
// reads `resolved` and `winningSide` off the market account
// itself, and nothing here invents an outcome.

const W = 1200;
const H = 630;

function wrapText(ctx, text, maxWidth, maxLines) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) return lines;
    } else {
      line = next;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

// The shared ground: the deep fill, its diagonal grain and the
// emerald ring standing off the right edge.
function paintGround(ctx) {
  ctx.fillStyle = "#070a0e";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(148, 184, 220, 0.07)";
  ctx.lineWidth = 1;
  for (let x = -H; x < W + H; x += 34) {
    ctx.beginPath();
    ctx.moveTo(x, H + 8);
    ctx.lineTo(x + H + 16, -8);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(W - 130, 130, 190, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(16, 185, 129, 0.35)";
  ctx.lineWidth = 26;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W - 130, 130, 150, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(52, 211, 153, 0.16)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

// The shared head: the wordmark on the left and one chip word
// on the right ("PREDICT" on the pick, "SETTLED" on the
// receipt).
function paintHead(ctx, chipText) {
  ctx.textBaseline = "alphabetic";
  ctx.font = "800 46px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = "#f2f6f3";
  const viewW = ctx.measureText("View").width;
  ctx.fillText("View", 64, 92);
  ctx.fillStyle = "#34d399";
  ctx.fillText("Mint", 64 + viewW, 92);

  ctx.font = "700 22px system-ui, -apple-system, 'Segoe UI', sans-serif";
  const chipW = ctx.measureText(chipText).width + 36;
  ctx.strokeStyle = "rgba(52, 211, 153, 0.6)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(W - chipW - 64, 52, chipW, 46, 23);
  ctx.stroke();
  ctx.fillStyle = "#34d399";
  ctx.fillText(chipText, W - chipW - 64 + 18, 84);
}

// The question's words with their tones kept (Dec 5): the
// title segments from the market's own data are broken into
// words carrying their side's tone, then wrapped by the same
// measure the plain road uses, so the painted lines break
// exactly where the plain question's lines break.
function wrapSegments(ctx, segments, maxWidth, maxLines) {
  const words = [];
  for (const seg of segments || []) {
    for (const word of String(seg.text || "").split(/\s+/).filter(Boolean)) {
      words.push({ word, tone: seg.tone || null });
    }
  }
  const lines = [];
  let line = [];
  let lineText = "";
  for (const item of words) {
    const next = lineText ? `${lineText} ${item.word}` : item.word;
    if (ctx.measureText(next).width > maxWidth && line.length) {
      lines.push(line);
      line = [item];
      lineText = item.word;
      if (lines.length === maxLines) return lines;
    } else {
      line.push(item);
      lineText = next;
    }
  }
  if (line.length && lines.length < maxLines) lines.push(line);
  return lines;
}

function paintQuestion(ctx, question, top, segments) {
  ctx.font = "650 47px system-ui, -apple-system, 'Segoe UI', sans-serif";
  const lines =
    segments && segments.length
      ? wrapSegments(ctx, segments, W - 128, 3)
      : wrapText(ctx, question, W - 128, 3).map((line) =>
          line
            .split(/\s+/)
            .filter(Boolean)
            .map((word) => ({ word, tone: null }))
        );
  lines.forEach((lineWords, i) => {
    let x = 64;
    const y = top + i * 58;
    lineWords.forEach((item, j) => {
      ctx.fillStyle = item.tone ? TITLE_TONE_COLORS[item.tone] : "#eef4f0";
      ctx.fillText(item.word, x, y);
      const drawn = j < lineWords.length - 1 ? `${item.word} ` : item.word;
      x += ctx.measureText(drawn).width;
    });
  });
}

function paintFooter(ctx) {
  ctx.font = "600 25px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = "rgba(232, 240, 235, 0.55)";
  ctx.fillText("viewmintapp.vercel.app", 64, H - 44);
  const foot = "Test chain · test money, no real money";
  const footW = ctx.measureText(foot).width;
  ctx.fillText(foot, W - footW - 64, H - 44);
}

function drawPickCard(canvas, { question, side, priceYes, segments }) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const yes = side === "yes";
  const sidePrice = yes ? priceYes : 1 - priceYes;
  const accent = yes ? "#2ee06f" : "#f87171";

  paintGround(ctx);
  paintHead(ctx, "PREDICT");

  ctx.font = "700 26px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = "rgba(232, 240, 235, 0.6)";
  ctx.fillText("I  P I C K E D", 64, 190);
  ctx.font = "800 150px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = accent;
  const sideWord = yes ? "YES" : "NO";
  ctx.fillText(sideWord, 60, 330);
  const sideW = ctx.measureText(sideWord).width;
  ctx.font = "700 44px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = "#f2f6f3";
  ctx.fillText(`at ${Math.round(sidePrice * 100)}%`, 60 + sideW + 34, 330);

  paintQuestion(ctx, question, 428, segments);
  paintFooter(ctx);
}

function drawReceiptCard(canvas, { question, winnerSide, priceYes, myWinning, segments }) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const yes = winnerSide === "yes";
  const winPrice = yes ? priceYes : 1 - priceYes;
  const accent = yes ? "#2ee06f" : "#f87171";

  paintGround(ctx);
  paintHead(ctx, "SETTLED");

  ctx.font = "700 26px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = "rgba(232, 240, 235, 0.6)";
  ctx.fillText("T H E   W I N N I N G   S I D E", 64, 190);
  ctx.font = "800 150px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = accent;
  const winWord = yes ? "YES" : "NO";
  ctx.fillText(winWord, 60, 330);
  const winW = ctx.measureText(winWord).width;
  ctx.font = "700 44px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = "#f2f6f3";
  ctx.fillText("WON", 60 + winW + 34, 330);

  // The final figures, all read off the settled market: the
  // prices it closed at, and the holder's own winning shares
  // where this visitor holds the winning side.
  ctx.font = "600 30px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = "rgba(232, 240, 235, 0.8)";
  let figures = `Closed at YES ${Math.round(priceYes * 100)}% · NO ${Math.round((1 - priceYes) * 100)}% · winning side ${Math.round(winPrice * 100)}%`;
  if (typeof myWinning === "number" && myWinning > 0) {
    figures += ` · your winning shares ${myWinning.toFixed(2)}`;
  }
  ctx.fillText(figures, 64, 392);

  paintQuestion(ctx, question, 470, segments);
  paintFooter(ctx);
}

// The one save and share road both cards ride: render the
// card to the hidden canvas, show it in the dialog, and offer
// the system share sheet where the device has one, with the
// plain save under it either way.
function useCardCanvas({ fileName, shareTitle, shareText, draw }) {
  const [open, setOpen] = useState(false);
  const [imgUrl, setImgUrl] = useState("");
  const [note, setNote] = useState("");
  const canvasRef = useRef(null);
  const blobRef = useRef(null);

  const build = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    draw(canvas);
    setImgUrl(canvas.toDataURL("image/png"));
    blobRef.current = null;
    canvas.toBlob((blob) => {
      blobRef.current = blob;
    }, "image/png");
  }, [draw]);

  useEffect(() => {
    if (open) build();
  }, [open, build]);

  function onSave() {
    if (!imgUrl) return;
    const a = document.createElement("a");
    a.href = imgUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setNote("Saved. The card is in your downloads, ready to post anywhere.");
  }

  async function onShare() {
    const blob = blobRef.current;
    if (blob && navigator.share) {
      const file = new File([blob], fileName, { type: "image/png" });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: shareTitle,
            text: shareText,
          });
          return;
        }
      } catch {
        // The visitor closed the share sheet: fall through to
        // the save road rather than calling it an error.
      }
    }
    onSave();
  }

  return {
    open,
    imgUrl,
    note,
    canvasRef,
    openCard: () => {
      setNote("");
      setOpen(true);
    },
    closeCard: () => setOpen(false),
    onSave,
    onShare,
  };
}

function CardDialog({ card, alt, shareLabel }) {
  if (!card.open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 120,
        background: "rgba(3, 6, 10, 0.74)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
      onClick={card.closeCard}
    >
      <div
        style={{
          background: "#0b1118",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: "20px",
          padding: "20px",
          maxWidth: "560px",
          width: "100%",
          boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {card.imgUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={card.imgUrl}
            alt={alt}
            style={{
              width: "100%",
              height: "auto",
              borderRadius: "12px",
              display: "block",
            }}
          />
        )}
        {card.note && (
          <p
            style={{
              margin: "12px 0 0",
              fontSize: "13.5px",
              color: "rgba(232, 240, 235, 0.75)",
            }}
          >
            {card.note}
          </p>
        )}
        <div style={{ display: "flex", gap: "10px", marginTop: "16px" }}>
          <button
            type="button"
            onClick={card.onShare}
            style={{
              flex: 1,
              padding: "13px 16px",
              borderRadius: "12px",
              border: "none",
              background: "#2ee06f",
              color: "#04120b",
              fontSize: "15.5px",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            {shareLabel}
          </button>
          <button
            type="button"
            onClick={card.onSave}
            style={{
              flex: 1,
              padding: "13px 16px",
              borderRadius: "12px",
              border: "1px solid rgba(255,255,255,0.2)",
              background: "transparent",
              color: "#f2f6f3",
              fontSize: "15.5px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Save the image
          </button>
        </div>
        <button
          type="button"
          onClick={card.closeCard}
          style={{
            marginTop: "10px",
            width: "100%",
            padding: "10px 16px",
            borderRadius: "12px",
            border: "none",
            background: "transparent",
            color: "rgba(232, 240, 235, 0.65)",
            fontSize: "14px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Done
        </button>
      </div>
    </div>
  );
}

export default function SharePick({ market, side, priceYes }) {
  const question = market
    ? market.question || market.channelName || market.id
    : "";
  const segments = market ? titleSegments(market) : [];
  const draw = useCallback(
    (canvas) => drawPickCard(canvas, { question, side, priceYes, segments }),
    [question, side, priceYes, segments]
  );
  const card = useCardCanvas({
    fileName: "viewmint-pick.png",
    shareTitle: "My ViewMint pick",
    shareText: `${question} — I picked ${String(side || "").toUpperCase()} on ViewMint Predict.`,
    draw,
  });

  if (
    !market ||
    (side !== "yes" && side !== "no") ||
    typeof priceYes !== "number"
  ) {
    return null;
  }

  return (
    <>
      <button type="button" className="ghost" onClick={card.openCard}>
        Share your pick
      </button>
      <canvas
        ref={card.canvasRef}
        width={W}
        height={H}
        style={{ display: "none" }}
      />
      <CardDialog
        card={card}
        alt={`Your pick: ${side.toUpperCase()} on ${question}`}
        shareLabel="Share the card"
      />
    </>
  );
}

// The settlement receipt. The caller mounts it only for a
// market the chain shows settled, and passes the winning side
// the market account itself recorded; with no winner or no
// final price read, it renders nothing rather than guess.
export function SettlementReceipt({ market, winnerSide, priceYes, myWinning }) {
  const question = market
    ? market.question || market.channelName || market.id
    : "";
  const segments = market ? titleSegments(market) : [];
  const draw = useCallback(
    (canvas) =>
      drawReceiptCard(canvas, {
        question,
        winnerSide,
        priceYes,
        myWinning,
        segments,
      }),
    [question, winnerSide, priceYes, myWinning, segments]
  );
  const card = useCardCanvas({
    fileName: "viewmint-settlement.png",
    shareTitle: "Settled on ViewMint Predict",
    shareText: `${question} — ${String(winnerSide || "").toUpperCase()} won on ViewMint Predict.`,
    draw,
  });

  if (
    !market ||
    (winnerSide !== "yes" && winnerSide !== "no") ||
    typeof priceYes !== "number"
  ) {
    return null;
  }

  return (
    <>
      <button type="button" className="ghost" onClick={card.openCard}>
        Get the settlement receipt
      </button>
      <canvas
        ref={card.canvasRef}
        width={W}
        height={H}
        style={{ display: "none" }}
      />
      <CardDialog
        card={card}
        alt={`Settlement receipt: ${winnerSide.toUpperCase()} won on ${question}`}
        shareLabel="Share the receipt"
      />
    </>
  );
}
