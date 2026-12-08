import Link from "next/link";
import Logo from "./Logo";
import HeaderWallet from "./HeaderWallet";
import PathTracker from "./PathTracker";
import HeaderBalance from "./HeaderBalance";
import AlertsBell from "./AlertsBell";

// The page frame (Redesign Plan v2, Movement 4; Wave 1,
// Dec 3, 2026). ONE slim bar: the brand on the left; on the
// right the test mode chip, the alerts bell and the one wallet
// pill — ONE pill joining the Predict balance and the wallet
// name with a divider, the same unit on every page where each
// appears. The test mode statement is a small outline chip
// inside the bar, one line total; the old full width strip
// under the header is gone, so the sticky bar is shorter and
// never carries a second row of type over scrolled content.
// The chip renders ONCE, in the bar (Wave B, Dec 5, 2026):
// the second copy that stood in its own row under the header
// on phone widths is gone, so the test mode line stands once
// in the header at every width, for eyes and for screen
// readers alike. On phone widths the one chip takes its own
// line inside the bar under the head row wrap rule.
// The header tagline sentence ("YouTube channels have their
// own coins. You can buy and sell them.") is REMOVED (Dec 4,
// 2026, Bami's catch from his phone): on the homepage it
// stacked directly above the crowned claim and said the
// claim's own idea a second time in a plainer voice, two
// headline voices before the hero market's question made
// three. Under the text diet law (one line per idea) the
// explainer was the duplicate; the claim stands alone now,
// and every page opens straight into its content. Navigation: desktop keeps the nav row inside
// the slim bar; on phone widths the destinations move to
// the bottom tab bar below — whole words with icons,
// thumb reached, fixed — and the header carries no nav row at
// all, so no navigation anywhere scrolls sideways. The doors
// (Submit, Claim) stand in the homepage creators strip and the
// intake doors, and in the footer on every page. How it works
// and the terms live in the footer, with the Telegram alerts
// link beside them. The footer carries NO email signup box:
// the homepage's in flow alerts strip is the site's one
// signup, and the footer's truth line stands once.

const NAV = [
  ["/", "index", "Index"],
  ["/predict", "predict", "Predict"],
  ["/coins", "coins", "Coins"],
  ["/formats", "formats", "Formats"],
  ["/test", "test", "Test trading"],
  // Positions (Dec 5, 2026, the founder's phone exercise):
  // what a visitor holds across every market is too
  // important to live only as a bar under the market cards,
  // so it stands in the navigation beside Test trading, one
  // tap from every page, on the desktop row and the phone
  // tab bar alike.
  ["/positions", "positions", "Positions"],
];

// The tab bar's icons: small stroke marks, one per
// destination, drawn in the current colour so the active
// emerald carries the icon as well as the word.
function TabIcon({ name }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
    focusable: false,
  };
  switch (name) {
    case "index":
      return (
        <svg {...common}>
          <path d="M4 6h16" />
          <path d="M4 12h16" />
          <path d="M4 18h10" />
        </svg>
      );
    case "predict":
      return (
        <svg {...common}>
          <path d="M3 17.5 8.5 10l3.5 3L20.5 4.5" />
          <path d="M15 4.5h5.5V10" />
        </svg>
      );
    case "coins":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.2" />
          <circle cx="12" cy="12" r="3.4" />
        </svg>
      );
    case "formats":
      return (
        <svg {...common}>
          <path d="M12 3.5 21 8l-9 4.5L3 8l9-4.5Z" />
          <path d="m4.5 12.5 7.5 3.7 7.5-3.7" />
          <path d="m4.5 16.8 7.5 3.7 7.5-3.7" />
        </svg>
      );
    case "test":
      return (
        <svg {...common}>
          <path d="M9.5 3h5" />
          <path d="M10.5 3v5.2L5.6 17.6A2.2 2.2 0 0 0 7.6 21h8.8a2.2 2.2 0 0 0 2-3.4L13.5 8.2V3" />
          <path d="M8 15h8" />
        </svg>
      );
    case "positions":
      return (
        <svg {...common}>
          <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12V3.5Z" />
          <path d="M15.2 2.9a8.5 8.5 0 0 1 5.9 5.9H15.2V2.9Z" />
        </svg>
      );
    default:
      return null;
  }
}

export default function SiteHead({ active }) {
  return (
    <>
      <PathTracker />
      <header className="site-head">
        <div className="head-row">
          <Link href="/" className="brand">
            <Logo size={36} />
            <span className="wordmark">
              View<em>Mint</em>
            </span>
          </Link>
          <span className="test-chip">
            <span className="live-dot" />
            Test mode — no real money
          </span>
          <div className="head-right">
            <AlertsBell />
            <span className="wallet-unit">
              {/* Finding 56 (Dec 6, 2026): the balance pill
                  stands in the header on every surface, not
                  Predict alone — the balance twice law's
                  header half. It is a door to Positions; the
                  address chip beside it keeps its menu, which
                  carries both balances inside it. */}
              <HeaderBalance />
              <HeaderWallet />
            </span>
          </div>
        </div>
        <nav className="nav" aria-label="Market">
          {NAV.map(([href, key, label]) => (
            <Link
              key={key}
              href={href}
              className={active === key ? "active" : ""}
            >
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <nav className="tab-bar" aria-label="Market">
        {NAV.map(([href, key, label]) => (
          <Link
            key={key}
            href={href}
            className={active === key ? "tab-item active" : "tab-item"}
            aria-current={active === key ? "page" : undefined}
          >
            <span className="tab-ic">
              <TabIcon name={key} />
            </span>
            <span className="tab-label">{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}

export function SiteFoot() {
  return (
    <footer className="site-foot">
      <div className="foot-main">
        <span className="foot-brand">
          <Logo size={22} />
          <span className="foot-wordmark">
            View<em>Mint</em>
          </span>
        </span>
        <nav className="foot-links" aria-label="About">
          <Link href="/submit">Submit</Link>
          <Link href="/claim">Claim</Link>
          <Link href="/watchlist">Watchlist</Link>
          <Link href="/how-it-works">How it works</Link>
          <Link href="/terms">Terms</Link>
          {/* No target="_blank": phone in-app browsers give a
              blank-target tap no window to open and swallow it;
              the link navigates in place instead. */}
          <a href="https://t.me/viewmintalerts">Telegram alerts</a>
        </nav>
        <span className="foot-note">
          Views measure momentum. Trading alone sets a coin price.
        </span>
      </div>
    </footer>
  );
}
