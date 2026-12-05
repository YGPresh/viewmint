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
