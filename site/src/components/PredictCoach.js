"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { coachSeen, markCoachSeen } from "../lib/coachMarks";

// The Predict instruction cards (Wave 7). The teaching that
// used to stand on this page as text now arrives the Bayse
// way: a small anchored bubble, in context, at the moment it
// is first needed, with a step count, a Skip and an X, and
// never again once dismissed. The page underneath is never
// blocked: the bubble floats over one corner of it and the
// markets stay tappable around it.
//
// Two lessons exist. The welcome chain greets a first visit
// (what a share pays, then where the free test money lives).
// The buy card answers the first buy tap ever, explaining the
// wallet approval while the trade it rides on goes through
// untouched beside it; it never sits on the wallet's own
// confirmation sheet, which opens above this page and is the
// wallet's moment, not ours.
//
// Dismissal is the only thing recorded (lib/coachMarks): a
// card that was shown and left alone may be shown once more
// on a later visit; a dismissed card never returns.

const WELCOME_STEPS = [
  {
    title: "What a share pays",
    body: "Pick a side on any market. Each share pays 1 test USDC if its side wins, and the percentage on a card is the chance people are giving that side right now.",
  },
  {
    title: "Start with free test money",
    body: "Trading here runs on test money. The free test money slot under the markets sends 1,000 test USDC to your wallet in one tap, plus a drop of test SOL for fees.",
  },
];

export default function PredictCoach() {
  // null | "welcome" | "buy"
  const [card, setCard] = useState(null);
  const [step, setStep] = useState(0);
  const pendingBuyRef = useRef(false);
  // The welcome chain opens as a slim bar (Dec 5, 2026,
  // visual upgrade round): its full card used to land over
  // the first market cards on a phone, covering the board
  // it came to explain. The bar names the first lesson and
  // the full card opens only on the visitor's tap. The buy
  // card keeps its full form: it answers a tap the visitor
  // just made, in the moment he made it.
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (coachSeen("welcome")) return undefined;
    const t = setTimeout(() => setCard("welcome"), 700);
    return () => clearTimeout(t);
  }, []);

  const closeWelcome = useCallback(() => {
    markCoachSeen("welcome");
    setCard(null);
    setStep(0);
    if (pendingBuyRef.current && !coachSeen("buy")) {
      pendingBuyRef.current = false;
      setCard("buy");
    }
  }, []);

  useEffect(() => {
    function onFirstBuy() {
      if (coachSeen("buy")) return;
      setCard((cur) => {
        if (cur === "welcome") {
          pendingBuyRef.current = true;
          return cur;
        }
        return "buy";
      });
    }
    window.addEventListener("viewmint-first-buy", onFirstBuy);
    return () => window.removeEventListener("viewmint-first-buy", onFirstBuy);
  }, []);

  function closeBuy() {
    markCoachSeen("buy");
    setCard(null);
  }

  function goFaucet() {
    closeWelcome();
    requestAnimationFrame(() => {
      const el = document.getElementById("predict-faucet");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  if (card === "welcome") {
    const s = WELCOME_STEPS[step];
    const last = step === WELCOME_STEPS.length - 1;
    if (!expanded) {
      return (
        <div className="coach-bubble coach-top coach-bar" role="dialog" aria-label={s.title}>
          <button
            type="button"
            className="coach-bar-main"
            onClick={() => setExpanded(true)}
          >
            <span className="coach-step">First visit guide</span>
            <span className="coach-bar-title">{s.title} · Show me</span>
          </button>
          <button
            type="button"
            className="coach-x"
            aria-label="Dismiss"
            onClick={closeWelcome}
          >
            ×
          </button>
        </div>
      );
    }
    return (
      <div className="coach-bubble coach-top" role="dialog" aria-label={s.title}>
        <button
          type="button"
          className="coach-x"
          aria-label="Dismiss"
          onClick={closeWelcome}
        >
          ×
        </button>
        <p className="coach-step">
          {`${step + 1} of ${WELCOME_STEPS.length}`}
        </p>
        <h3 className="coach-title">{s.title}</h3>
        <p className="coach-body">{s.body}</p>
        <div className="coach-actions">
          {!last ? (
            <>
              <button type="button" className="coach-quiet" onClick={closeWelcome}>
                Skip
              </button>
              <button
                type="button"
                className="coach-next"
                onClick={() => setStep(step + 1)}
              >
                Next
              </button>
            </>
          ) : (
            <>
              <button type="button" className="coach-quiet" onClick={closeWelcome}>
                Done
              </button>
              <button type="button" className="coach-next" onClick={goFaucet}>
                Take me there
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  if (card === "buy") {
    return (
      <div className="coach-bubble coach-bottom" role="dialog" aria-label="Your wallet has the last word">
        <button
          type="button"
          className="coach-x"
          aria-label="Dismiss"
          onClick={closeBuy}
        >
          ×
        </button>
        <h3 className="coach-title">Your wallet has the last word</h3>
        <p className="coach-body">
          When you tap Buy, your wallet opens and asks you to
          approve. That approval is the trade itself: nothing is
          sent until you approve it there, and declining sends
          nothing.
        </p>
        <div className="coach-actions">
          <button type="button" className="coach-next" onClick={closeBuy}>
            Got it
          </button>
        </div>
      </div>
    );
  }

  return null;
}
