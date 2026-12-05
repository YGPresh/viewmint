"use client";

import { useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import TradeConnect from "./TradeConnect";
import ChannelAvatar from "./ChannelAvatar";
import FormatIcon from "./FormatIcon";
import CreatorTermsTick, {
  useCreatorTermsAccepted,
} from "./CreatorTermsTick";
import { claimStatement } from "../lib/claimStatement";
import { useWalletSession } from "../lib/walletSession";

// The claim a coin flow. Find the channel or format, prove control
// of the channel (a code placed in its description, or a signed
// statement from the fee wallet), tick the Creator Terms, and the
// claim is recorded as pending review. The page never grants a
// claim; review does, and the page says what happens next.

// Zero stored subscribers is a failed read, not a count: the
// figure is left off the line entirely rather than stated.
const fmtSubs = (n) =>
  n === null || n === undefined || n === 0
    ? ""
    : `${new Intl.NumberFormat("en-US").format(n)} subscribers`;

export default function ClaimFlow({ channels, formats }) {
  const [intakeOpen, setIntakeOpen] = useState(null);
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState(null);

  const [ownRaw, setOwnRaw] = useState("");
  const [ownChannel, setOwnChannel] = useState(null);
  const [findingOwn, setFindingOwn] = useState(false);
  const [ownError, setOwnError] = useState("");

  const [method, setMethod] = useState("code");
  const [phrase, setPhrase] = useState("");
  const [phraseBusy, setPhraseBusy] = useState(false);
  const [checkMsg, setCheckMsg] = useState(null);
  const [checking, setChecking] = useState(false);

  const wallet = useWallet();
  const session = useWalletSession();
  const [signed, setSigned] = useState(null);
  const [signError, setSignError] = useState("");

  const [claimantName, setClaimantName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [terms, setTerms] = useCreatorTermsAccepted(
    wallet.publicKey ? wallet.publicKey.toBase58() : null
  );

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [done, setDone] = useState(null);

  useEffect(() => {
    fetch("/api/intake-status")
      .then((r) => r.json())
      .then((j) => setIntakeOpen(j.open === true))
      .catch(() => setIntakeOpen(false));
  }, []);

  // Deep links from channel and format pages: ?channel=UC… or
  // ?format=slug preselects the target.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ch = q.get("channel");
    const fm = q.get("format");
    if (ch) {
      const found = channels.find((c) => c.channelId === ch);
      if (found) {
        setTarget({ type: "channel", id: found.channelId, name: found.name });
      }
    } else if (fm) {
      const found = formats.find((f) => f.slug === fm);
      if (found) setTarget({ type: "format", id: found.slug, name: found.name });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return { channels: [], formats: [] };
    return {
      channels: channels
        .filter((c) => c.name.toLowerCase().includes(needle))
        .slice(0, 8),
      formats: formats
        .filter((f) => f.name.toLowerCase().includes(needle))
        .slice(0, 6),
    };
  }, [query, channels, formats]);

  // The channel the proof runs against: the target channel itself,
  // or the creator's own channel for a format claim.
  const proofChannel =
    target?.type === "channel"
      ? { channelId: target.id, name: target.name }
      : ownChannel;

  useEffect(() => {
    setPhrase("");
    setCheckMsg(null);
    setSigned(null);
    setSignError("");
  }, [target, ownChannel]);

  async function findOwn() {
    setFindingOwn(true);
    setOwnError("");
    try {
      const res = await fetch("/api/channel/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: ownRaw }),
      });
      const j = await res.json();
      if (j.ok) setOwnChannel(j.channel);
      else setOwnError(j.error || "That link did not read as a channel.");
    } catch {
      setOwnError("The lookup did not answer just now. Try again in a moment.");
    } finally {
      setFindingOwn(false);
    }
  }

  async function getPhrase() {
    if (!proofChannel) return;
    setPhraseBusy(true);
    try {
      const res = await fetch("/api/claim/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: proofChannel.channelId }),
      });
      const j = await res.json();
      if (j.ok) setPhrase(j.phrase);
    } finally {
      setPhraseBusy(false);
    }
  }

  async function checkPhrase() {
    if (!proofChannel) return;
    setChecking(true);
    setCheckMsg(null);
    try {
      const res = await fetch("/api/claim/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: proofChannel.channelId }),
      });
      const j = await res.json();
      if (j.found) {
        setCheckMsg({ ok: true, text: "Code found on the channel page. Your proof is ready to record." });
      } else {
        setCheckMsg({ ok: false, text: j.error || "The code is not on the channel page yet." });
      }
    } catch {
      setCheckMsg({ ok: false, text: "The check did not answer just now. You can still record the claim and we will check during review." });
    } finally {
      setChecking(false);
    }
  }

  async function signStatement() {
    setSignError("");
    if (!wallet.connected || !wallet.publicKey || !wallet.signMessage) {
      setSignError("Connect the wallet that should receive creator fees first.");
      return;
    }
    const address = wallet.publicKey.toBase58();
    const issuedAt = new Date().toISOString();
    const statement = claimStatement({
      targetName: target.name,
      targetId: target.id,
      address,
      issuedAt,
    });
    try {
      const sig = await wallet.signMessage(new TextEncoder().encode(statement));
      const b64 = btoa(String.fromCharCode(...sig));
      setSigned({ address, message: statement, signature: b64, issuedAt });
    } catch {
      setSignError("The signature was not completed. Nothing was signed or sent.");
    }
  }

  const ready =
    target &&
    proofChannel &&
    claimantName.trim() &&
    /.+@.+\..+/.test(email.trim()) &&
    terms &&
    intakeOpen === true &&
    (method !== "wallet" || signed);

  async function record() {
    setSending(true);
    setSendError("");
    const body = {
      targetType: target.type,
      targetId: target.id,
      claimantName,
      email,
      note,
      claimantChannelId: proofChannel.channelId,
      claimantChannelName: proofChannel.name || null,
      creatorTerms: terms,
      proofMethod:
        method === "code"
          ? "description_code"
          : method === "wallet"
            ? "wallet_signature"
            : "pending",
    };
    if (method === "code") body.phrase = phrase;
    if (method === "wallet" && signed) {
      body.wallet = signed.address;
      body.message = signed.message;
      body.signature = signed.signature;
      body.issuedAt = signed.issuedAt;
    } else if (wallet.connected && wallet.publicKey) {
      body.wallet = wallet.publicKey.toBase58();
    }
    try {
      const res = await fetch("/api/claim/record", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json();
      if (j.ok) {
        setDone({ target, proofVerified: j.proofVerified === true });
      } else {
        setSendError(j.error || "The claim was not recorded.");
      }
    } catch {
      setSendError("The claim did not reach the queue. Nothing was saved; try again shortly.");
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div className="panel intake-done">
        <h2 className="panel-title">Claim recorded. {done.target.name} is pending review.</h2>
        <p style={{ color: "var(--muted)", fontSize: 15, margin: "0 0 10px" }}>
          {done.proofVerified
            ? "Your proof checked out as it was recorded. "
            : "Your proof will be checked during review. "}
          We look at the proof and the published record, then reply
          by email. Nothing changes on the page until a claim is
          granted.
        </p>
        <p style={{ color: "var(--muted)", fontSize: 15, margin: 0 }}>
          For a format coin, the creator share of fees sits in a
          locked Format Contributors Pool. A format claim records
          your interest only: no single creator can claim a whole
          format pool alone, and the pool stays locked until the
          contributor split rule is published after December 8. It
          is never house revenue.
        </p>
      </div>
    );
  }

  return (
    <div>
      {intakeOpen === false && (
        <div className="banner">
          Recording is being switched on. The full flow below works,
          including the proof checks, but claims are not saved yet,
          so the record button stays off until recording is live.
          Nothing you type here is kept meanwhile.
        </div>
      )}

      <div className="panel section">
        <h2 className="panel-title">1. Find your channel or format</h2>
        {!target ? (
          <>
            <label className="field" htmlFor="claim-search">
              Search the channels and formats on ViewMint
            </label>
            <input
              id="claim-search"
              className="amount plain"
              type="text"
              placeholder="Start typing a name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="intake-results">
              {results.channels.map((c) => (
                <button
                  key={c.channelId}
                  className="intake-result"
                  onClick={() =>
                    setTarget({ type: "channel", id: c.channelId, name: c.name })
                  }
                >
                  <ChannelAvatar src={c.avatarUrl} name={c.name} size={36} />
                  <span className="intake-result-main">
                    <span className="intake-result-name">{c.name}</span>
                    <span className="intake-result-sub">
                      Channel
                      {fmtSubs(c.subscribers)
                        ? ` · ${fmtSubs(c.subscribers)}`
                        : ""}
                    </span>
                  </span>
                </button>
              ))}
              {results.formats.map((f) => (
                <button
                  key={f.slug}
                  className="intake-result"
                  onClick={() =>
                    setTarget({ type: "format", id: f.slug, name: f.name })
                  }
                >
                  <FormatIcon slug={f.slug} name={f.name} label={f.label} kind={f.kind} stage={f.stage} size={36} />
                  <span className="intake-result-main">
                    <span className="intake-result-name">{f.name}</span>
                    <span className="intake-result-sub">
                      Format · {f.channelCount} channels
                      {f.hasCoin ? " · coin stands on it" : ""}
                    </span>
                  </span>
                </button>
              ))}
              {query.trim() &&
                results.channels.length === 0 &&
                results.formats.length === 0 && (
                  <p className="status">
                    Nothing on ViewMint matches that name yet. A channel
                    that is not here can be sent in through Submit a
                    channel first.
                  </p>
                )}
            </div>
          </>
        ) : (
          <div className="intake-preview">
            <div className="intake-preview-main">
              <div className="intake-preview-name">{target.name}</div>
              <div className="intake-preview-sub">
                {target.type === "channel" ? "Channel claim" : "Format claim"} ·{" "}
                {target.id}
              </div>
            </div>
            <button className="ghost" onClick={() => setTarget(null)}>
              Change
            </button>
          </div>
        )}
      </div>

      <div className="panel guide">
        <h2 className="panel-title">How claiming works</h2>
        <ol className="demo-steps">
          <li>
            <b>Find your channel or format.</b> Search at the top of
            this page and pick the one that is yours.
          </li>
          <li>
            <b>Prove it is yours.</b> Put a short code in your
            channel description, sign a statement with your wallet,
            or record the claim now and let our review team check
            your proof by hand.
          </li>
          <li>
            <b>Accept the Creator Terms.</b> Once you pick your
            channel or format, a details panel opens lower on this
            page. It asks your name and email, and it ends with
            the checkbox that accepts the Creator Terms (Part B).
            The claim cannot record until that box is ticked.
          </li>
          <li>
            <b>Take your cut.</b> Once the claim is granted, you are
            the creator of record for that page.
          </li>
        </ol>
        <p className="claim-ticks-head">What claiming gives you</p>
        <ul className="claim-ticks">
          <li>
            Every trade on a coin carries a 2% fee. Half of it, 1%
            of every trade, goes to the creator.
          </li>
          <li>
            Today the whole site runs on the test chain with test
            money, so the fees gathering now are test fees. The
            split above is the standing rule the real launch will
            carry.
          </li>
          <li>
            On a channel coin, that 1% is yours, paid to your wallet
            in SOL at the moment of each trade.
          </li>
          <li>
            Your creator allocation, 10 out of every 100 coins,
            stays locked for 6 months. Then one twelfth of it
            unlocks each month, and after a year all of it is free.
          </li>
          <li>
            On a format coin, the creator share collects in the
            locked Format Contributors Pool, shared under the split
            rule published after December 8. No one creator can take
            a whole format pool alone.
          </li>
        </ul>
        <p className="claim-not-line">
          Claiming puts your channel's name, picture and a note on
          the coin page. It does not give you ownership of the coin,
          it does not change the price, and it does not promise you
          money: a coin nobody trades pays nothing.
        </p>
      </div>

      {target?.type === "format" && (
        <div className="panel section">
          <h2 className="panel-title">2. Your own channel</h2>
          <p style={{ color: "var(--muted)", fontSize: 15, margin: "0 0 12px" }}>
            A format is claimed by the creator who published it
            first. Paste the channel where the format appeared in
            your own earlier work; the proof runs against that
            channel.
          </p>
          <div className="intake-row">
            <input
              className="amount plain"
              type="text"
              placeholder="youtube.com/@yourchannel"
              value={ownRaw}
              onChange={(e) => setOwnRaw(e.target.value)}
            />
            <button className="ghost" onClick={findOwn} disabled={findingOwn || !ownRaw.trim()}>
              {findingOwn ? "Finding…" : "Find channel"}
            </button>
          </div>
          {ownError && <p className="status err">{ownError}</p>}
          {ownChannel && (
            <div className="intake-preview">
              <ChannelAvatar src={ownChannel.avatarUrl} name={ownChannel.name || "?"} size={44} />
              <div className="intake-preview-main">
                <div className="intake-preview-name">{ownChannel.name}</div>
                <div className="intake-preview-sub">
                  {ownChannel.subscribersText ? `${ownChannel.subscribersText} · ` : ""}
                  {ownChannel.channelId}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {target && (
        <div className="panel section">
          <h2 className="panel-title">
            {target.type === "format" ? "3" : "2"}. Prove it is yours
          </h2>
          <div className="intake-methods" role="radiogroup" aria-label="Proof method">
            <label className={`intake-method${method === "code" ? " on" : ""}`}>
              <input type="radio" name="proof" checked={method === "code"} onChange={() => setMethod("code")} />
              <span>
                <b>Code in my channel description</b>
                <small>We give you a short code. You place it in your channel description, we read it back from the live channel.</small>
              </span>
            </label>
            <label className={`intake-method${method === "wallet" ? " on" : ""}`}>
              <input type="radio" name="proof" checked={method === "wallet"} onChange={() => setMethod("wallet")} />
              <span>
                <b>Sign with my wallet</b>
                <small>Connect the wallet that should receive creator fees and sign a short statement. No transaction, no cost.</small>
              </span>
            </label>
            <label className={`intake-method${method === "pending" ? " on" : ""}`}>
              <input type="radio" name="proof" checked={method === "pending"} onChange={() => setMethod("pending")} />
              <span>
                <b>Record now, prove in review</b>
                <small>Record the claim today and we check your proof by hand during review.</small>
              </span>
            </label>
          </div>

          {method === "code" && (
            <div className="intake-proof">
              {!proofChannel ? (
                <p className="status">
                  {target.type === "format"
                    ? "Find your own channel above first, so the code is made for the right channel."
                    : "Pick the channel above first."}
                </p>
              ) : !phrase ? (
                <button className="ghost" onClick={getPhrase} disabled={phraseBusy}>
                  {phraseBusy ? "Making your code…" : "Get my code"}
                </button>
              ) : (
                <>
                  <div className="intake-code">{phrase}</div>
                  <p className="status">
                    Add this code to the description of{" "}
                    {proofChannel.name || "your channel"}: YouTube
                    Studio, Customisation, Basic info. It can come out
                    again once the claim is granted. Then check it here.
                  </p>
                  <button className="ghost" onClick={checkPhrase} disabled={checking}>
                    {checking ? "Checking the live channel…" : "Check my channel"}
                  </button>
                  {checkMsg && (
                    <p className={`status ${checkMsg.ok ? "ok" : "err"}`}>{checkMsg.text}</p>
                  )}
                </>
              )}
            </div>
          )}

          {method === "wallet" && (
            <div className="intake-proof">
              {!wallet.connected && (
                <TradeConnect
                  label={
                    session.rememberedOnly
                      ? "Open in your wallet app to confirm"
                      : "Connect Wallet"
                  }
                />
              )}
              {wallet.connected && wallet.publicKey && !signed && (
                <div style={{ marginTop: 12 }}>
                  <button className="ghost" onClick={signStatement}>
                    Sign the claim statement
                  </button>
                </div>
              )}
              {signed && (
                <p className="status ok">
                  Statement signed by {signed.address.slice(0, 6)}…
                  {signed.address.slice(-4)}. It will be verified again
                  as the claim is recorded.
                </p>
              )}
              {signError && <p className="status err">{signError}</p>}
              <p className="status">
                Signing proves this wallet is yours. That it is the
                channel owner's wallet is what review confirms.
              </p>
            </div>
          )}

          {method === "pending" && (
            <p className="status" style={{ marginTop: 12 }}>
              The claim will be recorded with proof still to check.
              Review may ask you to complete the code or the wallet
              proof before anything is granted.
            </p>
          )}
        </div>
      )}

      {target && (
        <div className="panel section">
          <h2 className="panel-title">
            {target.type === "format" ? "4" : "3"}. Your details and the Creator Terms
          </h2>
          <div className="intake-grid">
            <div>
              <label className="field" htmlFor="claim-name">Your name</label>
              <input
                id="claim-name"
                className="amount plain"
                type="text"
                value={claimantName}
                onChange={(e) => setClaimantName(e.target.value)}
              />
            </div>
            <div>
              <label className="field" htmlFor="claim-email">Your email</label>
              <input
                id="claim-email"
                className="amount plain"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>
          <label className="field" htmlFor="claim-note" style={{ marginTop: 14 }}>
            Anything that helps the review? (optional)
          </label>
          <input
            id="claim-note"
            className="amount plain"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="For a format: its first video, and when"
          />
          <div style={{ marginTop: 18 }}>
            <CreatorTermsTick accepted={terms} onChange={setTerms} />
          </div>
          <button className="action" onClick={record} disabled={!ready || sending}>
            {sending ? "Recording…" : "Record my claim for review"}
          </button>
          {sendError && <p className="status err">{sendError}</p>}
          <p className="status">
            Recording a claim grants nothing. Review checks the proof
            and the published record, and replies by email.
          </p>
        </div>
      )}
    </div>
  );
}
