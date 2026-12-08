"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import ChannelAvatar from "./ChannelAvatar";
import HealthMark from "./HealthMark";
import StarToggle from "./StarToggle";
import {
  subscribeWatchlist,
  getWatchlistSnapshot,
  getWatchlistServerSnapshot,
} from "../lib/watchlist";

// The watchlist page body. The starred IDs live in the visitor's
// browser; everything else on this page is read live from the
// same published snapshot the rest of the site reads, passed in
// by the server page: the board channels first, then the format
// member records for starred channels the board does not carry.
// A starred channel found in neither is shown by the name it was
// starred under, honestly marked as not currently measured, and
// never silently dropped. Rows order by the 24h gain, the
// biggest mover first, channels with no 24h read last.

const compact = (n) => {
  if (n === null || n === undefined) return null;
  if (Math.abs(n) >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`;
  return `${n}`;
};

function Stat({ label, value }) {
  const unknown = value === "Not counted yet";
  return (
    <span className="wl-stat">
      <b className={unknown ? "num stat-unknown" : "num"}>
        {value === null || value === undefined ? "…" : value}
      </b>
      <small>{label}</small>
    </span>
  );
}

export default function WatchlistBoard({ channels, members }) {
  const entries = useSyncExternalStore(
    subscribeWatchlist,
    getWatchlistSnapshot,
    getWatchlistServerSnapshot
  );
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const rows = useMemo(() => {
    const byId = new Map((channels || []).map((c) => [c.channelId, c]));
    const resolved = entries.map((e) => {
      const c = byId.get(e.id);
      if (c) {
        return {
          id: e.id,
          name: c.name,
          ticker: c.ticker,
          avatarUrl: c.avatarUrl,
          health: typeof c.health === "number" ? c.health : null,
          gain24h: c.movement?.gain24h ?? null,
          subscribers: c.subscribers,
          avgViews: c.avgViews,
          medianViews: c.medianViews,
          topVideoTitle: c.topVideo?.title || null,
          topVideoViews: c.topRecentVideoViews,
          href: `/channel/${c.channelId}`,
          external: false,
          measured: true,
        };
      }
      const m = (members || {})[e.id];
      if (m) {
        return {
          id: e.id,
          name: m.name,
          ticker: null,
          avatarUrl: m.avatarUrl,
          health: typeof m.health === "number" ? m.health : null,
          gain24h: m.gain24h ?? null,
          subscribers: m.subscribers,
          avgViews: m.avgViews,
          medianViews: m.medianViews,
          topVideoTitle: m.topVideo?.title || null,
          topVideoViews: m.topVideo?.views,
          href: `https://youtube.com/channel/${e.id}`,
          external: true,
          measured: true,
        };
      }
      return { id: e.id, name: e.name || "A starred channel", measured: false };
    });
    const gainOf = (r) =>
      r.measured && r.gain24h !== null && r.gain24h !== undefined
        ? r.gain24h
        : -Infinity;
    return resolved.sort((a, b) => gainOf(b) - gainOf(a));
  }, [entries, channels, members]);

  if (!mounted) {
    return <p className="empty-note">Reading your watchlist from this browser…</p>;
  }

  if (entries.length === 0) {
    // The one screenful empty pattern (spec 5.5; finding
    // 39): one mark, one plain line, one door, centred in
    // the space the list will take — not the 700px box for
    // three lines the roam found here.
    return (
      <div className="vm-quiet w5b-wl-empty">
        <span className="w5b-empty-art" aria-hidden="true">Vm</span>
        <p className="w5b-wl-empty-line">
          Nothing starred yet. Star any channel and it appears
          here with its latest numbers, biggest mover first.
          Your list lives in this browser only.
        </p>
        <Link href="/" className="cta w5b-wl-empty-door">
          Browse the index
        </Link>
      </div>
    );
  }

  return (
    <div className="wl-rows">
      {rows.map((r, idx) => {
        // Zero stored subscribers is a failed read: the count
        // and the health it feeds are unknown, never zero.
        const subsKnown =
          typeof r.subscribers === "number" && r.subscribers > 0;
        const healthKnown = subsKnown && typeof r.health === "number";
        return (
        <div className="wl-row" key={r.id}>
          <span className="wl-main">
            <ChannelAvatar src={r.avatarUrl} name={r.name} size={40} />
            <span className="wl-text">
              <span className="wl-name">
                {r.measured ? (
                  r.external ? (
                    <a className="card-link" href={r.href}>
                      {r.name} ↗
                    </a>
                  ) : (
                    <Link className="card-link" href={r.href}>
                      {r.name}
                    </Link>
                  )
                ) : (
                  r.name
                )}
                {r.ticker && <span className="ticker-chip">${r.ticker}</span>}
              </span>
              <span className="wl-top">
                {r.measured
                  ? r.topVideoTitle
                    ? `Top video: ${r.topVideoTitle}`
                    : "Top video not measured yet"
                  : "Not currently measured"}
              </span>
            </span>
          </span>
          {r.measured ? (
            <>
              <span className="health-cell">
                <span className="health-k">Health</span>
                <HealthMark
                  health={r.health}
                  known={healthKnown}
                  variant="row"
                  gloss={idx === 0}
                />
              </span>
              <span className="wl-gain">
                {r.gain24h !== null && r.gain24h !== undefined ? (
                  <>
                    <span className="move-chip">
                      {r.gain24h < 0
                        ? `▼ ${compact(r.gain24h)}`
                        : `▲ +${compact(r.gain24h)}`}
                    </span>
                    <span className="gain-k">Top video in 24h</span>
                  </>
                ) : (
                  <span className="gain-none">No 24h read yet</span>
                )}
              </span>
              <span className="wl-stats">
                {/* Fix Wave 6: "Not counted yet" prints once
                    per row — the health component owns the
                    words when health is unknown, so this stat
                    goes to its quiet placeholder instead. */}
                <Stat
                  label="Subscribers"
                  value={
                    subsKnown
                      ? compact(r.subscribers)
                      : healthKnown
                        ? "Not counted yet"
                        : null
                  }
                />
                <Stat label="Avg views" value={compact(r.avgViews)} />
                <Stat label="Median" value={compact(r.medianViews)} />
                <Stat label="Top video" value={compact(r.topVideoViews)} />
              </span>
            </>
          ) : (
            <span className="wl-unmeasured">
              This channel is not in the latest published snapshot.
              Its numbers return here if it is measured again.
            </span>
          )}
          <span className="wl-star">
            <StarToggle channelId={r.id} name={r.name} size={19} />
          </span>
        </div>
        );
      })}
      {/* A row figure under zero never stands naked (Dec 5,
          2026): the number stays true, and this one line under
          the list names the cause whenever a row carries one. */}
      {rows.some(
        (r) => typeof r.gain24h === "number" && r.gain24h < 0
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
