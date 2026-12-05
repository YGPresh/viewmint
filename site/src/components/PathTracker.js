"use client";

import { useEffect } from "react";

// Remembers the last two paths the visitor stood on, in this tab
// only, so a detail page's back door can name and return to the
// page he actually came from. Rendered once per page by SiteHead.
export const PATH_KEY = "vm-path-trail";

export default function PathTracker() {
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(PATH_KEY);
      const trail = raw ? JSON.parse(raw) : {};
      const here = window.location.pathname;
      if (trail.current !== here) {
        sessionStorage.setItem(
          PATH_KEY,
          JSON.stringify({ prev: trail.current || null, current: here })
        );
      }
    } catch {
      // Storage unavailable: back doors fall back to their named home.
    }
  }, []);
  return null;
}
