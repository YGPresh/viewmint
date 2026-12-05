import { phraseFor } from "../../../../lib/claimPhrase";
import { rateLimited, clientKey } from "../../../../lib/intakeStore";

// Issues the code phrase for a claim. The phrase belongs to the
// channel whose description will carry it: the claimed channel
// itself for a channel claim, or the creator's own channel for a
// format claim.
const ID_RE = /^UC[A-Za-z0-9_-]{22}$/;

export async function POST(request) {
  if (rateLimited(`claim-start:${clientKey(request)}`, 10, 60000)) {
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
  const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
  if (!ID_RE.test(channelId)) {
    return Response.json(
      { ok: false, error: "A channel ID (starting with UC) is needed to make a code." },
      { status: 400 }
    );
  }
  try {
    return Response.json({ ok: true, phrase: phraseFor(channelId, 0) });
  } catch {
    // No phrase secret on the server: phrases are not issued, and
    // the answer says so plainly instead of failing open.
    return Response.json(
      {
        ok: false,
        error:
          "Claim codes are not switched on yet. Nothing was issued; try again once claims open.",
      },
      { status: 503 }
    );
  }
}
