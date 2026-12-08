import predictData from "../../data/predict.json";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import ProposeFlow from "../../components/ProposeFlow";
import "../leap-w5a.css";

export const metadata = {
  title: "Propose a market · ViewMint",
  description:
    "Put a Predict market idea forward: a YouTube video or channel and the claim, in one line. Every proposal is checked by hand before anything goes live.",
};

const fmt = (n) =>
  n === null || n === undefined ? "—" : new Intl.NumberFormat("en-US").format(Math.round(n));

export default function ProposePage() {
  const market = (predictData.markets || []).find(
    (m) => m.threshold && m.currentViews && m.kind === "video"
  );
  const share = market
    ? Math.min(100, Math.round((market.currentViews / market.threshold) * 100))
    : 0;
  return (
    <main className="wrap w5a">
      <SiteHead active="predict" />

      <div className="vm-hero w5a-hero-panel">
        <h1 className="section-title">Propose a market</h1>
        <p className="section-sub">
          Give us the link and the claim in one line; we check it
          against the real numbers.
        </p>
        <p className="vm-small" style={{ color: "var(--ink-quiet)", margin: "10px 0 0" }}>
          The form's first step stands directly below: the video or
          channel.
        </p>
        {market && (
          <div className="vm-card w5a-example" aria-label="An example market">
            <span className="vm-micro" style={{ color: "var(--ink-quiet)", display: "block", marginBottom: 8 }}>
              Example · a market standing on Predict now
            </span>
            <p className="vm-cardtitle w5a-ticket-q">{market.question}</p>
            <div className="w5a-ticket-count">
              <span className="vm-micro" style={{ color: "var(--ink-quiet)", display: "block" }}>Counted so far</span>
              <span className="vm-wow-row" style={{ color: "var(--seed-bright)" }}>{fmt(market.currentViews)} <span className="vm-small" style={{ color: "var(--ink-quiet)" }}>of {fmt(market.threshold)} needed</span></span>
            </div>
            <div className="w5a-bar" role="img" aria-label={`${share} percent of the line reached`}>
              <div className="w5a-bar-fill" style={{ width: `${share}%` }} />
            </div>
            <div className="w5a-bar-row">
              <span className="vm-micro">Share of the line reached</span>
              <span className="vm-small">{share}%</span>
            </div>
          </div>
        )}
      </div>

      <ProposeFlow />

      <div className="panel guide section">
        <h2 className="panel-title">What happens next</h2>
        <ol className="w5a-next-steps">
          <li className="w5a-next-step">
            <span className="w5a-card-num" aria-hidden="true">1</span>
            <p className="vm-small">
              <b>A person reads every proposal.</b> Nothing goes live
              on its own.
            </p>
          </li>
          <li className="w5a-next-step">
            <span className="w5a-card-num" aria-hidden="true">2</span>
            <p className="vm-small">
              <b>We check the claim</b> against the views we have
              counted, and whether both answers could honestly still
              happen.
            </p>
          </li>
          <li className="w5a-next-step">
            <span className="w5a-card-num" aria-hidden="true">3</span>
            <p className="vm-small">
              <b>A proposal that passes</b> is built like every
              market on Predict and appears there when it opens.
            </p>
          </li>
          <li className="w5a-next-step">
            <span className="w5a-card-num" aria-hidden="true">4</span>
            <p className="vm-small">
              <b>Most proposals will not pass.</b> If yours does not,
              the numbers were not there yet. If you left a way to
              reach you, we will tell you the outcome there; if you
              left none, watch the Predict page — a market that
              appears there may be yours. You can propose again when
              the channel moves.
            </p>
          </li>
        </ol>
      </div>

      <SiteFoot />
    </main>
  );
}
