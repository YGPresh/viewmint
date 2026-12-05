import {
  unsubscribeIntake,
  IntakeClosed,
  rateLimited,
  clientKey,
} from "../../../lib/intakeStore";
import {
  normaliseEmail,
  isValidUnsubscribeToken,
} from "../../../lib/unsubscribe";

// Takes one address off the alerts list. The leave link in every
// alert email carries the address and its HMAC token; this route
// is the POST that performs the leaving, through the same store
// adapter and the same recording switch as the signup itself.
//
// A wrong token changes nothing and says so. The address in the
// request is the only address touched; no other record is read
// back to the caller.

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function POST(request) {
  if (rateLimited(`unsubscribe:${clientKey(request)}`, 5, 60000)) {
    return Response.json(
      { ok: false, error: "Too many tries in a minute. Wait a little and try again." },
      { status: 429 }
    );
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Bad request." }, { status: 400 });
  }

  const email = normaliseEmail(body.email);
  if (!EMAIL_RE.test(email)) {
    return Response.json(
      { ok: false, error: "That email does not read right. Nothing was changed." },
      { status: 400 }
    );
  }

  if (!isValidUnsubscribeToken(email, body.token)) {
    return Response.json(
      {
        ok: false,
        error:
          "That leave link does not check out, so nothing was changed. Use the link from a ViewMint alert email.",
      },
      { status: 403 }
    );
  }

  try {
    const { outcome } = await unsubscribeIntake(email);
    if (outcome === "not_found") {
      return Response.json(
        {
          ok: false,
          error: "That address is not on the alerts list, so nothing was changed.",
        },
        { status: 404 }
      );
    }
    return Response.json({ ok: true, already: outcome === "already" });
  } catch (e) {
    if (e instanceof IntakeClosed) {
      return Response.json(
        {
          ok: false,
          error:
            "Email alerts are not switched on yet, so there is nothing to leave yet.",
        },
        { status: 503 }
      );
    }
    return Response.json(
      { ok: false, error: "The list could not be written just now. Nothing was changed; try again shortly." },
      { status: 502 }
    );
  }
}
