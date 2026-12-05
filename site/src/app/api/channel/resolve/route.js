import { resolveChannel } from "../../../../lib/youtubeChannel";
import { rateLimited, clientKey } from "../../../../lib/intakeStore";

// Resolves a pasted channel link, handle or ID to the channel's
// public facts for the preview card. The facts come from the
// channel's own public page; the data engine measures the channel
// properly later, so a preview is a found-it check, not a verdict.
export async function POST(request) {
  if (rateLimited(`resolve:${clientKey(request)}`, 12, 60000)) {
    return Response.json(
      { ok: false, error: "Too many lookups in a minute. Wait a little and try again." },
      { status: 429 }
    );
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Bad request." }, { status: 400 });
  }
  const input = typeof body.input === "string" ? body.input.slice(0, 300) : "";
  if (!input.trim()) {
    return Response.json(
      { ok: false, error: "Paste a channel link, a handle or a channel ID first." },
      { status: 400 }
    );
  }
  const channel = await resolveChannel(input);
  if (!channel) {
    return Response.json({
      ok: false,
      error:
        "We could not read a channel from that. Check the link, or paste the channel ID (it starts with UC). You can still send the channel in below and the engine will check it by hand.",
    });
  }
  return Response.json({ ok: true, channel });
}
