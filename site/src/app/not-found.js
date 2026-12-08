import Link from "next/link";
import SiteHead, { SiteFoot } from "../components/SiteHead";

// The house 404 (Dec 5, 2026, visual upgrade round): the
// default framework page answered a wrong address in a
// white dress that is not this site's, with the announcement
// bar's words standing white on pale mint above it, barely
// readable. A wrong address now lands in the site's own
// dress, on its own ground, with the doors a lost visitor
// most likely wants standing in the open.

export const metadata = {
  title: "Not found · ViewMint",
  description: "That page is not on ViewMint.",
};

export default function NotFound() {
  return (
    <main className="wrap">
      <SiteHead />

      <h1 className="section-title">That page is not here</h1>
      <p className="section-sub">
        The address you followed does not stand on ViewMint. It
        may have moved, or the link may carry a mark too many.
        Nothing is broken on your side.
      </p>

      <p className="cta-row">
        <Link href="/" className="cta">
          See the Index
        </Link>
        <Link href="/predict" className="cta">
          Open Predict
        </Link>
        <Link href="/formats" className="cta">
          Browse the formats
        </Link>
      </p>

      <SiteFoot />
    </main>
  );
}
