import Link from "next/link";
import { notFound } from "next/navigation";
import data from "../../../data/channels.json";
import SiteHead, { SiteFoot } from "../../../components/SiteHead";
import FormatIcon from "../../../components/FormatIcon";
import FormatCover from "../../../components/FormatCover";
import FreshLine from "../../../components/FreshLine";
import MemberRows from "../../../components/MemberRows";
import { IndexChart } from "../../../components/Sparkline";
import CountUp from "../../../components/CountUp";
import FormatTrade from "../../../components/FormatTrade";
import GrowFill from "../../../components/GrowFill";
import BackLink from "../../../components/BackLink";
import { allFormats, findFormat, formatDisplayName, rankMembers, stageName } from "../../../lib/formats";

// One page per format, shaped like a channel page: the format at the
// top with its own icon, its combined numbers, the channels inside
// it ranked with their real measured rows, and its coin standing on
// the page where one exists. Everything reads from the same
// published snapshot as the rest of the site.

export function generateStaticParams() {
  return allFormats(data).map((f) => ({ slug: f.slug }));
}

export function generateMetadata({ params }) {
  const f = findFormat(data, params.slug);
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

// Index figures keep one decimal where the move is fractional:
// a level of 183.1 after a soft day, 1,525.8 for a giant.
const fmtIdx = (n) =>
  n === null || n === undefined
    ? "…"
    : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(n);

// The cover's drawn figure, in the same compact dress the Format
// Index cards use, so a format's combined views read identically
// wherever its cover stands.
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

export default function FormatPage({ params }) {
  const f = findFormat(data, params.slug);
  if (!f) notFound();

  // The basket that carries this group, where the engine has named
  // one: the same format, standing as a basket with its own page.
  const basketTwin = (data.baskets || []).find((b) =>
    (b.group_keys || []).some((k) => {
      const g = (data.formats || []).find((x) => x.key === k);
      return g && g.label && f.name.endsWith(g.label);
    })
  );

  const movers = rankMembers(f.channels)
    .filter((m) => m.gain24h !== null && m.gain24h !== undefined && m.gain24h > 0)
    .slice(0, 5);
  const maxGain = movers.length > 0 ? movers[0].gain24h : 0;

  return (
    <main className="wrap">
      <SiteHead active="formats" />

      <BackLink href="/formats" label="Back to formats" />

      <FormatCover
        slug={f.slug}
        name={f.name}
        label={f.label}
        kind={f.kind}
        className="format-banner"
        members={rankMembers(f.channels).slice(0, 5)}
        memberTotal={f.channels.length}
        figure={compactViews(f.combined_views)}
        figureLabel="combined views"
      />

      <div className="format-head">
        <FormatIcon slug={f.slug} name={f.name} label={f.label} kind={f.kind} stage={f.stage} size={56} />
        <div className="format-head-main">
          <h1 className="section-title" style={{ margin: 0 }}>
            {f.name}
          </h1>
          <div className="format-head-badges">
            {f.stage && (
              <span className={`badge ${f.stage}`}>{stageName(f.stage)}</span>
            )}
            <span className="cat-chip">
              {f.kind === "basket"
                ? "Named basket"
                : f.kind === "style"
                  ? "Style format"
                  : f.kind === "pattern"
                    ? "Pattern format"
                    : "Title pattern"}
            </span>
            {(f.styles || []).map((s) => (
              <span className="cat-chip" key={s}>
                Also a style: {formatDisplayName(s)}
              </span>
            ))}
            {f.coin && (
              <span className="badge climb">On the test chain</span>
            )}
          </div>
        </div>
      </div>

      {f.recipe && <p className="section-sub" style={{ marginTop: 14 }}>{f.recipe}</p>}
      {!f.recipe && f.examples && f.examples.length > 0 && (
        <p className="section-sub" style={{ marginTop: 14 }}>
          Seen in titles like: {f.examples.join(" · ")}
        </p>
      )}
      {basketTwin && f.kind !== "basket" && (
        <p className="section-sub">
          This format also stands as a named basket:{" "}
          <Link href={`/format/${basketTwin.id}`}>{basketTwin.name}</Link>.
        </p>
      )}

      <FreshLine iso={data.lastChecked}>
        Same numbers as the rest of the site
      </FreshLine>

      <div className="stat-grid">
        <div className="stat-box">
          <div className="k">Channels in this format</div>
          <div className="v">{fmt(f.channel_count)}</div>
        </div>
        <div className="stat-box">
          <div className="k">Combined views</div>
          <div
            className="v"
            style={{ color: "var(--accent-bright)", fontSize: 26 }}
          >
            <CountUp value={f.combined_views} />
          </div>
        </div>
        <div className="stat-box">
          <div className="k">Views per day</div>
          {/* A negative figure is impossible: a window artefact,
              shown as the measuring state, never as a number. */}
          <div className="v">
            {typeof f.combined_daily_views !== "number" ||
            f.combined_daily_views < 0
              ? "Measuring"
              : fmt(f.combined_daily_views)}
          </div>
          <div className="s">
            {typeof f.combined_daily_views !== "number" ||
            f.combined_daily_views < 0
              ? "Still measuring: we are still counting how fast this format's views grow each day"
              : "Counted by watching how fast views grow"}
          </div>
        </div>
        {f.index && (
          <div className="stat-box">
            <div className="k">Index</div>
            <div className="v">{fmtIdx(f.index.value)}</div>
            <div className="s">
              {f.index.changePct === null ||
              f.index.changePct === undefined
                ? `Counting started ${f.index.baseDate}. The graduation line stands at 1,000.`
                : `${f.index.changePoints > 0 ? "+" : ""}${fmtIdx(f.index.changePoints)} points · ${f.index.changePct > 0 ? "+" : ""}${f.index.changePct.toFixed(1)}% today · ${f.index.graduated ? "past the graduation line at 1,000" : "climbing toward the graduation line at 1,000"}`}
            </div>
          </div>
        )}
      </div>
      {f.index && f.index.series && f.index.series.length >= 1 && (
        <div className="panel section">
          <h2 className="panel-title">The index, day by day</h2>
          <IndexChart series={f.index.series} name={f.name} />
          <p className="chart-caption">
            The index is this basket's views per day in hundreds:
            a level of 1,000 means 100,000 views a day, and the
            dashed line at 1,000 is the graduation line a basket
            climbs to on real numbers.
          </p>
          <div className="index-day-list">
            {f.index.series.map((p) => (
              <div className="index-day-row" key={p.date}>
                <span className="index-day-date">{p.date}</span>
                <span className="index-day-value num">
                  {fmtIdx(p.value)}
                </span>
                <span className="index-day-views num">
                  {typeof p.dailyViews === "number"
                    ? `${fmt(p.dailyViews)} views per day`
                    : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="health-note">
        Health is a score: a channel's latest 8 videos' average
        views, divided by its subscribers. Where a channel has no
        health score yet, its top video's views divided by its
        subscribers stands in as the ratio.
      </p>

      {movers.length > 0 && (
        <div className="panel section">
          <h2 className="panel-title">Moving now</h2>
          {movers.map((m) => (
            <div className="gain-row" key={m.channel_id}>
              <span className="gain-name">
                {m.onBoard ? (
                  <Link href={`/channel/${m.channel_id}`}>{m.name}</Link>
                ) : (
                  m.name
                )}
              </span>
              <span className="gain-bar">
                <GrowFill
                  className="gain-bar-fill"
                  pct={maxGain > 0 ? Math.max((m.gain24h / maxGain) * 100, 2) : 0}
                />
              </span>
              <span className="gain-value">+{fmt(m.gain24h)} top video in 24h</span>
            </div>
          ))}
          <p className="chart-caption">
            The bars show views gained by each channel's top video
            in the last 24 hours. The longest bar is the biggest
            gain.
          </p>
        </div>
      )}

      {f.kind === "basket" &&
        (f.coin ? (
          <div className="panel section trade-panel">
            <h2 className="panel-title">The {f.name} coin</h2>
            <p style={{ color: "var(--muted)", fontSize: 15, margin: "0 0 14px" }}>
              This kind of video has a coin for practice. The
              creators' share of every trade collects in the locked
              Format Contributors Pool, shared under the split rule
              published after December 8. It is never house revenue.
            </p>
            <FormatTrade coinData={f.coin} formatName={f.name} />
          </div>
        ) : (
          <div className="panel section">
            <h2 className="panel-title">The {f.name} coin</h2>
            <p style={{ color: "var(--muted)", fontSize: 15, margin: 0 }}>
              No coin stands on this format yet. The format is tracked
              and measured, and its numbers above are real. A coin can
              stand here once one is created on the test chain.
            </p>
          </div>
        ))}

      <div className="panel section">
        <h2 className="panel-title">
          Channels running this format · {f.channels.length}
        </h2>
        <p className="health-gloss-note">
          1.0 is where videos outpull subscribers
        </p>
        <MemberRows members={f.channels} />
        <p style={{ color: "var(--muted)", fontSize: 14, margin: "12px 0 0" }}>
          Best first. Channels we track open here; the rest open on
          YouTube.
        </p>
      </div>

      <div className="panel guide section">
        <p style={{ margin: 0 }}>
          Did you make up this video idea?{" "}
          <Link href={`/claim?format=${f.slug}`}>Tell us here</Link>.
          It does not give you the shared money: the pool stays
          locked until the contributor split rule is published after
          December 8.
        </p>
      </div>

      <SiteFoot />
    </main>
  );
}
