// The ViewMint mark: an emerald rounded square holding a white V whose
// right arm rises higher than the left, a growth tick inside the letter.
// One clean vector, no decoration, so it stays sharp from a 16 pixel
// favicon to a full profile picture.

export default function Logo({ size = 36 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="ViewMint logo"
    >
      <defs>
        <linearGradient id="vm-logo-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="1" stopColor="#059669" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="96" height="96" rx="22" fill="url(#vm-logo-grad)" />
      <path
        d="M29 31 L47 72 L71 19"
        fill="none"
        stroke="#ffffff"
        strokeWidth="8.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
