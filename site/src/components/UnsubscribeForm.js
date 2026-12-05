"use client";

import { useState } from "react";

// The one button on the unsubscribe page. The page has already
// checked the link server side; this posts the same address and
// token to /api/unsubscribe, which checks the token again before
// anything is written. Leaving touches this one address only.

export default function UnsubscribeForm({ email, token }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function leave(e) {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, token }),
      });
      const j = await res.json();
      if (j.ok) {
        setDone(
          j.already
            ? "This address has already left the list. No alert emails will come to it."
            : "You have left the list. No more alert emails will come to this address."
        );
      } else {
        setError(j.error || "Leaving did not go through. Nothing was changed.");
      }
    } catch {
      setError("The list did not answer just now. Nothing was changed; try again shortly.");
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div className="signup-form">
        <p className="signup-line ok">{done}</p>
      </div>
    );
  }

  return (
    <div className="signup-form">
      <form className="signup-row" onSubmit={leave}>
        <button className="cta signup-btn" type="submit" disabled={sending}>
          {sending ? "Leaving…" : "Leave the list"}
        </button>
      </form>
      <p className="signup-line">
        One click, no questions. You can join again from any signup
        form on the site whenever you like.
      </p>
      {error && <p className="signup-line err">{error}</p>}
    </div>
  );
}
