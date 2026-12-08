import Link from "next/link";
import { notFound } from "next/navigation";
import data from "../../../data/channels.json";
import predictData from "../../../data/predict.json";
import SiteHead, { SiteFoot } from "../../../components/SiteHead";
import ChannelAvatar from "../../../components/ChannelAvatar";
import StarToggle from "../../../components/StarToggle";
import SignupForm from "../../../components/SignupForm";
import BackLink from "../../../components/BackLink";
import FreshLine from "../../../components/FreshLine";
import HealthZoneGauge from "../../../components/HealthZoneGauge";
import ChannelGains from "../../../components/ChannelGains";
import W4Fold from "../../../components/W4Fold";
import WordTrunc from "../../../components/WordTrunc";
import { HeroThumb } from "../../../components/HeroMarket";
import { allFormats, allStyleBaskets, formatDisplayName } from "../../../lib/formats";
import { channelMarketState } from "../../../lib/marketState";
import "../../leap-w4.css";

// The channel page, rebuilt in Visual Rebuild Wave 4 and
// reordered in the channel page wave (Dec 6, 2026, the
// founder's phone walk of 19:09 to 19:10):
//
//   - Identity first: avatar and name at Section head
//     scale, the freshness line under the name, the
//     channel's marks under that. Then the coin and trade
//     block (the market standing, the unborn coin's quiet
//     panel, the lock fold).
//   - THE VIDEOS LEAD THE BODY. The channel's top three
//     videos stand as compact rows (thumbnail, one line
//     title yielding at a word edge, views, the 24h gain
//     when counted, the play button in its protected
//     column at the row's right), and the rest wait under
//     a See more videos expander. The latest upload, when
//     one is counted, leads the rows; when none is
//     counted the top video leads — there is no empty
//     latest slot and no pointer text (fault 58 dies).
//   - The gains stand in ONE compact block under the
//     videos: three stat tiles and the speed coloured
//     chart. The full screen Top video gains panel of
//     windows, cells and counting prose is dead.
//   - The health block (the stat band, the gauge, the one
//     plain meaning line) stands above Formats this
//     channel runs, and the page's foot clears the tab
//     bar by the bar's height plus 24px.
//   - Every figure is named; a figure and its unit never
//     part, and no line ever crosses its card's edge. A
//     missing picture is the designed initials art, never
//     a blank circle (ChannelAvatar, standing).
//
// The back door names its true destination: this page is
// reached from the homepage board, and its fallback door
// reads "Back to the board", the house's standing words for
// that surface (the homepage's own "See the board" door).
// The old "Back to all markets" label on a channel page was
// a lie about where the door goes (free roam, Dec 6).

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

function badgeClass(label) {
  const l = label.toLowerCase();
  if (l.includes("breakout")) return "badge breakout";
  if (l.includes("fading")) return "badge fading";
  if (l.includes("spike")) return "badge spike";
  return "badge";
}

function healthWord(health) {
  if (health < 0.5) return "Weak";
  if (health < 1) return "Fair";
  if (health < 3) return "Strong";
  return "Flying";
}

// One compact video row: thumbnail, the title on one line
// yielding at a word edge, the views, the 24h gain when one
// is counted, and the play button in its protected column
// at the row's right — the text column reserves that
// column, so nothing ever runs under the button. The whole
// row opens the video on YouTube.
function VideoRow({ v, channelName }) {
  return (
    <a
      className="vm-card w4-vidrow"
      href={`https://youtube.com/watch?v=${v.id}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      <span className="w4-vidrow-thumb">
        <HeroThumb videoId={v.id} name={channelName} />
      </span>
      <span className="w4-vidrow-main">
        {v.tag && <span className="vm-micro w4-fig-label">{v.tag}</span>}
        <WordTrunc className="w4-vidrow-title" text={v.title} />
        <span className="w4-vidrow-facts">
          <span className="w4-nowrap">{fmt(v.views)} views</span>
          {v.gain24h !== null && v.gain24h !== undefined && (
            <span className="w4-vidrow-gain w4-nowrap">
              {fmtMove(v.gain24h)} in 24h
            </span>
          )}
        </span>
      </span>
      <span className="w4-vidplay" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinejoin="round">
          <path d="M9.4 6.9v10.2c0 .7.8 1.1 1.4.8l7.8-5.1c.6-.4.6-1.2 0-1.6l-7.8-5.1c-.6-.4-1.4.1-1.4.8Z" />
        </svg>
      </span>
    </a>
  );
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

  const mstate = channelMarketState(
    c,
    predictData,
    allFormats(data).filter((f) => f.kind === "basket"),
    allStyleBaskets(data),
    Math.floor(Date.now() / 1000)
  );

  const mv = c.movement || {};
  const gainSeries = c.topVideoSeries || [];

  // The videos block's rows: the latest upload first when
  // one is counted (it is the channel's newest counted
  // video), then the channel's counted videos strongest
  // first. The top video's row carries the 24h gain, the
  // one per video gain the engine honestly holds. When no
  // latest upload is counted the top video simply leads —
  // no empty slot, no pointer text (fault 58).
  const videoRows = [];
  if (c.newUpload) {
    videoRows.push({
      id: c.newUpload.videoId,
      title: c.newUpload.title,
      views: c.newUpload.views,
      tag: "Latest video",
      gain24h: null,
    });
  }
  for (const v of c.videos || []) {
    if (c.newUpload && v.id === c.newUpload.videoId) continue;
    const isTop = c.topVideo && v.id === c.topVideo.id;
    videoRows.push({
      id: v.id,
      title: v.title,
      views: v.views,
      tag: isTop ? "Top video" : null,
      gain24h: isTop ? mv.gain24h : null,
    });
  }
  if (videoRows.length === 0 && c.topVideo) {
    videoRows.push({
      id: c.topVideo.id,
      title: c.topVideo.title,
      views: c.topVideo.views,
      tag: "Top video",
      gain24h: mv.gain24h,
    });
  }
  const leadVideos = videoRows.slice(0, 3);
  const restVideos = videoRows.slice(3);

  const per100 = healthKnown
    ? Math.round(c.health * 100).toLocaleString("en-US")
    : null;

  return (
    <main className="wrap w4">
      <SiteHead active="index" />

      <BackLink href="/" label="Back to the board" />

      {/* The hero: one anatomy for every channel. Avatar and
          name at Section head scale, freshness under the name,
          the channel's marks under that, nothing else. */}
      <section className="vm-hero w4-hero">
        <div className="w4-hero-row">
          <ChannelAvatar src={c.avatarUrl} name={c.name} size={56} />
          <div className="w4-hero-main">
            <h1 className="vm-sectionhead w4-hero-name">{c.name}</h1>
          </div>
          <span className="w4-hero-star">
            <StarToggle channelId={c.channelId} name={c.name} size={22} label="Watchlist" />
          </span>
        </div>
        <div className="w4-hero-fresh">
          <FreshLine iso={data.lastChecked}>Latest count</FreshLine>
        </div>
        <div className="w4-hero-chips">
          {c.ticker && <span className="ticker-chip big">${c.ticker}</span>}
          <span className="cat-chip">{c.category || "Channel"}</span>
          {typeof c.rank === "number" && (
            <span className="cat-chip">Rank #{c.rank} on the index</span>
          )}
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
      </section>

      {/* The channel's market standing, in the coin position:
          the coin and trade block stands right after the
          identity, before the videos (channel page wave). */}
      {mstate.state === "market" ? (
        <div className="vm-quiet w4-state">
          <p className="w4-state-line">
            <span className="live-dot" aria-hidden="true" />{" "}
            <strong>Market live on Predict</strong>
          </p>
          <p className="vm-small w4-state-sub">
            A market on this channel is open on Predict now.
          </p>
          <p style={{ margin: 0 }}>
            <Link href={`/predict#market-${mstate.market.id}`} className="beat-quiet-action">
              See the market
            </Link>
          </p>
        </div>
      ) : mstate.state === "basket" ? (
        <div className="vm-quiet w4-state">
          <p className="w4-state-line">
            <strong>In the {mstate.format.name} group</strong>
          </p>
          <p className="vm-small w4-state-sub">
            {mstate.market
              ? `This channel stands in the ${mstate.format.name} group, and that group has a market live on Predict now.`
              : `This channel stands in the ${mstate.format.name} group, the group with a coin of its own.`}
          </p>
          <p style={{ margin: 0 }}>
            <Link href={`/format/${mstate.format.slug}`} className="beat-quiet-action">
              See the group
            </Link>
          </p>
        </div>
      ) : (
        <div className="vm-quiet w4-state">
          <h2 className="vm-cardtitle" style={{ margin: "0 0 6px" }}>No market yet</h2>
          <p className="vm-small" style={{ margin: "0 0 8px", color: "var(--ink-quiet)" }}>
            No market runs on this channel yet. Breakout alerts
            carry watched channels that start moving fast.
          </p>
          <div style={{ marginBottom: 10 }}>
            <StarToggle channelId={c.channelId} name={c.name} size={20} label="Watch this channel" />
          </div>
          <SignupForm source="channel" compact />
        </div>
      )}

      {/* The unborn coin's quiet panel: one line and the test
          coin door, no fold, no hypothetical price picture
          (pass B4; spec 2.4). */}
      <div className="vm-quiet w4-quiet-coin">
        <p className="vm-small w4-quiet-line">
          This channel's coin has not launched yet. Practice on
          the test coin meanwhile.
        </p>
        <Link href="/test" className="beat-quiet-action">
          Try the test coin
        </Link>
      </div>

      <W4Fold
        name="The lock, in full"
        summary="10 in every 100 held 6 months, then freed monthly"
      >
        <div className="w4-fold-rows">
          <div className="w4-fold-row"><span>Fee inside every trade</span><b className="num">2%</b></div>
          <div className="w4-fold-row"><span>Paid to the creator</span><b className="num">1% of every trade</b></div>
          <div className="w4-fold-row"><span>Paid to ViewMint</span><b className="num">1% of every trade</b></div>
          <div className="w4-fold-row"><span>Creator token allocation</span><b>The creator gets 10 out of every 100 coins</b></div>
          <div className="w4-fold-row"><span>Creator lock</span><b>The creator's coins stay locked for 6 months, then come out a little each month for a year</b></div>
          <div className="w4-fold-row"><span>Total supply</span><b>There are 1,000,000,000 coins in all</b></div>
          <div className="w4-fold-row"><span>Sold on the curve</span><b>8 out of 10 are for sale</b></div>
          <div className="w4-fold-row"><span>Graduation</span><b>When 85 SOL is collected, the coin grows up</b></div>
          <div className="w4-fold-row"><span>Early buyer guard</span><b>In the first 15 minutes, no one person can buy more than 1 out of every 100 coins. Selling is never limited.</b></div>
        </div>
        <p style={{ marginTop: 10 }}>
          The creator is paid at the moment of each trade. Views
          never set the price.
        </p>
      </W4Fold>

      {/* Videos lead the body (channel page wave, Dec 6,
          2026): the top three as compact rows, the rest
          under See more videos. */}
      {videoRows.length > 0 && (
        <section className="w4-videos">
          <h2 className="vm-sectionhead">Videos</h2>

          {leadVideos.map((v) => (
            <VideoRow key={v.id} v={v} channelName={c.name} />
          ))}

          {restVideos.length > 0 && (
            <details className="w4-more">
              <summary className="w4-more-head">
                <span className="w4-more-name">See more videos</span>
                <span className="w4-more-count">
                  {restVideos.length} more
                </span>
                <span className="w4-fold-chevron" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </span>
              </summary>
              <div className="w4-more-body">
                {restVideos.map((v) => (
                  <VideoRow key={v.id} v={v} channelName={c.name} />
                ))}
              </div>
            </details>
          )}

          <p className="vm-small" style={{ margin: "12px 0 0" }}>
            <a
              href={`https://youtube.com/channel/${c.channelId}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Watch on YouTube ↗
            </a>
          </p>
        </section>
      )}

      {/* The gains block: three tiles and the chart, compact. */}
      <section className="vm-card w4-panel">
        <ChannelGains
          movement={mv}
          series={gainSeries}
          topVideoViews={c.topVideo ? c.topVideo.views : null}
        />
      </section>

      {/* The health block (Index wave, Dec 6, 2026; the
          founder's settling): the opened channel page
          carries the health score WITH its band word and
          one plain line of meaning under the gauge. The
          band words never appear on the board rows. In the
          channel page wave the whole block moved here,
          above Formats this channel runs. */}
      <section className="w4-statband" aria-label="Channel numbers">
        <div className="w4-band-cell">
          <span className="vm-micro w4-fig-label">Health</span>
          {healthKnown ? (
            <span className="w4-band-figure">
              <span className="vm-wow-panel num">{c.health.toFixed(2)}</span>
              <span className="w4-band-word">{healthWord(c.health)}</span>
            </span>
          ) : (
            <span className="w4-notcounted">Not counted yet</span>
          )}
        </div>
        <div className="w4-band-cell">
          <span className="vm-micro w4-fig-label">A typical video pulls</span>
          <span className="vm-wow-panel num w4-band-bright">{fmt(c.medianViews)}</span>
        </div>
        <div className="w4-band-cell">
          <span className="vm-micro w4-fig-label">People following</span>
          {subsKnown ? (
            <span className="vm-wow-panel num">{fmt(c.subscribers)}</span>
          ) : (
            <span className="w4-notcounted">Not counted yet</span>
          )}
        </div>
      </section>

      <div className="w4-gauge-wrap">
        <HealthZoneGauge health={c.health} known={healthKnown} />
        {healthKnown && per100 !== null && (
          <p className="vm-small w4-health-meaning">
            For every 100 subscribers, this channel's latest videos
            pull about {per100} views.
          </p>
        )}
      </div>

      {c.formats && c.formats.length > 0 && (
        <section className="vm-card w4-panel">
          <h2 className="vm-sectionhead" style={{ margin: "0 0 12px" }}>Formats this channel runs</h2>
          {c.formats.map((f) => (
            <div className="w4-format-row" key={f.name}>
              <span className="w4-format-name">
                <Link href={formatSlugByName[f.name] ? `/format/${formatSlugByName[f.name]}` : "/formats"}>
                  {formatDisplayName(f.name)}
                </Link>{" "}
                {f.stage && (
                  <span className={`badge ${f.stage}`}>
                    {f.stage.charAt(0).toUpperCase() + f.stage.slice(1)}
                  </span>
                )}
              </span>
              <span className="vm-small w4-format-fig">
                <span className="w4-nowrap">{fmt(f.channelCount)} channels</span>
                {" · "}
                <span className="w4-nowrap">{fmt(f.combinedViews)} combined views</span>
              </span>
            </div>
          ))}
          <p className="vm-small" style={{ color: "var(--ink-quiet)", margin: "12px 0 0" }}>
            A format is one video idea that lots of channels use.
          </p>
        </section>
      )}

      <p style={{ margin: "26px 0 0" }}>
        <Link href={`/claim?channel=${c.channelId}`} className="beat-quiet-action">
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
