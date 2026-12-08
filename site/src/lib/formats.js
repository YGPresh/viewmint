// Shared format helpers: one slug per format, one unified list of
// baskets and engine groups, and the member ranking used by both the
// Format Index and the format pages. Everything reads from the same
// published snapshot in src/data/channels.json, so numbers line up
// across the whole site.

export function slugify(text) {
  return (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// A basket already carries a clean id. A group gets its kind and
// label as the slug, for example pattern-documentary-labelled-format.
export function formatSlug(item) {
  if (item.kind === "basket" || item.id) return item.id;
  return slugify(`${item.kind} ${item.label}`);
}

// Display names for format families. The engine's raw labels are
// working labels (title patterns and word skeletons like
// "how x x the x x x"); public surfaces never show them. Every
// published family carries one clean human name of two or three
// words here, chosen from the family's own example titles. The
// raw label stays the key everywhere underneath: slugs, data
// files and URLs are byte for byte unchanged, and a family with
// no entry here falls back to its raw label rather than inventing
// a name. The full mapping with its reasoning is recorded in the
// Dec 8 package build log.
const FORMAT_DISPLAY_NAMES = {
  "documentary labelled format": "Documentary Story",
  "the story of / life of format": "The Story Of",
  "I tried / first person experiment format": "I Tried It",
  "why question format": "Why Things Happen",
  "why x x x x x": "Why Right Now",
  "how question format": "How It Works",
  "how x x the x x x": "How They Caught",
  "question title": "The Big Questions",
  "versus format": "Head To Head",
  "from X to Y transformation format": "Before And After",
  "full story / complete timeline format": "The Full Story",
  "what happened to format": "What Happened To",
  "the x x x x x": "The Sports Legends",
  "the x x x x x x": "The Big Picture",
  "the x x x": "The Big Claim",
  "explained format": "Explained Or Not",
  "the x x x x x on x": "Reddit Stories",
  "reddit stories format": "Reddit Stories",
  "bodycam footage format": "Bodycam Files",
  "cctv footage format": "Caught On CCTV",
  "dashcam footage format": "Dashcam Files",
  "numbered list format": "The Countdown List",
  "the last / the only format": "The Last One",
  "rise and fall format": "Rise And Fall",
  "# x true x x x x": "True Horror Stories",
  "dark side format": "The Dark Side",
};

export function formatDisplayName(raw) {
  if (!raw) return raw;
  return FORMAT_DISPLAY_NAMES[raw] || raw;
}

export function allFormats(data) {
  const out = [];
  for (const b of data.baskets || []) {
    out.push({
      slug: b.id,
      name: b.name,
      label: b.name,
      kind: "basket",
      stage: b.stage,
      styles: b.styles || [],
      recipe: b.recipe || null,
      examples: null,
      channel_count: b.channel_count,
      combined_views: b.combined_views,
      combined_daily_views: b.combined_daily_views,
      index: b.index || null,
      channels: b.channels || [],
      coin: b.coin || null,
    });
  }
  for (const g of data.formats || []) {
    out.push({
      slug: formatSlug(g),
      name: formatDisplayName(g.label),
      label: g.label,
      kind: g.kind,
      stage: g.stage,
      styles: g.styles || [],
      recipe: null,
      examples: g.examples || null,
      channel_count: g.channel_count,
      combined_views: g.combined_views,
      combined_daily_views: g.combined_daily_views,
      index: g.index || null,
      channels: g.channels || [],
      coin: null,
    });
  }
  return out;
}

export function findFormat(data, slug) {
  return allFormats(data).find((f) => f.slug === slug) || null;
}

// A style basket's own page: the format route serves it beside
// the format pages (its coin trades there once one stands), while
// the Format Index shelves keep counting formats only. The shape
// matches a basket entry so the page renders it whole.
export function findAnyFormat(data, slug) {
  const f = findFormat(data, slug);
  if (f) return f;
  const b = allStyleBaskets(data).find((x) => x.slug === slug);
  if (!b) return null;
  return {
    ...b,
    label: b.name,
    styles: [],
    recipe: null,
    examples: null,
  };
}

// Style baskets ride in their own list, never inside allFormats:
// a style coin is its own instrument beside the format coins,
// its pool separate, and the stage track above the format grid
// counts formats only.
export function allStyleBaskets(data) {
  return (data.styleBaskets || []).map((b) => ({
    slug: b.id,
    name: b.name,
    label: b.label,
    kind: "style-basket",
    stage: b.stage,
    graduated: b.graduated,
    needs: b.needs || [],
    channel_count: b.channel_count,
    combined_views: b.combined_views,
    combined_daily_views: b.combined_daily_views,
    index: b.index || null,
    channels: b.channels || [],
    coin: b.coin || null,
  }));
}

// Members ranked the way the index ranks channels: the strongest
// health or ratio first, members with no measured figure last, then
// the larger audience first.
export function rankMembers(members) {
  return (members || []).slice().sort((a, b) => {
    const ah = a.health;
    const bh = b.health;
    if (ah === null || ah === undefined) {
      if (bh !== null && bh !== undefined) return 1;
    } else if (bh === null || bh === undefined) {
      return -1;
    } else if (bh !== ah) {
      return bh - ah;
    }
    return (b.subscribers || 0) - (a.subscribers || 0);
  });
}

// Stage counts across every format, for the distribution bar on the
// Format Index. The bar moves only because these counts move.
export function stageCounts(formats) {
  const counts = { spark: 0, climb: 0, spread: 0, wave: 0, forming: 0 };
  for (const f of formats || []) {
    if (counts[f.stage] !== undefined) counts[f.stage] += 1;
  }
  return counts;
}

export const STAGE_ORDER = ["forming", "spark", "climb", "spread", "wave"];

// When counting for a group started, in plain words, read from
// the index record itself (Wave C, 2026-12-05). The record
// carries the first counted date; the words say "today" only
// when that date is the day the site data was last counted, and
// name the true date otherwise. A group whose index series
// already holds an earlier day was not born today, and no
// surface may say it was.
export function indexStartText(index, countedIso) {
  if (!index || !index.baseDate) return null;
  const countedDay = countedIso ? String(countedIso).slice(0, 10) : null;
  if (countedDay && index.baseDate === countedDay) {
    return "Tracking for this group started today";
  }
  const d = new Date(`${index.baseDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    return `Tracking for this group started on ${index.baseDate}`;
  }
  const when = new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
  return `Tracking for this group started on ${when}`;
}

export function stageName(stage) {
  if (!stage) return "";
  return stage.charAt(0).toUpperCase() + stage.slice(1);
}
