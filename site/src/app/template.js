"use client";

import { useEffect } from "react";

// One fast, quiet page transition for the whole site: each new page
// settles in over a fraction of a second. It carries no content and
// no data, it only softens the cut between pages. The reduced motion
// rules in the stylesheet turn it off completely for visitors who
// ask for that.
//
// The Top Law (Tear Down Pass, Catch 4; Wave 2C, Dec 6, 2026):
// every door opens at the top. The template remounts on every
// navigation, so this is where the law is enforced for the whole
// site: the browser's own scroll restoration is set to manual, so
// no detail surface ever restores a remembered position, and each
// fresh page is placed at scroll position zero as it mounts. Two
// landings keep their standing behaviour: an in-page anchor that
// names a section (the homepage's alerts strip, How It Works'
// health section) still lands on its anchor, and a Predict market
// deep link (#market-<id>) lands at the top of the opened market,
// whose own board enforces the same top landing on its beats.

export default function Template({ children }) {
  useEffect(() => {
    try {
      if ("scrollRestoration" in window.history) {
        window.history.scrollRestoration = "manual";
      }
    } catch {
      // A browser that refuses the setting still gets the
      // explicit jump below.
    }
    const hash = window.location.hash || "";
    if (hash && !hash.startsWith("#market-")) {
      // A named section anchor: the browser's anchor landing
      // is the intended one, and the stylesheet's scroll
      // margins clear the sticky stack for it.
      return;
    }
    window.scrollTo(0, 0);
  }, []);
  return <div className="page-in">{children}</div>;
}
