"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { rankMembers } from "../lib/formats";
import ChannelAvatar from "./ChannelAvatar";
import StarToggle from "./StarToggle";

// The format page's member list, rebuilt in Visual Rebuild
// Wave 4 (pass B5, spec 2.5, teardown 6.1, the Balance Law):
//
//   - Compact number-led cards, one height class: avatar and
//     name, the channel's health figure leading at Wow row
//     with its band word, one quiet line of subscribers and
//     the typical pull, the format's own videos (at most two
//     titles — the card is a door, not the channel's page),
//     and a stats foot anchored to the card's bottom so
//     figures line up across cards.
//   - The sort door stands at the list's head, beside the
//     member count (6.1, not negotiable).
//   - The first eight cards stand; the rest wait behind the
//     counted door, whose label reports how many more stand
//     there and how many run the format in all (spec 2.5).
//   - A figure and its unit never part (spec 5.8); a figure
//     the engine has not measured reads as not measured yet,
//     never as a blank and never as a guess. Zero or missing
//     subscribers means the read failed, so the health derived
//     from it is unknown too.
//   - Board members link to their page on this site; the rest
//     link to their YouTube channel, in the same tab (inside a
//     wallet's in-app browser a new tab has nowhere to open).

const fmt = (n) =>
  n === null || n === undefined ? null : new Intl.NumberFormat("en-US").format(n);

function healthWord(health) {
  if (health < 0.5) return "Weak";
  if (health < 1) return "Fair";
  if (health < 3) return "Strong";
  return "Flying";
}

const FIRST_BATCH = 8;

export default function MemberRows({ members }) {
  const [sort, setSort] = useState("health");
  const ranked = useMemo(() => {
    if (sort === "avg") {
      return [...members].sort((a, b) => (b.avgViews || 0) - (a.avgViews || 0));
    }
    if (sort === "subs") {
      return [...members].sort((a, b) => (b.subscribers || 0) - (a.subscribers || 0));
    }
    return rankMembers(members);
  }, [members, sort]);
  const [shown, setShown] = useState(FIRST_BATCH);
  const visible = ranked.slice(0, shown);
  const total = ranked.length;

  return (
    <div className="w4-members">
      <div className="w4-members-head">
        <span className="vm-small w4-members-count">
          {total} {total === 1 ? "channel" : "channels"}
        </span>
        <div className="w4-switch" role="tablist" aria-label="Sort members">
          {[
            ["health", "Health"],
            ["avg", "Avg views"],
            ["subs", "Subscribers"],
          ].map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={sort === v}
              className={`w4-switch-chip${sort === v ? " on" : ""}`}
              onClick={() => {
                setSort(v);
                setShown(FIRST_BATCH);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="w4-mcards">
        {visible.map((m, i) => {
          const subsKnown = typeof m.subscribers === "number" && m.subscribers > 0;
          const healthKnown = subsKnown && typeof m.health === "number";
          const href = m.onBoard
            ? `/channel/${m.channel_id}`
            : `https://youtube.com/channel/${m.channel_id}`;
          const shownTop =
            m.videos && m.videos.length > 0
              ? m.videos.reduce((best, v) => ((v.views || 0) > (best.views || 0) ? v : best))
              : null;
          const topLine = shownTop || m.topVideo;
          const nameLink = m.onBoard ? (
            <Link className="w4-mcard-name" href={href}>{m.name}</Link>
          ) : (
            <a className="w4-mcard-name" href={href}>{m.name} ↗</a>
          );
          return (
            <article className="w4-mcard" key={m.channel_id}>
              <div className="w4-mcard-top">
                <ChannelAvatar src={m.avatarUrl} name={m.name} size={48} />
                <div className="w4-mcard-headmain">
                  <span className="w4-mcard-namerow">
                    <span className="w4-mcard-rank num">{i + 1}</span>
                    {nameLink}
                    <StarToggle channelId={m.channel_id} name={m.name} size={16} />
                  </span>
                  <span className="vm-small w4-mcard-quiet">
                    {subsKnown ? (
                      <span className="w4-nowrap">{fmt(m.subscribers)} subscribers</span>
                    ) : (
                      <span>Subscribers not measured yet</span>
                    )}
                  </span>
                </div>
                <div className="w4-mcard-health">
                  <span className="vm-micro w4-fig-label">Health</span>
                  {healthKnown ? (
                    <>
                      <span className="vm-wow-row num" style={{ color: "var(--seed-bright)" }}>
                        {m.health.toFixed(2)}
                      </span>
                      <span className="vm-small w4-mcard-hword">{healthWord(m.health)}</span>
                    </>
                  ) : (
                    <span className="w4-notcounted">Not counted yet</span>
                  )}
                </div>
              </div>

              {/* One video block at one fixed height on every
                  card (the one height class rule): the count
                  line, then the top counted video's title in a
                  two line clamp, so no card inherits another
                  card's height. The card is a door; the full
                  video list lives on the channel's own page. */}
              <div className="w4-mcard-videos">
                <span className="vm-micro w4-fig-label">
                  {m.videos && m.videos.length > 0
                    ? `${m.videos.length} ${m.videos.length === 1 ? "video" : "videos"} in this format · top video`
                    : "Top video"}
                </span>
                {topLine ? (
                  <span className="vm-small w4-mcard-video">
                    {topLine.id ? (
                      <a href={`https://youtube.com/watch?v=${topLine.id}`} target="_blank" rel="noopener noreferrer">
                        {topLine.title}
                      </a>
                    ) : (
                      topLine.title
                    )}
                    {topLine.views !== null && topLine.views !== undefined && (
                      <span className="w4-nowrap"> · {fmt(topLine.views)} views</span>
                    )}
                  </span>
                ) : (
                  <span className="vm-small w4-mcard-video">Top video not measured yet</span>
                )}
              </div>

              <div className="w4-mcard-stats">
                <span className="w4-mcard-stat">
                  <span className="vm-micro w4-fig-label">Avg views</span>
                  {fmt(m.avgViews) === null ? (
                    <span className="w4-stat-empty">Not measured yet</span>
                  ) : (
                    <b className="num">{fmt(m.avgViews)}</b>
                  )}
                </span>
                <span className="w4-mcard-stat">
                  <span className="vm-micro w4-fig-label">A typical video pulls</span>
                  {fmt(m.medianViews) === null ? (
                    <span className="w4-stat-empty">Not measured yet</span>
                  ) : (
                    <b className="num">{fmt(m.medianViews)}</b>
                  )}
                </span>
                <span className="w4-mcard-stat">
                  <span className="vm-micro w4-fig-label">Top video in 24h</span>
                  {m.gain24h === null || m.gain24h === undefined ? (
                    <span className="w4-stat-empty">Still being counted</span>
                  ) : (
                    <b className="num">
                      {m.gain24h < 0 ? fmt(m.gain24h) : `+${fmt(m.gain24h)}`}
                    </b>
                  )}
                </span>
              </div>
            </article>
          );
        })}
      </div>

      {visible.some((m) => typeof m.gain24h === "number" && m.gain24h < 0) && (
        <p className="vm-small w4-note">
          YouTube sometimes takes back a few views when it clears
          out plays it does not trust, so a figure here can read a
          little under zero.
        </p>
      )}
      {shown < total && (
        <button
          type="button"
          className="w4-door"
          onClick={() => setShown(total)}
        >
          Show {total - shown} more channels · {total} run this format
        </button>
      )}
    </div>
  );
}
