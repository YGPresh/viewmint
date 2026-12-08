import Link from "next/link";
import data from "../../data/channels.json";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import W5bFold from "../../components/W5bFold";
import RoomMembers from "../../components/RoomMembers";
import { allFormats, allStyleBaskets, rankMembers } from "../../lib/formats";
import "../leap-w5b.css";

// ViewMint Rooms (Dec 4, 2026): the announcement page for the
// creator side of the house. It promises nothing but the shape of
// the thing and the one action that already works today, claiming
// a channel to hold a founding seat. The two founding rooms stand
// with the same counts the Format Index publishes, read from the
// same snapshot, so the numbers here can never drift from the
// numbers there. No opening date is named anywhere on this page,
// because none has been set.
//
// Visual Rebuild Wave 5B (Dec 6, 2026; pass B7, spec 2.8,
// teardown 1.8 — gently): the rooms stand as the rooms, with
// their real counts. The placeholder shape the free roam
// found — the page repeating its own announcement as its
// body — is gone: the announcement bar stands slim at the
// page head (the global bar, in its Dec 5 dress), and the
// body is the founding rooms themselves. The leading room
// stands in hero dress with its Index level at Wow hero;
// every room card carries its stat band (channels, combined
// views, views per day), with its member list behind the
// counted door inside the card (density pass, Dec 6). The
// founding seat button is rebuilt to the button laws: full
// width of its panel, one line, never tall, never wrapping.
// "What a room holds" stands as one line with its five items
// folded under it. The founding seat's full terms stand in
// their fold. Section rhythm tightens from 48px to 32px.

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

// The Index level in the Format Index's own form, so a room
// card and a format card always print the same level the
// same way. A room whose index record carries no level yet
// (an empty record) prints no level at all — never a
// placeholder figure standing in its place.
const fmtIndex = (v) =>
  v === null || v === undefined
    ? null
    : new Intl.NumberFormat("en-US", {
        maximumFractionDigits: 1,
      }).format(v);

function RoomStatBand({ room }) {
  return (
    <div
      className="vm-statband w5b-room-band"
      role="group"
      aria-label={`${room.name} in numbers`}
    >
      <div className="w5b-room-cell">
        <span className="vm-micro w5b-room-k">Channels</span>
        <span className="vm-wow-row num">{compact(room.channel_count)}</span>
      </div>
      <div className="w5b-room-cell">
        <span className="vm-micro w5b-room-k">Combined views</span>
        <span className="vm-wow-row num">{compact(room.combined_views)}</span>
      </div>
      <div className="w5b-room-cell">
        <span className="vm-micro w5b-room-k">Views per day</span>
        <span className="vm-wow-row num">
          {compact(room.combined_daily_views)}
        </span>
      </div>
    </div>
  );
}

function RoomDoors({ room }) {
  return (
    <div className="w5b-room-doors">
      <Link href={`/claim?format=${room.slug}`} className="w5b-seat-btn">
        Claim a founding seat in this room
      </Link>
      <Link href={`/format/${room.slug}`} className="w5b-room-open">
        See the format
      </Link>
    </div>
  );
}

function roomMembers(room) {
  return rankMembers(room.channels || []).map((m) => ({
    channel_id: m.channel_id,
    name: m.name,
    avatarUrl: m.avatarUrl,
    health: typeof m.health === "number" ? m.health : null,
    onBoard: Boolean(m.onBoard),
  }));
}

function RoomCard({ room, hero = false }) {
  const idx = room.index;
  const level = idx ? fmtIndex(idx.value) : null;
  const members = roomMembers(room);
  const body = (
    <>
      <span className="vm-micro w5b-room-eyebrow">Founding room</span>
      <span className={hero ? "vm-pagetitle w5b-room-name" : "vm-sectionhead w5b-room-name"}>
        {room.name}
      </span>
      {level !== null ? (
        <span className="w5b-room-index">
          <span className="vm-micro w5b-room-k">The level</span>
          <span
            className={`${hero ? "vm-wow-hero" : "vm-wow-row"} num w5b-room-level`}
          >
            {level}
          </span>
          {typeof idx.changePct === "number" && (
            <span
              className={`w5b-room-change ${idx.changePct > 0 ? "up" : idx.changePct < 0 ? "down" : ""}`}
            >
              {idx.changePct > 0 ? "+" : ""}
              {idx.changePct.toFixed(1)}% today
            </span>
          )}
        </span>
      ) : (
        <span className="vm-small w5b-room-nolevel">
          Its Index level is not counted yet. The room's channels
          and their views stand below.
        </span>
      )}
      <RoomStatBand room={room} />
      <RoomDoors room={room} />
      <RoomMembers members={members} roomName={room.name} />
    </>
  );
  return hero ? (
    <section className="vm-hero w5b-room-card is-hero">{body}</section>
  ) : (
    <section className="vm-card w5b-room-card">{body}</section>
  );
}

export default function RoomsPage() {
  // The two founding rooms, named in the open (Wave C,
  // 2026-12-05): Documentary Story and Bodycam Led Documentary.
  // Each is found by its published slug, and by its plain name as
  // a second road, so a drift in either the slug or the name
  // alone can never silently empty this page again: the page
  // names both rooms and prints their live counts, drawn from
  // the same published group data the Format Index uses.
  const documentary = allFormats(data).find(
    (f) => f.slug === "documentary-story" || f.name === "Documentary Story"
  );
  const bodycam = allStyleBaskets(data).find(
    (b) =>
      b.slug === "bodycam-led-documentary" ||
      b.name === "Bodycam Led Documentary"
  );
  const founding = [documentary, bodycam].filter(Boolean);
  // The hero room is the leading founding room: the one whose
  // Index level stands (pass B7 — the level says whether the
  // room is alive, and it leads).
  const heroRoom =
    founding.find((r) => r.index && typeof r.index.value === "number") ||
    founding[0];
  const rest = founding.filter((r) => r !== heroRoom);

  return (
    <main className="wrap w5b w5b-page w5b-rooms">
      <SiteHead />

      <h1 className="vm-pagetitle w5b-page-title">ViewMint Rooms</h1>
      <p className="section-sub">
        Creators in the same format, gathered in one room, with the
        format's real numbers on the wall. Two rooms come first,
        because their creators are already here in number.
      </p>

      {heroRoom && <RoomCard room={heroRoom} hero />}
      {rest.map((room) => (
        <RoomCard key={room.slug} room={room} />
      ))}

      <section className="vm-quiet w5b-rooms-panel">
        <h2 className="vm-sectionhead">What a room holds</h2>
        <p className="vm-small w5b-holds-line">
          The creators, the climbers and the week's biggest titles,
          in one place.
        </p>
        <W5bFold
          className="w5b-holds-fold"
          name="Everything a room holds"
          summary="five things, standing together"
        >
          <ul className="w5b-holds-list">
            <li>
              The creators in this format, standing together in one
              place
            </li>
            <li>
              Who is climbing, on the same numbers the market trades
              on
            </li>
            <li>The video titles pulling the most views this week</li>
            <li>
              A way to propose a market on what the room sees coming
            </li>
            <li>
              Partners in other countries who make the same kind of
              video, for working together
            </li>
          </ul>
        </W5bFold>
      </section>

      <section className="w5b-rooms-panel">
        <W5bFold
          name="The founding seat"
          summary="claimed by claiming a channel in this room"
        >
          <p>
            The rooms are not open yet. Creators who claim now are
            recorded first, so they are the first members when
            their room opens.
          </p>
          <p>
            A founding seat is claimed by claiming a channel in
            this room: pick your channel on the claim page, prove
            it is yours, and accept the Creator Terms once — one
            acceptance covers Predict, coins, formats and the
            claim itself.
          </p>
          <p className="cta-row">
            <Link href="/claim" className="w5b-seat-btn">
              Claim a founding seat
            </Link>
          </p>
        </W5bFold>
      </section>

      <SiteFoot />
    </main>
  );
}
