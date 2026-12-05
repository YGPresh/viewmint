import SiteHead, { SiteFoot } from "../../components/SiteHead";
import TestTrade from "../../components/TestTrade";
import SurfaceCoach from "../../components/SurfaceCoach";

export const metadata = {
  title: "ViewMint test trading",
  description: "Try buying and selling the ViewMint test coin with test money.",
};

// Test trading (Redesign Plan v2, Movement 4 and Movement 5):
// the chart inside the trade surface is the page's hero, and
// the page's whole guide text is the one line under the wallet
// button inside it — practice money only. The long Devnet
// explainer strip and the closing guide panel are gone; the
// header chip carries the test mode statement, as it does on
// every page.

export default function TestPage() {
  return (
    <main className="wrap">
      <SiteHead active="test" />

      <h1 className="section-title">Test trading</h1>

      <TestTrade />

      <SurfaceCoach surface="test-trading" />
      <SiteFoot />
    </main>
  );
}
