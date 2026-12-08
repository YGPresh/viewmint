// Builds src/data/channels.json from the ViewMint data engine output.
//
// Sources (read from ../../data-engine/data relative to this site folder):
//   metrics-latest.json       ranked metrics: subscribers, average views,
//                             health score and flags per channel
//   snapshot-YYYY-MM-DD.json  the newest snapshot, which carries the views
//                             of each channel's latest videos for charts
//
// Run it with: npm run data
// It also runs automatically before every build (the prebuild step). When
// the data engine folder is not present, for example on Vercel where only
// this site folder is deployed, it keeps the channels.json already in the
// repo and exits cleanly, so the deployed page keeps the last real numbers.

import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatDisplayName } from "../src/lib/formats.js";

const siteRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(siteRoot, "..", "data-engine", "data");
const outFile = join(siteRoot, "src", "data", "channels.json");


// Category for each tracked channel, keyed by channel id. The homepage
// tabs filter on these labels. A channel with no entry here carries a
// null category and shows under the All tab only.
//
// CATEGORY RULE (locked by Bami, 2026-12-01, permanent): never guess or
// default a channel's category, and never take it from the channel
// name. Whenever a channel is added or checked, its category is
// verified strictly from its real channel description and its latest
// video titles. The 2026-12-01 audit of all 35 channels, with the bio
// and titles behind every call, is saved in the data engine at
// data/category-audit-2026-12-01.json.
const CATEGORIES = {
  "UC1fKT0wuhchtclPqpdWEnHw": "Gaming & Culture", // NeverKnowsBest
  "UCfi5WDLF5paBigZnKSsPiEw": "True Crime & Mystery", // VICE Vault
  "UCj3dz5z4zca7sTiYa7ZixwQ": "True Crime & Mystery", // Cold Trace - True Crime Stories
  "UCNJ1Ymd5yFuUPtn21xtRbbw": "AI & Tech", // AI Explained
  "UC7R28A21ABhLnvY9bRed8MQ": "Nature & Auto", // Nature's Moments
  "UCTGrgT-Ld4kH3CxHnCMGn8w": "Nature & Auto", // Big Car
  "UCrD9iL5Lkzio-llw6dXDw_w": "True Crime & Mystery", // Unreal True Crime
  "UCjRdMPERN1T0LwAtnshS9UQ": "True Crime & Mystery", // Mysterious 7
  "UCzhYQIZPJhiiBWQHMSX5MDQ": "True Crime & Mystery", // JustThoughtLounge
  "UCNrPx4xwHL1MstsB_Ma7jlw": "True Crime & Mystery", // Elli Mac
  "UCoy6cTJ7Tg0dqS-DI-_REsA": "AI & Tech", // Chase AI
  "UCqcbQf6yw5KzRoDDcZ_wBSw": "AI & Tech", // Wes Roth
  "UCbY9xX3_jW5c2fjlZVBI4cg": "AI & Tech", // TheAIGRID
  "UCJjUlbs-ZEo4draiZzz66sQ": "Nature & Auto", // WILD NATURE
  "UC_x36zCEGilGpB1m-V4gmjg": "AI & Tech", // IndyDevDan
  "UCW9QJjdFT9IdCjGpf1U74GQ": "True Crime & Mystery", // Beyond Creepy
  "UCYA3DesO9xrrXQOEXR1IYgA": "True Crime & Mystery", // True Crime Documentary
  "UCfQNB91qRP_5ILeu_S_bSkg": "AI & Tech", // Alex Finn
  "UCS-syryA4XxV1d-7eUk6HDQ": "True Crime & Mystery", // Crime Zone
  "UC3KX9qPhy89UdoXvE_EV87A": "True Crime & Mystery", // True Crime - Jack!
  "UCPjNBjflYl0-HQtUvOx0Ibw": "Business", // Greg Isenberg
  "UCwX8RD5ivBjTm1QHIv7fm_Q": "Gaming & Culture", // Nookrium
  "UCpYlbN5NYXLT6TXxuLAef5A": "Gaming & Culture", // Story of X
  "UCXyJmt3PKv0fbsU9DtcreEw": "Nature & Auto", // Calm Space
  "UCMwVTLZIRRUyyVrkjDpn4pA": "AI & Tech", // Cole Medin
  "UCDBWYQIxRp1cWyFHO8RE07g": "Gaming & Culture", // NoMad
  "UCFmKR2RZxmWM8lb-Rb1o1pQ": "Gaming & Culture", // Definitely Bored Oranges
  "UCsjIKLZHDQDUerra3naTHQA": "AI & Tech", // Ho Young Won
  "UCTNEyXNnGpMqpR3eb9w1hyw": "Gaming & Culture", // Rob's Media
  "UCg3tygBbdzyLEZ4lPMpCAFw": "AI & Tech", // Byte Review
  "UCysrLtMd8M_FvgnZjQ875qw": "AI & Tech", // Tech It Before You Wreck It
  "UCjnOClGh5RS3IB_hWCzvcPQ": "Gaming & Culture", // Going Indie
  "UCUOKq4-XMOzHIAGdunZROqQ": "Gaming & Culture", // DerangedDoomer
  "UCbfZu3aEzvSVjOnZnQr6r2Q": "Gaming & Culture", // Explorist
  "UCRG_N2uO405WO4P3Ruef9NA": "AI & Tech", // The Friday Checkout
  "UCyZVCV9xhrCyz4hPehvb4Wg": "Gaming & Culture", // Internet Today
  // Launch wave promotions (2026-12-04): every label verified from
  // the channel's own API description and latest video titles, the
  // evidence held in the data engine at
  // data/launch-verify-2026-12-04.json.
  "UCpoDubCFwGJo-opOhpDjuiw": "Sports Stories", // The Ring Historian
  "UCUVAAuBjnDPd1xhJtUhNpaQ": "Nature & Auto", // Hagerty Drivers Foundation
  "UCyX6ev3e3JFuZg1NEad8iPg": "History", // The Sterling Archive
  "UCOGlIoVTya6oBHdcYyOXJJA": "Business", // George Clicks
  "UCTK2986C8O0q-payPUtNFSQ": "Sports Stories", // Dynasty Documentaries
  "UCr_dwWiMTa95J0eJhY2qRFA": "History", // Fireplace Stories
  "UCAQT5PJUvzCz-OXSiRcF1iQ": "Sports Stories", // More Than Athletes
  "UChTBjLpnzZWyVk63xdnM2Fg": "Sports Stories", // Sport X
  "UCEENWVBdvDy-QWfuQoXC9HQ": "AI & Tech", // Species | Documenting AGI
  "UCUiD1Ph7YbaQfBEn_Lr0DPw": "Gaming & Culture", // Selwen
  "UCIXccIKvDXeCiotkUV_vKZw": "True Crime & Mystery", // NEW Unsolved Mysteries
  "UCaiRK8HOPpj3v-WuUsAFUZg": "Travel", // World Tour
  "UCe1Mh6sCPbsIgsgso3QPOow": "Space & Science", // Actual Space
  "UCmEBjcZ7Yw6ayn1AOhgAlVg": "Stories & Narration", // Red Trailz
  "UC6WOxrSKLW8VagrNkfvi6EQ": "Nature & Auto", // THE SQUIDD
  "UC9fHMOaJXWjqFx597YH99sw": "Sports Stories", // Fight Story
  "UCHuT42wxxfhgtGY9y3DRuaw": "True Crime & Mystery", // Deeply Criminal
  "UCTPaH5uxhK1dq5fFaG5ob7Q": "True Crime & Mystery", // Sleepy Mystery Channel
  "UC5Ih2oPBZpOQTCu0CcT3U8A": "True Crime & Mystery", // Crimes Of Reddit
  "UCUsvfMZkqh-n214NYSgAfJQ": "Stories & Narration", // babyjamie1
  "UCp0N3JPuZodsORz_WAK2RgA": "AI & Tech", // AM I?
  "UCM1og9pwIfAlg2jEtWh-Z7A": "Gaming & Culture", // Sakharu Baguette
  "UCNpjH9MosivtBOa45Hbu39g": "True Crime & Mystery", // Red File
  "UCVdDUN69YsAXPxh2y71sMtQ": "Gaming & Culture", // I Finished A Video Game
  "UCZVhyqi9QA74rDYhheS9U-A": "Sports Stories", // DarkSideSports
  "UC6sSJ_Mm8F6jT53MckuOkOQ": "True Crime & Mystery", // Primetime Crime
  "UC9PIn6-XuRKZ5HmYeu46AIw": "True Crime & Mystery", // Barely Sociable
  "UC981y22NmOqtqHlp_F9Cg-g": "Celebrity & Entertainment", // Crackle Celebrity Insider
  "UCSIZ7Juq1t1six5rd31D9SA": "True Crime & Mystery", // Her Crime Stories & Mysteries
  "UCNMYqL3oYecTEet-GAIDS6A": "Nature & Auto", // automobilistic
  "UCoV5rqQ-ZwLahX1Q0aEsneA": "True Crime & Mystery", // STAYAWAKE - Crime & Psychology
  "UCjnYCUIym8wNRjLtZCc6gNg": "True Crime & Mystery", // Dr Insanity
  "UCnbvPS_rXp4PC21PG2k1UVg": "Gaming & Culture", // Gaming Historian
  "UC6i4-GuVpkcR_1UbgfldM_g": "Business", // Big Company
  "UCQTy7TKZTsi_vmKXGBaGJBw": "Sports Stories", // Piotrekz Productions
  "UCwJAND_QSGSofNub2sC3Yeg": "True Crime & Mystery", // Caught on Record
  "UCuK9EsD9_g-pc0phqs_jG7Q": "Sports Stories", // Schulze Sports Stories
  "UCstDUVOrb-5fbrgGsyhH4lw": "Sports Stories", // Stopapupa
  "UCxHLw2kabqW3lJUEl8v1qkg": "History", // Honorable Mention
  "UCFJhbxFG4moVwrimaGYTcrA": "True Crime & Mystery", // CrimeFiles C4
  "UCBV6H_ZzQHW8O1h7NoiaW_w": "Gaming & Culture", // Born in Lore
  "UCgFBk95Tg_ElJ9yXOv8BADQ": "History", // Hidden Warworks
  "UC51z1Rn0zevAK9xWpfMg_ZA": "History", // Iron Behemoth
  "UCdB_qOVeY6nl-8-DHpADV-g": "Space & Science", // The Scale Room
  "UCZkXbMH4DMKbpzh846FOqPQ": "History", // Vikings Life
  "UCkZcy-i6QMmlF4xAk2SaU2g": "Gaming & Culture", // ChessEXE
  "UCKqEnBgqyHACPgp_7XA3eIA": "Stories & Narration", // WhatWouldYouDo  "UCk4p2adfqKmHDJLY3bXmQhQ": "Stories & Narration", // No Rewatch
  "UCMh_BNbRBmEeNgStI_0A8LQ": "History", // StickMayhem
  "UCKP8tASyzlO-HAZGdCOKtLQ": "History", // Black Box Archives
  "UCJ_Xq2X9Qq7qUpjeXdXNKqw": "Celebrity & Entertainment", // Tom Compagnoni
  "UC0n45uOFmFbJyhmOvotyUHg": "Gaming & Culture", // Grim Ledger
  "UCQm6HkGvqVL_pPkivik9xFA": "Business", // POV Wealth Pathways
  "UCORk-yAJnuzbpHiH6KelTJA": "Gaming & Culture", // Retro Refactored
  "UCyAdgyZa96XMtWXrpVIv12Q": "Stories & Narration", // PlanetIF
  "UCCt0j40IopgCcWPrT0S-RZw": "True Crime & Mystery", // American Court TV
  "UCAaaRZ9MlSrFA1E9FduixDg": "History", // Barracks Bag
  "UCniGTAVNlOuaYzaC8cjzeiw": "Stories & Narration", // Read Before Dark
  "UCHyBPUGGDkdjZp2UuDAyo0Q": "Nature & Auto", // StickMania
  "UCQhOmFsZcEiLLyiwAOiZk6g": "Space & Science", // ByShowFact
  "UCGkq4FXex_Rmvdj4dJK1oaA": "Gaming & Culture", // Rover Explains
  "UCZgRIos-Sj8VokR1MsVfZBA": "True Crime & Mystery", // Overruled!
  "UCq8rVKhgERlnS9WrRH5Djhw": "Space & Science", // youSeeWhy
  "UCj9ftYjBKAbBQ-VUL5bcwqw": "Stories & Narration", // Screen Thinking
  "UC78iYFv67Hdts38Yr1bMIUA": "Space & Science", // Rocketyard
  "UCTVYaQJd4YZUuP3FonfvNcQ": "Gaming & Culture", // SECTION VI
  "UCVQiVCgJktOFsaKZDZP4Qew": "History", // Warm Inside
  "UCLShdv3pSBK2k66WvO2prLA": "Gaming & Culture", // SuperScale
  "UCyUell2zZMCU1Qb-cKxo7Lw": "History", // No Way Up
  "UC6zV6YTKY8LP_-siGVAS3gA": "Gaming & Culture", // Spil ;)
  "UCIpt3xNuCcrl0Je2t3L0pkg": "Nature & Auto", // Wildlife Canada
  "UCQJgSVcwIyWiBu3gsw2IK5Q": "True Crime & Mystery", // Mr. Silence
  "UCglObDYigVob8uQZCnppWgg": "Gaming & Culture", // mcsleepy

  "UChjc0HZTiBxm_rd7ludbeLQ": "Stories & Narration", // Drawn In
  "UCrdQ8oyNq_D-fHNo6yQC44g": "History", // Mythological Man
  "UCAtJ7BLS0XVuWFOt7DXtBnw": "Stories & Narration", // Invoxion
  "UC0ZaS17K8L_YlBNLqfFc6Kg": "History", // Gribnax
  "UCAZZnoBxjS1_ryEKq7mY-Sw": "History", // Telltale Boats
  "UCyZCajo77B-4cAPy_g2Y1Qw": "Celebrity & Entertainment", // Film Reflections
  "UCaNtqwLBf5__ZGTD-xVxqYw": "Gaming & Culture", // Lerius
  "UC4vybN9DcpkxMMLmX9xWT_w": "Space & Science", // Bit by Bit Explained
  "UCOGL2D26c9m4jyvx2vDwXaQ": "History", // Deep Past
  "UCOLpP7l5Bmne_8M8goAjPqg": "History", // Forgotten US Military
  "UC7uafHHjlhQJrBBBKR225WA": "Stories & Narration", // Maybe Smart
  "UC1bju5oNdtBEod9jBjVgLDw": "Stories & Narration", // rooked
  "UCEwbkI91uCLJnbf9Wf67X9w": "Stories & Narration", // Headlamp Guy
  "UC27jt1GaL9V7-WVW4_0zq7Q": "History", // Okeanos History
  "UC88Pk3tuQZ_pJUVQi9wUYsg": "Celebrity & Entertainment", // Otto Stories
  "UCUXZgSMTJmPNFHUvKJGMe-Q": "Nature & Auto", // ApexMorph
  "UCOQc5-BxnyX4JXZ4_b_pJaw": "Stories & Narration", // Lazarus Films
  "UCD1BasgnltyEaAuaePjEjwA": "History", // Lived Inside
  "UCtfXZk0e7UnKxtTd-cXGd0Q": "History", // Breachfall
  "UCEzzDq3-y4piqbhrebnfAWw": "Stories & Narration", // SB docs
  "UC_iZHiSZPWNWv2U9vxVpTFg": "History", // Colossal Feats
  "UC8hvY6Lh7OqQ8T1KYzoEeJw": "Stories & Narration", // TRZ_FTB
  "UCOwywQzlbTTWdZA0Oxwhf9w": "Business", // Mr. Company
  "UCYUxF3fzPzCCdrBdfJorLvA": "Nature & Auto", // Pulso Animal
};

// Coin tickers come from the locked registry in the data engine
// (data/tickers.json, written by data-engine/tickers.py under the
// naming rule Bami locked on 2026-12-05: the channel's most
// distinctive word, filler never sources, capitals, letters only,
// 3 to 8 letters, one ticker per channel forever). The data build
// never derives a ticker: a channel with no registry entry carries
// no ticker until the naming step locks one in at promotion time,
// and its surfaces simply show no ticker chip.
let TICKER_REGISTRY = {};
const tickersFile = join(dataDir, "tickers.json");
if (existsSync(tickersFile)) {
  try {
    const stored = JSON.parse(readFileSync(tickersFile, "utf8"));
    for (const [cid, rec] of Object.entries(stored.tickers || {})) {
      if (rec && rec.ticker) TICKER_REGISTRY[cid] = rec.ticker;
    }
  } catch {
    TICKER_REGISTRY = {};
  }
}

function tickerFor(channelId) {
  return TICKER_REGISTRY[channelId] || null;
}

// Entry times (Index wave, Dec 6, 2026): the data engine's
// first-seen store records the first check at which each video
// was seen, keyed by video id. A channel's entry time is the
// earliest first-seen across its videos — the honest moment
// the channel entered the counted record. The Index row's
// relative time ("5d ago") reads from this and nothing else;
// a channel with no record carries no entry time.
let FIRST_SEEN_BY_CHANNEL = {};
const firstSeenFile = join(dataDir, "first-seen.json");
if (existsSync(firstSeenFile)) {
  try {
    const store = JSON.parse(readFileSync(firstSeenFile, "utf8"));
    for (const rec of Object.values(store || {})) {
      if (!rec || !rec.channel_id || typeof rec.first_seen !== "number") {
        continue;
      }
      const prev = FIRST_SEEN_BY_CHANNEL[rec.channel_id];
      if (prev === undefined || rec.first_seen < prev) {
        FIRST_SEEN_BY_CHANNEL[rec.channel_id] = rec.first_seen;
      }
    }
  } catch {
    FIRST_SEEN_BY_CHANNEL = {};
  }
}

const FLAG_LABELS = {
  spike: "Spike",
  fading: "Fading",
  breakout_video: "Breakout video",
};

function main() {
  const metricsFile = join(dataDir, "metrics-latest.json");
  if (!existsSync(metricsFile)) {
    console.warn(
      "build-data: data engine output not found, keeping existing src/data/channels.json"
    );
    return;
  }

  const metrics = JSON.parse(readFileSync(metricsFile, "utf8"));

  // Newest snapshot file by name, for per video views.
  let videosByChannel = {};
  let videoListByChannel = {};
  let topVideoByChannel = {};
  let avatarByChannel = {};
  const snapshots = readdirSync(dataDir)
    .filter((f) => /^snapshot-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort();
  if (snapshots.length > 0) {
    const snapshot = JSON.parse(
      readFileSync(join(dataDir, snapshots[snapshots.length - 1]), "utf8")
    );
    for (const entry of snapshot) {
      if (entry.avatar_url) avatarByChannel[entry.channel_id] = entry.avatar_url;
      const latest = (entry.latest_videos || []).filter(
        (v) => typeof v.views === "number"
      );
      const views = latest.map((v) => v.views).slice(0, 10);
      // The snapshot lists newest first. Reverse so the chart reads in
      // time order, oldest on the left and newest on the right.
      videosByChannel[entry.channel_id] = views.reverse();
      // The top breakout video is the latest video with the most views.
      // Its id and title ride along so the preview page can link
      // straight to it on YouTube. The views count matches the metrics
      // top_recent_video_views for every channel.
      let top = null;
      for (const v of latest) {
        if (!v.id || !v.title) continue;
        if (!top || v.views > top.views) {
          top = { id: v.id, title: v.title, views: v.views };
        }
      }
      if (top) topVideoByChannel[entry.channel_id] = top;
      // The channel's counted videos as a list (channel page
      // wave, Dec 6, 2026): every latest video with a real id,
      // title and count, strongest first, so the channel page
      // can lead with the top three and fold the rest. The
      // first entry is the same video topVideoByChannel holds.
      videoListByChannel[entry.channel_id] = latest
        .filter((v) => v.id && v.title)
        .map((v) => ({ id: v.id, title: v.title, views: v.views }))
        .sort((a, b) => b.views - a.views);
    }
  }

  // Previous snapshot health, the same measure the daily metrics
  // carry (average views of the latest eight videos over
  // subscribers), so every channel can show an honest health
  // delta against the last daily snapshot. Null when no earlier
  // snapshot exists; the site then shows the health itself.
  let prevHealthByChannel = {};
  if (snapshots.length > 1) {
    try {
      const prev = JSON.parse(
        readFileSync(join(dataDir, snapshots[snapshots.length - 2]), "utf8")
      );
      for (const entry of prev) {
        const subs = Number(entry.subscribers);
        const views = (entry.latest_videos || [])
          .filter((v) => typeof v.views === "number")
          .map((v) => v.views)
          .slice(0, 8);
        if (subs > 0 && views.length > 0) {
          prevHealthByChannel[entry.channel_id] =
            views.reduce((a, b) => a + b, 0) / views.length / subs;
        }
      }
    } catch {
      prevHealthByChannel = {};
    }
  }

  // Health series (launch wave addition, Dec 4, 2026): the
  // channel's health at every daily check the engine holds, from
  // the same snapshot files and the same measure as the headline
  // health (average views of the latest eight videos over
  // subscribers, computed per check). A check with no usable
  // subscriber count or no counted video contributes no point,
  // never a false zero. The series rides only when at least three
  // real checks stand behind it; thinner than that, the channel
  // page draws nothing, because a line through two points would
  // pretend to a shape the checks do not hold.
  const healthSeriesByChannel = {};
  for (const snapName of snapshots) {
    try {
      const snap = JSON.parse(readFileSync(join(dataDir, snapName), "utf8"));
      for (const entry of snap) {
        const subs = Number(entry.subscribers);
        const views = (entry.latest_videos || [])
          .filter((v) => typeof v.views === "number")
          .map((v) => v.views)
          .slice(0, 8);
        if (!(subs > 0) || views.length === 0) continue;
        const avg = views.reduce((a, b) => a + b, 0) / views.length;
        (healthSeriesByChannel[entry.channel_id] =
          healthSeriesByChannel[entry.channel_id] || []).push(
          Math.round((avg / subs) * 1000) / 1000
        );
      }
    } catch {
      // A broken snapshot never blocks the publish.
    }
  }

  // Channels removed from the board by ruling never come back,
  // whatever an upstream file still carries. Magicimals was
  // removed on 2026-12-05 (made for kids content, excluded by the
  // category law); its locked entry in data/tickers.json tells the
  // full story. This is the last gate before publish, standing
  // behind the membership filter in data-engine metrics.py.
  const REMOVED_CHANNEL_IDS = new Set(["UCoytcz-q2FUpXSi-qjX8WHg"]);

  const channels = (metrics.channels || [])
    .filter((c) => !REMOVED_CHANNEL_IDS.has(c.channel_id))
    .slice()
    .sort((a, b) => (b.health || 0) - (a.health || 0))
    .map((c, i) => ({
      rank: i + 1,
      channelId: c.channel_id,
      firstSeen: FIRST_SEEN_BY_CHANNEL[c.channel_id] ?? null,
      name: c.name,
      ticker: tickerFor(c.channel_id),
      healthSeries:
        (healthSeriesByChannel[c.channel_id] || []).length >= 3
          ? healthSeriesByChannel[c.channel_id]
          : null,
      avatarUrl: avatarByChannel[c.channel_id] || null,
      subscribers: c.subscribers,
      avgViews: c.avg_views_recent,
      medianViews: c.median_views_recent ?? null,
      health: c.health,
      healthDelta:
        c.health !== null &&
        c.health !== undefined &&
        prevHealthByChannel[c.channel_id] !== undefined
          ? Math.round((c.health - prevHealthByChannel[c.channel_id]) * 100) / 100
          : null,
      topRecentVideoViews: c.top_recent_video_views ?? null,
      category: CATEGORIES[c.channel_id] || null,
      flags: (c.flags || []).map((f) => FLAG_LABELS[f] || f),
      recentViews: videosByChannel[c.channel_id] || [],
      topVideo: topVideoByChannel[c.channel_id] || null,
      videos: videoListByChannel[c.channel_id] || [],
    }));

  // Velocity layer: real view movement per channel from the hourly
  // history store (data-engine velocity.py). Gains are null when no
  // real baseline check exists yet, and the site shows those windows
  // as still building. Nothing is estimated.
  let velocity = null;
  const velocityFile = join(dataDir, "velocity-latest.json");
  if (existsSync(velocityFile)) {
    velocity = JSON.parse(readFileSync(velocityFile, "utf8"));
  }
  const movementByChannel = (velocity && velocity.channels) || {};
  for (const ch of channels) {
    const m = movementByChannel[ch.channelId];
    if (m) {
      ch.movement = {
        gain1h: m.gain1h,
        gain4h: m.gain4h,
        gain24h: m.gain24h,
        gain7d: m.gain7d,
        gain30d: m.gain30d,
        speed: m.speed,
        peakSpeed24h: m.peakSpeed24h,
      };
      ch.topVideoSeries = m.series || [];
      if (m.newUpload) ch.newUpload = m.newUpload;
    } else {
      ch.movement = {
        gain1h: null,
        gain4h: null,
        gain24h: null,
        gain7d: null,
        gain30d: null,
        speed: null,
        peakSpeed24h: null,
      };
      ch.topVideoSeries = [];
    }
  }

  // Format layer: title skeletons, pattern groups and named baskets
  // from the stage engine (data-engine stages.py). Groups and baskets
  // ride inside this same data file so the regular data publish
  // carries them, and every channel gains the list of formats it
  // belongs to where the engine has membership data. When the stage
  // engine has not run yet, both lists stay empty and the site shows
  // no format claims at all.
  let formatsData = null;
  const formatsFile = join(dataDir, "formats-latest.json");
  if (existsSync(formatsFile)) {
    formatsData = JSON.parse(readFileSync(formatsFile, "utf8"));
  }
  const formatGroups = (formatsData && formatsData.groups) || [];
  const formatBaskets = (formatsData && formatsData.baskets) || [];
  const formatStyleBaskets = (formatsData && formatsData.style_baskets) || [];

  // Coin births: the public record of every format or style coin
  // birth (data-engine births.py writes data/births.json). A birth
  // is an event, not plumbing: the Formats page and the homepage
  // strip read this list. Entries turn "born" only when the coin
  // exists on chain; a birth with no record file means no births
  // are claimed anywhere on the site.
  let births = [];
  const birthsFile = join(dataDir, "births.json");
  if (existsSync(birthsFile)) {
    try {
      births = JSON.parse(readFileSync(birthsFile, "utf8")).births || [];
    } catch {
      births = [];
    }
  }

  // Member enrichment: every format member carries the best measured
  // record the engine holds for that channel, so format pages never
  // show a blank row. The member avatars map (data-engine
  // backfill_avatars.py) lays the base: a true avatar for every
  // format member, fetched from its own channel page, because the
  // tracking pipeline's own pull never stored candidate avatars.
  // Tracked candidates, the graduation cohort and the birth watch
  // supply their records next, and the tracked board channels,
  // collected daily, overwrite with the freshest figures. A member
  // with no record anywhere still carries its name and id, and its
  // row links to its YouTube channel.
  const memberData = {};
  const noteMember = (id, patch) => {
    if (!id) return;
    const cur = memberData[id] || (memberData[id] = {});
    for (const [k, v] of Object.entries(patch)) {
      if (v !== null && v !== undefined) cur[k] = v;
    }
  };
  const memberAvatarsFile = join(dataDir, "member-avatars.json");
  if (existsSync(memberAvatarsFile)) {
    const stored = JSON.parse(readFileSync(memberAvatarsFile, "utf8"));
    for (const [cid, rec] of Object.entries(stored.avatars || {})) {
      noteMember(cid, { avatarUrl: rec.avatar_url || null });
    }
  }
  const radarFile = join(dataDir, "radar-candidates.json");
  if (existsSync(radarFile)) {
    const radar = JSON.parse(readFileSync(radarFile, "utf8"));
    for (const c of radar.candidates || []) {
      noteMember(c.channel_id, {
        avatarUrl: c.avatar_url,
        subscribers: c.subscribers,
        avgViews: c.avg_views,
        health: c.health,
        category: c.category,
        topVideo: c.top_video_title
          ? {
              id: null,
              title: c.top_video_title,
              views: c.top_video_views ?? null,
            }
          : null,
      });
    }
  }
  const cohortFile = join(dataDir, "cohort.json");
  if (existsSync(cohortFile)) {
    const cohort = JSON.parse(readFileSync(cohortFile, "utf8"));
    for (const c of Array.isArray(cohort) ? cohort : []) {
      noteMember(c.channel_id, {
        avatarUrl: c.avatar_url,
        subscribers: c.subscribers,
        avgViews: c.avg_views,
        health: c.health_at_entry,
        category: c.category,
      });
    }
  }
  // The cohort collector stores a fresh avatar per channel in its
  // daily snapshots (cohort.py rides snapshot.fetch_avatar); the
  // newest one feeds member rows here, fresher than the stored map.
  const cohortSnaps = readdirSync(dataDir)
    .filter((f) => /^cohort-snapshot-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort();
  if (cohortSnaps.length > 0) {
    try {
      const snap = JSON.parse(
        readFileSync(join(dataDir, cohortSnaps[cohortSnaps.length - 1]), "utf8")
      );
      for (const entry of snap) {
        if (entry.avatar_url) {
          noteMember(entry.channel_id, { avatarUrl: entry.avatar_url });
        }
      }
    } catch {
      // A broken cohort snapshot never blocks the publish.
    }
  }
  const birthFile = join(dataDir, "birth-watch.json");
  if (existsSync(birthFile)) {
    const birth = JSON.parse(readFileSync(birthFile, "utf8"));
    for (const c of birth.channels || []) {
      const sparks = (c.spark_videos || [])
        .slice()
        .sort((a, b) => (b.views || 0) - (a.views || 0));
      const top = sparks[0];
      noteMember(c.channel_id, {
        avatarUrl: c.avatar_url,
        subscribers: c.subscribers,
        category: c.category,
        health: top ? top.ratio_subs : null,
        topVideo: top
          ? { id: top.video_id || null, title: top.title, views: top.views ?? null }
          : null,
      });
    }
  }
  // Daily member gains: the daily snapshot path records every
  // basket member as well (the board in data/history.jsonl, the
  // off board members in data/member-history.jsonl, both written
  // by the data engine's daily run). A member's 24h gain is its
  // top video's views against the daily point closest to 24 hours
  // earlier, inside the same 12 to 48 hour honesty window
  // velocity.py uses for the board. With fewer than two usable
  // points the gain stays null and the row reads as still
  // measuring. Nothing is estimated.
  const HOUR_MS = 3600 * 1000;
  const dailyPoints = {};
  // Member medians: the median of a channel's latest 8 videos,
  // computed wherever a store carries the per video views. The
  // newest record per channel wins. Board channels take the
  // metrics layer's own median (fresher, same window); this map
  // covers the format members the daily stores and snapshots hold.
  const medianOf = (views) => {
    if (!views || views.length === 0) return null;
    const s = views.slice().sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
  };
  const medianByChannel = {};
  const noteMedian = (cid, takenAt, views) => {
    if (!cid) return;
    const med = medianOf(
      (views || []).filter((v) => typeof v === "number").slice(0, 8)
    );
    if (med === null) return;
    const ts = takenAt ? Date.parse(takenAt) : 0;
    const cur = medianByChannel[cid];
    if (!cur || ts >= cur.ts) medianByChannel[cid] = { ts, med };
  };
  const addDailyRecord = (rec) => {
    if (!rec || !rec.channel_id || !rec.taken_at) return;
    const ts = Date.parse(rec.taken_at);
    if (!Number.isFinite(ts)) return;
    const viewsByVideo = {};
    for (const v of rec.latest_videos || []) {
      if (v && v.id && Number.isInteger(v.views)) viewsByVideo[v.id] = v.views;
    }
    if (Object.keys(viewsByVideo).length === 0) return;
    (dailyPoints[rec.channel_id] = dailyPoints[rec.channel_id] || []).push({
      ts,
      viewsByVideo,
    });
    noteMedian(
      rec.channel_id,
      rec.taken_at,
      (rec.latest_videos || []).map((v) => v.views)
    );
  };
  for (const storeName of ["history.jsonl", "member-history.jsonl"]) {
    const storeFile = join(dataDir, storeName);
    if (!existsSync(storeFile)) continue;
    for (const line of readFileSync(storeFile, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        addDailyRecord(JSON.parse(line));
      } catch {
        // A broken store line never blocks the publish.
      }
    }
  }
  // The dated snapshots carry per video views too: the newest board
  // snapshot and the newest member snapshot feed the same median
  // map, so a member measured by either road shows its median.
  for (const snapName of [snapshots[snapshots.length - 1]]) {
    if (!snapName) continue;
    try {
      const snap = JSON.parse(readFileSync(join(dataDir, snapName), "utf8"));
      for (const entry of snap) {
        noteMedian(
          entry.channel_id,
          entry.taken_at,
          (entry.latest_videos || []).map((v) => v.views)
        );
      }
    } catch {
      // A broken snapshot never blocks the publish.
    }
  }
  const memberSnaps = readdirSync(dataDir)
    .filter((f) => /^member-snapshot-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort();
  if (memberSnaps.length > 0) {
    try {
      const snap = JSON.parse(
        readFileSync(join(dataDir, memberSnaps[memberSnaps.length - 1]), "utf8")
      );
      for (const entry of snap) {
        noteMedian(
          entry.channel_id,
          entry.taken_at,
          (entry.latest_videos || []).map((v) => v.views)
        );
      }
    } catch {
      // A broken member snapshot never blocks the publish.
    }
  }
  const dailyGain24h = (points) => {
    if (!points || points.length < 2) return null;
    const sorted = points.slice().sort((a, b) => a.ts - b.ts);
    const last = sorted[sorted.length - 1];
    let topId = null;
    let topViews = null;
    for (const [id, views] of Object.entries(last.viewsByVideo)) {
      if (topViews === null || views > topViews) {
        topId = id;
        topViews = views;
      }
    }
    if (topId === null) return null;
    const target = last.ts - 24 * HOUR_MS;
    let best = null;
    let bestDist = null;
    for (const p of sorted.slice(0, -1)) {
      const age = last.ts - p.ts;
      if (age < 12 * HOUR_MS || age > 48 * HOUR_MS) continue;
      const base = p.viewsByVideo[topId];
      if (!Number.isInteger(base)) continue;
      const dist = Math.abs(p.ts - target);
      if (bestDist === null || dist < bestDist) {
        best = base;
        bestDist = dist;
      }
    }
    if (best === null) return null;
    return topViews - best;
  };
  const basketMemberIds = new Set();
  for (const b of formatBaskets) {
    for (const c of b.channels || []) basketMemberIds.add(c.channel_id);
  }
  for (const cid of basketMemberIds) {
    const g = dailyGain24h(dailyPoints[cid]);
    if (g !== null) noteMember(cid, { gain24h: g });
  }
  for (const ch of channels) {
    noteMember(ch.channelId, {
      onBoard: true,
      avatarUrl: ch.avatarUrl,
      subscribers: ch.subscribers,
      avgViews: ch.avgViews,
      medianViews: ch.medianViews,
      health: ch.health,
      category: ch.category,
      topVideo: ch.topVideo,
      gain24h: ch.movement ? ch.movement.gain24h : null,
      speed: ch.movement ? ch.movement.speed : null,
    });
  }
  const enrichMembers = (list) =>
    (list || []).map((m) => {
      const d = memberData[m.channel_id] || {};
      return {
        channel_id: m.channel_id,
        name: m.name,
        onBoard: d.onBoard === true,
        avatarUrl: d.avatarUrl || null,
        subscribers: d.subscribers ?? null,
        avgViews: d.avgViews ?? null,
        medianViews:
          d.medianViews ?? medianByChannel[m.channel_id]?.med ?? null,
        health: d.health ?? null,
        category: d.category || null,
        topVideo: d.topVideo || null,
        gain24h: d.gain24h ?? null,
        speed: d.speed ?? null,
        // The videos of this channel that sit inside this format,
        // as the stage engine matched them: their titles are the
        // format made visible on the member row. Only the
        // engine's own matched set rides here, never the
        // channel's wider catalogue.
        videos: (m.videos || [])
          .filter((v) => v && v.title)
          .map((v) => ({
            id: v.id ?? null,
            title: v.title,
            views: v.views ?? null,
          })),
      };
    });
  for (const b of formatBaskets) b.channels = enrichMembers(b.channels);
  for (const g of formatGroups) g.channels = enrichMembers(g.channels);
  for (const b of formatStyleBaskets) b.channels = enrichMembers(b.channels);
  // Held formats (Dec 4 name pass, generalised Dec 5): a
  // group whose only name is a raw word skeleton stays off
  // every public surface until its family earns a name a
  // stranger would understand. Three labels are held by
  // name from the Dec 4 pass: "grieving co x x no x x x x
  // x x" is one bodycam video's wording stretched over two
  // unrelated crime titles, "# x x x x x" joins a numbered
  // list video with an expert question video, and "the
  // x x x x" joins two unrelated "The Most" titles. The
  // general rule stands beside them (Peace's walk, Dec 5,
  // 2026): any group whose label is a raw skeleton (its
  // words are placeholders, x and # tokens) and which
  // carries no proper human name in the site's display
  // name table is held the same way, so a new raw skeleton
  // can never reach the public list by being new. Their
  // grading still runs in the engine and their data keeps
  // gathering; only the public face is held.
  const HELD_FORMAT_LABELS = new Set([
    "grieving co x x no x x x x x x",
    "# x x x x x",
    "the x x x x",
  ]);
  const isRawSkeletonLabel = (label) =>
    (label || "")
      .split(/\s+/)
      .some((t) => t === "x" || t === "#");
  const isHeldGroup = (g) =>
    HELD_FORMAT_LABELS.has(g.label) ||
    (isRawSkeletonLabel(g.label) &&
      formatDisplayName(g.label) === g.label);

  // Basket twins (moved above the membership build, Wave C,
  // 2026-12-05): a named basket is the public form of the group
  // it was drafted from. Where a basket's group keys name a group
  // carrying the exact same member channels, the group is the
  // same format wearing its working label, and the basket stands
  // alone for that family everywhere, channel pages included.
  // Before this move the twin check ran only over the published
  // group list, after membership was built, so a channel inside
  // such a group carried both entries into its page and the page
  // printed the format twice under its two names (Story of X
  // listed The Story Of twice in a row: once as the basket, once
  // as the group whose display name is also The Story Of).
  const twinKeys = new Set();
  for (const b of formatBaskets) {
    const bMembers = new Set((b.channels || []).map((c) => c.channel_id));
    for (const g of formatGroups) {
      if (!(b.group_keys || []).includes(g.key)) continue;
      const gMembers = new Set((g.channels || []).map((c) => c.channel_id));
      if (
        gMembers.size === bMembers.size &&
        [...gMembers].every((id) => bMembers.has(id))
      ) {
        twinKeys.add(g.key);
      }
    }
  }

  const membership = {};
  const addMembership = (channelId, entry) => {
    if (!channelId) return;
    (membership[channelId] = membership[channelId] || []).push(entry);
  };
  for (const b of formatBaskets) {
    for (const c of b.channels || []) {
      addMembership(c.channel_id, {
        name: b.name,
        stage: b.stage,
        kind: "basket",
        combinedViews: b.combined_views,
        channelCount: b.channel_count,
      });
    }
  }
  // Public kind: the engine's skeleton clustering is an internal
  // grouping; on public surfaces those families are pattern formats,
  // same as the engine's own pattern groups.
  const publicKind = (k) => (k === "skeleton" ? "pattern" : k);
  for (const g of formatGroups) {
    if (isHeldGroup(g)) continue;
    if (twinKeys.has(g.key)) continue;
    for (const c of g.channels || []) {
      addMembership(c.channel_id, {
        name: g.label,
        stage: g.stage,
        kind: publicKind(g.kind),
        combinedViews: g.combined_views,
        channelCount: g.channel_count,
      });
    }
  }
  const stageRank = { wave: 0, spread: 1, climb: 2, spark: 3, forming: 4 };
  for (const ch of channels) {
    const list = (membership[ch.channelId] || []).slice().sort((a, b) => {
      const ka = a.kind === "basket" ? 0 : 1;
      const kb = b.kind === "basket" ? 0 : 1;
      if (ka !== kb) return ka - kb;
      const ra = stageRank[a.stage] ?? 3;
      const rb = stageRank[b.stage] ?? 3;
      if (ra !== rb) return ra - rb;
      return (b.combinedViews || 0) - (a.combinedViews || 0);
    });
    // One format, one line on the channel page: the dedupe keys
    // on the name the visitor will actually read (the display
    // name), not the raw engine label, so two entries that print
    // as the same format can never stand side by side.
    const seen = new Set();
    ch.formats = list
      .filter((e) => {
        const printed = formatDisplayName(e.name);
        return seen.has(printed) ? false : (seen.add(printed), true);
      })
      .slice(0, 6);
  }

  // A named basket is the public form of the group it was drafted
  // from: the basket's own group keys name that group, and where
  // the two carry the exact same member channels the group is the
  // same format wearing its working label. Publishing both puts
  // one format on the index twice under two names for the same
  // family, with the same channels repeated on both pages, and
  // only the basket page carries the coin. The basket stands
  // alone for that family. A group a basket only partly covers
  // still publishes on its own. The twin set itself is computed
  // above the membership build, where it also keeps the twin
  // group out of every channel page's format list.
  // Held formats: the held set and the general raw skeleton
  // rule are defined above the membership build, where they
  // also keep held groups out of channel pages' format
  // lists. What is held there is held here.
  const publishedGroups = formatGroups.filter(
    (g) => !twinKeys.has(g.key) && !isHeldGroup(g)
  );

  // Basket index layer (data-engine index.py): one number per
  // basket that reads the whole basket's size at a glance. The
  // number is a level: the basket's combined daily views in
  // hundreds, so 1,000 means 100,000 views a day and crossing it
  // is a graduation a basket climbs to on real numbers. A basket
  // whose measured history is still too thin carries no index
  // entry at all, and its surfaces show nothing: never a guessed
  // figure.
  let indexData = null;
  const indexFile = join(dataDir, "index-latest.json");
  if (existsSync(indexFile)) {
    try {
      indexData = JSON.parse(readFileSync(indexFile, "utf8"));
    } catch {
      indexData = null;
    }
  }
  const indexByKey = (indexData && indexData.indexes) || {};
  const publicIndex = (entry) =>
    entry
      ? {
          value: entry.value,
          changePoints: entry.change_points,
          changePct: entry.change_pct,
          baseDate: entry.base_date,
          graduated: entry.graduated === true,
          series: (entry.series || []).map((p) => ({
            date: p.date,
            value: p.value,
            dailyViews: p.daily_views,
          })),
        }
      : null;
  // One basket, one daily figure (Peace's walk, Dec 5,
  // 2026). The stage engine's combined_daily_views is an
  // instantaneous rate, the latest hourly speed of the
  // hourly watched videos summed and multiplied by 24:
  // for Documentary Story it sums 17 of the basket's 108
  // videos. The index's daily figure is a measured day,
  // the same videos' real gains between daily snapshots
  // under a coverage bar, and the level is that figure in
  // hundreds. Printed side by side the two disagreed on
  // the face (101.2K a day beside a level of 1,525.8,
  // whose own definition gives about 1,012), three times
  // on one page. Where a basket carries an index, the
  // index's measured day is therefore the daily figure
  // this publish carries, on every surface, so the level,
  // the daily views beside it and the definition printed
  // with them can never disagree again. A basket with no
  // index keeps the stage engine's figure, and no level
  // stands beside it to contradict it.
  const attachIndex = (obj, entry) => {
    obj.index = publicIndex(entry);
    if (entry && typeof entry.daily_views === "number") {
      obj.combined_daily_views = entry.daily_views;
    }
  };
  for (const b of formatBaskets) {
    attachIndex(b, indexByKey[`basket:${b.id}`]);
  }
  for (const g of formatGroups) {
    attachIndex(g, indexByKey[`group:${g.key}`]);
  }
  for (const b of formatStyleBaskets) {
    attachIndex(b, indexByKey[`style:${b.id || b.key || ""}`]);
  }

  // Public shape: the published file carries no engine internals.
  // The raw clustering keys, the basket to group key links and the
  // climber and sparker counts stay inside the engine; a published
  // format carries its plain kind and its plain stage name only.
  for (const g of formatGroups) {
    delete g.key;
    delete g.climbers;
    delete g.sparkers;
    delete g.climb_channels;
    delete g.spark_channels;
    delete g.evidence;
    g.kind = publicKind(g.kind);
  }
  for (const b of formatBaskets) {
    delete b.climbers;
    delete b.sparkers;
    delete b.group_keys;
  }
  for (const b of formatStyleBaskets) {
    delete b.evidence;
  }

  // Shorts layer (launch wave, Dec 4, 2026): the engine's Shorts
  // pass (data-engine shorts.py) measures every channel's Shorts
  // feed apart from its long form numbers, and a channel carries
  // its Shorts count and latest 8 Shorts average only when it
  // truly has Shorts. A channel with none carries null, and its
  // page shows no Shorts line at all. The two measures never mix:
  // health stays a long form number.
  const shortsFile = join(dataDir, "shorts-latest.json");
  if (existsSync(shortsFile)) {
    try {
      const shorts = JSON.parse(readFileSync(shortsFile, "utf8"));
      for (const ch of channels) {
        const s = (shorts.channels || {})[ch.channelId];
        ch.shorts =
          s && s.count > 0
            ? { count: s.count, avgViews: s.avg_views_recent ?? null }
            : null;
      }
    } catch {
      // A broken Shorts file never blocks the publish.
    }
  }

  // Rising layer (launch wave, Dec 4, 2026): the engine's catch
  // that is measured and verified but not on the board, written by
  // the launch promotion pass (data-engine launch_promote.py) from
  // fresh API verified counts. The site's Rising page reads it
  // whole; nothing here is estimated, and a channel leaves this
  // list the day it joins the board.
  let rising = [];
  const risingFile = join(dataDir, "rising-latest.json");
  if (existsSync(risingFile)) {
    try {
      const stored = JSON.parse(readFileSync(risingFile, "utf8"));
      rising = (stored.channels || []).map((c) => ({
        channelId: c.channel_id,
        name: c.name,
        url: c.url,
        avatarUrl: c.avatarUrl || null,
        subscribers: c.subscribers ?? null,
        avgViews: c.avgViews ?? null,
        health: c.health ?? null,
        publishedAt: c.publishedAt || null,
        source: c.source || null,
      }));
    } catch {
      rising = [];
    }
  }

  // Formats tally record (Wave C, 2026-12-05): the Formats page
  // stage tally counts the groups published in this same file,
  // the very record its cards draw from, so the tally and the
  // cards can never disagree. The engine watches more groups
  // than the page names: basket twins stand under their basket's
  // name, and held groups are still earning a name a stranger
  // would understand. Both counts ride here so the page can say
  // in plain words what its tally counts and what it leaves out.
  const formatsMeta = {
    engineGroupCount: formatGroups.length,
    publishedGroupCount: publishedGroups.length,
    basketCount: formatBaskets.length,
    twinGroupCount: twinKeys.size,
    heldGroupCount: formatGroups.filter((g) => isHeldGroup(g)).length,
  };

  const out = {
    updated: metrics.date || null,
    generatedAt: velocity ? new Date(velocity.generatedAt * 1000).toISOString() : null,
    lastChecked: velocity ? new Date(velocity.lastChecked * 1000).toISOString() : null,
    movers: (velocity && velocity.movers) || [],
    events: (velocity && velocity.events) || [],
    formatsMeta,
    formats: publishedGroups,
    baskets: formatBaskets,
    styleBaskets: formatStyleBaskets,
    births,
    rising,
    channels,
  };
  writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
  console.log(
    `build-data: wrote ${channels.length} channels (data date ${out.updated}) to src/data/channels.json`
  );
}

main();
