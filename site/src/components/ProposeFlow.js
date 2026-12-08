"use client";

import { useEffect, useState } from "react";
import W5aCards from "./W5aCards";
import W5aFold from "./W5aFold";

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
          yours is picked, it appears on the Predict page when it
          opens, and if you left a way to reach you, we will name
          you as its proposer and tell you it went live. Nothing
          is promised: most ideas will not become markets, and if
          yours does not pass we will tell you on the same contact
          you left, where you left one.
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

      <div style={{ marginTop: 24 }}>
        <W5aCards
          label="A strong proposal in three"
          cards={[
            { line: "Bring a video the world is watching", support: "A market needs a crowd that already cares." },
            { line: "Set a line it can cross or miss", support: "Too easy is no market. Too hard is no market." },
            { line: "Write the claim in one line", support: "If the line needs a second sentence, it is not ready." },
          ]}
        />
      </div>

      <div className="panel w5a-formcard w5a-group">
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

      </div>

      <div className="panel w5a-formcard w5a-group">
        <h2 className="panel-title">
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

      </div>

      <div className="panel w5a-formcard w5a-group">
        <h2 className="panel-title">
          3. Credit, if you want it (optional)
        </h2>
        <label className="field" htmlFor="prop-contact">
          Email, handle or wallet, so we can name you if your market goes live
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
          goes live, and proposing promises nothing. A good
          proposal names something the real view count can settle,
          on a date where either answer could still happen.
        </p>

        <button className="action propose-send" onClick={send} disabled={!ready}>
          {sending ? "Sending…" : "Send the proposal in"}
        </button>
        {/* The reason beside the button (Dec 5, 2026, visual
            upgrade round): the send stood bright and silent
            while it waited, reading as tappable when it was
            not. The line names the first thing still missing,
            and the button itself now wears a waiting dress
            (globals.css, .propose-send) instead of the bright
            submit ground it shared. */}
        {!ready && !sending && (
          <p className="status" style={{ marginTop: 10 }}>
            {!link.trim()
              ? "The button opens once the YouTube link stands in step 1."
              : !claim.trim()
                ? "The button opens once your one line claim stands in step 2."
                : "Sending is being switched on. The button opens the moment the intake is live."}
          </p>
        )}
        {sendError && <p className="status err">{sendError}</p>}
      </div>

      <W5aFold name="Market rules" summary="a real video, a line, a date we can check">
        <p>
          A proposal needs three things. A real video anyone can
          open. One line the real view count can settle, yes or
          no. And a date far enough ahead that either answer
          could still happen on the day.
        </p>
      </W5aFold>
    </div>
  );
}
