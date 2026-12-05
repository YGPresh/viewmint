"use client";

import { useState } from "react";
import { sizedAvatar } from "../lib/avatarSrc";

// A channel avatar that can never look broken. Where the published
// data holds a real avatar it shows, and if the image ever fails to
// load the designed fallback tile takes its place at once. Where the
// data holds no avatar, the fallback tile is the face: the channel
// initials on an emerald tile in the site palette.

function initials(name) {
  const words = (name || "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export default function ChannelAvatar({ src, name, size = 38, round = true }) {
  const [failed, setFailed] = useState(false);
  const style = {
    width: size,
    height: size,
    borderRadius: round ? "50%" : 10,
    flex: "none",
  };
  if (src && !failed) {
    return (
      <img
        className="row-avatar"
        src={sizedAvatar(src, size)}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        style={style}
      />
    );
  }
  return (
    <span
      className="avatar-fallback"
      aria-hidden="true"
      style={{ ...style, fontSize: Math.max(11, Math.round(size * 0.34)) }}
    >
      {initials(name)}
    </span>
  );
}
