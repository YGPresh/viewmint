import { validPhrases } from "../../../../lib/claimPhrase";
import { channelPageContainsAny } from "../../../../lib/youtubeChannel";
import { rateLimited, clientKey } from "../../../../lib/intakeStore";

// Checks the live channel page for a valid claim phrase. The check
// reads the channel's public page the same way the resolver does;
// the phrase counts only when it sits in the channel's own text.
const ID_RE = /^UC[A-Za-z0-9_-]{22}$/;

export async function POST(request) {
  if (rateLimited(`claim-verify:${clientKey(request)}`, 8, 60000)) {
    return Response.json(
      { ok: false, error: "Too many checks in a minute. Wait a little and try again." },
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
      { ok: false, error: "A channel ID (starting with UC) is needed to run the check." },
      { status: 400 }
    );
  }
  const result = await channelPageContainsAny(channelId, validPhrases(channelId));
  if (result.reason === "unreachable") {
    return Response.json({
      ok: true,
      found: false,
      unreachable: true,
      error:
        "We could not read the channel page just now. You can still record the claim and we will check the code by hand during review.",
    });
  }
  if (result.found) {
    return Response.json({ ok: true, found: true, phrase: result.found });
  }
  return Response.json({
    ok: true,
    found: false,
    error:
      "The code is not on the channel page yet. Add it to the channel description in YouTube Studio, give YouTube a minute, then check again. You can also record the claim now and we will check during review.",
  });
}
