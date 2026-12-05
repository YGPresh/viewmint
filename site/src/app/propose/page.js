import SiteHead, { SiteFoot } from "../../components/SiteHead";
import ProposeFlow from "../../components/ProposeFlow";

export const metadata = {
  title: "Propose a market · ViewMint",
  description:
    "Put a Predict market idea forward: a YouTube video or channel and the claim, in one line. Every proposal is checked by hand before anything lists.",
};

export default function ProposePage() {
  return (
    <main className="wrap">
      <SiteHead active="predict" />

      <h1 className="section-title">Propose a market</h1>
      <p className="section-sub">
        See a video or a channel with a moment coming up? Put the
        market forward yourself. Give us the link and the claim in
        one line, and the house will check it against the real
        numbers.
      </p>

      <ProposeFlow />

      <div className="panel guide section">
        <h2 className="panel-title">What happens next</h2>
        <ol className="demo-steps">
          <li>A person reads every proposal. Nothing lists on its own.</li>
          <li>
            We check the claim against measured views, and whether
            both answers are honestly possible.
          </li>
          <li>
            A proposal that passes joins the same market creation
            road as every market on the board. Most will not.
          </li>
        </ol>
      </div>

      <SiteFoot />
    </main>
  );
}
