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
  // The canvas is mqdefault, a true 16/9 picture with no
  // bars baked in (Dec 5, 2026, visual upgrade round): the
  // old hqdefault file is a 4/3 canvas carrying the 16/9
  // picture between black bars of its own, and those bars
  // are the black bands that kept appearing under and over
  // pictures wherever this thumb stood in a frame that did
  // not crop them away. At the sizes this thumb renders
  // (rail pictures and card bands), the bar free canvas is
  // worth more than the extra pixels.
  const url =
    src || (videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null);
  if (url && !failed) {
    return (
      <img
        className="mover-thumb"
        src={url}
        alt=""
        width="320"
        height="180"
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
