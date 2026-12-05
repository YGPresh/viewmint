import {
  appendIntake,
  newRecordId,
  IntakeClosed,
  rateLimited,
  clientKey,
} from "../../../lib/intakeStore";

// Records a channel submission into the intake queue. A submission
// enters MEASUREMENT only: the data engine grades it from the
// candidate pool like any radar find. Nothing here lists a channel
// or creates a coin, and the record says so.

const ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const clean = (v, max) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

export async function POST(request) {
  if (rateLimited(`submit:${clientKey(request)}`, 5, 60000)) {
    return Response.json(
      { ok: false, error: "Too many submissions in a minute. Wait a little and try again." },
      { status: 429 }
    );
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Bad request." }, { status: 400 });
  }

  const channelId = clean(body.channelId, 40);
  const contactName = clean(body.contactName, 80);
  const email = clean(body.email, 120);
  if (!ID_RE.test(channelId)) {
    return Response.json(
      { ok: false, error: "Find the channel first, so the right channel ID is on the record." },
      { status: 400 }
    );
  }
  if (!contactName || !EMAIL_RE.test(email)) {
    return Response.json(
      { ok: false, error: "Add your name and a real email, so we can reach you about this channel." },
      { status: 400 }
    );
  }
  if (body.consent !== true) {
    return Response.json(
      { ok: false, error: "The consent box needs a tick before the channel can be sent in." },
      { status: 400 }
    );
  }

  const record = {
    id: newRecordId(),
    kind: "channel_submission",
    createdAt: new Date().toISOString(),
    status: "pending_measurement",
    input: {
      raw: clean(body.rawInput, 300),
      channelId,
    },
    channel: {
      // Preview facts as read from the channel's public page at
      // submit time. The engine re-measures everything itself;
      // these are hints, not verdicts.
      name: clean(body.channelName, 120) || null,
      avatarUrl: clean(body.avatarUrl, 500) || null,
      subscribersText: clean(body.subscribersText, 60) || null,
      previewVerified: body.previewVerified === true,
    },
    contact: { name: contactName, email },
    note: clean(body.note, 500) || null,
    consent: true,
  };

  try {
    const { mode } = await appendIntake("submissions", record);
    return Response.json({ ok: true, id: record.id, store: mode });
  } catch (e) {
    if (e instanceof IntakeClosed) {
      return Response.json(
        {
          ok: false,
          error:
            "Recording is not switched on yet, so nothing was saved. The channel was not submitted.",
        },
        { status: 503 }
      );
    }
    return Response.json(
      { ok: false, error: "The queue could not be written just now. Nothing was saved; try again shortly." },
      { status: 502 }
    );
  }
}
