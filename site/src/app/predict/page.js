import Link from "next/link";
import channelsData from "../../data/channels.json";
import predictData from "../../data/predict.json";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import PredictBoard from "../../components/PredictBoard";
import PredictPositions from "../../components/PredictPositions";
import "../leap-predict.css";

// ViewMint Predict. Prediction markets on the milestones of the
// channels the data engine already tracks, trading on the PREDICT
// pm-AMM on Solana Devnet. Every market settles from a recorded
// value the engine measured, and each card states that rule in
// plain bettor language, with the full wording behind its toggle.
//
// Redesign Wave 3 (Plan v2, Movement 4; R7): the markets are the
// page's first real content. The board opens with the market
// ending soonest at hero size; the positions section sits
// directly under it; and the old walkthrough panel and free
// money panel collapse into one recessed guide strip under
// those — one "Try with free test money" action, three short
// labels, and the full steps behind an expander. No reading
// wall stands before the first market (Movement 5's budget
// for this page). LaunchFx no longer mounts here: on this page
// motion is the flash a price earns when it actually moves,
// and nothing else (the motion law).

export const metadata = {
  title: "Predict · ViewMint",
  description:
    "Prediction markets on YouTube channel milestones, settled by measured channel data. Markets trade with test money on the test chain.",
  openGraph: {
    title: "Predict · ViewMint",
    description:
      "Prediction markets on YouTube channel milestones, settled by measured channel data.",
    images: ["/og-share.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Predict · ViewMint",
    description:
      "Prediction markets on YouTube channel milestones, settled by measured channel data.",
    images: ["/og-share.png"],
  },
};

export default function PredictPage() {
  const boardChannelIds = (channelsData.channels || []).map((c) => c.channelId);
  // The board's avatar source, keyed by channel: the same
  // published avatarUrl the index rows carry, so a head to
  // head lane can show its runner's face beside its video.
  const boardAvatars = {};
  for (const c of channelsData.channels || []) {
    if (c.channelId && c.avatarUrl) boardAvatars[c.channelId] = c.avatarUrl;
  }
  // The stored market rule is internal wording (file names, video
  // IDs, engine terms). The board writes its own settlement lines
  // in plain bettor language from the market's fields, so the
  // internal string is stripped here and never reaches the page.
  // The stored crossNote is stripped for the same reason in the
  // other direction: overlapping markets now sit together inside
  // their family groups on the board, and the grouping carries
  // the meaning, so the overlap sentence never reaches the page.
  const markets = (predictData.markets || []).map(
    ({ rule, crossNote, ...rest }) => rest
  );

  return (
    <main className="wrap leap-predict">
      <SiteHead active="predict" />

      <h1 className="section-title">ViewMint Predict</h1>
      <p className="section-sub">
        Each game asks one question about a channel. People set the
        price. The real view count decides who wins. The Yes and No
        prices move only because people buy and sell, never because
        of views.
      </p>

      <PredictBoard
        markets={markets}
        boardChannelIds={boardChannelIds}
        boardAvatars={boardAvatars}
      >
        <PredictPositions markets={markets} />
      </PredictBoard>

      <p className="note">
        This is practice with fake money. A price is only what
        people think — not a promise.
      </p>

      <p className="note">
        New to all of this? The full walkthrough lives on{" "}
        <Link href="/how-it-works">How It Works</Link>.
      </p>

      <p className="note">
        See a market we should run?{" "}
        <Link href="/propose">Propose a market</Link> and the house
        will check it by hand.
      </p>

      <SiteFoot />
    </main>
  );
}
