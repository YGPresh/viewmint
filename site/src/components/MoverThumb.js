"use client";

import { useState } from "react";

// The Top Movers thumbnail band. Where the channel's top video
// thumbnail loads it leads the card. If it ever fails to load,
// the designed fallback takes its place at once: the channel's
// initials art on the panel ground, in the same system as the
// avatar fallback, so a card never shows a hollow band or a
// broken image mark.

function initials(name) {
  const words = (name || "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export default function MoverThumb({ videoId, name, src }) {
  const [failed, setFailed] = useState(false);
  const url =
    src || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null);
  if (url && !failed) {
    return (
      <img
        className="mover-thumb"
        src={url}
        alt=""
        width="480"
        height="360"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="mover-thumb mover-thumb-fallback" aria-hidden="true">
      {initials(name)}
    </span>
  );
}
