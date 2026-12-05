import {
  appendIntake,
  newRecordId,
  IntakeClosed,
  rateLimited,
  clientKey,
} from "../../../lib/intakeStore";
import { parseProposalLink } from "../../../lib/youtubeLink";
import { resolveChannel, channelUrlFor } from "../../../lib/youtubeChannel";

// Records a Predict market proposal into the intake queue, on
// the proposals shelf beside submissions and claims. A proposal
// is an idea a visitor hands the house: the house checks every
// one by hand, and only a checked proposal can travel the
// existing market creation road. Recording one lists nothing
// and promises nothing, and the record says so.
//
// Resolution here is a courtesy read of public pages, the same
// standing as the submit flow's preview: it names the channel
// (and the video, for a video link) so the review queue reads
// clean. The engine re-measures everything itself.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const clean = (v, max) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

// Best effort read of a video's public watch page: the owning
// channel's ID and name and the video's title. Null when the
// page cannot be read; the queue then carries the bare link
// and the house resolves it by hand.
async function resolveVideo(videoId) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
      signal: controller.signal,
      redirect: "follow",
    });
    if (!res.ok) return null;
    const html = await res.text();
    const channelId =
      (html.match(/"channelId":"(UC[A-Za-z0-9_-]{22})"/) || [])[1] || null;
    const channelName =
      (html.match(/"author":"([^"]{1,120})"/) || [])[1] || null;
    const titleMatch = html.match(/property="og:title" content="([^"]*)"/);
    return {
      channelId,
      channelName,
      videoTitle: titleMatch ? titleMatch[1] : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request) {
  if (rateLimited(`propose:${clientKey(request)}`, 5, 60000)) {
    return Response.json(
      { ok: false, error: "Too many proposals in a minute. Wait a little and try again." },
      { status: 429 }
    );
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Bad request." }, { status: 400 });
  }

  const rawLink = clean(body.link, 500);
  const claim = clean(body.claim, 240);
  const byWhen = clean(body.byWhen, 60);
  const contact = clean(body.contact, 200);

  const link = parseProposalLink(rawLink);
  if (!link) {
    return Response.json(
      {
        ok: false,
        error:
          "That did not read as a YouTube link. Paste a video link, a channel link, a handle or a channel ID.",
      },
      { status: 400 }
    );
  }
  if (!claim) {
    return Response.json(
      { ok: false, error: "Write the claim in one line: what will happen, and by when." },
      { status: 400 }
    );
  }

  // Courtesy resolution. A channel link resolves through the
  // channel resolver; a video link through its watch page.
  let resolved = null;
  if (link.type === "channel") {
    const ch = await resolveChannel(rawLink).catch(() => null);
    resolved = {
      channelId: link.channelId || (ch && ch.channelId) || null,
      channelName: (ch && ch.name) || null,
      channelUrl: link.channelId
        ? `https://www.youtube.com/channel/${link.channelId}`
        : ch
          ? ch.url
          : channelUrlFor(link),
      videoId: null,
      videoTitle: null,
      previewVerified: !!ch,
    };
  } else {
    const v = await resolveVideo(link.videoId);
    resolved = {
      channelId: v ? v.channelId : null,
      channelName: v ? v.channelName : null,
      channelUrl:
        v && v.channelId
          ? `https://www.youtube.com/channel/${v.channelId}`
          : null,
      videoId: link.videoId,
      videoTitle: v ? v.videoTitle : null,
      previewVerified: !!v,
    };
  }

  const record = {
    id: newRecordId(),
    kind: "market_proposal",
    createdAt: new Date().toISOString(),
    // The house fills this in by hand during review:
    // unchecked, verified, listed, refused.
    verdict: "unchecked",
    source: "predict_propose",
    input: {
      raw: rawLink,
      linkType: link.type,
      url: link.type === "video" ? link.url : resolved.channelUrl || rawLink,
      videoId: link.type === "video" ? link.videoId : null,
    },
    claim: { text: claim, byWhen: byWhen || null },
    resolved,
    contact: contact || null,
  };

  try {
    const { mode } = await appendIntake("proposals", record);
    return Response.json({ ok: true, id: record.id, store: mode });
  } catch (e) {
    if (e instanceof IntakeClosed) {
      return Response.json(
        {
          ok: false,
          error:
            "Recording is not switched on yet, so nothing was saved. The proposal was not recorded.",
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
