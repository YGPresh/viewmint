"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { coachSeen, markCoachSeen } from "../lib/coachMarks";

// The Rooms announcement bar (Dec 4, 2026): one slim line across
// the top of every page, carrying Bami's crowned words exactly as
// he approved them, tapping through to the Rooms page. Dismissal
// rides the coach store, the same device memory the instruction
// cards use, under its own id: a visitor who closes the bar never
// sees it again on this device, and a visitor who merely passes
// it by has dismissed nothing. The bar renders visible from the
// server so its words stand in the page from the first paint; the
// dismissal check only ever takes it away.

const BAR_ID = "rooms-bar";
const BAR_TEXT =
  "ViewMint Rooms are coming. Creators in the same format, one room, real numbers. Claim your channel to hold a founding seat.";

export default function RoomsBar() {
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (coachSeen(BAR_ID)) setGone(true);
  }, []);

  if (gone) return null;

  return (
    <div className="rooms-bar">
      <Link href="/rooms" className="rooms-bar-link">
        {BAR_TEXT}
      </Link>
      <button
        type="button"
        className="rooms-bar-close"
        aria-label="Close this announcement"
        onClick={() => {
          markCoachSeen(BAR_ID);
          setGone(true);
        }}
      >
        ×
      </button>
    </div>
  );
}
