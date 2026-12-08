"use client";

import { useLayoutEffect, useRef, useState } from "react";

// The long name rule (founder's ruling, Dec 6, 2026): a name
// or question that does not fit its line yields at a WORD
// edge with an ellipsis — whole words are dropped from the
// end until the text fits — never a letter cut mid word. The
// span wearing this must be a single no-wrap line with hidden
// overflow; this component measures the real box and trims
// against it, and re-fits when the box changes size.
export default function WordTrunc({ text, className }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(text);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      el.textContent = text;
      if (el.scrollWidth <= el.clientWidth + 1) {
        setShown(text);
        return;
      }
      const words = String(text).split(" ");
      let candidate = text;
      while (words.length > 1) {
        words.pop();
        candidate = `${words.join(" ")}…`;
        el.textContent = candidate;
        if (el.scrollWidth <= el.clientWidth + 1) break;
      }
      setShown(candidate);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [text]);

  return (
    <span ref={ref} className={className}>
      {shown}
    </span>
  );
}
