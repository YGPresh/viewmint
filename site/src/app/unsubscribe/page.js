import SiteHead, { SiteFoot } from "../../components/SiteHead";
import UnsubscribeForm from "../../components/UnsubscribeForm";
import { intakeMode } from "../../lib/intakeStore";
import {
  normaliseEmail,
  isValidUnsubscribeToken,
} from "../../lib/unsubscribe";
import { TELEGRAM_ALERTS_URL } from "../../lib/signup";

// The leave page behind the link in every alert email:
// /unsubscribe?e=<email>&t=<token>. It confirms the one address
// the link names, plainly, and one button leaves. No login, no
// other data shown, and the named address is the only one the
// leave can touch. A link whose token does not check out gets a
// plain refusal and no button.
//
// Rendered per request: whether recording is switched on depends
// on the server's environment at request time, and while it is
// closed this page says so honestly, there is nothing to leave.

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Leave the alerts list · ViewMint",
  description:
    "Leave the ViewMint breakout alerts list. One click, and no more alert emails come to your address.",
};

export default function UnsubscribePage({ searchParams }) {
  const open = intakeMode() !== "none";
  const email = normaliseEmail(searchParams?.e);
  const token = typeof searchParams?.t === "string" ? searchParams.t : "";
  const linkValid = open && email !== "" && isValidUnsubscribeToken(email, token);

  return (
    <main className="wrap">
      <SiteHead />

      <h1 className="section-title">Leave the alerts list</h1>
      <p className="section-sub">
        The ViewMint breakout alerts and newsletter list. Leaving
        is one click, and you can join again whenever you like.
      </p>

      {!open ? (
        <div className="panel">
          <h2 className="panel-title">Nothing to leave yet</h2>
          <p style={{ fontSize: 15, margin: 0 }}>
            Email alerts are not switched on yet, so no alert list
            is being kept and there is nothing to leave. Find
            ViewMint on{" "}
            <a href={TELEGRAM_ALERTS_URL}>Telegram</a>
            .
          </p>
        </div>
      ) : linkValid ? (
        <div className="panel">
          <h2 className="panel-title">This address</h2>
          <div className="stat-row">
            <span className="k">Email</span>
            <span className="v">{email}</span>
          </div>
          <div style={{ marginTop: 16 }}>
            <UnsubscribeForm email={email} token={token} />
          </div>
        </div>
      ) : (
        <div className="panel">
          <h2 className="panel-title">That link does not check out</h2>
          <p style={{ fontSize: 15, margin: 0 }}>
            This leave link is missing its address or its code does
            not match, so nothing was changed. Use the leave link
            from a ViewMint alert email, or ignore this page: an
            address only leaves when its own link is used.
          </p>
        </div>
      )}

      <SiteFoot />
    </main>
  );
}
