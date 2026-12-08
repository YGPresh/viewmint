"use client";

import { useEffect, useState } from "react";
import {
  SIGNUP_CONSENT_LINE,
  TELEGRAM_ALERTS_URL,
  markAlertsPromptDone,
} from "../lib/signup";

// The soft signup for breakout alerts and the newsletter. One
// email field, one button, one plain consent line. It is never a
// wall: nothing on the site waits for it.
//
// It rides the same recording switch as the submit and claim
// flows. While recording is closed the form collects nothing it
// cannot keep: it says email alerts are opening soon, saves
// nothing, and points at Telegram, the live alerts channel today.

export default function SignupForm({ source = "homepage", compact = false }) {
  const [intakeOpen, setIntakeOpen] = useState(null);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => {
    // The check is bounded: a fetch that never settles (the
    // head's phone roam found the homepage field disabled
    // behind its checking line for good, Dec 6, 2026) falls
    // back to the closed state instead of leaving a dead
    // field standing. The channel pages run this same form;
    // the bound makes every page behave the same way.
    let live = true;
    const timer = setTimeout(() => {
      if (live) setIntakeOpen((v) => (v === null ? false : v));
    }, 2500);
    fetch("/api/intake-status")
      .then((r) => r.json())
      .then((j) => {
        if (live) setIntakeOpen(j.open === true);
      })
      .catch(() => {
        if (live) setIntakeOpen(false);
      });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  async function subscribe(e) {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), source }),
      });
      const j = await res.json();
      if (j.ok) {
        // A signup here counts for the whole site: the soft ask
        // (components/AlertsPrompt) never appears in a browser
        // that already joined through this form.
        markAlertsPromptDone();
        setDone(
          j.resubscribed
            ? "Welcome back. That email stands on the list again, and the next breakout reaches your inbox as it lands."
            : j.duplicate
              ? "That email already stands on the list. You are covered."
              : "You are on the list. The next breakout reaches your inbox as it lands."
        );
      } else {
        setError(j.error || "The signup did not go through. Nothing was saved.");
      }
    } catch {
      setError("The signup did not answer just now. Nothing was saved; try again shortly.");
    } finally {
      setSending(false);
    }
  }

  // No target="_blank" on the Telegram door: phone in-app
  // browsers give a blank-target tap no window to open and
  // swallow it, so the link navigates in place.
  const telegram = (
    <a
      className={compact ? "ghost signup-tg" : "cta signup-tg"}
      href={TELEGRAM_ALERTS_URL}
    >
      Telegram alerts
    </a>
  );

  if (intakeOpen === false) {
    return (
      <div className={`signup-form${compact ? " compact" : ""}`}>
        <p className="signup-line">
          Email alerts are opening soon, so nothing is collected
          yet. Breakout alerts are on Telegram.
        </p>
        {telegram}
      </div>
    );
  }

  if (done) {
    return (
      <div className={`signup-form${compact ? " compact" : ""}`}>
        <p className="signup-line ok">{done}</p>
        {telegram}
      </div>
    );
  }

  return (
    <div className={`signup-form${compact ? " compact" : ""}`}>
      <form className="signup-row" onSubmit={subscribe}>
        <label className="signup-sr" htmlFor={`signup-email-${source}`}>
          Email for breakout alerts
        </label>
        <input
          id={`signup-email-${source}`}
          className="amount signup-input"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={intakeOpen === null || sending}
          aria-describedby={`signup-why-${source}`}
          required
        />
        <button
          className="cta signup-btn"
          type="submit"
          disabled={intakeOpen === null || sending}
        >
          {sending ? "Joining…" : "Get alerts"}
        </button>
        {telegram}
      </form>
      {/* A disabled control names its reason in Small under
          itself (finding 50; the button laws, teardown 6.4):
          while the intake check is still landing, the field
          and the button stand disabled, and this line says
          why instead of leaving a dead field standing in
          silence. */}
      {intakeOpen === null && (
        <p className="signup-why" id={`signup-why-${source}`}>
          Checking whether email alerts are open. The field wakes
          the moment the check lands.
        </p>
      )}
      {sending && (
        <p className="signup-why" id={`signup-why-${source}`}>
          Joining the list now.
        </p>
      )}
      <p className="signup-line">{SIGNUP_CONSENT_LINE}</p>
      {error && <p className="signup-line err">{error}</p>}
    </div>
  );
}
