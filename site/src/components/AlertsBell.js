import Link from "next/link";

// The header's road to the breakout alerts ask. The ask
// itself lives in exactly one designed place — the
// homepage's in flow alerts strip (Redesign Plan v2,
// Ruling 5) — and this bell is a plain link to it: on the
// homepage it scrolls to the strip, from any other page it
// lands on it. The floating prompt card this bell used to
// open was retired for good in redesign Wave 2 (Dec 3,
// 2026): no timed, scroll triggered or second page prompt
// exists anywhere on the site now, and nothing interrupts
// a page to ask for an email. On phones the bell carries
// its word, Alerts, beside the glyph; on wider screens the
// glyph and the aria label say what it is, and its quiet
// pill matches the header.

export default function AlertsBell() {
  return (
    <Link
      href="/#alerts"
      className="alerts-bell"
      aria-label="Get breakout alerts"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75v-.7V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
      </svg>
      <span className="alerts-bell-label">Alerts</span>
    </Link>
  );
}
