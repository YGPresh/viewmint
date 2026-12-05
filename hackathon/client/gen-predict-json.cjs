// Generate the site's src/data/predict.json from hackathon/markets.json.
// Categories come from the site's audited channel data (channels.json),
// never guessed: single channel markets carry their channel's audited
// category; the basket and the head to head carry their kind as their
// category because no single channel owns them. On chain records are
// copied from markets.json exactly as recorded there.

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "..");
const markets = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "markets.json"), "utf8")
).markets;
const channels = JSON.parse(
  fs.readFileSync(path.join(root, "site", "src", "data", "channels.json"), "utf8")
).channels;
const categoryOf = new Map(channels.map((c) => [c.channelId, c.category]));

// Birth watch fallback: channels the site board does not carry (the
// birth watch babies) take the audited category the birth patrol
// recorded for them in data-engine/data/birth-watch.json. Still an
// audited category, never a guess.
let birthCategoryOf = new Map();
try {
  const birthWatch = JSON.parse(
    fs.readFileSync(
      path.join(root, "data-engine", "data", "birth-watch.json"),
      "utf8"
    )
  );
  birthCategoryOf = new Map(
    (birthWatch.channels || []).map((c) => [c.channel_id, c.category])
  );
} catch (e) {
  birthCategoryOf = new Map();
}

const TAGS = {
  W1: "Format Basket",
  W2: "Head to Head",
  W3: "New Upload",
  D10: "Format Basket",
  D13: "Head to Head",
};

const out = [];
for (const m of markets) {
  if (m.kind === "test") continue;
  let category;
  if (m.kind === "basket") category = "Format Basket";
  else if (m.kind === "headtohead") category = "Head to Head";
  else
    category =
      categoryOf.get(m.channelId) || birthCategoryOf.get(m.channelId) || null;
  const entry = {
    id: m.id,
    kind: m.kind,
    category,
    tag: TAGS[m.id] || null,
    channelId: m.channelId || null,
    channelName: m.channelName,
    channelIdB: m.channelIdB || null,
    channelNameB: m.channelNameB || null,
    videoId: m.videoId || null,
    videoTitle: m.videoTitle || null,
    videoIdA: m.videoIdA || null,
    videoTitleA: m.videoTitleA || null,
    videoIdB: m.videoIdB || null,
    videoTitleB: m.videoTitleB || null,
    currentViewsA: m.currentViewsA ?? null,
    currentViewsB: m.currentViewsB ?? null,
    startText: m.startText || null,
    memberVideos: m.memberVideos || null,
    question: m.question,
    rule: m.rule,
    threshold: m.threshold ?? null,
    currentViews: m.currentViews ?? null,
    currentAsOf: m.currentAsOf,
    gain24h: m.gain24h ?? null,
    speedPerHour: m.speedPerHour ?? null,
    deadlineText: m.deadlineText.replace(/, 23:59 WAT$/, ""),
    deadlineTs: m.deadlineTs,
    onChain: m.onChain
      ? {
          network: m.onChain.network,
          program: m.onChain.program,
          marketId: m.onChain.marketId,
          marketPda: m.onChain.marketPda,
          createSignature: m.onChain.createSignature,
          name: m.onChain.name,
        }
      : null,
    // Country evidence lives on the market record itself (the
    // channel's own published country, read from the YouTube Data
    // API). A market whose channel publishes no country, and every
    // basket or split head to head, carries null: no country is
    // ever guessed.
    country: m.country ?? null,
  };
  out.push(entry);
}

const data = {
  generatedFrom:
    "ViewMint data engine measured data and the on chain market records in hackathon/markets.json. Markets M1 to M5 audited December 2, 2026; wave two W1 to W3 added the same day; wave three D10 and D13 added the same day from the market factory drafts Bami approved; wave four D1, D2 and L1 to L8 added December 4, 2026 under Bami's full launch ruling. Every market listed here exists on Solana Devnet on the pm-AMM program.",
  markets: out,
};

for (const dest of [
  path.join(root, "site", "src", "data", "predict.json"),
  path.join(root, "repo-starter", "src", "data", "predict.json"),
]) {
  fs.writeFileSync(dest, JSON.stringify(data, null, 2));
  console.log(`wrote ${dest} (${out.length} markets)`);
}
