import Link from "next/link";
import data from "../../data/channels.json";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import FormatCover from "../../components/FormatCover";
import FormatTrade from "../../components/FormatTrade";
import CoinFacts from "../../components/CoinFacts";
import CoinBelow from "../../components/CoinBelow";
import "../leap-coins.css";
import { allFormats, allStyleBaskets, stageName } from "../../lib/formats";

// The Coins surface (Redesign Plan v2, R9): a feature page for
// the coins that stand on Devnet, the Documentary Story format
// coin first — its cover, its three facts read from the chain
// (price, coins sold, graduation in plain words), its basket
// stats, and its trade entry, the same trade panel the format
// page carries. Every other coin that stands is listed whole
// under the feature, each row opening its own coin page. The
// page speaks about test mode in one voice, once: the strip
// under the title. Nothing is padded with invented coins or
// coming soon rows.

export const metadata = {
  title: "Coins · ViewMint",
  description:
    "Every ViewMint coin that exists, with live prices read from the chain. Views measure momentum; buyers and sellers alone set the price.",
  openGraph: {
    title: "Coins · ViewMint",
    description:
      "Every ViewMint coin that exists, with live prices read from the chain.",
    images: ["/og-share.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Coins · ViewMint",
    description:
      "Every ViewMint coin that exists, with live prices read from the chain.",
    images: ["/og-share.png"],
  },
};

const fmt = (n) =>
  n === null || n === undefined ? "…" : new Intl.NumberFormat("en-US").format(n);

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

export default function CoinsPage() {
  const coined = [
    ...allFormats(data).filter((f) => f.coin),
    ...allStyleBaskets(data).filter((b) => b.coin),
  ];
  const lead = coined[0];

  return (
    <main className="wrap leap-coins">
      <SiteHead active="coins" />

      <h1 className="section-title">Coins</h1>
      <p className="section-sub">{coined.length} {coined.length === 1 ? "coin" : "coins"} today — their home. Buying and selling set their price, never views. Test mode, no real money.</p>

      {lead && (
        <section className="coin-lead">
          <FormatCover
            slug={lead.slug}
            name={lead.name}
            label={lead.label}
            kind={lead.kind}
            className="coin-lead-cover"
          />
          <div className="coin-lead-head">
            <h2 className="coin-lead-name">{lead.name} coin</h2>
            <span className="coin-lead-badges">
              {lead.stage && (
                <span className={`badge ${lead.stage}`}>{stageName(lead.stage)}</span>
              )}
              <span className="badge climb">On the test network</span>
            </span>
          </div>
          <p className="vm-small coin-pill-note">{lead.stage ? `${stageName(lead.stage)} stage · ` : ""}Trades with test money on the test network — no real money moves.</p>

          <CoinFacts coinData={lead.coin} />

          {/* The coin page order (Dec 7, 2026, item 21,
              the one screen trade view): identity head,
              the one stat lane, the price line at a compact
              height, then the trade panel immediately, so
              the chart and the panel stand together inside
              one phone screen with no scroll between them.
              Nothing full height sits between the chart and
              the panel: the growth rides inside the lane,
              and the four format tiles stand below the
              panel. The chart mounts here as its own block;
              the panel's CoinBelow below carries the history
              only, and the two share one chain read. */}

          <CoinBelow
            coinPda={lead.coin.coin_pda}
            programId={lead.coin.program}
            showChart
            chartOnly
          />

          <div className="panel coin-trade-panel trade-panel vm-money">
            <h2 className="panel-title">Trade this coin</h2>
            <FormatTrade coinData={lead.coin} formatName={lead.name} factsAbove />
          </div>

          <div className="coin-stats-row">
            <div className="coin-stat-tile">
              <div className="k">Format</div>
              <div className="v coin-stat-name">
                <Link href={`/format/${lead.slug}`}>{lead.name}</Link>
              </div>
            </div>
            <div className="coin-stat-tile">
              <div className="k">Channels</div>
              <div className="v num">{fmt(lead.channel_count)}</div>
            </div>
            <div className="coin-stat-tile">
              <div className="k">Combined views</div>
              <div className="v num">{compact(lead.combined_views)}</div>
            </div>
            <div className="coin-stat-tile">
              <div className="k">Views per day</div>
              <div className="v num">
                {typeof lead.combined_daily_views !== "number" ||
                lead.combined_daily_views < 0
                  ? "Not counted yet"
                  : compact(lead.combined_daily_views)}
              </div>
            </div>
          </div>



        </section>
      )}

      {coined.length > 1 && (
        <section style={{ marginTop: 28 }}>
          <h2 className="section-title">All coins</h2>
          <div className="coins-table">
            <div className="coins-row coins-head">
              <span>Coin</span>
              <span>Channels</span>
              <span>Combined views</span>
              <span>Views per day</span>
              <span></span>
            </div>
            {coined.map((f) => (
              <Link key={f.slug} href={`/format/${f.slug}`} className="coins-row">
                <span className="coins-coin">{f.name} coin</span>
                <span className="num">{fmt(f.channel_count)}</span>
                <span className="num">{compact(f.combined_views)}</span>
                <span className="num">
                  {typeof f.combined_daily_views !== "number" ||
                  f.combined_daily_views < 0
                    ? "Not counted yet"
                    : compact(f.combined_daily_views)}
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <SiteFoot />
    </main>
  );
}
