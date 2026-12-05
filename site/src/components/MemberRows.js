import Link from "next/link";
import { rankMembers } from "../lib/formats";
import ChannelAvatar from "./ChannelAvatar";
import HealthMark from "./HealthMark";
import StarToggle from "./StarToggle";

// Every member of a format, one full row each, ranked by health or
// ratio, on the same fixed grid discipline as the index rows:
// rank, avatar, name with at most two pills, the format's own
// videos on this channel (the titles the engine matched into this
// format, restored 2026-12-04 after Bami caught their absence: a
// format is its videos, and a row naming only the channel hides
// what the format is made of), the top video line only when it
// names a video the row does not already show (Dec 5, 2026: at
// one shown video the two lines were the same video twice), then the ONE
// health component the whole site uses (Redesign Plan v2, Ruling
// 4 — landed here in Wave 5: health never prints as a bare figure
// on a format page again), then one aligned stat grid
// (Subscribers, Avg views, 24h gain) with the number above its
// label in the same position on every row. This is a detail page,
// so figures are full. A figure the engine has not measured reads
// as not measured yet, never as a blank and never as a guess.
// Board members link to their page on this site; the rest link to
// their YouTube channel. The WHOLE row is the tap target (Dec 5,
// 2026): the name link wears the card-link overlay in globals.css
// and the row's other working parts (the star, the video title
// links, the health how link) are lifted above it, so a tap
// anywhere on the card lands where the name and its arrow
// promise. The channel links ride in the same tab on purpose:
// inside a wallet's in app browser a new tab link has nowhere
// to open and the tap dies silently, which is the dead tap Bami
// caught on the Documentary Story basket, where only the name
// was a link and even that link carried target _blank.

const fmt = (n) =>
  n === null || n === undefined ? null : new Intl.NumberFormat("en-US").format(n);

function Stat({ label, value, emptyLabel = "Not measured yet" }) {
  return (
    <span className="member-stat">
      <b className="num">{value === null || value === undefined ? emptyLabel : value}</b>
      <small>{label}</small>
    </span>
  );
}

export default function MemberRows({ members }) {
  const ranked = rankMembers(members);
  return (
    <div className="member-rows">
      {ranked.map((m, i) => {
        // Zero or missing subscribers means the read failed:
        // the count is unknown, and the health derived from it
        // is unknown too. Both read as not measured yet.
        const subsKnown =
          typeof m.subscribers === "number" && m.subscribers > 0;
        const healthKnown = subsKnown && typeof m.health === "number";
        const href = m.onBoard
          ? `/channel/${m.channel_id}`
          : `https://youtube.com/channel/${m.channel_id}`;
        // The Top video line names the member's top counted
        // video among the videos this row shows, the format's
        // own (Readability Wave A, Dec 4): the engine's
        // topVideo field is the channel's top video overall,
        // which is often not in this format at all, so the
        // line and the shown videos named different videos.
        // With no shown videos the line falls back to it.
        const shownTop =
          m.videos && m.videos.length > 0
            ? m.videos.reduce((best, v) =>
                (v.views || 0) > (best.views || 0) ? v : best
              )
            : null;
        const topLine = shownTop || m.topVideo;
        // A video prints once per row (Dec 5, 2026, the
        // founder's screenshot): whenever the row shows the
        // format's videos, topLine IS one of them (at one
        // video, the only one), so the Top video line repeated
        // the same title and views directly under the list, on
        // every row. The line now prints only when it names a
        // video the row does not already show — the fallback
        // case, where the shown list is empty and the line
        // carries the channel's top video overall.
        const sameVideo = (a, b) =>
          a && b
            ? a.id && b.id
              ? a.id === b.id
              : a.title === b.title
            : false;
        const topAlreadyShown = Boolean(
          topLine &&
            m.videos &&
            m.videos.some((v) => sameVideo(v, topLine))
        );
        const nameLink = m.onBoard ? (
          <Link className="card-link" href={href}>
            {m.name}
          </Link>
        ) : (
          <a className="card-link" href={href}>
            {m.name} ↗
          </a>
        );
        return (
          <div className="member-row" key={m.channel_id}>
            <span className="rank">{i + 1}</span>
            <ChannelAvatar src={m.avatarUrl} name={m.name} size={40} />
            <div className="member-main">
              <div className="member-name">
                {nameLink}
                {m.onBoard && <span className="cat-chip">On the index</span>}
                {m.category && <span className="cat-chip">{m.category}</span>}
                <StarToggle channelId={m.channel_id} name={m.name} size={16} />
              </div>
              {m.videos && m.videos.length > 0 && (
                <div className="member-videos">
                  <span className="member-videos-label">
                    {m.videos.length}{" "}
                    {m.videos.length === 1 ? "video" : "videos"} in this
                    format
                  </span>
                  {m.videos.map((v, vi) => (
                    <span className="member-video" key={v.id || vi}>
                      {v.id ? (
                        <a
                          href={`https://youtube.com/watch?v=${v.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {v.title}
                        </a>
                      ) : (
                        v.title
                      )}
                      {v.views !== null &&
                        v.views !== undefined &&
                        ` · ${fmt(v.views)} views`}
                    </span>
                  ))}
                </div>
              )}
              {!topAlreadyShown && (
              <div className="member-top">
                {topLine ? (
                  <>
                    Top video:{" "}
                    {topLine.id ? (
                      <a
                        href={`https://youtube.com/watch?v=${topLine.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {topLine.title}
                      </a>
                    ) : (
                      topLine.title
                    )}
                    {topLine.views !== null &&
                      topLine.views !== undefined &&
                      ` · ${fmt(topLine.views)} views`}
                  </>
                ) : (
                  "Top video not measured yet"
                )}
              </div>
              )}
              <div className="member-health">
                {/* Fix Wave 6: no gloss per member row — the
                    format page prints it once under the members
                    panel title. */}
                <HealthMark
                  health={m.health}
                  known={healthKnown}
                  variant="row"
                  gloss={false}
                />
              </div>
            </div>
            <div className="member-stats">
              <Stat
                label="Subscribers"
                value={subsKnown ? fmt(m.subscribers) : null}
              />
              <Stat label="Avg views" value={fmt(m.avgViews)} />
              <Stat label="Median" value={fmt(m.medianViews)} />
              <Stat
                label="Top video in 24h"
                emptyLabel="Measuring"
                value={
                  m.gain24h === null || m.gain24h === undefined
                    ? null
                    : m.gain24h < 0
                      ? fmt(m.gain24h)
                      : `+${fmt(m.gain24h)}`
                }
              />
            </div>
          </div>
        );
      })}
      {/* A member figure under zero never stands naked (Dec 5,
          2026): the number stays true, and this one line under
          the list names the cause whenever a member carries
          one. */}
      {ranked.some(
        (m) => typeof m.gain24h === "number" && m.gain24h < 0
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
