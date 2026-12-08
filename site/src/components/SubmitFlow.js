"use client";

import { useEffect, useState } from "react";
import ChannelAvatar from "./ChannelAvatar";

// The submit a channel flow. Paste a link, see the channel we found
// on its own public page, add your details, tick consent, send. A
// submission enters measurement in the candidate pool; the page
// never promises a listing or a coin, and when recording is not
// switched on the page says so before the form, not after.

const ID_RE = /^UC[A-Za-z0-9_-]{22}$/;

export default function SubmitFlow() {
  const [intakeOpen, setIntakeOpen] = useState(null);
  const [rawInput, setRawInput] = useState("");
  const [finding, setFinding] = useState(false);
  const [channel, setChannel] = useState(null);
  const [findError, setFindError] = useState("");
  const [manualId, setManualId] = useState("");
  const [manualName, setManualName] = useState("");
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [done, setDone] = useState(null);

  useEffect(() => {
    fetch("/api/intake-status")
      .then((r) => r.json())
      .then((j) => setIntakeOpen(j.open === true))
      .catch(() => setIntakeOpen(false));
  }, []);

  async function findChannel() {
    setFinding(true);
    setFindError("");
    setChannel(null);
    try {
      const res = await fetch("/api/channel/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: rawInput }),
      });
      const j = await res.json();
      if (j.ok) {
        setChannel({ ...j.channel, previewVerified: true });
      } else {
        setFindError(j.error || "That link did not read as a channel.");
      }
    } catch {
      setFindError(
        "The lookup did not answer just now. You can still send the channel in below and we will check it by hand."
      );
    } finally {
      setFinding(false);
    }
  }

  function useManual() {
    if (!ID_RE.test(manualId.trim())) return;
    setChannel({
      channelId: manualId.trim(),
      name: manualName.trim() || null,
      avatarUrl: null,
      subscribersText: null,
      url: `https://www.youtube.com/channel/${manualId.trim()}`,
      previewVerified: false,
    });
    setFindError("");
  }

  const ready =
    channel &&
    contactName.trim() &&
    /.+@.+\..+/.test(email.trim()) &&
    consent &&
    intakeOpen === true;

  async function send() {
    setSending(true);
    setSendError("");
    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawInput,
          channelId: channel.channelId,
          channelName: channel.name,
          avatarUrl: channel.avatarUrl,
          subscribersText: channel.subscribersText,
          previewVerified: channel.previewVerified === true,
          contactName,
          email,
          note,
          consent,
        }),
      });
      const j = await res.json();
      if (j.ok) {
        setDone(channel);
      } else {
        setSendError(j.error || "The submission was not recorded.");
      }
    } catch {
      setSendError("The submission did not reach the queue. Nothing was saved; try again shortly.");
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div className="panel intake-done">
        <h2 className="panel-title">Recorded. {done.name || "The channel"} is in the queue to be read.</h2>
        <p style={{ color: "var(--muted)", fontSize: 15, margin: 0 }}>
          We will pull the channel's public numbers and read them
          the same way we read every channel here. If the channel earns a place on the index it will
          appear there with its real figures. We reply by email if we
          need anything else.
        </p>
      </div>
    );
  }

  return (
    <div>
      {intakeOpen === false && (
        <div className="banner">
          Recording is being switched on. The full flow below works,
          but submissions are not saved yet, so the send button stays
          off until recording is live. Nothing you type here is kept
          meanwhile.
        </div>
      )}

      <div className="panel">
        <h2 className="panel-title">1. The channel</h2>
        <label className="field" htmlFor="sub-input">
          Channel link, @handle or channel ID
        </label>
        <div className="intake-row">
          <input
            id="sub-input"
            className="amount plain"
            type="text"
            placeholder="@channelname"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
          />
          <button
            className="ghost"
            onClick={findChannel}
            disabled={finding || !rawInput.trim()}
          >
            {finding ? "Finding…" : "Find channel"}
          </button>
        </div>
        {/* The disabled button names its reason from the first
            render (Wave 5A, free roam Submit item), not only
            after typing. */}
        {!rawInput.trim() && !finding && (
          <p className="w5a-reason">
            Type a channel link, @handle or channel ID first, then this button can look it up.
          </p>
        )}
        {findError && <p className="status err">{findError}</p>}

        {findError && (
          <div className="intake-manual">
            <p className="status">
              Send it in by channel ID instead. We will verify the
              channel itself.
            </p>
            <div className="intake-row">
              <input
                className="amount plain"
                type="text"
                placeholder="Channel ID (starts with UC)"
                value={manualId}
                onChange={(e) => setManualId(e.target.value)}
              />
              <input
                className="amount plain"
                type="text"
                placeholder="Channel name"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
              />
              <button
                className="ghost"
                onClick={useManual}
                disabled={!ID_RE.test(manualId.trim())}
              >
                Use this ID
              </button>
            </div>
          </div>
        )}

        {channel && (
          <div className="intake-preview">
            <ChannelAvatar src={channel.avatarUrl} name={channel.name || "?"} size={52} />
            <div className="intake-preview-main">
              <div className="intake-preview-name">{channel.name || "Name not read"}</div>
              <div className="intake-preview-sub">
                {channel.subscribersText
                  ? `${channel.subscribersText} · `
                  : ""}
                {channel.channelId}
              </div>
              <a href={channel.url} target="_blank" rel="noopener noreferrer">
                View on YouTube
              </a>
              {!channel.previewVerified && (
                <div className="intake-preview-warn">
                  Not read from YouTube just now. We will verify
                  this channel ourselves.
                </div>
              )}
            </div>
          </div>
        )}
        <h2 className="panel-title" style={{ marginTop: 26 }}>
          2. Your details
        </h2>
        <div className="intake-grid">
          <div>
            <label className="field" htmlFor="sub-name">Your name</label>
            <input
              id="sub-name"
              className="amount plain"
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
            />
          </div>
          <div>
            <label className="field" htmlFor="sub-email">Your email</label>
            <input
              id="sub-email"
              className="amount plain"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>
        <label className="field" htmlFor="sub-note" style={{ marginTop: 14 }}>
          Anything we should know? (optional)
        </label>
        <input
          id="sub-note"
          className="amount plain"
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="For example: it is my channel"
        />

        <label className="terms-tick" style={{ marginTop: 18 }}>
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>
            I am happy for ViewMint to measure this channel.
          </span>
        </label>

        <button className="action submit-send" onClick={send} disabled={!ready || sending}>
          {sending ? "Sending…" : "Send the channel into measurement"}
        </button>
        {!ready && !sending && (
          <p className="w5a-reason">
            {!channel
              ? "The button opens once a channel is found above."
              : !contactName.trim()
                ? "The button opens once your name stands above."
                : !/.+@.+\..+/.test(email.trim())
                  ? "The button opens once an email address that reads whole stands above."
                  : !consent
                    ? "The button opens once the measuring box above is ticked."
                    : "Recording is being switched on. The button opens the moment recording is live."}
          </p>
        )}
        {sendError && <p className="status err">{sendError}</p>}
      </div>
    </div>
  );
}
