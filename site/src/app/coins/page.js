import Link from "next/link";
import data from "../../data/channels.json";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import FormatCover from "../../components/FormatCover";
import FormatTrade from "../../components/FormatTrade";
import CoinFacts from "../../components/CoinFacts";
import SurfaceCoach from "../../components/SurfaceCoach";
import { allFormats, stageName } from "../../lib/formats";

// The Coins surface (Redesign Plan v2, R9): a feature page for
// the one coin that stands today, the Documentary Story format
// coin on Devnet — its cover, its three facts read from the
// chain (price, coins sold, graduation in plain words), its
// basket stats, and its trade entry, the same trade panel the
// format page carries. The page speaks about test mode in one
// voice, once: the strip under the title. Nothing is padded
// with invented coins or coming soon rows.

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

export default function CoinsPage() {
  const coined = allFormats(data).filter((f) => f.coin);
  const lead = coined[0];

  return (
    <main className="wrap">
      <SiteHead active="coins" />

      <h1 className="section-title">Coins</h1>
      <p className="section-sub">
        There is one coin today, and this page is its home. People
        buying and selling set its price, never the views.
      </p>
      <div className="panel guide guide-strip">
        One coin so far. Test mode — no real money.
      </div>

      {lead && (
        <section className="coin-lead">
          <FormatCover
            slug={lead.slug}
            name={lead.name}
            label={lead.label}
            kind={lead.kind}
            title
            className="coin-lead-cover"
          />
          <div className="coin-lead-head">
            <h2 className="coin-lead-name">{lead.name} coin</h2>
            <span className="coin-lead-badges">
              {lead.stage && (
                <span className={`badge ${lead.stage}`}>{stageName(lead.stage)}</span>
              )}
              <span className="badge climb">On the test chain</span>
            </span>
          </div>

          <CoinFacts coinData={lead.coin} />

          <div className="stat-grid">
            <div className="stat-box">
              <div className="k">Format</div>
              <div className="v" style={{ fontSize: 19 }}>
                <Link href={`/format/${lead.slug}`}>{lead.name}</Link>
              </div>
            </div>
            <div className="stat-box">
              <div className="k">Channels running this format</div>
              <div className="v num">{fmt(lead.channel_count)}</div>
            </div>
            <div className="stat-box">
              <div className="k">Combined views</div>
              <div className="v num">{fmt(lead.combined_views)}</div>
            </div>
            <div className="stat-box">
              <div className="k">Views per day</div>
              <div className="v num">
                {typeof lead.combined_daily_views !== "number" ||
                lead.combined_daily_views < 0
                  ? "Measuring"
                  : fmt(lead.combined_daily_views)}
              </div>
              <div className="s">
                {typeof lead.combined_daily_views !== "number" ||
                lead.combined_daily_views < 0
                  ? "Still measuring — not counted yet"
                  : "Counted by watching how fast views grow"}
              </div>
            </div>
          </div>

          <div className="panel coin-trade-panel trade-panel">
            <h2 className="panel-title">Trade this coin</h2>
            <FormatTrade coinData={lead.coin} formatName={lead.name} factsAbove />
          </div>

        </section>
      )}

      <SurfaceCoach surface="coins" />
      <SiteFoot />
    </main>
  );
}
