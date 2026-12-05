// Parser for whatever a visitor pastes into the Propose a
// market door: a YouTube video link, a channel link, a bare
// @handle, a channel ID or a bare video ID.
//
// Returns one of:
//   { type: "video",   videoId, url }
//   { type: "channel", channelId }        a UC id was given
//   { type: "channel", path }             a @handle / c/ / user/ path
//   null                                  not a YouTube reference
//
// This only sorts the paste into a shape. Reading the channel
// or video's public facts is youtubeChannel.js's job, and the
// data engine measures everything itself before any market is
// even considered.

import { parseChannelInput } from "./youtubeChannel";

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function parseVideoInput(raw) {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text) return null;
  const watch = text.match(/[?&]v=([A-Za-z0-9_-]{11})/);
  if (watch) return watch[1];
  const short = text.match(/youtu\.be\/([A-Za-z0-9_-]{11})/);
  if (short) return short[1];
  const path = text.match(
    /youtube\.com\/(?:shorts|live|embed|v)\/([A-Za-z0-9_-]{11})/
  );
  if (path) return path[1];
  if (VIDEO_ID_RE.test(text)) return text;
  return null;
}

export function parseProposalLink(raw) {
  const videoId = parseVideoInput(raw);
  if (videoId) {
    return {
      type: "video",
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }
  const channel = parseChannelInput(raw);
  if (channel) return { type: "channel", ...channel };
  return null;
}
