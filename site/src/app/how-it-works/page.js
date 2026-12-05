import Link from "next/link";
import SiteHead, { SiteFoot } from "../../components/SiteHead";

// How It Works: the simple version, kept short on purpose. The full
// terms live on the terms page and are the text a user accepts at
// the trade tick.

export const metadata = {
  title: "How it works · ViewMint",
  description:
    "ViewMint in one short read: channels and formats become coins, views are measured and shown, and buyers and sellers alone set the price.",
};

export default function HowItWorksPage() {
  return (
    <main className="wrap">
      <SiteHead active="how" />

      <h1 className="section-title">How ViewMint works</h1>
      <p className="section-sub">
        ViewMint is the market where channels and formats trade as
        coins. That is the whole idea, and everything else is
        explained on this page.
      </p>

      <div className="panel guide">
        <h2 className="panel-title">The short version</h2>
        <div className="stat-row">
          <span className="k">What trades</span>
          <span className="v">One coin per channel, one coin per format</span>
        </div>
        <div className="stat-row">
          <span className="k">What the numbers are</span>
          <span className="v">Views and subscribers, measured by our engine</span>
        </div>
        <div className="stat-row">
          <span className="k">What sets the price</span>
          <span className="v">Buyers and sellers alone, never the views</span>
        </div>
        <div className="stat-row">
          <span className="k">The fee inside every trade</span>
          <span className="v">2%: 1% to the creator, 1% to ViewMint</span>
        </div>
        <div className="stat-row">
          <span className="k">Where your money sits</span>
          <span className="v">In your own wallet. ViewMint never holds it</span>
        </div>
        <div className="stat-row">
          <span className="k">What Health means</span>
          <span className="v">
            A channel's latest 8 videos' average views, divided by
            its subscribers. Above 1, its videos pull more views
            than it has subscribers
          </span>
        </div>
        <div className="stat-row">
          <span className="k">Where we are today</span>
          <span className="v">Right now: practice only, with fake money</span>
        </div>
      </div>

      <div className="panel section" id="health" style={{ scrollMarginTop: 96 }}>
        <h2 className="panel-title">Health, counted plainly</h2>
        <p style={{ fontSize: 15, margin: "0 0 12px" }}>
          A channel's health is its latest 8 videos' average
          views, divided by its subscribers. We recount it at
          every check, so it moves as the channel moves. Every
          score falls in one of four bands:
        </p>
        <div className="stat-row">
          <span className="k">Weak, below 0.5</span>
          <span className="v">
            The latest videos average fewer views than half the
            subscriber count
          </span>
        </div>
        <div className="stat-row">
          <span className="k">Fair, 0.5 to 1</span>
          <span className="v">
            The latest videos average between half the subscriber
            count and the full count
          </span>
        </div>
        <div className="stat-row">
          <span className="k">Strong, 1 to 3</span>
          <span className="v">
            The average latest video pulls more views than the
            channel has subscribers, up to three times over
          </span>
        </div>
        <div className="stat-row">
          <span className="k">Flying, 3 and above</span>
          <span className="v">
            The average latest video pulls at least three times
            the subscriber count in views
          </span>
        </div>
      </div>

      <div className="panel section">
        <h2 className="panel-title">What the numbers are</h2>
        <p style={{ fontSize: 15, margin: 0 }}>
          We watch YouTube channels and count the views their videos
          really get. A channel that pulls views far beyond its size
          stands out on the index, and a format that many channels run
          at once stands out on the Format Index.
        </p>
      </div>

      <div className="panel section">
        <h2 className="panel-title">The coin</h2>
        <p style={{ fontSize: 15, margin: 0 }}>
          Each channel and each format can carry a coin. You buy and
          sell the coin from your own wallet.
        </p>
      </div>

      <div className="panel section">
        <h2 className="panel-title">The creators' share</h2>
        <p style={{ fontSize: 15, margin: 0 }}>
          For a group coin, the creators' share is kept safe until we
          say how it is shared. A channel coin pays its solo owner.
        </p>
      </div>

      <div className="panel section">
        <h2 className="panel-title">The fee split</h2>
        <div className="fee-grid three">
          <div className="fee-box">
            <div className="k">Total fee</div>
            <div className="v">2%</div>
          </div>
          <div className="fee-box">
            <div className="k">To the creator</div>
            <div className="v">1%</div>
          </div>
          <div className="fee-box">
            <div className="k">To ViewMint</div>
            <div className="v">1%</div>
          </div>
        </div>
      </div>

      <div className="panel section">
        <h2 className="panel-title">The risk</h2>
        <p style={{ fontSize: 15, margin: 0 }}>
          Nothing here is a promise of profit. A coin price can fall
          as fast as it rises, and a channel's past views do not
          promise its future. The full terms, including the risk
          section, are on the{" "}
          <Link href="/terms">terms page</Link>, and trading asks you
          to accept them first.
        </p>
      </div>

      <div className="cta-row">
        <Link href="/" className="cta">
          See the index
        </Link>
        <Link href="/formats" className="ghost" style={{ display: "inline-flex", alignItems: "center" }}>
          See the formats
        </Link>
        <Link href="/test" className="ghost" style={{ display: "inline-flex", alignItems: "center" }}>
          Try test trading
        </Link>
      </div>

      <SiteFoot />
    </main>
  );
}
