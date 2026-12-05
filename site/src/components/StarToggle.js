"use client";

import { useSyncExternalStore } from "react";
import {
  subscribeWatchlist,
  getWatchlistSnapshot,
  getWatchlistServerSnapshot,
  isStarred,
  toggleStar,
} from "../lib/watchlist";

// One star, everywhere a channel stands: the index rows, the
// channel page header, the format member rows and the watchlist
// itself. Outline when the channel is not starred, filled amber
// when it is. The toggle never navigates: on rows that are links
// it stops the click from travelling.

export default function StarToggle({ channelId, name, size = 17, label = null }) {
  const entries = useSyncExternalStore(
    subscribeWatchlist,
    getWatchlistSnapshot,
    getWatchlistServerSnapshot
  );
  const on = isStarred(entries, channelId);
  return (
    <button
      type="button"
      className={`${on ? "star-btn on" : "star-btn"}${label ? " labeled" : ""}`}
      aria-pressed={on}
      aria-label={
        on
          ? `Remove ${name || "this channel"} from your watchlist`
          : `Add ${name || "this channel"} to your watchlist`
      }
      title={on ? "On your watchlist" : "Add to your watchlist"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleStar(channelId, name);
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={on ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3.6l2.5 5.2 5.7.7-4.2 4 1.1 5.6L12 16.4l-5.1 2.7L8 13.5l-4.2-4 5.7-.7z" />
      </svg>
      {label && <span className="star-label">{label}</span>}
    </button>
  );
}
