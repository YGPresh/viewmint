import SiteHead, { SiteFoot } from "../../components/SiteHead";
import SubmitFlow from "../../components/SubmitFlow";
import "../leap-w5a.css";

export const metadata = {
  title: "Submit a channel · ViewMint",
  description:
    "Send a YouTube channel into ViewMint measurement. Submitted channels enter the candidate pool and are graded on their real public numbers.",
};

export default function SubmitPage() {
  return (
    <main className="wrap w5a">
      <SiteHead active="submit" />

      <h1 className="section-title">Submit a channel</h1>
      <p className="section-sub">
        Know a channel we should watch? Send it in. We will check
        it against its real public numbers. We may never list it,
        and no coin is promised.
      </p>

      <SubmitFlow />

      <div className="panel guide section">
        <h2 className="panel-title">What we count</h2>
        <ul className="w5a-countlist">
          <li>Subscribers, from the channel&apos;s public page.</li>
          <li>Views, counted from its real videos.</li>
          <li>How new videos do for a channel its size.</li>
        </ul>
      </div>

      <div className="panel guide section">
        <h2 className="panel-title">What happens next</h2>
        <ol className="demo-steps">
          <li>Sent-in channels get measured first.</li>
          <li>They do not go straight on the list.</li>
          <li>
            If a channel earns its place, it joins the list with
            its numbers standing.
          </li>
        </ol>
      </div>

      <SiteFoot />
    </main>
  );
}
