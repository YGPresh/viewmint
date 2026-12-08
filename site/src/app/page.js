import Link from "next/link";
import data from "../data/channels.json";
import predictData from "../data/predict.json";
import SiteHead, { SiteFoot } from "../components/SiteHead";
import HeroMarket from "../components/HeroMarket";
import { allFormats, allStyleBaskets, indexStartText } from "../lib/formats";
import { channelMarketState, liveMarkets, marketHref } from "../lib/marketState";
import ChannelExplorer from "../components/ChannelExplorer";
import ChannelAvatar from "../components/ChannelAvatar";
import MoverThumb from "../components/MoverThumb";
import FreshLine from "../components/FreshLine";
import SignupForm from "../components/SignupForm";
import { LatestBirthStrip } from "../components/CoinBirths";
import W5bFold from "../components/W5bFold";
import "./leap-home.css";
import "./leap-w5b.css";

// The homepage is a launch narrative in five beats
// (Redesign Plan v2, Movement 4; Wave 2, Dec 3, 2026):
//
// Beat 1, the claim: the crowned sentence at Display size
// and the freshness line directly under it, compressed so
// beat 2's market is the first screen's main event (Fix
// Wave 6): the claim's action — pick a side on Predict —
// rides quiet under the market card with the two doors
// (See the board · See the coins). Connect lives in the
// header pill and on the trade surfaces, never in the hero.
// Beat 2, the living proof: one live Predict market at
// card-plus size, real chain data as the picture — the
// market ending soonest, D13 while it runs — deep linking
// to its market on /predict. Beat 3, the movers: a
// horizontal snap rail of picture cards, one number per
// card, the 24h gain with its + sign and label together.
// Beat 4, the board: the compact index (R5) — avatar, name,
// the one health component, one movement figure, one tap
// target per row. Beat 5, proof and doors: three proof
// numbers, each defined inside its own label (R12), the
// health definition in its one home under the band, the two
// creator doors as cards, and ONE alerts strip, solid, in
// flow — the homepage's single signup (Ruling 5). The
// automatic alerts pop-up is retired for good in this wave;
// nothing on this page interrupts.
//
// What left the page in this wave, by the plan: the featured
// channel spotlight panel (beat 2's live market is the hero
// visual now), the three market Predict strip (the hero
// market carries the living proof alone), the movement
// ticker and the movement tape (not beats), and the old
// eight section stack itself. Card faces carry compact
// figures; full figures live on the detail pages. Freshness
// is told in relative words with the visitor's own local
// time, never a fixed city's clock.

const compact = (n) => {
  if (n === null || n === undefined) return "…";
  const trim = (v) => {
    const r = Math.round(v * 10) / 10;
    return Number.isInteger(r) ? `${r}` : r.toFixed(1);
  };
  if (Math.abs(n) >= 1000000) return `${trim(n / 1000000)}M`;
  if (Math.abs(n) >= 1000) return `${trim(n / 1000)}K`;
  return `${n}`;
};

export const metadata = {
  title: "ViewMint · The market where channels and formats trade as coins",
  description:
    "ViewMint gives YouTube channels a price tag. Buy a channel's coin when you believe it will grow. Every trade pays the creator. Built on Solana.",
  openGraph: {
    title: "ViewMint · The market where channels and formats trade as coins",
    description:
      "ViewMint gives YouTube channels a price tag. Buy a channel's coin when you believe it will grow. Every trade pays the creator. Built on Solana.",
    images: ["/og-share.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ViewMint · The market where channels and formats trade as coins",
    description:
      "ViewMint gives YouTube channels a price tag. Buy a channel's coin when you believe it will grow. Every trade pays the creator. Built on Solana.",
    images: ["/og-share.png"],
  },
};

const fmtIdx = (n) =>
  n === null || n === undefined
    ? "…"
    : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(n);

export default function HomePage() {
  const channels = data.channels || [];

  // The Indexes strip: whole baskets in one number each. The
  // number is a level, the basket's views per day in hundreds,
  // and the strip ranks by the level itself so the giants stand
  // first; today's move rides on each card. A basket whose
  // measured history is too thin carries no index and never
  // appears here.
  const indexBaskets = allFormats(data)
    .filter((f) => f.index)
    .sort((a, b) => (b.index.value || 0) - (a.index.value || 0))
    .slice(0, 6);
  const breakouts = channels.filter((c) =>
    (c.flags || []).some((f) => f.toLowerCase().includes("breakout"))
  ).length;
  const top = channels[0];

  const moverChannels = (data.movers || [])
    .map((id) => channels.find((c) => c.channelId === id))
    .filter(Boolean);

  // Every mover resolves to its proven market state before it
  // renders (Bami's ruling, Dec 4, 2026): a mover tap is never
  // a dead end. A live market takes the tap to Predict, a
  // basket membership takes it to the basket's page, and only a
  // channel with neither lands on its channel page, which
  // carries the honest no market strip. The state line prints
  // on the card's face, so the visitor knows before the tap.
  const basketFormats = allFormats(data).filter((f) => f.kind === "basket");
  const styleBaskets = allStyleBaskets(data);
  const nowSec = Math.floor(Date.now() / 1000);
  const moverStateOf = (c) =>
    channelMarketState(c, predictData, basketFormats, styleBaskets, nowSec);

  // The hero market reads the same market list as /predict;
  // the stored rule and cross note are internal wording and
  // are stripped here exactly as the Predict page strips
  // them. The pick: D13 while it runs (the head to head the
  // launch is posting about), otherwise the on chain market
  // ending soonest.
  const predictMarkets = (predictData.markets || []).map(
    ({ rule, crossNote, ...rest }) => rest
  );
  // The spotlight only ever stands on a market the resolver
  // proves live (Dec 5, 2026, Bami's dead tap catch): the on
  // chain record standing and the deadline still ahead, read
  // through marketState's own liveMarkets — the pick used to
  // accept any market carrying a deadline stamp, past or
  // future, on its own looser test. The card's tap target is
  // the resolver's own href for the market state, and where
  // no market is live there is no spotlight card at all: the
  // quiet action under the beat falls back to the board.
  const liveIds = new Set(
    liveMarkets(predictData, nowSec).map((m) => m.id)
  );
  const tradable = predictMarkets.filter((m) => liveIds.has(m.id));
  const heroMarket =
    tradable.find((m) => m.id === "D13") ||
    [...tradable].sort((a, b) => a.deadlineTs - b.deadlineTs)[0] ||
    null;
  const heroHref = heroMarket
    ? marketHref({ state: "market", market: heroMarket })
    : "/predict";
  // The hero's sides: the market's channels with their board
  // avatars, so the names row carries faces the board itself
  // uses. A basket market's sides stay empty; its name line
  // is the market's own channel name.
  const avatarOf = (id) =>
    (channels.find((c) => c.channelId === id) || {}).avatarUrl;
  const heroSides =
    heroMarket && heroMarket.kind === "headtohead"
      ? [
          { avatarUrl: avatarOf(heroMarket.channelId) },
          { avatarUrl: avatarOf(heroMarket.channelIdB) },
        ]
      : heroMarket
        ? [{ avatarUrl: avatarOf(heroMarket.channelId) }]
        : [];

  return (
    <main className="wrap leap-home w5b w5b-page">
      <SiteHead active="index" />

      {/* Beat 1 — the claim. Fix Wave 6 reorders the beat: the
          claim compresses (a smaller display line on phone,
          tighter spacing) and its action leaves this block,
          so the hero market below is the first screen's main
          event. */}
      <section className="section hero-line leap-hero vm-hero">
        {/* The headline (Dec 4, Bami's ruling): the price tag
            line left the headline perch because most people
            would not understand it; the locked tagline stands
            here now, completed by his own line carrying the
            coins, the formats and Predict in one breath. The
            price tag line keeps its home in the bio and the
            share text. */}
        <h1 className="t-display">
          The market where channels and formats trade as coins.
        </h1>
        <p className="hero-completing">
          Your favourite channels have coins now. Buy the ones you
          believe in, spot a video idea that many channels have
          suddenly started using, and call the next hit videos on
          Predict.
        </p>
        {/* Visual Rebuild Wave 1 (Dec 6, 2026): the counted
            proof strip stands directly under the headline,
            inside the hero panel — the same three figures the
            old Beat 5 band carried, on the stat band tint, at
            Wow panel size, with the hourly check line as the
            strip's Micro caption. The health definition keeps
            its one home directly under the band it defines. */}
        <div className="vm-statband proof-strip" role="group" aria-label="Market at a glance">
          <div className="proof-strip-cells">
            <div className="band-cell">
              <span className="band-k">Channels tracked</span>
              <span className="band-v num vm-wow-panel">
                {channels.length}
              </span>
            </div>
            <div className="band-cell">
              <span className="band-k">Breakouts today</span>
              <span className="band-v num green vm-wow-panel">
                {breakouts}
              </span>
            </div>
            <div className="band-cell">
              <span className="band-k">Strongest health</span>
              <span className="band-v band-v-name">
                {top ? top.name : "…"}
              </span>
              <span className="band-s">
                {top && typeof top.health === "number"
                  ? `Health reads ${top.health.toFixed(2)}`
                  : "Its health has not been counted yet."}
              </span>
            </div>
          </div>
          <FreshLine iso={data.lastChecked}>
            Latest count
          </FreshLine>
        </div>
      </section>

      {/* Beat 2 — the living proof. Visual Rebuild Wave 1:
          the Spotlight race stands below the hero as the
          first card section (its card takes the tint-card
          dress in leap-home.css; the component and its
          content are unchanged). Its action rides quiet
          underneath the card now: a text link, not the old
          full width shout that pushed the contest below the
          fold. */}
      {heroMarket && (
        <HeroMarket market={heroMarket} sides={heroSides} href={heroHref} />
      )}
      <div className="beat-actions beat-actions-under">
        <Link
          href="/predict"
          className="beat-quiet-action"
        >
          Pick a side on Predict — free, test money
        </Link>
        <div className="beat-doors">
          <a href="#board">See the board</a>
          <span className="beat-doors-dot" aria-hidden="true">·</span>
          <Link href="/coins">See the coins</Link>
          <span className="beat-doors-dot" aria-hidden="true">·</span>
          <Link href="/rising">Rising now</Link>
        </div>
      </div>

      {/* Coin births strip: the latest coin birth as an event,
          with the evidence that earned it and the door into the
          coin. Renders nothing until the record holds a birth. */}
      <LatestBirthStrip births={data.births} />

      {/* Beat 3 — the movers */}
      <section className="section-lg movers-block">
        <h2 className="t-title section-head">Top movers · last 24 hours</h2>
        <p className="section-sub">
          These channels grew the most today.
        </p>
        {moverChannels.length > 0 ? (
          <div className="movers movers-rail">
            {moverChannels.map((c) => {
              const st = moverStateOf(c);
              const href = marketHref(st) || `/channel/${c.channelId}`;
              return (
              <Link
                className="mover-card market-card"
                key={c.channelId}
                href={href}
              >
                {c.topVideo && (
                  <MoverThumb videoId={c.topVideo.id} name={c.name} />
                )}
                <span className="mover-body">
                  <span className="mover-name">
                    <ChannelAvatar src={c.avatarUrl} name={c.name} size={30} />
                    <span className="mover-name-main">
                      <span className="mover-name-text">{c.name}</span>
                      {c.ticker && (
                        <span className="ticker-chip">${c.ticker}</span>
                      )}
                    </span>
                  </span>
                  <span className="mover-gain num">
                    {typeof c.movement?.gain24h === "number" &&
                    c.movement.gain24h < 0
                      ? compact(c.movement.gain24h)
                      : `+${compact(c.movement?.gain24h)}`}
                    <small> top video in 24h</small>
                  </span>
                  {st.state === "market" ? (
                    <span className="mover-state is-market">
                      <span className="live-dot" aria-hidden="true" />
                      Market live on Predict
                    </span>
                  ) : st.state === "basket" ? (
                    <span className="mover-state is-basket">
                      In the {st.format.name} group
                    </span>
                  ) : (
                    <span className="mover-state is-none">No market yet</span>
                  )}
                </span>
              </Link>
              );
            })}
          </div>
        ) : (
          <p className="empty-note">
            No movers in the latest check yet. The board fills as
            the hourly checks land.
          </p>
        )}
        {/* No hint line under the rail (spec 5.6): the peek
            is the hint — the next card stands 24px into view
            at rest, and a word spent teaching motion is a
            word not spent on the market. */}
        {/* A mover figure under zero never stands naked (Dec 5,
            2026): the number stays true, and this one line names
            the cause whenever a mover carries one. */}
        {moverChannels.some(
          (c) =>
            typeof c.movement?.gain24h === "number" && c.movement.gain24h < 0
        ) && (
          <p className="empty-note">
            YouTube sometimes takes back a few views when it clears
            out plays it does not trust, so a figure here can read a
            little under zero.
          </p>
        )}
      </section>

      {/* Beat 4 — the board (Index wave, Dec 6, 2026): the
          section's teaching sub and the health band strip
          with its legend are gone — the crowned frame is the
          head line, the sub line naming the gain window
          once, the summary strip and the rows, all carried
          by the explorer itself. */}
      <section className="section-lg" id="board">
        <ChannelExplorer channels={channels} lastChecked={data.lastChecked} />

        <Link href="/rising" className="intake-door" style={{ marginTop: 16 }}>
          <span className="intake-door-title">
            Rising now
            <span className="intake-door-arrow" aria-hidden="true">→</span>
          </span>
          <span className="intake-door-sub">
            Channels on the way up that have not joined the
            main list yet.
          </span>
        </Link>

        <p className="note">
          These numbers are public. Trading here uses test money, never real money.
        </p>
      </section>

      {/* The Indexes strip (Rebuild Wave 1, Dec 6, 2026,
          the founder's homepage order): the format Indexes
          stand at the BOTTOM of the homepage, the last
          section before New here — the channel market above
          is the homepage's first market, and its counting
          fold travels down with the strip. */}
      {indexBaskets.length > 0 && (
        <section className="section-lg indexes-strip">
          <h2 className="t-title section-head">Indexes</h2>
          <div className="indexes-rail">
            {indexBaskets.slice(0, 6).map((f) => {
              const pct = f.index.changePct;
              // One line per card (Wave 5B, finding 42): the
              // card's move line used to repeat the full
              // tracking sentence on every card whose day move
              // was not counted, making the cards tall and the
              // strip monotonous. The short form names the day
              // counting began; the full sentence keeps its one
              // home in the recipe fold under the strip.
              const since = f.index.baseDate
                ? new Intl.DateTimeFormat("en-US", {
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(`${f.index.baseDate}T12:00:00Z`))
                : null;
              return (
                <Link
                  className="index-card"
                  key={f.slug}
                  href={`/format/${f.slug}`}
                >
                  <span className="index-row-main">
                    <span className="index-card-name">{f.name}</span>
                    {pct === null || pct === undefined ? (
                      <span className="index-card-move">
                        {since ? `Counting since ${since}` : "Tracking started today"}
                      </span>
                    ) : (
                      <span
                        className={`index-card-move ${pct > 0 ? "up" : pct < 0 ? "down" : ""}`}
                      >
                        {pct > 0 ? "+" : ""}
                        {pct.toFixed(1)}% today
                      </span>
                    )}
                  </span>
                  <span className="index-card-value num">
                    {fmtIdx(f.index.value)}
                  </span>
                </Link>
              );
            })}
          </div>
          {/* Exhibit C (Dec 6, 2026): the homepage is a door,
              not the warehouse. The rows are capped at six
              however many indexes graduate; the rest live
              behind this door, and the section never grows. */}
          <Link className="index-door" href="/formats">
            See all formats
          </Link>
          {/* The Index recipe fold (spec 2.1): the level
              stands loud above it; the short recipe stands
              one tap under it for the visitor who doubts it,
              under the header line that names it whole. The
              full recipe lives on How It Works. */}
          <W5bFold
            name="How the Index is counted"
            summary="views per day, in hundreds"
          >
            <p>
              {indexStartText(indexBaskets[0]?.index, data.lastChecked) ||
                "Tracking for these groups has begun."}{" "}
              A group's level is its channels' combined views per
              day, counted in hundreds: a level of 1,000 means the
              group is pulling 100,000 views a day, and that is
              called graduating.
            </p>
          </W5bFold>
        </section>
      )}

      {/* The New here set (spec 3.8, exact words; Wave 5B):
          the tempo break below the first board block. The
          board is the product and stands first; the teaching
          waits one screenful, where a visitor who needs it
          has already seen the thing it explains. Three cards
          on a sideways rail at phone width, the next card
          peeking at the edge; a row on desktop. */}
      <section className="section-lg w5b-newhere">
        <h2 className="t-title section-head">New here</h2>
        <div className="w5b-newhere-rail">
          {[
            ["Every channel has a coin", "Buy the ones you believe in."],
            [
              "Prices move with real views",
              "When the views climb, the price climbs with them.",
            ],
            [
              "Predict settles on the count",
              "Call what happens next. The count decides.",
            ],
          ].map(([line, support], i) => (
            <div className="w5b-step-card" key={line}>
              <span className="w5b-step-num" aria-hidden="true">
                {i + 1}
              </span>
              <span className="w5b-step-text">
                <span className="vm-cardtitle w5b-step-line">{line}</span>
                <span className="vm-small w5b-step-support">{support}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Beat 5 — the doors. (Visual Rebuild Wave 1: the proof
          band itself moved up into the hero, directly under
          the headline, per the design system sheet B1.) */}
      <section className="section-lg creators-doors">
        <h2 className="t-title section-head">For creators</h2>
        <div className="intake-doors">
          <Link href="/submit" className="intake-door">
            <span className="intake-door-title">
              Submit a channel
              <span className="intake-door-arrow" aria-hidden="true">→</span>
            </span>
            <span className="intake-door-sub">
              Know a channel we should measure? Send it in.
            </span>
          </Link>
          <Link href="/claim" className="intake-door">
            <span className="intake-door-title">
              Claim a coin
              <span className="intake-door-arrow" aria-hidden="true">→</span>
            </span>
            <span className="intake-door-sub">
              Say this channel is mine.
            </span>
          </Link>
        </div>
      </section>

      <section className="alerts-strip guide section-lg" id="alerts">
        <div className="alerts-copy">
          <h2 className="alerts-title">Breakout alerts</h2>
          <p className="alerts-line">
            When a watched video breaks out, hear it first.
            Breakout alerts and a short newsletter, no spam.
          </p>
        </div>
        <SignupForm source="homepage" />
      </section>

      <SiteFoot />
    </main>
  );
}
