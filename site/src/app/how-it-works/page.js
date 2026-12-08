import Link from "next/link";
import data from "../../data/channels.json";
import predictData from "../../data/predict.json";
import { allFormats } from "../../lib/formats";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import ChannelAvatar from "../../components/ChannelAvatar";
import W5aCards from "../../components/W5aCards";
import W5aFold from "../../components/W5aFold";
import "../leap-w5a.css";

// How It Works, torn down and rebuilt (Wave 5A, tear down pass
// 1.12): a path of short screenfuls, each carrying one idea, one
// live exhibit and one door at its foot. The exhibits are faithful
// miniatures built from the same published data and the same
// dress as their home surfaces (a live board row / trade panel
// cannot stand here without duplicating its home surface's wallet
// and market state, so the miniatures are inert and labelled by
// their place). The page ends at the doing door, not more reading.

export const metadata = {
  title: "How it works · ViewMint",
  description:
    "ViewMint in one short walk: channels and formats trade as coins, and Predict settles calls on the real count.",
};

const fmt = (n) =>
  n === null || n === undefined ? "—" : new Intl.NumberFormat("en-US").format(Math.round(n));

const COIN_CARDS = [
  { line: "Every channel has a coin.", support: "One coin per channel, one per format." },
  { line: "Its price moves with belief.", support: "Buyers and sellers alone set it." },
  { line: "Real views are what the belief stands on.", support: "We count the videos, every hour." },
];

const PREDICT_CARDS = [
  { line: "One count decides", support: "The video's real view count at the deadline." },
  { line: "The marker shows the race", support: "If today's pace holds, the tick is where the count lands." },
  { line: "The pool pays the winners", support: "The losing side's money pays the winning side." },
];

const INDEX_CARDS = [
  { line: "A format is counted as one body.", support: "All its channels, counted together." },
  { line: "The level counts views per day, in hundreds.", support: "Level 10 means 1,000 views a day." },
  { line: "At 1,000 the format graduates.", support: "That is 100,000 views a day." },
];

const FEE_CARDS = [
  { line: "Every trade carries 2 percent.", support: "Inside every coin trade." },
  { line: "One goes to the creator, one to ViewMint.", support: "One percent each, per trade." },
];

export default function HowItWorksPage() {
  const board = [...(data.channels || [])].sort((a, b) => (a.rank || 999) - (b.rank || 999));
  const top = board[0];
  const formats = allFormats(data)
    .filter((f) => f.index && typeof f.index.value === "number")
    .sort((a, b) => b.index.value - a.index.value);
  const lead = formats[0];
  const market = (predictData.markets || []).find(
    (m) => m.threshold && m.currentViews && m.kind === "video"
  );
  const share = market ? Math.min(100, Math.round((market.currentViews / market.threshold) * 100)) : 0;
  const coinExhibit =
    formats.find((f) => f.index.value > 0 && f.index.value < 1000) || lead;
  const coinPct = coinExhibit
    ? Math.min(100, Math.round((coinExhibit.index.value / 1000) * 100))
    : 0;

  return (
    <main className="wrap w5a">
      <SiteHead active="how" />

      {/* Screenful 1: the one idea of the house, proven by a board row */}
      <section className="w5a-screen" data-screenful="1" aria-label="The one idea">
        <div className="vm-hero w5a-idea">
          <h1 className="vm-pagetitle w5a-idea-line">How ViewMint works</h1>
          <p className="w5a-idea-sub" style={{ fontSize: 15 }}>
            Channels and formats trade as coins, and Predict settles calls on real counts.
          </p>
          {top && (
            <Link className="vm-card w5a-boardrow" href={`/channel/${top.channelId}`}>
              <ChannelAvatar src={top.avatarUrl} name={top.name} size={48} />
              <span className="w5a-boardrow-main">
                <span className="vm-cardtitle w5a-boardrow-name">{top.name}</span>
                <span className="vm-small w5a-boardrow-sub">
                  {top.category}
                </span>
              </span>
              <span className="w5a-boardrow-fig">
                <span className="vm-wow-row">{fmt(top.movement?.gain24h ?? top.avgViews)}</span>
                <span className="vm-micro">Views in 24 hours</span>
              </span>
            </Link>
          )}
          <Link className="w5a-door" href="/">See the board</Link>
        </div>
      </section>

      {/* Screenful 2: coins */}
      <section className="w5a-screen" data-screenful="2" aria-label="Coins">
        <h2 className="vm-sectionhead w5a-screen-head">Coins</h2>
        <W5aCards cards={COIN_CARDS} label="Coins in three cards" />
        <div className="vm-money w5a-exhibit" aria-label="A coin panel, in miniature">
          <span className="vm-micro">A coin panel · example{coinExhibit ? ` · ${coinExhibit.name}` : ""}</span>
          <div className="w5a-coinmini">
            <span className="w5a-disc" aria-hidden="true">
              <span className="w5a-disc-fill" style={{ height: `${coinPct}%` }} />
              <span className="w5a-disc-v">V</span>
            </span>
            <span className="w5a-coinmini-figs">
              <span className="vm-micro" style={{ color: "var(--ink-quiet)" }}>Of the goal</span>
              <span className="vm-wow-panel">{coinPct}%</span>
            </span>
          </div>
        </div>
        <Link className="w5a-door" href="/test">Try test trading</Link>
      </section>

      {/* Screenful 3: Predict */}
      <section className="w5a-screen" data-screenful="3" aria-label="Predict">
        <h2 className="vm-sectionhead w5a-screen-head">Predict</h2>
        <W5aCards cards={PREDICT_CARDS} label="Predict in three cards" />
        {market && (
          <div className="vm-card w5a-exhibit" aria-label="A market ticket, in miniature">
            <span className="vm-micro">{market.channelName} · a market ticket</span>
            <p className="vm-cardtitle w5a-ticket-q">{market.question}</p>
            <div className="w5a-ticket-count">
              <span className="vm-micro" style={{ color: "var(--ink-quiet)", display: "block" }}>Counted so far</span>
              <span className="vm-wow-row">{fmt(market.currentViews)} <span className="vm-small">of {fmt(market.threshold)} needed</span></span>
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
        <Link className="w5a-door" href="/predict">See Predict</Link>
      </section>

      {/* Screenful 4: the Index */}
      <section className="w5a-screen" data-screenful="4" aria-label="The Index">
        <h2 className="vm-sectionhead w5a-screen-head">The Index</h2>
        <W5aCards cards={INDEX_CARDS} label="The Index in three cards" />
        {lead && (
          <div className="vm-statband w5a-statband" aria-label={`${lead.name} Index band`}>
            <div>
              <span className="vm-micro">The level · {lead.name}</span>
              <span className="vm-wow-panel">{fmt(lead.index.value)}</span>
              <span className="vm-small">views a day, in hundreds</span>
            </div>
            <div>
              <span className="vm-micro">Counted together</span>
              <span className="vm-wow-panel plain">{fmt(lead.combined_daily_views)}</span>
              
            </div>
            <div>
              <span className="vm-micro">Channels counted</span>
              <span className="vm-wow-panel plain">{fmt(lead.channel_count)}</span>
              
            </div>
          </div>
        )}
        <W5aFold name="The Index, in full" summary="1,000 means 100,000 views a day">
          <p>
            The level is the format&apos;s combined views per day, in hundreds,
            recounted at every check. At 1,000 it graduates.
          </p>
        </W5aFold>
        <W5aFold name="Health, in full" summary="flying starts at 3">
          <p>
            Health is the latest 8 videos&apos; average views divided by subscribers:
            Weak below 0.5, Fair to 1, Strong to 3, Flying from 3.
          </p>
        </W5aFold>
        <Link className="w5a-door" href="/formats">See the formats</Link>
      </section>

      {/* Screenful 5: fees */}
      <section className="w5a-screen" data-screenful="5" aria-label="Fees">
        <h2 className="vm-sectionhead w5a-screen-head">Fees</h2>
        <div className="w5a-cards w5a-cards-rail" role="list" aria-label="Fees in two cards">
          {FEE_CARDS.map((c, i) => (
            <article className="w5a-card w5a-card-money" role="listitem" key={c.line}>
              <span className="w5a-card-num" aria-hidden="true">{i + 1}</span>
              <h3 className="vm-cardtitle w5a-card-line">{c.line}</h3>
              <p className="vm-small w5a-card-support">{c.support}</p>
            </article>
          ))}
        </div>
        <div className="vm-money w5a-feesplit" aria-label="The fee split">
          <div>
            <span className="vm-micro">Total fee</span>
            <span className="vm-wow-row">2%</span>
          </div>
          <div>
            <span className="vm-micro">To the creator</span>
            <span className="vm-wow-row">1%</span>
          </div>
          <div>
            <span className="vm-micro">To ViewMint</span>
            <span className="vm-wow-row">1%</span>
          </div>
        </div>
        <Link className="w5a-door" href="/test">Try test trading</Link>
      </section>

      {/* Screenful 6: the doing door */}
      <section className="w5a-screen" data-screenful="6" aria-label="Your first steps">
        <div className="vm-money w5a-doing">
          <h2 className="vm-sectionhead" style={{ margin: 0 }}>Your first steps</h2>
          <ol className="w5a-doing-steps">
            <li>
              <span className="w5a-card-num" aria-hidden="true">1</span>
              <span>Connect a wallet, from the board.</span>
            </li>
            <li>
              <span className="w5a-card-num" aria-hidden="true">2</span>
              <span>Open a market on Predict. Empty balance? Its trade panel offers free test money.</span>
            </li>
            <li>
              <span className="w5a-card-num" aria-hidden="true">3</span>
              <span>Buy Yes or No. Your holding stands on Positions.</span>
            </li>
          </ol>
          <Link className="w5a-doing-cta" href="/test">Try test trading</Link>
          <p className="vm-small w5a-risk">
            No promise of profit. Your money stays in your own wallet. Test money
            only, for now. Full terms: <Link href="/terms">terms page</Link>.
          </p>
        </div>
      </section>

      <SiteFoot />
    </main>
  );
}
