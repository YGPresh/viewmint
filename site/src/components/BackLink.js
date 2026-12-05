"use client";

import { useEffect, useState } from "react";
import { PATH_KEY } from "./PathTracker";

// The back door at the top of a detail page. It names its
// destination in plain words and, where the visitor arrived from
// another page inside the site, returns him to that page with a
// real history back. A cold arrival (a shared link, a fresh tab)
// falls back to the named home of this page type.

function labelFor(path) {
  if (!path) return null;
  if (path === "/") return "Back to the index";
  if (path === "/formats" || path.startsWith("/format/")) return "Back to formats";
  if (path === "/predict") return "Back to all markets";
  if (path === "/coins") return "Back to coins";
  if (path === "/watchlist") return "Back to your watchlist";
  if (path === "/test") return "Back to test trading";
  if (path.startsWith("/channel/")) return "Back to the channel";
  return null;
}

export default function BackLink({ href, label }) {
  const [back, setBack] = useState(null);

  useEffect(() => {
    const here = window.location.pathname;
    let prev = null;
    try {
      const raw = sessionStorage.getItem(PATH_KEY);
      if (raw) {
        const trail = JSON.parse(raw);
        // Whichever of the two stored paths is not this page is
        // where the visitor came from; the tracker may or may not
        // have updated the trail yet when this effect runs.
        for (const p of [trail.current, trail.prev]) {
          if (p && p !== here) {
            prev = p;
            break;
          }
        }
      }
    } catch {
      prev = null;
    }
    if (!prev && document.referrer) {
      try {
        const r = new URL(document.referrer);
        if (r.origin === window.location.origin && r.pathname !== here) {
          prev = r.pathname;
        }
      } catch {
        prev = null;
      }
    }
    if (prev) {
      setBack({ path: prev, label: labelFor(prev) || label });
    }
  }, [label]);

  if (!back) {
    return (
      <a href={href} className="back-link">
        ← {label}
      </a>
    );
  }

  return (
    <a
      href={back.path}
      className="back-link"
      onClick={(e) => {
        e.preventDefault();
        if (window.history.length > 1) {
          window.history.back();
        } else {
          window.location.assign(back.path);
        }
      }}
    >
      ← {back.label}
    </a>
  );
}
