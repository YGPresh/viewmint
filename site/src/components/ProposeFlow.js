"use client";

import { useEffect, useState } from "react";

// The Propose a market form. A visitor hands the house a
// YouTube link and one line claim; the record lands in the
// intake queue for a hand check. The page never promises a
// listing: every proposal is read by a person first, and most
// ideas will not become markets.

export default function ProposeFlow() {
  const [intakeOpen, setIntakeOpen] = useState(null);
  const [link, setLink] = useState("");
  const [claim, setClaim] = useState("");
  const [byWhen, setByWhen] = useState("");
  const [contact, setContact] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetch("/api/intake-status")
      .then((r) => r.json())
      .then((j) => setIntakeOpen(j.open === true))
      .catch(() => setIntakeOpen(false));
  }, []);

  const ready =
    link.trim() && claim.trim() && intakeOpen === true && !sending;

  async function send() {
    setSending(true);
    setSendError("");
    try {
      const res = await fetch("/api/propose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ link, claim, byWhen, contact }),
      });
      const j = await res.json();
      if (j.ok) {
        setDone(true);
      } else {
        setSendError(j.error || "The proposal was not recorded.");
      }
    } catch {
      setSendError(
        "The proposal did not reach the queue. Nothing was saved; try again shortly."
      );
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div className="panel intake-done">
        <h2 className="panel-title">Recorded. Your idea is in the review queue.</h2>
        <p style={{ color: "var(--muted)", fontSize: 15, margin: 0 }}>
          A person reads every proposal and checks it against the
          real numbers before anything can become a market. If
          yours is picked and you left a way to reach you, we will
          credit you when it lists. Nothing is promised: most
          ideas will not become markets.
        </p>
      </div>
    );
  }

  return (
    <div>
      {intakeOpen === false && (
        <div className="banner">
          Recording is being switched on. The form below works,
          but proposals are not saved yet, so the send button
          stays off until recording is live. Nothing you type
          here is kept meanwhile.
        </div>
      )}

      <div className="panel">
        <h2 className="panel-title">1. The video or channel</h2>
        <label className="field" htmlFor="prop-link">
          YouTube video link, channel link, @handle or channel ID
        </label>
        <input
          id="prop-link"
          className="amount plain"
          type="text"
          placeholder="youtube.com/watch?v=…"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />

        <h2 className="panel-title" style={{ marginTop: 26 }}>
          2. The claim, in one line
        </h2>
        <label className="field" htmlFor="prop-claim">
          What will happen?
        </label>
        <input
          id="prop-claim"
          className="amount plain"
          type="text"
          placeholder="This video will pass 500,000 views"
          value={claim}
          onChange={(e) => setClaim(e.target.value)}
        />
        <label className="field" htmlFor="prop-when" style={{ marginTop: 14 }}>
          By when? (optional, if it is not in the line above)
        </label>
        <input
          id="prop-when"
          className="amount plain"
          type="text"
          placeholder="For example: by December 20"
          value={byWhen}
          onChange={(e) => setByWhen(e.target.value)}
        />

        <h2 className="panel-title" style={{ marginTop: 26 }}>
          3. Credit, if you want it (optional)
        </h2>
        <label className="field" htmlFor="prop-contact">
          Email, handle or wallet, so we can credit you if it lists
        </label>
        <input
          id="prop-contact"
          className="amount plain"
          type="text"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
        />

        <p className="note" style={{ marginTop: 18 }}>
          Every proposal is checked by hand before anything
          lists, and proposing promises nothing. A good proposal
          names something the real view count can settle, with a
          date both sides can honestly doubt.
        </p>

        <button className="action submit-send" onClick={send} disabled={!ready}>
          {sending ? "Sending…" : "Send the proposal in"}
        </button>
        {sendError && <p className="status err">{sendError}</p>}
      </div>
    </div>
  );
}
