// The visitor's watchlist: starred channels, kept only in this
// browser's localStorage, keyed by channel ID. No account, no
// server, nothing leaves the visitor's machine. Entries carry the
// channel name as it read when starred, so a channel that later
// leaves the published snapshot can still be shown honestly, by
// name, as not currently measured.
//
// One module level store, shared by every star on every page via
// useSyncExternalStore: star a channel on the index and its
// channel page, its format page and the watchlist itself all
// agree at once. The storage event keeps other tabs in step.

const KEY = "viewmint-watchlist:v1";
const EMPTY = Object.freeze([]);

let cache = null;
const listeners = new Set();

function read() {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    cache = Array.isArray(parsed)
      ? parsed.filter((e) => e && typeof e.id === "string")
      : [];
  } catch {
    cache = [];
  }
  return cache;
}

function emit() {
  for (const fn of listeners) fn();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      cache = null;
      emit();
    }
  });
}

export function subscribeWatchlist(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getWatchlistSnapshot() {
  return read();
}

export function getWatchlistServerSnapshot() {
  return EMPTY;
}

export function isStarred(entries, channelId) {
  return entries.some((e) => e.id === channelId);
}

export function toggleStar(channelId, name) {
  const cur = read();
  cache = isStarred(cur, channelId)
    ? cur.filter((e) => e.id !== channelId)
    : [...cur, { id: channelId, name: name || "" }];
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Storage full or blocked: the star still holds for this
    // visit in memory, and nothing pretends otherwise.
  }
  emit();
}
