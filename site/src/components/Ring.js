"use client";

import { useEffect, useRef, useState } from "react";

// A ring that sweeps to its true fill when it first comes into view:
// the share the caller passes, drawn as an arc against the full
// track, so the fill is honest (a quarter share draws a quarter
// arc). The centre carries the number itself: pass `value` for the
// figure to show; `label` remains as the accessible name and as a
// fallback centre text for older callers. Reduced motion shows
// the finished ring at once. Per the design system this ring
// belongs beside a hero number on detail surfaces only — lists
// and rows use HealthMark's number + slim bar instead.

export default function Ring({ share, label, value, size = 64, stroke = 6 }) {
  const centre = value !== undefined && value !== null ? value : label;
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  const clamped = Math.max(0, Math.min(share || 0, 1));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setOn(true);
      return undefined;
    }
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setOn(true);
          io.disconnect();
        }
      },
      { threshold: 0.3 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <span
      ref={ref}
      className="ring"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label || (centre ? `Health ${centre}` : undefined)}
    >
      <svg width={size} height={size}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--line)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent-bright)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - (on ? clamped : 0))}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dashoffset 1s cubic-bezier(0.22, 0.8, 0.3, 1)" }}
        />
      </svg>
      <span className="ring-label">{centre}</span>
    </span>
  );
}
