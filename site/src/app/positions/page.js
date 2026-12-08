import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import predictData from "../../data/predict.json";
import channelsData from "../../data/channels.json";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import PositionsBoard from "../../components/PositionsBoard";
import "../leap-w5b.css";
import { allFormats, allStyleBaskets } from "../../lib/formats";
import {
  COIN_CREATOR,
  COIN_ID,
  PROGRAM_ID as COIN_PROGRAM_ID,
} from "../../config/testCoin";

// Your positions, standing on their own page (Dec 5, 2026,
// the founder's phone exercise): the section lived only as
// a bar under the market cards on Predict, and a section
// that carries everything a visitor holds is too important
// to be found by scrolling. It now has a full home of its
// own in the navigation, beside Test trading. The page
// renders the very same section component Predict carries,
// from the same market data and the same chain reads, with
// one difference: here the section stands open, because
// here it is the whole page. Nothing about the reads, the
// rows or the counts is new; only the address is.

export const metadata = {
  title: "Positions · ViewMint",
  description:
    "Everything you have bought across every ViewMint Predict market and coin, on one page.",
  openGraph: {
    title: "Positions · ViewMint",
    description:
      "Everything you hold across every ViewMint Predict market and coin, in one place.",
    images: ["/og-share.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Positions · ViewMint",
    description:
      "Everything you hold across every ViewMint Predict market and coin, in one place.",
    images: ["/og-share.png"],
  },
};

// The coin universe this page reads holdings for (Dec 6,
// 2026): every coin that stands on the chain today — the
// test coin, whose address is worked out from the program,
// its creator and its coin id exactly as the trade test
// script and TestTrade work it out, and every format coin
// recorded in the channel data. Channel coins have not
// launched (the channel pages are previews), so no channel
// coin holding can exist yet; the day one launches with a
// coin record in the data, it joins this list by that record
// alone. CoinPositions reads each coin's position account
// for the connected wallet from this list.
function coinUniverse() {
  const idBytes = new Uint8Array(8);
  new DataView(idBytes.buffer).setBigUint64(0, BigInt(COIN_ID), true);
  const [testCoinPda] = PublicKey.findProgramAddressSync(
    [
      new TextEncoder().encode("coin"),
      new PublicKey(COIN_CREATOR).toBuffer(),
      idBytes,
    ],
    new PublicKey(COIN_PROGRAM_ID)
  );
  const coins = [
    {
      key: "test-coin",
      name: "ViewMint Test Coin",
      ticker: "$VMINT",
      href: "/test",
      program: COIN_PROGRAM_ID,
      coinPda: testCoinPda.toBase58(),
    },
  ];
  for (const f of allFormats(channelsData)) {
    if (!f.coin) continue;
    coins.push({
      key: `format-${f.slug}`,
      name: `${f.name} coin`,
      ticker: null,
      href: `/format/${f.slug}`,
      program: f.coin.program,
      coinPda: f.coin.coin_pda,
    });
  }
  for (const b of allStyleBaskets(channelsData)) {
    if (!b.coin) continue;
    coins.push({
      key: `style-${b.slug}`,
      name: `${b.name} coin`,
      ticker: null,
      href: `/format/${b.slug}`,
      program: b.coin.program,
      coinPda: b.coin.coin_pda,
    });
  }
  return coins;
}

export default function PositionsPage() {
  // The same market list Predict trades on, with the stored
  // internal wording stripped the same way: the positions
  // section reads the chain for its numbers and never needs
  // the stored rule text.
  const markets = (predictData.markets || []).map(
    ({ rule, crossNote, ...rest }) => rest
  );
  const coins = coinUniverse();

  return (
    <main className="wrap w5b w5b-page">
      <SiteHead active="positions" />

      <h1 className="vm-pagetitle w5b-page-title">Your positions</h1>
      <p className="section-sub">
        Everything you have bought, across every market and
        every coin, on one page.
      </p>

      {/* Visual Rebuild Wave 5B (Dec 6, 2026): the board
          carries the pocket whole under ruling 6.2 — the
          summary band summing across all families, the three
          family sections, the one history fold, and the one
          screenful signed out state. The two standing
          components keep their reads; the board aggregates
          their outputs (see components/PositionsBoard.js). */}
      <PositionsBoard markets={markets} coins={coins} />

      <p className="note">
        Looking for a market to start with? The markets are on{" "}
        <Link href="/predict">Predict</Link>: pick one, buy Yes or No,
        and what you hold will live on this page.
      </p>

      <SiteFoot />
    </main>
  );
}
