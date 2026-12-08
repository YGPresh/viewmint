import data from "../../data/channels.json";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import FormatsExplorer from "../../components/FormatsExplorer";
import { CoinBirths } from "../../components/CoinBirths";
import SurfaceCoach from "../../components/SurfaceCoach";
import FreshLine from "../../components/FreshLine";
import { allFormats, allStyleBaskets } from "../../lib/formats";
import "../leap-w4.css";

// The Format Index. A format is a recipe: one title shape and one
// promise, run by many channels at once. This page lists the recipes
// with their real combined numbers; each one opens to its own page
// with every member channel and its coin where one stands.

export const metadata = {
  title: "Formats · ViewMint",
  description:
    "The format index: formats and title shapes spreading across YouTube channels, with real combined views counted from the channels inside them. Views measure momentum; buyers and sellers alone set the price.",
  openGraph: {
    title: "Formats · ViewMint",
    description:
      "Formats and title shapes spreading across YouTube channels, with real combined views.",
    images: ["/og-share.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Formats · ViewMint",
    description:
      "Formats and title shapes spreading across YouTube channels, with real combined views.",
    images: ["/og-share.png"],
  },
};

export default function FormatsPage() {
  const formats = allFormats(data);
  const styleBaskets = allStyleBaskets(data);

  return (
    <main className="wrap w4">
      <SiteHead active="formats" />

      <h1 className="vm-pagetitle" style={{ margin: "6px 0 8px" }}>The Format Index</h1>
      <p className="section-sub">
        A format is one video idea that lots of channels use. Open
        any format to see every channel inside it, and its coin if
        it has one.
      </p>

      <FreshLine iso={data.lastChecked}>
        Same numbers as the rest of the site
      </FreshLine>

      <CoinBirths births={data.births} />

      <FormatsExplorer
        formats={formats}
        styleBaskets={styleBaskets}
        formatsMeta={data.formatsMeta || null}
        countedDate={data.lastChecked || null}
      />

      <SurfaceCoach surface="formats" />
      <SiteFoot />
    </main>
  );
}
