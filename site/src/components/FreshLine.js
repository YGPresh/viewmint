"use client";

import { useEffect, useState } from "react";

// Freshness, told the way a visitor anywhere in the world reads
// it: relative words first (checked 26 minutes ago), with the
// exact time beside it in the visitor's own timezone. The stored
// values stay as they are in the engine; only the public face
// converts, here on the client, after mount, so no page ever
// stamps a fixed city or zone name on a time.

export function relWords(iso, nowMs) {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "recently";
  const secs = Math.max(0, Math.round((nowMs - then) / 1000));
  if (secs < 90) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function localTime(iso) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function localDateTime(tsSeconds) {
  const d = new Date(tsSeconds * 1000);
  if (!Number.isFinite(d.getTime())) return "";
  const date = d.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `${date} · ${time}`;
}

// The freshness line itself: plain words, no dot and no pulse.
// The snapshot behind it is an hourly check, not a live feed,
// so nothing on this line may move like one (honesty fix wave,
// Dec 3, 2026). The caller's own words first, then the relative
// check time and the visitor's local clock time.
export default function FreshLine({ iso, children }) {
  const [now, setNow] = useState(null);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  if (!iso) return null;

  return (
    <p className="fresh-line">
      {children}
      {children ? " · " : ""}
      Checked {now ? relWords(iso, now) : "recently"}
      {now ? ` · ${localTime(iso)} your time` : ""}
    </p>
  );
}
