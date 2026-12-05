"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// The wallet handoff instruction card (Bami's rulings,
// 2026-12-05). The Phantom warning used to stand as
// permanent text inside the Predict panel, a wall every
// visitor had to read past on every visit. It now lives
// here instead: one card, shown at the about to trade
// moment, only when a trade (or a claim) is about to be
// handed to the Phantom app because no wallet lives in the
// page, and only until the wallet has acknowledged it once.
// Acknowledgement is remembered per wallet in the coach
// store (lib/coachMarks), the same device memory the coach
// cards and the Rooms bar use, so the card teaches once and
// never nags. Backing out cancels the tap cleanly: nothing
// was built, quoted or sent.
//
// Fit (Bami's ruling, 2026-12-05, 06:22): the first build
// rendered inline inside the panels, and on his phone the
// card opened anchored up the page with its top cut off, so
// he had to scroll up to find its beginning. The card now
// renders through a portal at the top of the document, so
// no panel or page wrapper can move it: it is fixed to the
// visible viewport itself, sized with the dynamic viewport
// height, with safe margins on every screen. The whole card,
// heading to buttons, stands inside the screen the user is
// already looking at; if the words ever outgrow a small
// screen, the card's own middle scrolls and the buttons stay
// pinned and reachable. While the card is open the page
// behind is locked in place and cannot scroll.
//
// Words (Bami's ruling, 2026-12-05, 06:47, superseding the
// ten line version of 06:23): he read the rebuilt card live
// and ruled it still carries many unnecessary things. Stop
// explaining everything: just tell them to change Phantom
// to the test network. The card now says only that: one
// line naming the mismatch and the warning it causes, one
// line carrying the exact taps that cure it. Everything
// else, the checked and passed lines, the wait inside
// Phantom lines, the test money line and the real money
// closing line, is removed.

const TRADE_LINES = [
  "This app runs on the test network. Your Phantom is set to the real network, so it will warn you about this trade.",
  "To trade without the warning: open Phantom, tap Settings, then Developer Settings, turn on Testnet Mode, and choose Devnet.",
];

const CLAIM_LINES = [
  "This app runs on the test network. Your Phantom is set to the real network, so it will warn you about this claim.",
  "To claim without the warning: open Phantom, tap Settings, then Developer Settings, turn on Testnet Mode, and choose Devnet.",
];

export default function WalletHandoffCard({
  open,
  kind = "trade",
  onAcknowledge,
  onCancel,
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Lock the page behind the card in place while it is open:
  // the body is held at the exact scroll position the user
  // was reading, and restored untouched when the card closes.
  useEffect(() => {
    if (!open || !mounted) return undefined;
    const scrollY = window.scrollY;
    const body = document.body;
    const html = document.documentElement;
    const prev = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
      htmlOverflow: html.style.overflow,
    };
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    html.style.overflow = "hidden";
    return () => {
      body.style.position = prev.position;
      body.style.top = prev.top;
      body.style.left = prev.left;
      body.style.right = prev.right;
      body.style.width = prev.width;
      body.style.overflow = prev.overflow;
      html.style.overflow = prev.htmlOverflow;
      window.scrollTo(0, scrollY);
    };
  }, [open, mounted]);

  if (!open || !mounted) return null;

  const lines = kind === "claim" ? CLAIM_LINES : TRADE_LINES;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Set Phantom to the test network"
      style={{
        position: "fixed",
        inset: 0,
        height: "100dvh",
        zIndex: 120,
        background: "rgba(3, 6, 10, 0.74)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding:
          "max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))",
        overscrollBehavior: "contain",
      }}
      onClick={onCancel}
    >
      <div
        style={{
          background: "#0b1118",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: "20px",
          padding: "16px 20px 14px",
          maxWidth: "380px",
          width: "100%",
          maxHeight: "100%",
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <p
          data-handoff-heading
          style={{
            margin: "0 0 6px",
            fontSize: "18px",
            fontWeight: 800,
            color: "#f2f6f3",
            lineHeight: 1.3,
            flexShrink: 0,
          }}
        >
          Set Phantom to the test network
        </p>
        <div
          style={{
            overflowY: "auto",
            minHeight: 0,
            flex: "1 1 auto",
            overscrollBehavior: "contain",
            WebkitOverflowScrolling: "touch",
          }}
        >
          {lines.map((line) => (
            <p
              key={line}
              style={{
                margin: "0 0 5px",
                fontSize: "14.5px",
                lineHeight: 1.42,
                color: "rgba(232, 240, 235, 0.88)",
              }}
            >
              {line}
            </p>
          ))}
        </div>
        <div style={{ flexShrink: 0 }}>
          <button
            type="button"
            data-handoff-ack
            onClick={onAcknowledge}
            style={{
              marginTop: "14px",
              width: "100%",
              padding: "12px 16px",
              borderRadius: "12px",
              border: "none",
              background: "#2ee06f",
              color: "#04120b",
              fontSize: "16px",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            Open my wallet anyway
          </button>
          <button
            type="button"
            data-handoff-cancel
            onClick={onCancel}
            style={{
              marginTop: "8px",
              width: "100%",
              padding: "11px 16px",
              borderRadius: "12px",
              border: "1px solid rgba(255,255,255,0.16)",
              background: "transparent",
              color: "rgba(232, 240, 235, 0.75)",
              fontSize: "15px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Not now
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
