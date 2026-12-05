"use client";

import { useEffect, useState } from "react";
import { coachSeen, markCoachSeen } from "../lib/coachMarks";

// The Predict coach's promised siblings (Dec 4 completeness
// wave): a short first visit card set for the surfaces the
// Bayse study named — Coins, Test Trading, Claim and Formats.
// Same coach system as PredictCoach (lib/coachMarks, the one
// store key viewmint-coach-v1), same plain words, at most
// three cards a surface, and a dismissal is forever on this
// device: the visitor who closes a set, or finishes it, never
// sees it again. The sets differ only in their words; the
// card, the buttons and the memory are one system.

const SETS = {
  coins: [
    {
      title: "Coins, measured first",
      body: "Every coin on this page belongs to a real channel or a real format, measured by the engine before it stands here. The coin trading today stands at the top.",
    },
    {
      title: "The price line",
      body: "A coin's price moves as people buy and sell it on the price line. Buy when you believe the channel will grow, sell when you think it has peaked.",
    },
    {
      title: "Test chain, test money",
      body: "Everything here runs on the test chain with test money, so you can trade freely and learn the feel before any real money exists.",
    },
  ],
  "test-trading": [
    {
      title: "The live test coin",
      body: "This coin trades for real on the test chain. Every number on this page is read from the chain itself, never written by us.",
    },
    {
      title: "How the price moves",
      body: "Every buy moves the price up the line, and every sell moves it down. What you pay is the price standing at the moment your trade lands.",
    },
    {
      title: "Every trade, listed",
      body: "The table at the bottom lists every trade this coin has ever taken, read from the chain in full, newest first.",
    },
  ],
  claim: [
    {
      title: "Claim your coin's fees",
      body: "Every trade on a channel's coin pays its creator. If this is your channel, this page is where you prove it and open your claim.",
    },
    {
      title: "Proof, two ways",
      body: "Link your YouTube channel, or add the one line code we give you to your channel's About text. Either proof works.",
    },
    {
      title: "Then it is automatic",
      body: "Once the claim stands, the fees from every trade on your coin gather in your claim pool, ready for you to collect.",
    },
  ],
  formats: [
    {
      title: "Formats, measured",
      body: "A format is a repeatable video shape that many channels run. The engine measures every channel running one before the format stands here.",
    },
    {
      title: "Open a format",
      body: "Tap any format to see the channels inside it, their numbers, and the videos that carry the shape.",
    },
    {
      title: "Format coins",
      body: "A format coin trades on the same price line as a channel coin, and its trades pay the channels running the format.",
    },
  ],
};

export default function SurfaceCoach({ surface }) {
  const steps = SETS[surface] || [];
  const [mounted, setMounted] = useState(false);
  const [show, setShow] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    setMounted(true);
    if (steps.length && !coachSeen(`surface:${surface}`)) {
      // A small beat so the page itself lands first.
      const t = setTimeout(() => setShow(true), 700);
      return () => clearTimeout(t);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surface]);

  if (!mounted || !show || steps.length === 0) return null;
  const card = steps[step];
  const last = step === steps.length - 1;

  function finish() {
    markCoachSeen(`surface:${surface}`);
    setShow(false);
  }

  return (
    <div className="vm-coach" role="dialog" aria-label={`First visit guide: ${card.title}`}>
      <button
        type="button"
        className="vm-coach-x"
        aria-label="Close the guide"
        onClick={finish}
      >
        ×
      </button>
      <p className="vm-coach-kicker">
        First visit · {step + 1} of {steps.length}
      </p>
      <h3 className="vm-coach-title">{card.title}</h3>
      <p className="vm-coach-body">{card.body}</p>
      <div className="vm-coach-row">
        <div className="vm-coach-dots" aria-hidden="true">
          {steps.map((s, i) => (
            <span
              key={s.title}
              className={`vm-coach-dot${i === step ? " on" : ""}`}
            />
          ))}
        </div>
        <button
          type="button"
          className="vm-coach-next"
          onClick={() => (last ? finish() : setStep(step + 1))}
        >
          {last ? "Done" : "Next"}
        </button>
        <button type="button" className="vm-coach-skip" onClick={finish}>
          Not now
        </button>
      </div>
    </div>
  );
}
