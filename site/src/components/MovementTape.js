"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ChannelAvatar from "./ChannelAvatar";
import { relWords } from "./FreshLine";
import data from "../data/channels.json";
import predictData from "../data/predict.json";
import { allFormats, allStyleBaskets } from "../lib/formats";
import { channelMarketState, marketHref } from "../lib/marketState";

// Every tape row resolves to its channel's proven market state
// (Bami's ruling, Dec 4, 2026), the same resolution the homepage
// movers carry: a live market takes the tap to Predict, a basket
// membership takes it to the basket's page, and a channel with
// neither lands on its channel page, which says so plainly. The
// state line prints on the row's face.
const BASKET_FORMATS = allFormats(data).filter((f) => f.kind === "basket");
const STYLE_BASKETS = allStyleBaskets(data);

function stateOf(channel) {
  if (!channel) return null;
  return channelMarketState(
    channel,
    predictData,
    BASKET_FORMATS,
    STYLE_BASKETS,
    Math.floor(Date.now() / 1000)
  );
}

function stateLine(state) {
  if (!state) return null;
  if (state.state === "market") return "Market live on Predict";
  if (state.state === "basket") return `In the ${state.format.name} basket`;
  return "No market yet";
}

// The Latest Movement tape. It is a market tape, not a stack of
// cards: hairline separated rows, newest first, driven by the
// hourly engine snapshot and honest about that cadence (the head
// states the check time in relative words; nothing here pretends
// to tick live). When the hourly job publishes early on a major
// breakout, the same snapshot carries the event, so big moves
// surface inside the hour. Every figure is tabular.
// Phase C1 (Dec 3, 2026): re-dress only — the tape stands as
// its own section in the section shell, under Top Movers on
// the homepage. Every Dec 3 fix above stands exactly.

const fmt = (n) =>
  n === null || n === undefined ? null : new Intl.NumberFormat("en-US").format(n);

function shortText(e, channel) {
  const text = e.text || "";
  if (e.kind === "upload") {
    const m = text.match(/posted a new video:\s*[“"](.+?)[”"]?\s*(?:…|\.\.\.)?\s*$/);
    if (m) return m[1].replace(/[“”"]/g, "").trim();
    if (channel && channel.topVideo) return channel.topVideo.title;
    return text;
  }
  if (channel && channel.topVideo) return channel.topVideo.title;
  return text.replace(/^.*? is the biggest mover of the day,?\s*/i, "Biggest mover of the day");
}

// Short relative label for the moment a movement was recorded:
// "53m ago", "5h ago", "Yesterday", "2d ago". Derived from the
// same stored e.ts the bare clock time used; only the label
// changes, never the value or the time logic.
function shortRel(tsSeconds, nowMs) {
  const then = tsSeconds * 1000;
  if (!Number.isFinite(then)) return "";
  const secs = Math.max(0, Math.round((nowMs - then) / 1000));
  if (secs < 90) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  return `${days}d ago`;
}

function gainOf(e, channel) {
  const m = (e.text || "").match(/up\s+([\d,]+)\s+views/);
  if (m) return Number(m[1].replace(/,/g, ""));
  if (channel && channel.movement && channel.movement.gain24h) {
    return channel.movement.gain24h;
  }
  return null;
}

export default function MovementTape({ events, channels, lastChecked }) {
  const [mounted, setMounted] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => setMounted(true), []);

  const byId = useMemo(() => {
    const map = new Map();
    for (const c of channels || []) map.set(c.channelId, c);
    return map;
  }, [channels]);

  const rows = useMemo(() => {
    return (events || []).map((e) => {
      const channel = byId.get(e.channelId) || null;
      return {
        e,
        channel,
        title: shortText(e, channel),
        gain: gainOf(e, channel),
        state: stateOf(channel),
      };
    });
  }, [events, byId]);

  const shown = expanded ? rows : rows.slice(0, 5);

  return (
    <section className="tape section" aria-label="Latest movement">
      <div className="tape-head">
        <h2 className="tape-title">Latest movement</h2>
        <span className="tape-sub">
          From the hourly check
          {lastChecked && mounted ? ` · checked ${relWords(lastChecked, Date.now())}` : ""}
        </span>
      </div>
      {!mounted ? (
        <p className="tape-empty">
          <span className="live-dot pulse" aria-hidden="true" />
        </p>
      ) : rows.length === 0 ? (
        <p className="tape-empty">
          No movement recorded in the latest check yet. The tape fills
          as the hourly checks land.
        </p>
      ) : (
        <>
          <div className="tape-rows">
            {shown.map(({ e, channel, title, gain, state }, i) => {
              const inner = (
                <>
                  <span className="tape-time num">{shortRel(e.ts, Date.now())}</span>
                  <span className="tape-main">
                    <span className="tape-who">
                      <ChannelAvatar
                        src={channel ? channel.avatarUrl : null}
                        name={channel ? channel.name : "Channel"}
                        size={26}
                      />
                      <span className="tape-name">
                        {channel ? channel.name : "A tracked channel"}
                      </span>
                    </span>
                    <span className="tape-video">
                      {e.kind === "upload" && <span className="tape-kind">New video</span>}
                      <span className="tape-video-t">{title}</span>
                    </span>
                    {state && (
                      <span className={`tape-state is-${state.state}`}>
                        {state.state === "market" && (
                          <span className="live-dot" aria-hidden="true" />
                        )}
                        {stateLine(state)}
                      </span>
                    )}
                  </span>
                  <span className="tape-side">
                    {gain !== null ? (
                      <>
                        <span className="tape-gain num">+{fmt(gain)}</span>
                        <span className="tape-gain-k">views in 24h</span>
                      </>
                    ) : (
                      <span className="tape-nocount">Not counted yet</span>
                    )}
                  </span>
                </>
              );
              return channel ? (
                <Link
                  className="tape-row"
                  key={i}
                  href={marketHref(state) || `/channel/${channel.channelId}`}
                >
                  {inner}
                </Link>
              ) : (
                <div className="tape-row" key={i}>
                  {inner}
                </div>
              );
            })}
          </div>
          {rows.length > 5 && (
            <button
              type="button"
              className="tape-more"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? "Show less" : `Show all ${rows.length} movements`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

// The movement ticker: the same events the tape lists, as a
// slim scrolling strip under the homepage hero. Same names,
// same gains, same relative times, same honest fallbacks. The
// row items render twice so the track can loop seamlessly by
// translating halfway; the second list is hidden from
// assistive tech. Before mount it renders the strip shell
// only, matching the tape's mounted pattern.
export function MovementTicker({ events, channels }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const byId = useMemo(() => {
    const map = new Map();
    for (const c of channels || []) map.set(c.channelId, c);
    return map;
  }, [channels]);

  const rows = useMemo(() => {
    return (events || []).map((e) => {
      const channel = byId.get(e.channelId) || null;
      return { e, channel, title: shortText(e, channel), gain: gainOf(e, channel) };
    });
  }, [events, byId]);

  if (!events || events.length === 0) return null;

  if (!mounted) {
    return (
      <section className="tape-ticker" aria-label="Latest movement">
        <span className="ticker-label">Latest movement</span>
        <div className="ticker-viewport">
          <div className="ticker-track" />
        </div>
      </section>
    );
  }

  if (rows.length === 0) return null;

  const list = (hidden) => (
    <div className="ticker-list" aria-hidden={hidden || undefined}>
      {rows.map(({ e, channel, title, gain }, i) => (
        <span className="ticker-item" key={i}>
          <ChannelAvatar
            src={channel ? channel.avatarUrl : null}
            name={channel ? channel.name : "Channel"}
            size={20}
          />
          <span className="ticker-item-name">
            {channel ? channel.name : "A tracked channel"}
          </span>
          <span className="ticker-item-title">{title}</span>
          {gain !== null ? (
            <span className="ticker-item-gain num">+{fmt(gain)} views in 24h</span>
          ) : (
            <span className="ticker-item-gain ticker-item-nocount">
              Not counted yet
            </span>
          )}
          <span className="ticker-item-time num">{shortRel(e.ts, Date.now())}</span>
        </span>
      ))}
    </div>
  );

  return (
    <section className="tape-ticker" aria-label="Latest movement">
      <span className="ticker-label">Latest movement</span>
      <div className="ticker-viewport">
        <div className="ticker-track">
          {list(false)}
          {list(true)}
        </div>
      </div>
    </section>
  );
}
