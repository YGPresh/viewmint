"use client";

import { useEffect, useRef, useState } from "react";

// A bar fill that grows to its true width when it first comes into
// view, and never moves again. The width it grows to is the number
// itself, as a share of the scale the caller passes. A visitor who
// prefers reduced motion gets the true width at once.

export default function GrowFill({ pct, className = "" }) {
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  const target = Math.max(0, Math.min(pct || 0, 100));

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setOn(true);
      return undefined;
    }
    const el = ref.current;
    if (!el) return undefined;
    // The observer watches the fill itself (Dec 5, 2026,
    // visual upgrade round): at rest the fill is 0 wide, and
    // a zero area target with a 0.3 threshold never fired on
    // the founder's phone, so whole families of bars stood
    // as empty tracks, the format page's Moving now bars
    // among them, every bar the same sliver whatever its
    // number said. The threshold is now any touch of the
    // viewport, and a plain timer stands behind the observer
    // so a bar reaches its true width even where the
    // observer never speaks.
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setOn(true);
          io.disconnect();
        }
      },
      { threshold: 0 }
    );
    io.observe(el);
    const t = setTimeout(() => setOn(true), 1400);
    return () => {
      io.disconnect();
      clearTimeout(t);
    };
  }, []);

  return (
    <span
      ref={ref}
      className={className}
      style={{
        display: "block",
        height: "100%",
        width: `${on ? target : 0}%`,
        transition: "width 0.9s cubic-bezier(0.22, 0.8, 0.3, 1)",
      }}
    />
  );
}
