import Link from "next/link";
import { notFound } from "next/navigation";
import data from "../../../data/channels.json";
import predictData from "../../../data/predict.json";
import SiteHead, { SiteFoot } from "../../../components/SiteHead";
import InteractiveChart from "../../../components/InteractiveChart";
import CurveChart from "../../../components/CurveChart";
import ChannelAvatar from "../../../components/ChannelAvatar";
import StarToggle from "../../../components/StarToggle";
import SignupForm from "../../../components/SignupForm";
import BackLink from "../../../components/BackLink";
import HealthMark from "../../../components/HealthMark";
import Sparkline from "../../../components/Sparkline";
import { HeroThumb } from "../../../components/HeroMarket";
import { allFormats, allStyleBaskets, formatDisplayName } from "../../../lib/formats";
import { channelMarketState } from "../../../lib/marketState";

// One preview page per tracked channel, built from the same daily
// data as the index. A preview shows how this channel's coin would
// work on the standard ViewMint curve. The coin has not launched,
// so the curve progress reads zero and nothing here can be bought.
//
// The channel's own content leads this page (Bami's ruling,
// Dec 4, 2026, reversing the Dec 3 action row placement):
// the top video and the data sections come first, and the
// two site actions stand down. "Try the test coin" is a
// quiet text link inside the coin area, beside the
// unlaunched coin line, and the claim line rests at the
// foot of the page, above the closing note. No full width
// green slab stands on this page; the filled green voice is
// reserved for genuine trade and connect actions.
// Arrangement only; no words, data or behaviour change.

export function generateStaticParams() {
  return (data.channels || []).map((c) => ({ id: c.channelId }));
}

export function generateMetadata({ params }) {
  const c = (data.channels || []).find((x) => x.channelId === params.id);
  if (!c) {
    return { title: "Channel coin preview · ViewMint" };
  }
  const title = `${c.name} $${c.ticker || ""} coin preview · ViewMint`;
  const gain =
    c.movement && c.movement.gain24h !== null && c.movement.gain24h !== undefined
      ? ` Top video up ${new Intl.NumberFormat("en-US").format(c.movement.gain24h)} views in 24 hours.`
      : "";
  // A subscriber count the engine failed to read is stored as
  // zero; it is unknown, not zero, and neither it nor the health
  // it feeds may be stated anywhere, this description included.
  const subsKnown = typeof c.subscribers === "number" && c.subscribers > 0;
  const healthPart =
    subsKnown && typeof c.health === "number" ? ` Health ${c.health.toFixed(2)}.` : "";
  const subsPart = subsKnown
    ? ` ${new Intl.NumberFormat("en-US").format(c.subscribers)} subscribers.`
    : "";
  const description = `${c.name} on the ViewMint index.${healthPart}${subsPart}${gain} Views measure momentum; buyers and sellers alone set the price.`;
  const images = ["/og-share.png"];
  return {
    title,
    description,
    openGraph: { title, description, images, type: "website" },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

const fmt = (n) =>
  n === null || n === undefined ? "…" : new Intl.NumberFormat("en-US").format(n);

const fmtDay = (tsSeconds) =>
  new Date(tsSeconds * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const fmtDateLong = (isoDate) => {
  if (!isoDate) return "";
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
};

const fmtMove = (n) =>
  n === null || n === undefined
    ? "Not counted yet"
    : `${n >= 0 ? "+" : "−"}${new Intl.NumberFormat("en-US").format(Math.abs(n))}`;

// Missing data is quiet (Redesign Plan v2, R6): an uncounted
// figure renders small and muted, in the same treatment the
// board rows carry, never in the type size of a real figure.
function moveCell(n) {
  if (n === null || n === undefined) {
    return <span className="stat-unknown">Not counted yet</span>;
  }
  return fmtMove(n);
}

function badgeClass(label) {
  const l = label.toLowerCase();
  if (l.includes("breakout")) return "badge breakout";
  if (l.includes("fading")) return "badge fading";
  if (l.includes("spike")) return "badge spike";
  return "badge";
}

export default function ChannelPreviewPage({ params }) {
  const c = (data.channels || []).find((x) => x.channelId === params.id);
  if (!c) notFound();

  // Zero stored subscribers means the read failed: the count is
  // unknown, and the health derived from it is unknown too.
  // Both read as not counted yet, never as a false zero.
  const subsKnown = typeof c.subscribers === "number" && c.subscribers > 0;
  const healthKnown = subsKnown && typeof c.health === "number";

  const formatSlugByName = {};
  for (const f of allFormats(data)) {
    formatSlugByName[f.name] = f.slug;
    formatSlugByName[f.label] = f.slug;
  }

  // This channel's proven market state (Bami's ruling, Dec 4,
  // 2026): the strip under the header states it plainly, so a
  // visitor who lands here from the movers is never at a dead
  // end. A live market points at Predict, a basket membership
  // points at the basket's page, and a channel with neither
  // carries the honest no market strip with the watch and the
  // breakout alert signup.
  const mstate = channelMarketState(
    c,
    predictData,
    allFormats(data).filter((f) => f.kind === "basket"),
    allStyleBaskets(data),
    Math.floor(Date.now() / 1000)
  );

  // Top video gains (Bami's screenshot, Dec 4, 2026): a gain
  // window carries a figure only when a real baseline check
  // stands near that window's edge, and a null in the movement
  // record already means no baseline stands there. Counted
  // windows lead the panel as boxes; windows without a baseline
  // never render as empty boxes. They fold into one line that
  // states the span the page truly holds, read from the same
  // check series the chart in the panel draws. When every
  // window is counted the panel renders as it always has.
  const mv = c.movement || {};
  const gainCells = [
    { label: "Gained in 1 hour", value: mv.gain1h, render: (n) => moveCell(n) },
    { label: "Gained in 4 hours", value: mv.gain4h, render: (n) => moveCell(n) },
    { label: "Gained in 24 hours", value: mv.gain24h, render: (n) => moveCell(n) },
    { label: "Gained in 7 days", value: mv.gain7d, render: (n) => moveCell(n) },
    { label: "Gained in 30 days", value: mv.gain30d, render: (n) => moveCell(n) },
    { label: "Speed at the last check", value: mv.speed, render: (n) => `${fmt(n)} per hour` },
    { label: "Fastest it grew in a day", value: mv.peakSpeed24h, render: (n) => `${fmt(n)} views an hour` },
  ];
  const countedCells = gainCells.filter(
    (g) => g.value !== null && g.value !== undefined
  );
  const gainSeries = c.topVideoSeries || [];
  const gainSpanLine = (() => {
    if (countedCells.length === gainCells.length) return null;
    const tail = "The other windows fill in as the checks build up.";
    if (gainSeries.length >= 2) {
      const first = gainSeries[0];
      const last = gainSeries[gainSeries.length - 1];
      const secs = Math.max(0, last.t - first.t);
      let span;
      if (secs < 5400) {
        const mins = Math.max(1, Math.round(secs / 60));
        span = `about ${mins} minute${mins === 1 ? "" : "s"}`;
      } else if (secs < 172800) {
        const hrs = Math.round(secs / 3600);
        span = `about ${hrs} hour${hrs === 1 ? "" : "s"}`;
      } else {
        const days = Math.round(secs / 86400);
        span = `${days} days`;
      }
      return `We have counted this video for ${span} so far, and it is ${fmtMove(last.v - first.v)} views since the first check. ${tail}`;
    }
    if (gainSeries.length === 1) {
      return `Counting started on ${fmtDay(gainSeries[0].t)}, so the gain windows are still empty. ${tail}`;
    }
    return `The checks on this video are only just beginning, so the gain windows are still empty. ${tail}`;
  })();

  return (
    <main className="wrap">
      <SiteHead active="index" />

      <BackLink href="/" label="Back to the index" />

      <div className="panel" style={{ marginTop: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <ChannelAvatar src={c.avatarUrl} name={c.name} size={64} />
        <div style={{ minWidth: 0, flex: "1 1 auto" }}>
          <h1 className="section-title chan-name">
            {c.name}
          </h1>
          <div className="chan-quiet-line">
            {subsKnown ? `${fmt(c.subscribers)} subscribers` : "Subscribers not counted yet"}
            {typeof c.rank === "number" && <> · Rank #{c.rank} on the index</>}
          </div>
          <div className="row-meta" style={{ marginTop: 7 }}>
            {c.ticker && <span className="ticker-chip big">${c.ticker}</span>}
            <span className="cat-chip">{c.category || "Channel"}</span>
            {c.flags && c.flags.length > 0 && (
              <span className="badges">
                {c.flags.map((f) => (
                  <span className={badgeClass(f)} key={f}>
                    {f}
                  </span>
                ))}
              </span>
            )}
          </div>
        </div>
        <span className="chan-star" style={{ flex: "none" }}>
          <StarToggle channelId={c.channelId} name={c.name} size={22} label="Watchlist" />
        </span>
      </div>
      </div>

      {mstate.state === "market" ? (
        <div className="panel section state-strip">
          <p className="state-strip-line">
            <span className="live-dot" aria-hidden="true" />{" "}
            <strong>Market live on Predict</strong>
          </p>
          <p className="state-strip-sub">
            A market on this channel is open on Predict now.
          </p>
          <p style={{ margin: 0 }}>
            <Link
              href={`/predict#market-${mstate.market.id}`}
              className="beat-quiet-action"
            >
              See the market
            </Link>
          </p>
        </div>
      ) : mstate.state === "basket" ? (
        <div className="panel section state-strip">
          <p className="state-strip-line">
            <strong>In the {mstate.format.name} basket</strong>
          </p>
          <p className="state-strip-sub">
            {mstate.market
              ? `This channel stands in the ${mstate.format.name} basket, and a basket market is live on Predict now.`
              : `This channel stands in the ${mstate.format.name} basket, the basket with a coin of its own.`}
          </p>
          <p style={{ margin: 0 }}>
            <Link
              href={`/format/${mstate.format.slug}`}
              className="beat-quiet-action"
            >
              See the basket
            </Link>
          </p>
        </div>
      ) : (
        <div className="panel section state-strip">
          <h2 className="panel-title">No market yet</h2>
          <p style={{ margin: "0 0 12px", fontSize: 15 }}>
            No market runs on this channel yet. The channel is on
            the watch: we count its videos every hour.
          </p>
          <div style={{ marginBottom: 14 }}>
            <StarToggle
              channelId={c.channelId}
              name={c.name}
              size={20}
              label="Watch this channel"
            />
          </div>
          <p style={{ color: "var(--muted)", fontSize: 14, margin: "0 0 10px" }}>
            Breakout alerts carry the watched channels that start
            moving fast. Hear it first:
          </p>
          <SignupForm source="channel" compact />
        </div>
      )}

      <div className="panel section">
        <h2 className="panel-title">Health score</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <HealthMark health={c.health} known={healthKnown} variant="hero" />
          {c.healthSeries && c.healthSeries.length >= 3 && (
            <div style={{ flex: "1 1 220px", maxWidth: 320, minWidth: 180 }}>
              <Sparkline
                values={c.healthSeries}
                width={320}
                height={64}
                label={`Health at each daily check, oldest on the left, newest on the right. Latest health ${typeof c.health === "number" ? c.health.toFixed(2) : "not counted yet"}.`}
              />
              <p className="chart-label" style={{ margin: "4px 0 0" }}>
                Health at each daily check
              </p>
            </div>
          )}
        </div>
      </div>

      {c.topVideo && (
        <a
          className="hero-banner chan-top-frame"
          href={`https://youtube.com/watch?v=${c.topVideo.id}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <HeroThumb videoId={c.topVideo.id} name={c.name} />
          <span className="hero-cap">
            <span className="hero-cap-title">{c.topVideo.title}</span>
            <span className="hero-cap-views">{fmt(c.topVideo.views)} views · Watch on YouTube ↗</span>
          </span>
        </a>
      )}


      <div className="stat-grid section stat-grid-two" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
        <div className="stat-box">
          <div className="k">Avg views</div>
          <div className="v">{fmt(c.avgViews)}</div>
          <div className="s">Across the latest videos</div>
        </div>
        <div className="stat-box">
          <div className="k">Median</div>
          <div className="v">{fmt(c.medianViews)}</div>
          <div className="s">What a typical latest video pulls</div>
        </div>
        {c.shorts && c.shorts.count > 0 && (
          <div className="stat-box">
            <div className="k">Shorts</div>
            <div className="v">{fmt(c.shorts.count)}</div>
            <div className="s">
              {typeof c.shorts.avgViews === "number"
                ? `Average ${fmt(c.shorts.avgViews)} views across the latest Shorts`
                : "Shorts views still measuring"}
            </div>
          </div>
        )}
        <div className="stat-box">
          <div className="k">Top recent video</div>
          <div className="v">{fmt(c.topRecentVideoViews)}</div>
          <div className="s">Views on its biggest new video</div>
        </div>
      </div>

      <div className="panel section">
        <h2 className="panel-title">Top video gains</h2>
        {countedCells.length > 0 && (
          <div className="stat-grid" style={{ marginTop: 0 }}>
            {countedCells.map((g) => (
              <div className="stat-box" key={g.label}>
                <div className="k">{g.label}</div>
                <div className="v">{g.render(g.value)}</div>
              </div>
            ))}
          </div>
        )}
        {/* A counted figure under zero is never left naked
            (Bami's "-3?", Dec 5, 2026): the number stays true
            and this line names the cause in plain words.
            YouTube's own served count ticks down by a few views
            between checks when it clears plays it does not
            trust; the engine proved that on this very panel's
            history before this line was written. */}
        {countedCells.some(
          (g) => typeof g.value === "number" && g.value < 0
        ) && (
          <p style={{ color: "var(--muted)", fontSize: 14, margin: "12px 0 0" }}>
            YouTube sometimes takes back a few views when it clears
            out plays it does not trust. That is why a gain or a
            speed can read a little under zero here. Every figure
            is the true count YouTube gave at the check.
          </p>
        )}
        {gainSpanLine && (
          <p
            style={{
              color: "var(--muted)",
              fontSize: 14,
              margin: countedCells.length > 0 ? "12px 0 0" : 0,
            }}
          >
            {gainSpanLine}
          </p>
        )}
        <div style={{ marginTop: 16 }}>
          <div className="chart-label">
            We count this video's views at every check
          </div>
          {(() => {
            const s = c.topVideoSeries || [];
            if (s.length === 0) return null;
            const first = s[0];
            const last = s[s.length - 1];
            return (
              <div className="chart-head">
                <div className="chart-head-cell">
                  <span className="chart-head-k">Latest count</span>
                  <span className="chart-head-v num">{fmt(last.v)}</span>
                </div>
                <div className="chart-head-cell">
                  <span className="chart-head-k">Change since first check</span>
                  <span className="chart-head-v num">{fmtMove(last.v - first.v)}</span>
                </div>
                <div className="chart-head-cell">
                  <span className="chart-head-k">Checks recorded</span>
                  <span className="chart-head-v num">{s.length}</span>
                </div>
              </div>
            );
          })()}
          <InteractiveChart points={c.topVideoSeries || []} format="views" height={320} />
          {(c.topVideoSeries || []).length >= 2 && (
            <p className="chart-caption">
              This chart counts the top video's total views at every
              check, from {fmtDay(c.topVideoSeries[0].t)} to{" "}
              {fmtDay(c.topVideoSeries[c.topVideoSeries.length - 1].t)}.
              The bars under the line are the views gained between one
              check and the next.
            </p>
          )}
        </div>
      </div>

      {c.newUpload && (
        <div className="panel section">
          <h2 className="panel-title">New upload watch</h2>
          <div className="new-upload-body">
            <a
              className="new-upload-thumb"
              href={`https://youtube.com/watch?v=${c.newUpload.videoId}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <HeroThumb videoId={c.newUpload.videoId} name={c.name} />
            </a>
            <div className="new-upload-main">
              <p style={{ margin: "0 0 12px", fontSize: 15 }}>
                <a
                  href={`https://youtube.com/watch?v=${c.newUpload.videoId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {c.newUpload.title} ↗
                </a>
              </p>
              <div className="stat-grid" style={{ marginTop: 0 }}>
                <div className="stat-box">
                  <div className="k">Views so far</div>
                  <div className="v">{fmt(c.newUpload.views)}</div>
                </div>
                <div className="stat-box">
                  <div className="k">Gained since first check</div>
                  <div className="v">{fmtMove(c.newUpload.gainSinceFirst)}</div>
                </div>
                <div className="stat-box">
                  <div className="k">Speed at the last check</div>
                  <div className="v">
                    {c.newUpload.speed === null || c.newUpload.speed === undefined
                      ? <span className="stat-unknown">Not counted yet</span>
                      : `${fmt(c.newUpload.speed)} per hour`}
                  </div>
                </div>
              </div>
              {((typeof c.newUpload.gainSinceFirst === "number" &&
                c.newUpload.gainSinceFirst < 0) ||
                (typeof c.newUpload.speed === "number" &&
                  c.newUpload.speed < 0)) && (
                <p style={{ color: "var(--muted)", fontSize: 14, margin: "12px 0 0" }}>
                  YouTube sometimes takes back a few views when it
                  clears out plays it does not trust. That is why a
                  gain or a speed can read a little under zero here.
                  Every figure is the true count YouTube gave at the
                  check.
                </p>
              )}
              <p style={{ color: "var(--muted)", fontSize: 14, margin: "12px 0 0" }}>
                Inside its first two days, so the engine checks it every
                hour.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="panel section">
        <h2 className="panel-title">On YouTube</h2>
        <p style={{ margin: 0, fontSize: 15 }}>
          <a
            href={`https://youtube.com/channel/${c.channelId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Watch on YouTube ↗
          </a>
        </p>
      </div>

      {c.formats && c.formats.length > 0 && (
        <div className="panel section">
          <h2 className="panel-title">Formats this channel runs</h2>
          {c.formats.map((f) => (
            <div className="stat-row" key={f.name}>
              <span className="k">
                <Link
                  href={
                    formatSlugByName[f.name]
                      ? `/format/${formatSlugByName[f.name]}`
                      : "/formats"
                  }
                >
                  {formatDisplayName(f.name)}
                </Link>{" "}
                {f.stage && (
                  <span className={`badge ${f.stage}`}>
                    {f.stage.charAt(0).toUpperCase() + f.stage.slice(1)}
                  </span>
                )}
              </span>
              <span className="v">
                {fmt(f.channelCount)} channels · {fmt(f.combinedViews)}{" "}
                combined views
              </span>
            </div>
          ))}
          <p style={{ color: "var(--muted)", fontSize: 14, margin: "12px 0 0" }}>
            A format is one video idea that lots of channels use.
          </p>
        </div>
      )}

      <div className="panel section">
        <h2 className="panel-title">How the price moves</h2>
        <p style={{ color: "var(--muted)", fontSize: 15, margin: "0 0 14px" }}>
          Coin not launched yet. This is what its price line would
          look like.
        </p>
        <p style={{ margin: "0 0 14px" }}>
          <Link href="/test" className="beat-quiet-action">
            Try the test coin
          </Link>
        </p>
        <CurveChart realSol={0} price={0} markerText="Launch point" />
        <div style={{ marginTop: 16 }}>
          <div className="bigbar">
            <div className="bigbar-fill" style={{ width: "0%" }} />
          </div>
          <div className="bar-caption">
            <span>0 of 85 SOL saved so far</span>
            <span>0%</span>
          </div>
        </div>
      </div>

      <div className="grid two section">
        <div className="panel" style={{ margin: 0 }}>
          <h2 className="panel-title">How the creator earns</h2>
          <div className="stat-row">
            <span className="k">Fee inside every trade</span>
            <span className="v">2%</span>
          </div>
          <div className="stat-row">
            <span className="k">Paid to the creator</span>
            <span className="v">1% of every trade</span>
          </div>
          <div className="stat-row">
            <span className="k">Paid to ViewMint</span>
            <span className="v">1% of every trade</span>
          </div>
          <div className="stat-row">
            <span className="k">Creator token allocation</span>
            <span className="v">The creator gets 10 out of every 100 coins</span>
          </div>
          <div className="stat-row">
            <span className="k">Creator lock</span>
            <span className="v">
              The creator's coins stay locked for 6 months, then come
              out a little each month for a year
            </span>
          </div>
          <p style={{ color: "var(--muted)", fontSize: 14, margin: "12px 0 0" }}>
            The creator is paid at the moment of each trade. Views
            never set the price.
          </p>
        </div>

        <div className="panel" style={{ margin: 0 }}>
          <h2 className="panel-title">Early buyer guard</h2>
          <div className="guard">
            <div className="guard-title">
              <span className="live-dot" />
              1% max buy guard · First 15 minutes
            </div>
            <p>
              In the first 15 minutes, no one person can buy more
              than 1 out of every 100 coins. Selling is never
              limited.
            </p>
          </div>
          <div className="stat-row" style={{ marginTop: 10 }}>
            <span className="k">Total supply</span>
            <span className="v">There are 1,000,000,000 coins in all</span>
          </div>
          <div className="stat-row">
            <span className="k">Sold on the curve</span>
            <span className="v">8 out of 10 are for sale</span>
          </div>
          <div className="stat-row">
            <span className="k">Graduation</span>
            <span className="v">When 85 SOL is collected, the coin grows up</span>
          </div>
        </div>
      </div>


      <p style={{ margin: "26px 0 0" }}>
        <Link
          href={`/claim?channel=${c.channelId}`}
          className="beat-quiet-action"
        >
          Is this your channel? Claim this page
        </Link>
      </p>

      <p className="note">
        This page shows public numbers
        {data.updated ? ` from ${fmtDateLong(data.updated)}` : ""}. You
        cannot buy or sell this coin here. Practice trading uses fake
        money.
      </p>

      <SiteFoot />
    </main>
  );
}
