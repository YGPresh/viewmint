import Link from "next/link";
import data from "../../data/channels.json";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import { allFormats, allStyleBaskets } from "../../lib/formats";

// ViewMint Rooms (Dec 4, 2026): the announcement page for the
// creator side of the house. It promises nothing but the shape of
// the thing and the one action that already works today, claiming
// a channel to hold a founding seat. The two founding rooms stand
// with the same counts the Format Index publishes, read from the
// same snapshot, so the numbers here can never drift from the
// numbers there. No opening date is named anywhere on this page,
// because none has been set.

export const metadata = {
  title: "Rooms · ViewMint",
  description:
    "ViewMint Rooms are coming: creators in the same format gathered in one room, with the format's real numbers on the wall. Claim your channel to hold a founding seat.",
  openGraph: {
    title: "Rooms · ViewMint",
    description:
      "Creators in the same format, gathered in one room, with the format's real numbers on the wall.",
    images: ["/og-share.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Rooms · ViewMint",
    description:
      "Creators in the same format, gathered in one room, with the format's real numbers on the wall.",
    images: ["/og-share.png"],
  },
};

// The same compact figure the Format Index prints, so a room card
// and a format card always show the same number the same way.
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

function RoomCard({ room }) {
  return (
    <Link href={`/format/${room.slug}`} className="room-card">
      <span className="room-card-name">{room.name}</span>
      <span className="room-card-figures">
        <b className="num">{compact(room.channel_count)}</b> channels ·{" "}
        <b className="num">{compact(room.combined_views)}</b> combined
        views · <b className="num">{compact(room.combined_daily_views)}</b>{" "}
        views a day
      </span>
      <span className="room-card-open">See the format</span>
    </Link>
  );
}

export default function RoomsPage() {
  const documentary = allFormats(data).find(
    (f) => f.slug === "documentary-story"
  );
  const bodycam = allStyleBaskets(data).find(
    (b) => b.slug === "bodycam-led-documentary"
  );
  const founding = [documentary, bodycam].filter(Boolean);

  return (
    <main className="wrap">
      <SiteHead />

      <h1 className="section-title">ViewMint Rooms</h1>
      <p className="section-sub">
        Creators in the same format, gathered in one room, with the
        format's real numbers on the wall.
      </p>

      <div className="panel guide section">
        <h2 className="panel-title">What a room holds</h2>
        <ul className="rooms-holds">
          <li>
            The measured creators of the format, standing together in
            one place.
          </li>
          <li>
            Who is climbing, read from the same numbers the market
            trades on.
          </li>
          <li>Which titles are pulling this week.</li>
          <li>A door to propose markets on what the room sees coming.</li>
          <li>
            Collab partners wearing the same format in other countries.
          </li>
        </ul>
      </div>

      <div className="panel guide section">
        <h2 className="panel-title">The founding rooms</h2>
        <p>
          Two rooms stand first, because their crowds already stand.
          Their counts below are the counts the Format Index
          publishes, measured from the channels inside them.
        </p>
        <div className="rooms-grid">
          {founding.map((room) => (
            <RoomCard key={room.slug} room={room} />
          ))}
        </div>
      </div>

      <div className="panel guide section">
        <h2 className="panel-title">Hold a founding seat</h2>
        <p>
          The rooms open after the launch stands. Founding seats are
          recorded from claims starting now, so the creators who
          claim today are the first members their room ever has.
        </p>
        <p className="cta-row">
          <Link href="/claim" className="cta">
            Claim your channel to hold a founding seat
          </Link>
        </p>
      </div>

      <SiteFoot />
    </main>
  );
}
