"use client";

import { useEffect } from "react";

// Launch motion driver (Dec 3, 2026; count ups retired the
// same night in the honesty fix wave). Presentation only: it
// reads nothing, fetches nothing and changes no state outside
// the classes it animates. One job, scoped to the <main> it is
// mounted in (the homepage and /predict):
//
// Reveal on entry. Sections and panels that start below the
// fold gain .lx-reveal and rise in as they enter view. Anything
// already on screen is never hidden and never touched, so the
// first paint is always the finished page.
//
// The count up replay this driver launched with is GONE: the
// phone scan caught it showing figures that were not true
// mid count (a rank counting from #24 to #4 reads as a channel
// climbing). Every figure on the site now renders at its true
// value from the first paint, and the only glow left on a
// number is the flash a Predict price earns when it actually
// moves on a refresh (PredictStrip and PredictTrade own that
// state themselves). A visitor who prefers reduced motion
// never sees the reveal either: the finished page simply
// stands.

export default function LaunchFx() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return undefined;
    }
    const main = document.querySelector("main");
    if (!main) return undefined;

    let io = null;
    const scan = () => {
      const targets = main.querySelectorAll(
        ":scope > section, :scope .panel, :scope .family-group, :scope .tape-ticker"
      );
      targets.forEach((el) => {
        if (el.dataset.lxSeen) return;
        el.dataset.lxSeen = "1";
        const rect = el.getBoundingClientRect();
        // Already on screen (or above it): leave it exactly as
        // rendered. Only what waits below the fold gets the rise.
        if (rect.top < window.innerHeight * 0.94) return;
        el.classList.add("lx-reveal");
        if (io) io.observe(el);
      });
    };

    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add("lx-in");
              io.unobserve(e.target);
            }
          });
        },
        { threshold: 0.06, rootMargin: "0px 0px -4% 0px" }
      );
    }
    scan();
    // Client boards (Predict) render their panels a beat after
    // this effect; one late scan picks up anything that arrived.
    const late = setTimeout(scan, 700);

    return () => {
      if (io) io.disconnect();
      clearTimeout(late);
    };
  }, []);

  return null;
}
