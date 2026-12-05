import SiteHead, { SiteFoot } from "../../components/SiteHead";
import SubmitFlow from "../../components/SubmitFlow";

export const metadata = {
  title: "Submit a channel · ViewMint",
  description:
    "Send a YouTube channel into ViewMint measurement. Submitted channels enter the candidate pool and are graded on their real public numbers.",
};

export default function SubmitPage() {
  return (
    <main className="wrap">
      <SiteHead active="submit" />

      <h1 className="section-title">Submit a channel</h1>
      <p className="section-sub">
        Know a channel we should watch? Send it in. We will check
        it against its real public numbers. We may never list it,
        and no coin is promised.
      </p>

      <SubmitFlow />

      <div className="panel guide section">
        <h2 className="panel-title">What happens next</h2>
        <ol className="demo-steps">
          <li>Sent-in channels get measured first.</li>
          <li>They do not go straight on the list.</li>
          <li>
            We only use public numbers: subscribers, views, and how
            new videos do for a channel its size.
          </li>
        </ol>
      </div>

      <SiteFoot />
    </main>
  );
}
