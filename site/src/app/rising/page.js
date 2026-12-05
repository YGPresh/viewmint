import data from "../../data/channels.json";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import BackLink from "../../components/BackLink";
import ChannelAvatar from "../../components/ChannelAvatar";
import HealthMark from "../../components/HealthMark";

// Rising now: the discovery layer (launch wave, Dec 4, 2026).
// These are channels the engine has caught and measured — radar
// candidates whose numbers were verified fresh through the
// official API, and the birth watch's kept babies — that are not
// on the board yet. A channel leaves this page the day it joins
// the board. Every figure here is measured; nothing is estimated,
// and a figure the engine has not measured reads as not measured
// yet, never as a blank dressed as a number.

export const metadata = {
  title: "Rising now · ViewMint",
  description:
    "Channels the ViewMint engine is watching: measured, verified, not yet on the board.",
  openGraph: {
    title: "Rising now · ViewMint",
    description:
      "Channels the ViewMint engine is watching: measured, verified, not yet on the board.",
    images: ["/og-share.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Rising now · ViewMint",
    images: ["/og-share.png"],
  },
};

const fmt = (n) =>
  n === null || n === undefined
    ? null
    : new Intl.NumberFormat("en-US").format(n);

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function startedLabel(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function Stat({ label, value }) {
  return (
    <span className="member-stat">
      <b className="num">{value === null ? "Not measured yet" : value}</b>
      <small>{label}</small>
    </span>
  );
}

export default function RisingPage() {
  const rising = data.rising || [];
  return (
    <main className="wrap">
      <SiteHead active="index" />

      <BackLink href="/" label="Back to the index" />

      <section className="section-lg" style={{ marginTop: 10 }}>
        <h1 className="t-title section-head">Rising now</h1>
        <p className="section-sub">
          Channels the engine is watching. Measured, not yet on the
          board.
        </p>
        <p className="health-gloss-note">
          1.0 is where videos outpull subscribers
        </p>

        {rising.length === 0 ? (
          <p className="empty-note">
            Nothing is sitting in the watch layer right now. The
            engine sweeps daily, and what it catches lands here
            first.
          </p>
        ) : (
          <div className="member-rows">
            {rising.map((c, i) => {
              const subsKnown =
                typeof c.subscribers === "number" && c.subscribers > 0;
              const healthKnown =
                subsKnown && typeof c.health === "number";
              const started = startedLabel(c.publishedAt);
              return (
                <div className="member-row" key={c.channelId}>
                  <span className="rank">{i + 1}</span>
                  <ChannelAvatar
                    src={c.avatarUrl}
                    name={c.name}
                    size={40}
                  />
                  <div className="member-main">
                    <div className="member-name">
                      <a className="card-link" href={c.url}>
                        {c.name} ↗
                      </a>
                      <span className="cat-chip">
                        {c.source === "birth"
                          ? "Birth watch"
                          : "Radar catch"}
                      </span>
                    </div>
                    <div className="member-health">
                      <HealthMark
                        health={c.health}
                        known={healthKnown}
                        variant="row"
                        gloss={false}
                      />
                    </div>
                  </div>
                  <div className="member-stats">
                    <Stat
                      label="Subscribers"
                      value={fmt(c.subscribers)}
                    />
                    <Stat label="Avg views" value={fmt(c.avgViews)} />
                    <Stat label="Channel started" value={started} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <p className="note">
          These numbers are public. A channel joins the board when
          its count is verified and its videos outpull its
          subscribers.
        </p>
      </section>

      <SiteFoot />
    </main>
  );
}
