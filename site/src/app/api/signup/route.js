import {
  appendIntake,
  newRecordId,
  IntakeClosed,
  rateLimited,
  clientKey,
} from "../../../lib/intakeStore";
import {
  SIGNUP_CONSENT_LINE,
  SIGNUP_CONSENT_VERSION,
} from "../../../lib/signup";

// Records one alert signup into the same intake queue the submit
// and claim flows write, behind the same recording switch. A
// signup is soft by design: it gates nothing, and while recording
// is closed this endpoint refuses and saves nothing, exactly like
// the other intake routes.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SOURCES = new Set(["homepage", "footer"]);

const clean = (v, max) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

export async function POST(request) {
  if (rateLimited(`signup:${clientKey(request)}`, 5, 60000)) {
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

  const email = clean(body.email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return Response.json(
      { ok: false, error: "That email does not read right. Check it and try again." },
      { status: 400 }
    );
  }

  const record = {
    id: newRecordId(),
    kind: "alert_signup",
    createdAt: new Date().toISOString(),
    status: "subscribed",
    email,
    source: SOURCES.has(body.source) ? body.source : "homepage",
    consent: { version: SIGNUP_CONSENT_VERSION, line: SIGNUP_CONSENT_LINE },
  };

  try {
    const { mode, duplicate, resubscribed } = await appendIntake("signups", record);
    return Response.json({
      ok: true,
      id: record.id,
      store: mode,
      duplicate,
      resubscribed,
    });
  } catch (e) {
    if (e instanceof IntakeClosed) {
      return Response.json(
        {
          ok: false,
          error:
            "Email alerts are not switched on yet, so nothing was saved.",
        },
        { status: 503 }
      );
    }
    return Response.json(
      { ok: false, error: "The list could not be written just now. Nothing was saved; try again shortly." },
      { status: 502 }
    );
  }
}
