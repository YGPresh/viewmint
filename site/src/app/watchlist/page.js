import data from "../../data/channels.json";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import FreshLine from "../../components/FreshLine";
import WatchlistBoard from "../../components/WatchlistBoard";
import { allFormats } from "../../lib/formats";
import "../leap-w5b.css";

// The watchlist: channels a visitor starred, kept in their own
// browser, read against the same published snapshot as every
// other page. The server hands the board the snapshot's channels
// plus one member record per format member channel, so a starred
// channel the board does not carry can still show its measured
// numbers from the format pages.

export const metadata = {
  title: "Your watchlist · ViewMint",
  description:
    "The channels you starred on ViewMint, with their latest measured numbers. Kept in your browser, no account needed.",
  openGraph: {
    title: "Your watchlist · ViewMint",
    description:
      "The channels you starred on ViewMint, with their latest measured numbers.",
    images: ["/og-share.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Your watchlist · ViewMint",
    description:
      "The channels you starred on ViewMint, with their latest measured numbers.",
    images: ["/og-share.png"],
  },
};

export default function WatchlistPage() {
  const members = {};
  for (const f of allFormats(data)) {
    for (const m of f.channels || []) {
      if (m && m.channel_id && !members[m.channel_id]) {
        members[m.channel_id] = m;
      }
    }
  }
  return (
    <main className="wrap w5b w5b-page">
      <SiteHead active="" />

      {/* Fix Wave 6: the freshness line stands on the plain
          ground — its wrapper paints the page's solid ground
          over the body's emerald glow, so the line never
          prints washed out on the green wedge. */}
      <div className="wl-fresh">
        <FreshLine iso={data.lastChecked}>
          The channels you star, with their latest numbers
        </FreshLine>
      </div>

      <h1 className="section-title">Your watchlist</h1>

      <WatchlistBoard channels={data.channels || []} members={members} />

      <SiteFoot />
    </main>
  );
}
