import Link from "next/link";
import { notFound } from "next/navigation";
import data from "../../../data/channels.json";
import SiteHead, { SiteFoot } from "../../../components/SiteHead";
import FormatCover from "../../../components/FormatCover";
import FreshLine from "../../../components/FreshLine";
import MemberRows from "../../../components/MemberRows";
import { IndexChart } from "../../../components/Sparkline";
import CountUp from "../../../components/CountUp";
import FormatTrade from "../../../components/FormatTrade";
import GrowFill from "../../../components/GrowFill";
import BackLink from "../../../components/BackLink";
import W4Fold from "../../../components/W4Fold";
import "../../leap-coins.css";
import "../../leap-w4.css";
import { allFormats, allStyleBaskets, findAnyFormat, formatDisplayName, rankMembers, stageName } from "../../../lib/formats";

// The format page, rebuilt in Visual Rebuild Wave 4
// (design pass B5, spec 2.5, teardown 1.5 + 4.4 + 6.1,
// findings 15, 20, 41):
//
//   - Hero order corrected (finding 15): the format's name
//     at Page title FIRST, its job in one Small line, then
//     THE LEVEL at Wow hero with its meaning in Small
//     directly under it, and COUNTED TOGETHER over the
//     combined views. No figure on the hero stands unnamed.
//   - The Index recipe folds under the level; the counted
//     line stands under the hero in the standing freshness
//     dress.
//   - Moving now: the top five bars at true proportional
//     widths inside ONE shared panel, rows 56px, figure and
//     label never jammed; the rest behind their fold.
//   - The chart takes the chart doctrine: under three points
//     it renders as the stat form, never a one-dot box.
//   - Members: compact number-led cards, the first eight
//     standing, the counted door after them, the sort door
//     at the list's head beside the count.
//   - The redundant dead icon box is dead (finding 41, Wave
//     3 began it): the cover hugs its art at its standing
//     height and no second icon box stands on the page.
//   - SPREAD and the stage pills carry their meaning plainly
//     where they stand, in Small beside the pill.
//   - Where the coin is live, the trade panel stands on
//     money ground untouched (its logic is never dressed by
//     this wave), and the lock fold stands under it inside
//     the panel's own below-fold set (CoinBelow, Wave 3).

export function generateStaticParams() {
  return [
    ...allFormats(data).map((f) => ({ slug: f.slug })),
    ...allStyleBaskets(data).map((b) => ({ slug: b.slug })),
  ];
}

export function generateMetadata({ params }) {
  const f = findAnyFormat(data, params.slug);
  if (!f) return { title: "Format · ViewMint" };
  const title = `${f.name} format · ViewMint`;
  const description = `${f.name} on ViewMint: ${f.channel_count} channels, ${new Intl.NumberFormat("en-US").format(f.combined_views || 0)} combined views. Views measure momentum; buyers and sellers alone set the price.`;
  return {
    title,
    description,
    openGraph: { title, description, images: ["/og-share.png"], type: "website" },
    twitter: { card: "summary_large_image", title, description, images: ["/og-share.png"] },
  };
}

const fmt = (n) =>
  n === null || n === undefined ? "…" : new Intl.NumberFormat("en-US").format(n);

const fmtIdx = (n) =>
  n === null || n === undefined
    ? "…"
    : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(n);

const compactViews = (n) => {
  if (n === null || n === undefined) return "…";
  const trim = (v) => {
    const r = Math.round(v * 10) / 10;
    return Number.isInteger(r) ? `${r}` : r.toFixed(1);
  };
  if (Math.abs(n) >= 1000000) return `${trim(n / 1000000)}M`;
  if (Math.abs(n) >= 1000) return `${trim(n / 1000)}K`;
  return `${n}`;
};

const STAGE_MEANINGS = {
  spark: "A first video breaking out",
  climb: "Rising fast",
  spread: "Many channels running the same idea",
  wave: "A million views a day across the group",
  forming: "New, and still taking shape",
};

const KIND_NAMES = {
  basket: "Named group",
  style: "Style format",
  pattern: "Pattern format",
};

function MoverRow({ m, maxGain }) {
  return (
    <div className="w4-mover-row">
      <span className="w4-mover-name">
        {m.onBoard ? <Link href={`/channel/${m.channel_id}`}>{m.name}</Link> : m.name}
      </span>
      <span className="w4-mover-bottom">
        <span className="w4-mover-bar">
          <GrowFill
            className="w4-mover-fill"
            pct={maxGain > 0 ? Math.max((m.gain24h / maxGain) * 100, 2) : 0}
          />
        </span>
        <span className="w4-mover-value">
          <b className="num">+{fmt(m.gain24h)}</b>
          <span className="vm-small w4-mover-unit">top video in 24h</span>
        </span>
      </span>
    </div>
  );
}

export default function FormatPage({ params }) {
  const f = findAnyFormat(data, params.slug);
  if (!f) notFound();

  const basketTwin = (data.baskets || []).find((b) =>
    (b.group_keys || []).some((k) => {
      const g = (data.formats || []).find((x) => x.key === k);
      return g && g.label && f.name.endsWith(g.label);
    })
  );

  // Moving now, ranked by the gain itself (the old list rode
  // the health ranking, so the "longest bar" was not always
  // the biggest gain it claimed to be).
  const moversAll = rankMembers(f.channels)
    .filter((m) => m.gain24h !== null && m.gain24h !== undefined && m.gain24h > 0)
    .sort((a, b) => b.gain24h - a.gain24h);
  const movers = moversAll.slice(0, 5);
  const moversRest = moversAll.slice(5);
  const maxGain = moversAll.length > 0 ? moversAll[0].gain24h : 0;

  const jobLine = f.recipe
    ? f.recipe.split(/(?<=\.)\s+/)[0]
    : f.examples && f.examples.length > 0
      ? `Seen in titles like: ${f.examples.join(" · ")}`
      : null;

  const series = (f.index && f.index.series) || [];
  const dailyViewsBad =
    typeof f.combined_daily_views !== "number" || f.combined_daily_views < 0;

  return (
    <main className="wrap leap-coins w4">
      <SiteHead active="formats" />

      <BackLink href="/formats" label="Back to formats" />

      {/* The hero: name first, then the level. */}
      <section className="vm-hero w4-fhero">
        <h1 className="vm-pagetitle w4-fhero-name">{f.name}</h1>
        {jobLine && <p className="vm-small w4-fhero-job">{jobLine}</p>}
        <div className="w4-fhero-pills">
          {f.stage && (
            <span className="w4-pill-line">
              <span className={`badge ${f.stage}`}>{stageName(f.stage)}</span>
              <span className="vm-small w4-pill-meaning">{STAGE_MEANINGS[f.stage] || ""}</span>
            </span>
          )}
          <span className="w4-pill-line">
            <span className="cat-chip">
              {f.kind === "basket"
                ? "Named group"
                : f.kind === "style" || f.kind === "style-basket"
                  ? "Style format"
                  : f.kind === "pattern"
                    ? "Pattern format"
                    : "Title pattern"}
            </span>
          </span>
          {(f.styles || []).map((s) => (
            <span className="cat-chip" key={s}>
              Also a style: {formatDisplayName(s)}
            </span>
          ))}
          {f.coin && (
            <span className="w4-pill-line">
              <span className="badge climb">On the test network</span>
              <span className="vm-small w4-pill-meaning">
                This format's coin trades with test money
              </span>
            </span>
          )}
        </div>

        {f.index ? (
          <div className="w4-fhero-level">
            <span className="vm-micro w4-fig-label">The level</span>
            <span className="vm-wow-hero num w4-fhero-value">{fmtIdx(f.index.value)}</span>
            <span className="vm-small w4-fhero-meaning">
              views a day, in hundreds ·{" "}
              {f.index.graduated ? "past the 1,000 graduation line" : "climbing toward the 1,000 line"}
              {f.index.changePct !== null && f.index.changePct !== undefined && (
                <>
                  {" · "}
                  {f.index.changePoints > 0 ? "+" : ""}
                  {fmtIdx(f.index.changePoints)} points · {f.index.changePct > 0 ? "+" : ""}
                  {f.index.changePct.toFixed(1)}% today
                </>
              )}
            </span>
          </div>
        ) : (
          <div className="w4-fhero-level">
            <span className="vm-micro w4-fig-label">The level</span>
            <span className="w4-notcounted">Still being counted</span>
            <span className="vm-small w4-fhero-meaning">
              views a day, in hundreds · counted once enough days stand
            </span>
          </div>
        )}

        <div className="w4-fhero-counted">
          <span className="vm-micro w4-fig-label">Counted together</span>
          <span className="vm-wow-panel num w4-fhero-combined">
            <CountUp value={f.combined_views} />
          </span>
          <span className="vm-small w4-fhero-meaning">
            combined views across {fmt(f.channel_count)}{" "}
            {f.channel_count === 1 ? "channel" : "channels"}
            {!dailyViewsBad && (
              <>
                {" · "}
                <span className="w4-nowrap">{fmt(f.combined_daily_views)} views per day</span>
              </>
            )}
          </span>
        </div>
      </section>

      <FreshLine iso={data.lastChecked}>
        Latest count
      </FreshLine>

      {/* Rebuild Wave 1 (Dec 6, 2026): the "How this Index is
          counted" recipe fold is gone from this page — the
          counting recipe's one home is How It Works, and the
          level's meaning stands in its own line in the hero. */}

      {basketTwin && f.kind !== "basket" && (
        <p className="vm-small" style={{ margin: "14px 0 0", color: "var(--ink-quiet)" }}>
          This format also stands as a named group:{" "}
          <Link href={`/format/${basketTwin.id}`}>{basketTwin.name}</Link>.
        </p>
      )}

      {/* The cover, hugging its art: one picture for the page,
          at its standing height, no second icon box. */}
      <div className="w4-cover">
        <FormatCover
          slug={f.slug}
          name={f.name}
          label={f.label}
          kind={f.kind}
          className="format-banner"
          members={rankMembers(f.channels).slice(0, 5)}
          memberTotal={f.channels.length}
        />
      </div>

      {movers.length > 0 && (
        <section className="vm-card w4-panel">
          <h2 className="vm-sectionhead" style={{ margin: "0 0 12px" }}>Moving now</h2>
          <div className="w4-shared">
            {movers.map((m) => (
              <MoverRow key={m.channel_id} m={m} maxGain={maxGain} />
            ))}
          </div>
          {moversRest.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <W4Fold
                name="Moving now"
                summary={`${moversAll.length} channels moving · top +${fmt(maxGain)} in 24h`}
              >
                <div className="w4-shared w4-shared-fold">
                  {moversRest.map((m) => (
                    <MoverRow key={m.channel_id} m={m} maxGain={maxGain} />
                  ))}
                </div>
              </W4Fold>
            </div>
          )}
        </section>
      )}

      {(f.kind === "basket" || f.kind === "style-basket") &&
        (f.coin ? (
          <section className="vm-money w4-panel">
            <h2 className="vm-sectionhead" style={{ margin: "0 0 8px" }}>The {f.name} coin</h2>
            <p className="vm-small" style={{ color: "var(--ink-quiet)", margin: "0 0 14px" }}>
              This kind of video has a coin that trades with test
              money. The creators' share of every trade collects
              in the locked Format Contributors Pool, shared under
              the split rule published after December 8. It is
              never house revenue.
            </p>
            <FormatTrade coinData={f.coin} formatName={f.name} />
          </section>
        ) : (
          <section className="vm-quiet w4-panel">
            <h2 className="vm-sectionhead" style={{ margin: "0 0 8px" }}>The {f.name} coin</h2>
            <p className="vm-small" style={{ color: "var(--ink-quiet)", margin: 0 }}>
              No coin stands on this format yet. Its numbers
              above are real. A coin can stand here once one is
              created on the test network.
            </p>
          </section>
        ))}

      {f.index && series.length >= 1 && (
        <section className="vm-card w4-panel">
          <h2 className="vm-sectionhead" style={{ margin: "0 0 12px" }}>The index, day by day</h2>
          {series.length >= 3 ? (
            <>
              <p className="vm-micro w4-chart-line">
                Every counted day
              </p>
              <IndexChart series={series} name={f.name} />
            </>
          ) : (
            <div className="w4-chart-stat">
              <span className="vm-micro w4-fig-label">Latest level</span>
              <span className="vm-wow-row num" style={{ color: "var(--seed-bright)" }}>
                {fmtIdx(series[series.length - 1].value)}
              </span>
              <span className="vm-small w4-note" style={{ margin: 0 }}>
                Counting started {f.index.baseDate || series[0].date}. The
                line draws once three counted days stand; a chart
                with fewer points would argue against the number
                it stands beside.
              </span>
            </div>
          )}
          <div className="w4-shared" style={{ marginTop: 12 }}>
            {series.map((p) => (
              <div className="w4-day-row" key={p.date}>
                <span className="vm-small">{p.date}</span>
                <span className="num w4-day-value">{fmtIdx(p.value)}</span>
                <span className="vm-small w4-day-views">
                  {typeof p.dailyViews === "number" ? (
                    <span className="w4-nowrap">{fmt(p.dailyViews)} views per day</span>
                  ) : (
                    ""
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="vm-card w4-panel">
        <h2 className="vm-sectionhead" style={{ margin: "0 0 12px" }}>
          Channels running this format
        </h2>
        <MemberRows members={f.channels} />
        <p className="vm-small" style={{ color: "var(--ink-quiet)", margin: "12px 0 0" }}>
          Channels on the board open here; the rest open on YouTube.
        </p>
      </section>

      <div className="vm-quiet w4-panel">
        <p className="vm-small" style={{ margin: 0 }}>
          Did you make up this video idea?{" "}
          <Link href={`/claim?format=${f.slug}`}>Tell us here</Link>.
          It does not give you the shared money.
        </p>
      </div>

      <SiteFoot />
    </main>
  );
}
