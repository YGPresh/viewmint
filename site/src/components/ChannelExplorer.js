"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ChannelAvatar from "./ChannelAvatar";
import { SpeedLine } from "./Sparkline";
import WordTrunc from "./WordTrunc";

// The Index board (REBUILT by the Index wave, Dec 6, 2026,
// on the founder's crowned preview seven): the page frame is
// a head line (the Index title and ONE sort button), a sub
// line naming the gain window once, one compact summary
// strip (channels tracked, joined today, breakout videos),
// then the rows, nothing else. No teaching text, no folds,
// no segmented health gauge apparatus — the health ranking
// still orders the board by default, under its stranger
// name "Pound for pound", and the band words live only on
// the opened channel page, never on a row.
//
// The row (crowned geometry): picture first, the avatar
// large (46px) and centred on the row height, a soft
// vertical margin hairline fencing the picture column from
// the text column. Line 1 is the channel name on ONE line —
// it yields at a word edge with an ellipsis (WordTrunc) and
// the ticker chip at the right never moves. Line 2 is the
// facts line: the channel's relative entry time from the
// engine's first-seen record, then subscribers, then the
// gain bare (only when a real counted gain exists — when
// none exists the piece is simply absent), then average
// views. Line 3 is the speed line (Sparkline.js SpeedLine:
// recorded speed only, coloured stretch by stretch) and the
// play button: an emerald circle, 28px, owning a protected
// column at the row's right edge that no text and no chart
// ever enters; it opens the channel's top video on YouTube.
//
// The filter sheet stands behind the one button (Wave 5B's
// standing pattern): category and sort are a draft inside
// the sheet until Apply; the search line stays visible under
// the title row and the sheet never touches it. The board
// is capped at twelve rows; the rest wait behind the
// counted door.
//
// Sort honesty (Wave 5B, kept): the row shows the figure
// the standing sort ranks by. Under Fastest this hour the
// facts line's gain piece is the hourly figure and the sub
// line names the last hour; under the other sorts it is the
// 24h gain and the sub line names the last 24 hours. The
// hourly figure is the engine's own speed where it stands,
// and its gain1h where speed was never stored.

const TABS = ["All", "True Crime & Mystery", "AI & Tech", "Gaming & Culture", "Nature & Auto", "Business"];

const SORTS = [
  ["health", "Pound for pound"],
  ["movers", "Top movers, 24h"],
  ["speed", "Fastest this hour"],
];

const FIRST_BATCH = 12;
const NEXT_BATCH = 20;

const compact = (n) => {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`;
  return `${n}`;
};

// The hourly figure a channel ranks and reads by under the
// speed sort: the engine's stored speed, else its own last
// hour's gain. Null when neither stands.
function hourlyOf(c) {
  if (typeof c.movement?.speed === "number") return c.movement.speed;
  if (typeof c.movement?.gain1h === "number") return c.movement.gain1h;
  return null;
}

// The channel's entry into the counted record, in the
// preview's own words: "4min ago", "5h ago", "2d ago". From
// the firstSeen the data build reads out of the engine's
// first-seen store; a channel with no record carries none.
function relEntry(firstSeen) {
  if (!firstSeen) return null;
  const secs = Math.max(0, Math.floor(Date.now() / 1000) - firstSeen);
  if (secs < 3600) return `${Math.max(1, Math.floor(secs / 60))}min ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

export default function ChannelExplorer({ channels, lastChecked }) {
  const [tab, setTab] = useState("All");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("health");
  const [visible, setVisible] = useState(FIRST_BATCH);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState({ tab: "All", sort: "health" });

  const matches = (c, t, q) => {
    if (t !== "All" && c.category !== t) return false;
    if (q && !c.name.toLowerCase().includes(q)) return false;
    return true;
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = channels.filter((c) => matches(c, tab, q));
    if (sort === "health") return filtered;
    const key =
      sort === "movers" ? (c) => c.movement?.gain24h : (c) => hourlyOf(c);
    return [...filtered].sort((a, b) => {
      const av = key(a);
      const bv = key(b);
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      return bv - av;
    });
  }, [channels, tab, query, sort]);

  // The summary strip's counted figures, all from the
  // recorded files: the board's size, how many channels
  // entered the record on the last check's own day, and how
  // many carry a breakout video.
  const joinedToday = useMemo(() => {
    if (!lastChecked) return 0;
    const d = new Date(lastChecked);
    if (Number.isNaN(d.getTime())) return 0;
    const dayKey = (x) =>
      `${x.getUTCFullYear()}-${x.getUTCMonth()}-${x.getUTCDate()}`;
    const target = dayKey(d);
    return channels.filter(
      (c) => c.firstSeen && dayKey(new Date(c.firstSeen * 1000)) === target
    ).length;
  }, [channels, lastChecked]);
  const breakouts = useMemo(
    () =>
      channels.filter((c) =>
        (c.flags || []).some((f) => f.toLowerCase().includes("breakout"))
      ).length,
    [channels]
  );

  // A new search, filter or sort starts the board at its
  // first batch again.
  useEffect(() => {
    setVisible(FIRST_BATCH);
  }, [tab, query, sort]);

  // Escape closes the sheet without applying the draft.
  useEffect(() => {
    if (!sheetOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  const q = query.trim().toLowerCase();
  const tabCount = (t) => channels.filter((c) => matches(c, t, q)).length;
  const draftCount = channels.filter((c) => matches(c, draft.tab, q)).length;
  const sortLabel = (SORTS.find(([v]) => v === sort) || [])[1] || "";
  const filtering = tab !== "All" || q !== "";

  function openSheet() {
    setDraft({ tab, sort });
    setSheetOpen(true);
  }
  function applySheet() {
    setTab(draft.tab);
    setSort(draft.sort);
    setSheetOpen(false);
  }
  function clearSheet() {
    setDraft({ tab: "All", sort: "health" });
  }
  function clearAll() {
    setTab("All");
    setQuery("");
  }
  function openVideo(e, c) {
    e.preventDefault();
    e.stopPropagation();
    if (c.topVideo && c.topVideo.id) {
      window.open(
        `https://www.youtube.com/watch?v=${c.topVideo.id}`,
        "_blank",
        "noopener"
      );
    }
  }

  const rows = shown.slice(0, visible);
  const remaining = shown.length - rows.length;

  return (
    <div className="board">
      {/* The head line: the Index title and the ONE sort
          button. The button carries the standing sort's
          plain name and opens the sheet; a badge rides it
          only while a category filter stands. */}
      <div className="idx-head-row">
        <h2 className="idx-title">The ViewMint Index</h2>
      </div>

      {/* The search line stays visible (Wave 5B standing
          law), one slim line under the title row. */}
      <div className="idx-search-row">
        <span className="w5b-search">
          <svg
            className="w5b-search-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.8-3.8" />
          </svg>
          <input
            className="w5b-search-input"
            type="search"
            placeholder="Search channels"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search channels"
          />
        </span>
      </div>

      {/* The sub line names the gain window once; while
          filtering it reports the shown count instead. The
          ONE sort button rides this line's right end: the
          standing title is longer than the preview's one
          word, and the button never squeezes it onto a
          second line. */}
      <div className="idx-sub-row">
        <p className="idx-sub">
          {filtering
            ? `${shown.length} of ${channels.length} channels`
            : `${channels.length} channels · gains in the last ${
                sort === "speed" ? "hour" : "24h"
              }`}
        </p>
        <button
          type="button"
          className="idx-sort-btn"
          onClick={openSheet}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
        >
          <span>Sort · {sortLabel}</span>
          {tab !== "All" && <span className="idx-sort-badge num">1</span>}
        </button>
      </div>

      {/* The summary strip: three compact tiles, counted
          figures only. */}
      <div className="idx-strip">
        <div className="idx-strip-tile">
          <span className="idx-strip-v num">{channels.length}</span>
          <span className="idx-strip-k">Channels tracked</span>
        </div>
        <div className="idx-strip-tile">
          <span className="idx-strip-v num">{joinedToday}</span>
          <span className="idx-strip-k">Joined today</span>
        </div>
        <div className="idx-strip-tile">
          <span className="idx-strip-v num">{breakouts}</span>
          <span className="idx-strip-k">Breakout videos</span>
        </div>
      </div>

      {sheetOpen && (
        <div
          className="w5b-sheet-backdrop"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="w5b-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Filter and sort channels"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w5b-sheet-head">
              <span className="vm-sectionhead">Filters</span>
              <button
                type="button"
                className="w5b-sheet-close"
                onClick={() => setSheetOpen(false)}
                aria-label="Close filters"
              >
                ×
              </button>
            </div>
            <div className="w5b-sheet-body">
              <div className="w5b-filter-group">
                <p className="vm-micro w5b-filter-group-label">Category</p>
                <div className="w5b-chip-row">
                  {TABS.map((t) => {
                    const n = tabCount(t);
                    const zero = n === 0 && draft.tab !== t;
                    return (
                      <button
                        key={t}
                        type="button"
                        className={`w5b-chip${draft.tab === t ? " on" : ""}${zero ? " is-zero" : ""}`}
                        onClick={() => setDraft({ ...draft, tab: t })}
                        aria-pressed={draft.tab === t}
                        disabled={zero}
                      >
                        {t}{" "}
                        <span className="vm-micro w5b-chip-count num">{n}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="w5b-filter-group">
                <p className="vm-micro w5b-filter-group-label">Sort by</p>
                <div className="w5b-chip-row">
                  {SORTS.map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      className={`w5b-chip${draft.sort === v ? " on" : ""}`}
                      onClick={() => setDraft({ ...draft, sort: v })}
                      aria-pressed={draft.sort === v}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="w5b-sheet-foot">
              <button
                type="button"
                className="w5b-filter-clear"
                onClick={clearSheet}
              >
                Clear all
              </button>
              <button
                type="button"
                className="w5b-filter-apply"
                onClick={applySheet}
              >
                Show {draftCount} channels
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="idx-rows">
        {shown.length === 0 && (
          <div className="vm-quiet w5b-empty">
            <span className="w5b-empty-art" aria-hidden="true">Vm</span>
            <div className="w5b-empty-main">
              <p className="vm-small w5b-empty-line">
                No channel matches that search and those filters
              </p>
              <button
                type="button"
                className="w5b-empty-btn"
                onClick={clearAll}
              >
                Clear search and filters
              </button>
            </div>
          </div>
        )}
        {rows.map((c) => {
          // Zero stored subscribers means the engine's read
          // failed: the count is unknown and renders as
          // nothing, never as a zero (R6, kept).
          const subsKnown =
            typeof c.subscribers === "number" && c.subscribers > 0;
          const avgKnown =
            typeof c.avgViews === "number" && c.avgViews > 0;
          // The facts line's gain piece is the figure the
          // standing sort ranks by (sort honesty, kept): the
          // hourly figure under Fastest this hour, the 24h
          // gain otherwise. Absent when no counted gain
          // exists — never an invented figure.
          const gainValue =
            sort === "speed" ? hourlyOf(c) : c.movement?.gain24h;
          const facts = [];
          const entry = relEntry(c.firstSeen);
          if (entry) facts.push({ key: "t", text: entry, cls: "idx-fact-time" });
          if (subsKnown)
            facts.push({
              key: "s",
              text: `${compact(c.subscribers)} subs`,
              cls: "idx-fact-subs",
            });
          if (gainValue !== null && gainValue !== undefined)
            facts.push({
              key: "g",
              text:
                gainValue < 0
                  ? `-${compact(Math.abs(gainValue))}`
                  : `+${compact(gainValue)}`,
              cls: "idx-fact-gain",
            });
          if (avgKnown)
            facts.push({
              key: "a",
              text: `${compact(c.avgViews)} avg`,
              cls: "idx-fact-avg",
            });
          return (
            <article className="idx-row" key={c.channelId}>
              <Link
                className="idx-main"
                href={`/channel/${c.channelId}`}
                data-channel-name={c.name}
              >
                <span className="idx-pic">
                  <ChannelAvatar src={c.avatarUrl} name={c.name} size={46} />
                </span>
                <span className="idx-body">
                  <span className="idx-line1">
                    <WordTrunc className="idx-name" text={c.name} />
                    {c.ticker && (
                      <span className="idx-ticker">${c.ticker}</span>
                    )}
                  </span>
                  <span className="idx-facts">
                    {facts.map((f, i) => (
                      <span key={f.key} className="idx-fact">
                        {i > 0 && <span className="idx-sep">·</span>}
                        <span className={f.cls}>{f.text}</span>
                      </span>
                    ))}
                  </span>
                  <span className="idx-chartrow">
                    <SpeedLine channel={c} />
                  </span>
                </span>
              </Link>
              {c.topVideo && c.topVideo.id && (
                <button
                  type="button"
                  className="idx-play"
                  onClick={(e) => openVideo(e, c)}
                  aria-label={`Watch ${c.name}'s top video on YouTube`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="12"
                    height="12"
                    fill="#ffffff"
                    aria-hidden="true"
                  >
                    <path d="M8 5.5v13l11-6.5z" />
                  </svg>
                </button>
              )}
            </article>
          );
        })}
      </div>

      {/* The counted door (spec 2.1): it reports the next
          batch and the true size of the set being browsed
          before the tap. */}
      {remaining > 0 && (
        <button
          type="button"
          className="w5b-more-door"
          onClick={() =>
            setVisible((v) => Math.min(v + NEXT_BATCH, shown.length))
          }
        >
          Show {Math.min(NEXT_BATCH, remaining)} more channels ·{" "}
          {shown.length} on the board
        </button>
      )}
      {/* A row figure under zero never stands naked (Dec 5,
          2026): the number stays true, and this one line under
          the board names the cause whenever a shown row
          carries one. */}
      {rows.some(
        (c) => typeof c.movement?.gain24h === "number" && c.movement.gain24h < 0
      ) && (
        <p style={{ color: "var(--muted)", fontSize: 13, margin: "10px 2px 0" }}>
          YouTube sometimes takes back a few views when it clears
          out plays it does not trust, so a figure here can read a
          little under zero.
        </p>
      )}
      {filtering && shown.length > 0 && (
        <p className="w5b-board-clearline">
          <button type="button" className="w5b-text-btn" onClick={clearAll}>
            Clear search and filters
          </button>
        </p>
      )}
    </div>
  );
}
