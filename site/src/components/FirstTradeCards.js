"use client";

import { useEffect, useState } from "react";
import { coachSeen, markCoachSeen } from "../lib/coachMarks";

// The first trade card set (Transformation Spec 3.6, exact
// words): three step cards standing in the flow above the
// coin panel on a first visit. After its first read the set
// collapses to its one door line, which reopens it in place.
// Nothing here floats and nothing covers a control (Spec
// 3.1): the set is page furniture, in the column, and its
// read state rides the house coach store.

const CARDS = [
  {
    title: "This is test money",
    support: "Practice coins on a real market shape. Nothing real moves.",
  },
  {
    title: "The price moves with belief",
    support: "Buyers lift it. Sellers drop it. The count underneath is real.",
  },
  {
    title: "The disc fills as the goal nears",
    support: "The green rise is the share of the goal collected so far.",
  },
];

export default function FirstTradeCards({ id = "coin" }) {
  const storeId = `first-trade:${id}`;
  const [mounted, setMounted] = useState(false);
  const [seen, setSeen] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
    setSeen(coachSeen(storeId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  if (!mounted) return null;

  if (seen && !open) {
    return (
      <button
        type="button"
        className="vm-instr-door"
        onClick={() => setOpen(true)}
      >
        New here? How a coin trade works
      </button>
    );
  }

  return (
    <div className="vm-instr-set">
      <div className="vm-instr-rail" role="list" aria-label="How a coin trade works">
        {CARDS.map((c, i) => (
          <div className="vm-instr-card" role="listitem" key={c.title}>
            <span className="vm-instr-num" aria-hidden="true">
              {i + 1}
            </span>
            <p className="vm-cardtitle vm-instr-title">{c.title}</p>
            <p className="vm-small vm-instr-support">{c.support}</p>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="vm-instr-hide"
        onClick={() => {
          markCoachSeen(storeId);
          setSeen(true);
          setOpen(false);
        }}
      >
        Got it
      </button>
    </div>
  );
}
