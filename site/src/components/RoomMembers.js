"use client";

import { useState } from "react";
import Link from "next/link";
import ChannelAvatar from "./ChannelAvatar";
import W5bFold from "./W5bFold";

// A room's member list (Visual Rebuild Wave 5B; spec 2.8;
// density pass, Dec 6): the roster no longer stands open
// inside the room card — the whole list waits behind ONE
// counted door (the house fold), whose summary line reports
// the true count before the tap, and the room card's stat
// band carries the same count, so the door and the band
// agree. Inside the fold the rows keep the profile list
// style — the channel's picture at 48px, its name, its
// health figure quiet at the row's end, on the quiet tint,
// 12px apart, no borders — six rows first, the rest behind
// the counted more-door. Members the board carries link to
// their channel page here; the rest link to their YouTube
// channel, the format page's own rule (MemberRows).

const FIRST_BATCH = 6;
const NEXT_BATCH = 24;

export default function RoomMembers({ members, roomName }) {
  const [shown, setShown] = useState(FIRST_BATCH);
  const list = members || [];
  if (list.length === 0) return null;
  const visible = list.slice(0, shown);
  const remaining = list.length - visible.length;
  return (
    <W5bFold
      className="w5b-room-fold"
      name="Channels in this room"
      summary={`${list.length} ${list.length === 1 ? "channel" : "channels"} counted inside`}
    >
    <div className="w5b-room-members">
      <div className="w5b-member-list">
        {visible.map((m) => {
          const inner = (
            <>
              <ChannelAvatar src={m.avatarUrl} name={m.name} size={48} />
              <span className="w5b-member-name">{m.name}</span>
              {typeof m.health === "number" && (
                <span className="w5b-member-health num">
                  {m.health.toFixed(2)}
                </span>
              )}
              <span className="w5b-member-chevron" aria-hidden="true">
                ›
              </span>
            </>
          );
          return m.onBoard ? (
            <Link
              key={m.channel_id}
              className="w5b-member-row"
              href={`/channel/${m.channel_id}`}
            >
              {inner}
            </Link>
          ) : (
            <a
              key={m.channel_id}
              className="w5b-member-row"
              href={`https://youtube.com/channel/${m.channel_id}`}
            >
              {inner}
            </a>
          );
        })}
      </div>
      {remaining > 0 && (
        <button
          type="button"
          className="w5b-more-door"
          onClick={() =>
            setShown((v) => Math.min(v + NEXT_BATCH, list.length))
          }
          aria-label={`Show more channels in the ${roomName} room`}
        >
          Show {Math.min(NEXT_BATCH, remaining)} more channels in this room
        </button>
      )}
    </div>
    </W5bFold>
  );
}
