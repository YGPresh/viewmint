// Server side YouTube channel resolver for the intake flows.
//
// Given whatever a visitor pastes (a channel link, a handle link, a
// bare @handle or a channel ID), it works out the canonical channel
// and reads the channel's public page for the facts the preview card
// shows: name, avatar, the subscriber line and the channel's own
// description text. No API key is involved; the facts come from the
// public page itself, the same public record the data engine later
// measures properly with its own collector. A preview is a courtesy
// check that the right channel was found, never a measurement.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const ID_RE = /^UC[A-Za-z0-9_-]{22}$/;

// Turns pasted text into { channelId } or { path } (a youtube.com
// path such as @handle, c/name or user/name), or null when the text
// does not look like a channel reference at all.
export function parseChannelInput(raw) {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text) return null;
  if (ID_RE.test(text)) return { channelId: text };
  const idInUrl = text.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})/);
  if (idInUrl) return { channelId: idInUrl[1] };
  const handleInUrl = text.match(/youtube\.com\/(@[A-Za-z0-9_.-]+)/);
  if (handleInUrl) return { path: handleInUrl[1] };
  const namedInUrl = text.match(/youtube\.com\/((?:c|user)\/[A-Za-z0-9_.-]+)/);
  if (namedInUrl) return { path: namedInUrl[1] };
  if (/^@[A-Za-z0-9_.-]+$/.test(text)) return { path: text };
  if (/^[A-Za-z0-9_.-]+$/.test(text) && !text.includes(" ")) {
    return { path: "@" + text };
  }
  return null;
}

export function channelUrlFor(ref) {
  if (!ref) return null;
  if (ref.channelId) return `https://www.youtube.com/channel/${ref.channelId}`;
  if (ref.path) return `https://www.youtube.com/${ref.path}`;
  return null;
}

function decodeEntities(s) {
  if (!s) return s;
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function jsonUnescape(s) {
  if (!s) return s;
  try {
    return JSON.parse(`"${s.replace(/"/g, '\\"')}"`);
  } catch {
    return s.replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
}

// Fetches a channel page and pulls the public facts out of it.
// Returns null when the page cannot be read or does not carry a
// channel identity, so callers can degrade honestly.
export async function fetchChannelPage(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let html;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
      signal: controller.signal,
      redirect: "follow",
    });
    if (!res.ok) return null;
    html = await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }

  const idMatch =
    html.match(/rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})"/) ||
    html.match(/"externalId":"(UC[A-Za-z0-9_-]{22})"/);
  if (!idMatch) return null;
  const channelId = idMatch[1];

  const nameMatch = html.match(/property="og:title" content="([^"]*)"/);
  const avatarMatch = html.match(/property="og:image" content="([^"]*)"/);
  const subsMatch = html.match(/"content":"([0-9.,]+[KM]? subscribers)"/);

  let description = null;
  const metaIdx = html.indexOf('"channelMetadataRenderer":{');
  if (metaIdx >= 0) {
    const seg = html.slice(metaIdx, metaIdx + 12000);
    const d = seg.match(/"description":"((?:[^"\\]|\\.)*)"/);
    if (d) description = jsonUnescape(d[1]);
  }

  return {
    channelId,
    name: nameMatch ? decodeEntities(nameMatch[1]) : null,
    avatarUrl: avatarMatch ? avatarMatch[1] : null,
    subscribersText: subsMatch ? subsMatch[1] : null,
    description,
    url: `https://www.youtube.com/channel/${channelId}`,
    rawHtml: html,
  };
}

// Resolves pasted input to a channel record, or null.
export async function resolveChannel(raw) {
  const ref = parseChannelInput(raw);
  if (!ref) return null;
  const page = await fetchChannelPage(channelUrlFor(ref));
  if (!page) return null;
  const { rawHtml, ...record } = page;
  return record;
}

// Reads a channel page once and reports which of the given phrases
// appears in the channel's own public text (its description as
// published in the page data). Used by the claim code proof.
export async function channelPageContainsAny(channelIdOrUrl, phrases) {
  const url = channelIdOrUrl.startsWith("http")
    ? channelIdOrUrl
    : `https://www.youtube.com/channel/${channelIdOrUrl}`;
  const page = await fetchChannelPage(url);
  if (!page) return { found: null, reason: "unreachable" };
  const haystacks = [page.description || "", page.rawHtml || ""];
  for (const phrase of phrases) {
    if (haystacks.some((h) => h.includes(phrase))) {
      return { found: phrase, reason: "found", channelId: page.channelId, name: page.name };
    }
  }
  return { found: null, reason: "not_found", channelId: page.channelId, name: page.name };
}
