// ViewMint Predict oracle.
//
// Settles the markets in markets.json from measured data only:
//   video markets   -> the deciding view count for the video, read
//                      from the YouTube Data API v3 at settlement
//                      time (exact integer), against the threshold.
//   basket markets  -> the same API read for each video in the
//                      market's videoIds list, summed against the
//                      line. Covers W1 (six videos) and D10 (eight
//                      videos, the full hourly watched Documentary
//                      Story set).
//   head to head    -> each video's gain over the market's window:
//                      the end value is the API read at settlement
//                      time; the base value is the last recorded
//                      point at or before the window start, from the
//                      history store, because the API cannot supply
//                      a past count. YES when video A's gain is
//                      strictly greater. Covers W2 and D13.
//   upload markets  -> uploads of one channel inside the market's
//                      window, counted from the engine's recorded
//                      history (data-engine/data/new-uploads.json
//                      and the history store rows for the channel)
//                      and verified against the channel's uploads
//                      list read from YouTube at settlement time.
//                      A count market (L3) counts long videos only,
//                      at the length its own rule states; a presence
//                      market (L8, threshold null) settles YES when
//                      a new upload carrying the title its rule
//                      names stands, where new means published
//                      after the latest episode another market in
//                      the file already points at (for L8, the D1
//                      video), which itself never counts.
//   average markets -> the daily snapshot metrics field
//                      avg_views_recent for the channel, in the
//                      snapshot run of the stated date. The newest
//                      metrics file is read; if its date is earlier
//                      than the market date, the market stays open.
//                      No average markets exist in the current set.
//
// The history store (data-engine/data/video-history.jsonl) stays
// the record and the gate: a market becomes decidable only when a
// recorded point exists at or after its deadline, exactly as
// before. The API read then supplies the deciding integer. If an
// API read fails at settlement time, the oracle falls back to the
// history deciding point for that video and logs the fallback
// loudly on stderr and in the printed detail, so a fallback can
// never pass silently. Every API read used in a settlement is
// appended to data-engine/data/api-settlement-reads.jsonl.
//
// Open markets print their last recorded value and stay open.
// Nothing here is projected or estimated.
//
// Usage: node oracle.js [path-to-markets.json]

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const here = __dirname;
const dataDir = path.join(here, "..", "data-engine", "data");
const marketsFile = process.argv[2] || path.join(here, "markets.json");
const ytHelper =
  process.env.VIEWMINT_YT_HELPER ||
  path.join(
    here,
    "..",
    "..",
    "custom-connectors",
    "custom.youtube-data",
    "bin",
    "yt.py"
  );

// --- YouTube Data API exact reads (via the connector helper) ---

const apiCache = new Map();

function fetchApiViews(videoId) {
  if (apiCache.has(videoId)) return apiCache.get(videoId);
  const out = execFileSync("python3", [ytHelper, "video", videoId], {
    timeout: 45000,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const parsed = JSON.parse(out);
  if (parsed.http_status !== 200) {
    throw new Error(`helper returned HTTP ${parsed.http_status}`);
  }
  const items = parsed.response && parsed.response.items;
  if (!items || items.length === 0) {
    throw new Error("helper returned no items for this video");
  }
  const views = Number(items[0].statistics.viewCount);
  if (!Number.isFinite(views)) {
    throw new Error("helper returned a non numeric viewCount");
  }
  apiCache.set(videoId, views);
  return views;
}

// The deciding value for one video at settlement time: the exact
// API integer when the read succeeds; the history value when it
// fails, with the fallback logged loudly. `reads` collects every
// value used so main() can write the settlement audit record.
function decideViews(videoId, historyViews, reads) {
  try {
    const views = fetchApiViews(videoId);
    reads.push({ videoId, views, source: "youtube-data-api" });
    return { views, source: "youtube-data-api" };
  } catch (err) {
    console.error(
      `FALLBACK: YouTube Data API read failed for video ${videoId} (${err.message}); settling this video from the history store value ${historyViews} instead.`
    );
    reads.push({ videoId, views: historyViews, source: "history-fallback" });
    return { views: historyViews, source: "history-fallback" };
  }
}

// --- Upload market reads ---

// The deciding facts for one upload at settlement time: its title,
// its exact published time and its channel, read from the YouTube
// Data API; the engine's record when the API read fails, with the
// fallback logged loudly, exactly as decideViews handles views.
// A successful API read also proves the video is still public.
const apiVideoCache = new Map();

function fetchApiVideo(videoId) {
  if (apiVideoCache.has(videoId)) return apiVideoCache.get(videoId);
  const out = execFileSync("python3", [ytHelper, "video", videoId], {
    timeout: 45000,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const parsed = JSON.parse(out);
  if (parsed.http_status !== 200) {
    throw new Error(`helper returned HTTP ${parsed.http_status}`);
  }
  const items = parsed.response && parsed.response.items;
  if (!items || items.length === 0) {
    throw new Error("helper returned no items for this video");
  }
  const snippet = items[0].snippet || {};
  const publishedTs = Math.floor(Date.parse(snippet.publishedAt) / 1000);
  if (!Number.isFinite(publishedTs)) {
    throw new Error("helper returned no usable publishedAt");
  }
  const info = {
    title: snippet.title || "",
    publishedTs,
    channelId: snippet.channelId || null,
  };
  apiVideoCache.set(videoId, info);
  return info;
}

function decideUpload(videoId, recordInfo, reads) {
  try {
    const info = fetchApiVideo(videoId);
    const decided = { ...info, source: "youtube-data-api" };
    reads.push({ videoId, ...decided });
    return decided;
  } catch (err) {
    console.error(
      `FALLBACK: YouTube Data API read failed for video ${videoId} (${err.message}); settling this upload from the engine record instead (title "${recordInfo.title}", first recorded at ts ${recordInfo.firstSeen}).`
    );
    const decided = {
      title: recordInfo.title,
      publishedTs: recordInfo.firstSeen,
      channelId: recordInfo.channelId,
      source: "history-fallback",
    };
    reads.push({ videoId, ...decided });
    return decided;
  }
}

// The channel's current uploads list (newest first), read with the
// same yt-dlp the data engine collects with. Gives the live video
// ids and their durations; a video missing here and unreadable
// through the API cannot be shown to still stand public.
const ytdlp =
  process.env.VIEWMINT_YTDLP ||
  path.join(here, "..", "..", "tools", "venv", "bin", "yt-dlp");

const channelListingsCache = new Map();

function fetchChannelUploads(channelId) {
  if (channelListingsCache.has(channelId)) {
    return channelListingsCache.get(channelId);
  }
  const out = execFileSync(
    ytdlp,
    [
      "--no-check-certificate",
      "--extractor-args",
      "youtube:player_client=android",
      "--flat-playlist",
      "--playlist-end",
      "50",
      "-J",
      `https://www.youtube.com/channel/${channelId}/videos`,
    ],
    { timeout: 120000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  );
  const parsed = JSON.parse(out);
  const listings = new Map();
  for (const entry of parsed.entries || []) {
    if (entry && entry.id) {
      listings.set(entry.id, {
        duration:
          typeof entry.duration === "number" ? entry.duration : null,
      });
    }
  }
  channelListingsCache.set(channelId, listings);
  return listings;
}

function fetchVideoDuration(videoId) {
  const out = execFileSync(
    ytdlp,
    [
      "--no-check-certificate",
      "--extractor-args",
      "youtube:player_client=android",
      "-J",
      `https://www.youtube.com/watch?v=${videoId}`,
    ],
    { timeout: 120000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  );
  const parsed = JSON.parse(out);
  return typeof parsed.duration === "number" ? parsed.duration : null;
}

// --- History store ---

// Collector passes marked rounded in data-engine/data/
// rounded-passes.json (Wave C, 2026-12-05). The history store is
// append only and is never rewritten, so a rounded pass stays in
// the file; this sidecar is how readers know to skip it. A marked
// reading must never gate a settlement, never serve as a head to
// head base value, and never be the value a history fallback
// settles on. A missing or unreadable sidecar means no marked
// passes.
function roundedPassTs() {
  try {
    const raw = fs.readFileSync(
      path.join(dataDir, "rounded-passes.json"),
      "utf8"
    );
    const data = JSON.parse(raw);
    return new Set(
      (data.passes || []).map((p) => p.ts).filter((ts) => ts != null)
    );
  } catch {
    return new Set();
  }
}

function loadHistory() {
  const file = path.join(dataDir, "video-history.jsonl");
  const skipTs = roundedPassTs();
  const byVideo = new Map();
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);
    if (skipTs.has(row.ts)) continue;
    if (!byVideo.has(row.video_id)) byVideo.set(row.video_id, []);
    byVideo.get(row.video_id).push(row);
  }
  for (const rows of byVideo.values()) rows.sort((a, b) => a.ts - b.ts);
  return byVideo;
}

function settleVideo(market, history, reads) {
  const rows = history.get(market.videoId) || [];
  if (rows.length === 0) {
    return { status: "no-data", detail: "no recorded points for this video" };
  }
  const deciding = rows.find((r) => r.ts >= market.deadlineTs);
  const last = rows[rows.length - 1];
  if (!deciding) {
    return {
      status: "open",
      detail: `last recorded value ${last.views} views at ts ${last.ts}, deadline still ahead`,
    };
  }
  const decided = decideViews(market.videoId, deciding.views, reads);
  const outcome = decided.views >= market.threshold ? "YES" : "NO";
  const sourceNote =
    decided.source === "youtube-data-api"
      ? `YouTube Data API read at settlement time (history deciding point was ${deciding.views} views at ts ${deciding.ts})`
      : `history deciding point (API fallback, see stderr)`;
  return {
    status: "settled",
    outcome,
    detail: `deciding value: ${decided.views} views from the ${sourceNote} against a threshold of ${market.threshold}`,
  };
}

function settleBasket(market, history, reads) {
  // Combined views of a fixed set of videos: the history store
  // gates each video (a recorded point at or after the deadline
  // must exist), the API read at settlement time supplies each
  // deciding value, and the values are summed. If any video has
  // no point at or after the deadline, the market stays open.
  let sum = 0;
  const parts = [];
  for (const videoId of market.videoIds) {
    const rows = history.get(videoId) || [];
    if (rows.length === 0) {
      return { status: "no-data", detail: `no recorded points for video ${videoId}` };
    }
    const deciding = rows.find((r) => r.ts >= market.deadlineTs);
    if (!deciding) {
      const last = rows[rows.length - 1];
      return {
        status: "open",
        detail: `video ${videoId} has no point at or after the deadline yet; its last recorded value is ${last.views} views at ts ${last.ts}`,
      };
    }
    const decided = decideViews(videoId, deciding.views, reads);
    sum += decided.views;
    parts.push(
      `${videoId} ${decided.views}${decided.source === "history-fallback" ? " (history fallback)" : ""}`
    );
  }
  const outcome = sum >= market.threshold ? "YES" : "NO";
  return {
    status: "settled",
    outcome,
    detail: `combined ${sum} views against a threshold of ${market.threshold} (${parts.join(", ")}); values from the YouTube Data API at settlement time unless marked as history fallback`,
  };
}

function settleHeadToHead(market, history, reads) {
  // Gain race over a fixed window: for each video, the gain is the
  // end value minus the base value. The base is the last recorded
  // point at or before the window start (history store; the API
  // cannot supply a past count). The end value is the API read at
  // settlement time, gated on a recorded point at or after the
  // window end existing in the history store. YES when video A's
  // gain is strictly greater than video B's.
  function gain(videoId) {
    const rows = history.get(videoId) || [];
    if (rows.length === 0) return { status: "no-data" };
    const base = [...rows].reverse().find((r) => r.ts <= market.startTs);
    const deciding = rows.find((r) => r.ts >= market.deadlineTs);
    if (!base || !deciding) return { status: "open", base, deciding, rows };
    const decided = decideViews(videoId, deciding.views, reads);
    return {
      status: "ok",
      gain: decided.views - base.views,
      base,
      deciding,
      endViews: decided.views,
      endSource: decided.source,
    };
  }
  const a = gain(market.videoIdA);
  const b = gain(market.videoIdB);
  if (a.status === "no-data" || b.status === "no-data") {
    return { status: "no-data", detail: "no recorded points for one of the two videos" };
  }
  if (a.status !== "ok" || b.status !== "ok") {
    const lastA = (history.get(market.videoIdA) || []).slice(-1)[0];
    const lastB = (history.get(market.videoIdB) || []).slice(-1)[0];
    return {
      status: "open",
      detail: `window not closed yet; last recorded values are ${lastA ? lastA.views : "?"} for A and ${lastB ? lastB.views : "?"} for B`,
    };
  }
  const outcome = a.gain > b.gain ? "YES" : "NO";
  return {
    status: "settled",
    outcome,
    detail: `gain A ${a.gain} views (${a.base.views} -> ${a.endViews}${a.endSource === "history-fallback" ? ", history fallback" : ", API read"}) against gain B ${b.gain} views (${b.base.views} -> ${b.endViews}${b.endSource === "history-fallback" ? ", history fallback" : ", API read"})`,
  };
}

function loadUploadsRecord() {
  const file = path.join(dataDir, "new-uploads.json");
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

function settleUpload(market, history, uploadsRecord, allMarkets, reads) {
  // Upload count and episode presence for one channel. The gate is
  // the same as every other kind: the recorded history must reach
  // the deadline before anything can be decided from it. The count
  // comes from the engine's record (the new upload discovery record
  // and the history store rows for the channel) widened by the
  // channel's live uploads list, and each candidate's deciding
  // facts (title, exact published time, still public) are read
  // from YouTube at settlement time through decideUpload, with the
  // record as the loudly logged fallback.
  let newest = 0;
  for (const rows of history.values()) {
    if (rows.length > 0) newest = Math.max(newest, rows[rows.length - 1].ts);
  }
  if (newest < market.deadlineTs) {
    return {
      status: "open",
      detail: `the recorded history's newest point is at ts ${newest}, before the deadline ts ${market.deadlineTs}; the window has not closed in the record yet`,
    };
  }

  // The market's own stated terms, read from its rule: a count
  // market that says long videos names the length in seconds; a
  // presence market (threshold null) names the title it waits for.
  // If the words are not there, the branch refuses to guess.
  let minDuration = null;
  if (/long video/i.test(market.rule)) {
    const m = /over (\d+) seconds/i.exec(market.rule);
    if (!m) {
      return {
        status: "no-data",
        detail:
          "the market's rule says long videos but names no length in seconds; refusing to guess",
      };
    }
    minDuration = Number(m[1]);
  }
  let titlePrefix = null;
  if (market.threshold === null || market.threshold === undefined) {
    const m =
      /title begins with “([^”]+)”/.exec(market.rule) ||
      /title begins with "([^"]+)"/.exec(market.rule);
    if (!m) {
      return {
        status: "no-data",
        detail:
          "the presence market's rule does not name the title it waits for; refusing to guess",
      };
    }
    titlePrefix = m[1];
  }
  const required = market.threshold == null ? 1 : market.threshold;
  const startTs = market.startTs || 0;

  // Candidates: every video the record ties to this channel, plus
  // every video on the channel's live uploads list.
  const candidates = new Map();
  const addCandidate = (videoId, info) => {
    if (!candidates.has(videoId)) candidates.set(videoId, info);
  };
  for (const [videoId, info] of Object.entries(uploadsRecord)) {
    if (info.channel_id === market.channelId) {
      addCandidate(videoId, {
        title: info.title || "",
        firstSeen: info.first_seen || 0,
        channelId: info.channel_id,
      });
    }
  }
  for (const [videoId, rows] of history) {
    if (rows.length > 0 && rows[0].channel_id === market.channelId) {
      addCandidate(videoId, {
        title: "",
        firstSeen: rows[0].ts,
        channelId: market.channelId,
      });
    }
  }
  let listings = null;
  try {
    listings = fetchChannelUploads(market.channelId);
    for (const videoId of listings.keys()) {
      addCandidate(videoId, {
        title: "",
        firstSeen: 0,
        channelId: market.channelId,
      });
    }
  } catch (err) {
    console.error(
      `UPLOAD LIST READ FAILED for channel ${market.channelId} (${err.message}); settling from the engine record and the per video API reads only.`
    );
  }

  // Presence markets: the titled episode another market in the
  // file already points at is the baseline. It never counts
  // itself, and nothing published at or before it counts as the
  // new episode the market waits for.
  const baselineIds = new Set();
  let baselineFloor = startTs;
  if (titlePrefix) {
    for (const other of allMarkets) {
      if (other.id === market.id || !other.videoId) continue;
      if (other.channelId !== market.channelId) continue;
      if (!(other.videoTitle || "").startsWith(titlePrefix)) continue;
      baselineIds.add(other.videoId);
      const recordInfo = candidates.get(other.videoId) || {
        title: other.videoTitle,
        firstSeen: 0,
        channelId: market.channelId,
      };
      const decided = decideUpload(other.videoId, recordInfo, reads);
      if (decided.publishedTs > baselineFloor) {
        baselineFloor = decided.publishedTs;
      }
    }
  }

  const counted = [];
  const unverifiable = [];
  for (const [videoId, recordInfo] of candidates) {
    if (baselineIds.has(videoId)) continue;
    const decided = decideUpload(videoId, recordInfo, reads);
    if (decided.channelId && decided.channelId !== market.channelId) continue;
    if (titlePrefix && !decided.title.startsWith(titlePrefix)) continue;
    if (titlePrefix) {
      if (decided.publishedTs <= baselineFloor) continue;
    } else if (decided.publishedTs < startTs) {
      continue;
    }
    if (decided.publishedTs > market.deadlineTs) continue;
    if (minDuration !== null) {
      let duration =
        listings && listings.has(videoId)
          ? listings.get(videoId).duration
          : null;
      if (duration === null) {
        try {
          duration = fetchVideoDuration(videoId);
        } catch {
          duration = null;
        }
      }
      if (duration === null) {
        unverifiable.push(videoId);
        continue;
      }
      if (duration <= minDuration) continue;
    }
    counted.push(
      `${videoId} "${decided.title}" published ts ${decided.publishedTs}${decided.source === "history-fallback" ? " (history fallback)" : ""}`
    );
  }
  const outcome = counted.length >= required ? "YES" : "NO";
  const countWord = titlePrefix
    ? "new titled uploads"
    : minDuration !== null
      ? "long uploads in the window"
      : "uploads in the window";
  return {
    status: "settled",
    outcome,
    detail: `counted ${counted.length} ${countWord} against a requirement of ${required}${counted.length ? ` (${counted.join("; ")})` : ""}${unverifiable.length ? `; not counted, duration unreadable: ${unverifiable.join(", ")}` : ""}; deciding facts from the YouTube Data API at settlement time unless marked as history fallback`,
  };
}

function settleAverage(market) {
  const metricsFile = path.join(dataDir, "metrics-latest.json");
  if (!fs.existsSync(metricsFile)) {
    return { status: "no-data", detail: "metrics-latest.json not found" };
  }
  const metrics = JSON.parse(fs.readFileSync(metricsFile, "utf8"));
  if (!metrics.date || metrics.date < market.snapshotDate) {
    const channel = (metrics.channels || []).find(
      (c) => c.channel_id === market.channelId
    );
    return {
      status: "open",
      detail: `newest snapshot is dated ${metrics.date || "unknown"}, market settles on the snapshot dated ${market.snapshotDate}; current avg_views_recent is ${channel ? channel.avg_views_recent : "unavailable"}`,
    };
  }
  const snapshotFile = path.join(dataDir, `snapshot-${market.snapshotDate}.json`);
  void snapshotFile;
  const channel = (metrics.channels || []).find(
    (c) => c.channel_id === market.channelId
  );
  if (!channel) return { status: "no-data", detail: "channel not in metrics" };
  const outcome = channel.avg_views_recent >= market.threshold ? "YES" : "NO";
  return {
    status: "settled",
    outcome,
    detail: `avg_views_recent ${channel.avg_views_recent} in the snapshot dated ${metrics.date} against a threshold of ${market.threshold}`,
  };
}

function recordSettlementReads(market, reads) {
  // Append the values that decided a settled market to the audit
  // record. A write failure must never block the settlement
  // report, so it is caught and printed instead.
  try {
    const file = path.join(dataDir, "api-settlement-reads.jsonl");
    const ts = Math.floor(Date.now() / 1000);
    for (const read of reads) {
      fs.appendFileSync(
        file,
        JSON.stringify({ ts, market_id: market.id, ...read }) + "\n"
      );
    }
  } catch (err) {
    console.error(
      `AUDIT WRITE FAILED for market ${market.id}: ${err.message} (settlement result above still stands)`
    );
  }
}

function main() {
  const { markets } = JSON.parse(fs.readFileSync(marketsFile, "utf8"));
  const history = loadHistory();
  const uploadsRecord = loadUploadsRecord();
  for (const market of markets) {
    const reads = [];
    const result =
      market.kind === "average"
        ? settleAverage(market)
        : market.kind === "basket"
          ? settleBasket(market, history, reads)
          : market.kind === "headtohead"
            ? settleHeadToHead(market, history, reads)
            : market.kind === "upload"
              ? settleUpload(market, history, uploadsRecord, markets, reads)
              : settleVideo(market, history, reads);
    if (result.status === "settled" && reads.length > 0) {
      recordSettlementReads(market, reads);
    }
    const head =
      market.kind === "headtohead"
        ? `${market.id} · ${market.channelName} vs ${market.channelNameB} · gain race`
        : market.kind === "basket"
          ? `${market.id} · ${market.channelName} · combined threshold ${market.threshold}`
          : market.kind === "upload"
            ? market.threshold == null
              ? `${market.id} · ${market.channelName} · next titled upload by the deadline`
              : `${market.id} · ${market.channelName} · upload threshold ${market.threshold}`
            : `${market.id} · ${market.channelName} · threshold ${market.threshold}`;
    if (result.status === "settled") {
      console.log(`${head}\n  SETTLED ${result.outcome} · ${result.detail}`);
    } else if (result.status === "open") {
      console.log(`${head}\n  OPEN · ${result.detail}`);
    } else {
      console.log(`${head}\n  NO DATA · ${result.detail}`);
    }
  }
}

main();
