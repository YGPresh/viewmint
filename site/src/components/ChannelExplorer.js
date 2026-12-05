"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ChannelAvatar from "./ChannelAvatar";
import HealthMark from "./HealthMark";

// The board (Redesign Plan v2, Movement 4 and R5; Wave 2,
// Dec 3, 2026): a market list, not a table squeezed into
// rows. Category tabs, a search box and a sort sit at the
// board's head in ordinary flow and scroll away with the
// page. They were sticky once, hiding on scroll down and
// returning on scroll up (R11), driven by a scroll handler
// in this file; Fix Wave 6c (Dec 3, night) removed the
// stickiness, the handler and the collapse for good: the
// toggling sticky head, blurred and changing height on
// every scroll direction change, was the board's scroll
// glitch on the phone (see globals.css, .board-head).
// Nothing between the slim site header and the rows is
// sticky now, and nothing on this page listens to scroll.
// Each row is ONE link and one tap target: avatar, name
// whole with subscribers and the channel's average views
// as its quiet second line, the ONE
// health component, and
// the 24h move as the row's hero number. Nothing tappable
// nests inside the row: the watchlist star lives on the
// channel page, the YouTube link lives on the channel page,
// and the Subscribers / Avg views / Top video stat grid
// lives on the channel page. Missing data renders quiet and
// says "Not counted yet" ONCE per row (Fix Wave 6): the
// health component owns the words when health is unknown
// and the sub line and move cell stay empty; when only the
// gain is missing, the move cell carries them — never in
// the type size of a real figure (R6). The health gloss
// prints under the first row only. Filtering and sorting
// behaviour is unchanged from the board this replaces.

const TABS = ["All", "True Crime & Mystery", "AI & Tech", "Gaming & Culture", "Nature & Auto", "Business"];

const compact = (n) => {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`;
  return `${n}`;
};

export default function ChannelExplorer({ channels }) {
  const [tab, setTab] = useState("All");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("health");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = channels.filter((c) => {
      if (tab !== "All" && c.category !== tab) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sort === "health") return filtered;
    const key =
      sort === "movers"
        ? (c) => c.movement?.gain24h
        : (c) => c.movement?.speed;
    return [...filtered].sort((a, b) => {
      const av = key(a);
      const bv = key(b);
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      return bv - av;
    });
  }, [channels, tab, query, sort]);

  return (
    <div className="board">
      <div className="board-head">
        <div className="controls">
          <div className="tabs" role="tablist" aria-label="Channel categories">
            {TABS.map((t) => (
              <button
                key={t}
                className={tab === t ? "tab active" : "tab"}
                onClick={() => setTab(t)}
                role="tab"
                aria-selected={tab === t}
              >
                {t}
              </button>
            ))}
          </div>
          <input
            className="search"
            type="search"
            placeholder="Search channels"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search channels"
          />
          <select
            className="search"
            style={{ maxWidth: 190 }}
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort channels"
          >
            <option value="health">Sort: Health</option>
            <option value="movers">Sort: Top movers, 24h</option>
            <option value="speed">Sort: Fastest this hour</option>
          </select>
        </div>
      </div>

      <div className="brows">
        {shown.length === 0 && (
          <p className="empty-note">No channel matches that search.</p>
        )}
        {shown.map((c, idx) => {
          // Zero stored subscribers means the engine's read
          // failed: the count is unknown, and the health
          // derived from it is unknown too. Neither renders
          // as a zero or a shout — both go quiet (R6).
          const subsKnown =
            typeof c.subscribers === "number" && c.subscribers > 0;
          // The average is the figure health is built from
          // (latest 8 videos' average views over subscribers);
          // it rides the sub line beside the subscribers
          // (Bami's ruling, Dec 4) so the data behind the
          // promise shows before the tap. A missing or zero
          // stored average is not counted: it adds nothing to
          // the line, never an invented figure.
          const avgKnown =
            typeof c.avgViews === "number" && c.avgViews > 0;
          const healthKnown = subsKnown && typeof c.health === "number";
          const gain = c.movement?.gain24h;
          return (
            <Link
              className="brow"
              key={c.channelId}
              href={`/channel/${c.channelId}`}
            >
              <ChannelAvatar src={c.avatarUrl} name={c.name} size={40} />
              <span className="brow-main">
                <span className="brow-name">
                  <span className="name-text">{c.name}</span>
                  {c.ticker && <span className="ticker-chip">${c.ticker}</span>}
                </span>
                <span className="brow-sub">
                  {/* Fix Wave 6: "Not counted yet" prints ONCE
                      per row. The health component owns the
                      words when health is unknown; the sub
                      line then says nothing, and the move cell
                      stays empty too — one quiet statement,
                      never two or three. The average joins the
                      subscribers on this line when it is
                      counted; when it is not, it adds nothing
                      here either, for the same once-only rule. */}
                  {subsKnown
                    ? `${compact(c.subscribers)} subscribers${
                        avgKnown ? ` · ${compact(c.avgViews)} avg views` : ""
                      }`
                    : ""}
                </span>
              </span>
              <span className="brow-health">
                <HealthMark
                  health={c.health}
                  known={healthKnown}
                  variant="row"
                  gloss={idx === 0}
                />
              </span>
              <span className="brow-move">
                {gain !== null && gain !== undefined ? (
                  <>
                    <span className="brow-move-v num">
                      {gain < 0 ? `▼ ${compact(gain)}` : `▲ +${compact(gain)}`}
                    </span>
                    <span className="brow-move-k">Top video in 24h</span>
                  </>
                ) : healthKnown ? (
                  <span className="brow-move-none">Not counted yet</span>
                ) : null}
              </span>
            </Link>
          );
        })}
      </div>
      {/* A row figure under zero never stands naked (Dec 5,
          2026): the number stays true, and this one line under
          the board names the cause whenever a shown row
          carries one. */}
      {shown.some(
        (c) => typeof c.movement?.gain24h === "number" && c.movement.gain24h < 0
      ) && (
        <p style={{ color: "var(--muted)", fontSize: 13, margin: "10px 2px 0" }}>
          YouTube sometimes takes back a few views when it clears
          out plays it does not trust, so a figure here can read a
          little under zero.
        </p>
      )}
    </div>
  );
}
