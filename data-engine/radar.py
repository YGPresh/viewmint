#!/usr/bin/env python3
"""ViewMint radar sweep.
Discovers channels the board does not track yet. Runs yt-dlp searches
across a wide seed list of category queries, excludes every channel
already in channels.json (plus the house removed list), pulls live
numbers for the strongest finds, computes health exactly the way
metrics.py does (average views of the latest 8 videos divided by
subscribers), and extracts recurring format signals from the fastest
moving recent videos it encounters. Recency basis: the flat android
extraction this house pipeline uses returns no upload dates at all
(verified: 0 of 350 videos in the board's own snapshot carry one), so
"recent" means the channel's latest uploads, newest first off the
/videos playlist, the same latest 8 window metrics.py calls recent.

Discovery routes (2026-12-05, the Story of X lesson): beside the
category seeds, the seed list carries searches phrased in the words
of the title skeletons the engine tracks, so a breakout wearing the
skeleton in its titles is found by the skeleton itself; and the
measurement below accepts a channel on the videos it has, however
few, once a subscriber count reads true, because a two video
channel with one video breaking out hard is a species, not a
failed read. Its video count rides on the candidate record, and
scale is judged at the promotion gate, never hidden at discovery.

Outputs:
  data/radar-candidates.json  merged across runs, earliest found date
                              kept, stats refreshed on each run
  data/radar-unmeasured.json  the backlog: channels found but not yet
                              measured, carried across runs so no
                              discovery is ever thrown away; each run
                              measures backlog first class alongside
                              new finds until the queue drains
  data/radar-log.md           one dated section appended per run

Safe to run daily: no candidate is ever duplicated, and a channel that
joins channels.json drops out of the candidate file on the next run.
Measurement checkpoints every 25 pulls, so a killed run keeps every
channel it already measured. Public data only, via yt-dlp. Run with
the tools venv python:
  ~/workspace/tools/venv/bin/python radar.py
The measurement cap can be raised for one big sweep without touching
the file: RADAR_MAX_PULLS=320 in the environment.
"""
import json
import os
import re
import statistics
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")
DATA = HERE / "data"
sys.path.insert(0, str(HERE))

from snapshot import fetch_avatar  # noqa: E402
CANDIDATES_PATH = DATA / "radar-candidates.json"
BACKLOG_PATH = DATA / "radar-unmeasured.json"
LOG_PATH = DATA / "radar-log.md"

SEARCH_RESULTS_PER_QUERY = 30
MAX_STAT_PULLS = int(os.environ.get("RADAR_MAX_PULLS", "200"))
CHECKPOINT_EVERY = 25  # measured pulls between incremental saves
THIN_RETRY_DAYS = 3    # a thin channel waits this long before the
                       # radar spends another pull on it. Kept short
                       # because most thin verdicts are failed reads,
                       # not small channels (see the retry below)
THIN_PULL_TRIES = 3    # pulls per channel before a thin verdict is
                       # accepted: the android flat pull drops the
                       # subscriber count on whole runs of attempts
                       # (proven 2026-12-04, when a 2.07M subscriber
                       # channel read thin in the sweep and full on
                       # the immediate recheck), so one pull is never
                       # believed on a thin outcome
RECENT_N = 8  # matches metrics.py: health uses the latest 8 videos
FAST_RATIO = 0.5  # views at least half the subscriber count counts as fast
MIN_FORMAT_COUNT = 2

QUERIES = [
    "AI news documentary",
    "artificial intelligence documentary channel",
    "true crime documentary",
    "true crime stories narration",
    "unsolved mystery documentary",
    "mystery stories documentary",
    "gaming documentary",
    "video game documentary essay",
    "gaming culture video essay",
    "history documentary",
    "ancient history documentary",
    "celebrity life story documentary",
    "sports story documentary",
    "athlete story documentary",
    "boxing story documentary",
    "football story documentary",
    "classic rock documentary",
    "rock band history documentary",
    "nature documentary animals",
    "wildlife documentary",
    "car story documentary",
    "car history documentary",
    "business story documentary",
    "company rise and fall documentary",
    "scam documentary",
    "faceless documentary stories channel",
    "reddit stories narration",
    "scary reddit stories",
    "scary stories narration",
    "geography documentary",
    "space documentary",
    "criminal psychology documentary",
    "psychology of a serial killer documentary",
    "cold case documentary",
    "missing person documentary",
    # Widened 2026-12-04 (Bami's full launch ruling): the fresh
    # territories the Nexlev hunt verified, the spotter lanes, and
    # the style led families, beside deeper cuts of the families
    # the engine already knows.
    "survival story documentary",
    "survived against all odds documentary",
    "castaway survival documentary",
    "shipwreck survival story",
    "deep sea creatures documentary",
    "ocean mysteries documentary",
    "sea monster documentary",
    "entire history of a country documentary",
    "history of a country explained",
    "AI animated stories channel",
    "animated stories channel",
    "animated horror stories",
    "bodycam documentary",
    "police interrogation documentary",
    "killer interrogation analysis",
    "sleep stories documentary",
    "stories to fall asleep to",
    "chess documentary story",
    "wildlife mystery documentary",
    "natural disaster documentary",
    "plane crash documentary",
    "aviation disaster documentary",
    "storm history documentary",
    "military life documentary",
    "soldier daily life documentary",
    "medical mystery documentary",
    "internet mystery documentary",
    "lost media documentary",
    "prison story documentary",
    "mountaineering disaster documentary",
    "space mystery documentary",
    "dark history documentary",
    "stickman history",
    "stick figure history documentary",
    "whiteboard history stories",
    "faceless history channel",
    "food history documentary",
    "invention story documentary",
    # Widened 2026-12-05 (the Story of X lesson, founder catch):
    # searches phrased in the words of the title skeletons the
    # engine already tracks, above all the story of / life of
    # skeleton. The category seeds above describe territories; they
    # never surfaced a two video channel whose titles carry the
    # skeleton itself ("The ENTIRE Story of Agent 47",
    # "Story of Niko Bellic in 12 Minutes"), so the radar now hunts
    # with the skeleton's own words as well.
    "the entire story of",
    "entire story of a game character",
    "the whole story of a character",
    "story of a character in minutes",
    "full life story of a character",
]

# Channels Bami removed from the target world on 2026-11-30 (same list
# sweep.py carries). The radar never proposes them again.
EXCLUDE_IDS = {
    "UCUK74RLhbjr7K3BwcK27fDA",
    "UC1LFwBRy9-ENQ5I20vxw08g",
    "UC-93l1ug0guTtZh0S7F7K6Q",
    "UCEHYEnOkKZJgxcGhPQvFF_Q",
    # Magicimals, removed from the board 2026-12-05 by the founder's
    # ruling: made for kids content, excluded by the category law.
    "UCoytcz-q2FUpXSi-qjX8WHg",
}
EXCLUDE_NAMES = {
    "culture covered", "rare car storys", "mma connect",
    "robbers iq", "spacedust", "insane curiosity",
    "magicimals",
}

# First pass category. Scored ONLY over the channel description plus its
# latest video titles, never over the channel name (house rule).
CATEGORY_KEYWORDS = {
    "AI & Tech": [
        "artificial intelligence", "machine learning", "chatgpt", "openai",
        "large language model", "technology", "tech news", "robotics",
        "ai news", "ai tools",
    ],
    "True Crime & Mystery": [
        "true crime", "murder", "serial killer", "cold case", "unsolved",
        "missing person", "mystery", "crime story", "criminal", "detective",
        "disappearance", "killer", "bodycam", "interrogation",
    ],
    "Gaming & Culture": [
        "gaming", "video game", "videogame", "esports", "minecraft",
        "fortnite", "nintendo", "playstation", "xbox", "speedrun", "gamer",
    ],
    "Nature & Auto": [
        "nature", "wildlife", "animals", "ocean", "planet earth",
        "car history", "automotive", "classic car", "supercar", "engine",
        "car story",
    ],
    "Business": [
        "business", "company", "brand story", "entrepreneur", "startup",
        "rise and fall", "empire", "billionaire", "corporation",
    ],
    "History": [
        "history", "ancient", "empire", "war", "dynasty", "civilization",
        "historical", "century",
    ],
    "Sports Stories": [
        "boxing", "football", "soccer", "athlete", "nba", "nfl", "ufc",
        "mma", "olympic", "sports story", "fighter",
    ],
    "Celebrity & Entertainment": [
        "celebrity", "hollywood", "actor", "actress", "singer", "rapper",
        "famous", "star", "movie star",
    ],
    "Space & Science": [
        "space", "nasa", "universe", "planet", "astronomy", "black hole",
        "science", "physics",
    ],
    "Stories & Narration": [
        "reddit stor", "scary stor", "horror stor", "stories", "narration",
        "creepypasta", "storytime", "survival", "survived",
    ],
}
SHORT_WORDS = {"ai", "mma", "nba", "nfl", "ufc"}


def categorise(description, titles):
    text = ((description or "") + " " + " ".join(titles or [])).lower()
    best, best_score = "Unclassified", 0
    for label, words in CATEGORY_KEYWORDS.items():
        score = 0
        for w in words:
            if w in SHORT_WORDS:
                score += len(re.findall(rf"\b{re.escape(w)}\b", text))
            else:
                score += text.count(w)
        if score > best_score:
            best, best_score = label, score
    return best


def run_json(args, timeout=300):
    out = subprocess.run(
        [YTDLP, "--no-check-certificate",
         "--extractor-args", "youtube:player_client=android",
         "--flat-playlist", "-J"] + args,
        capture_output=True, text=True, timeout=timeout)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[-300:])
    return json.loads(out.stdout)


def search(query):
    data = run_json(["--playlist-end", str(SEARCH_RESULTS_PER_QUERY),
                     f"ytsearch{SEARCH_RESULTS_PER_QUERY}:{query}"])
    return [e for e in (data.get("entries") or []) if e]


def channel_stats(url):
    """Same pull shape as snapshot.py, plus the channel description
    and the channel's avatar. The yt-dlp pull does not surface an
    avatar, so snapshot.fetch_avatar reads it off the channel page;
    a candidate measured without one left every format member row on
    the site's initials fallback (the 2026-12-02 avatar gap)."""
    info = run_json(["--playlist-end", str(RECENT_N),
                     url.rstrip("/") + "/videos"])
    entries = [e for e in (info.get("entries") or []) if e]
    subs = info.get("channel_follower_count")
    if subs is None and entries:
        subs = entries[0].get("channel_follower_count")
    views = [(e.get("view_count") or 0) for e in entries[:RECENT_N]]
    avg = round(statistics.mean(views)) if views else 0
    top = max(entries, key=lambda e: e.get("view_count") or 0, default=None)
    return {
        "channel_id": info.get("channel_id"),
        "name": info.get("channel"),
        "avatar_url": fetch_avatar(url),
        "description": info.get("description") or "",
        "subscribers": subs,
        "videos": [
            {
                "id": e.get("id"),
                "title": e.get("title"),
                "views": e.get("view_count"),
                "upload_date": e.get("upload_date"),
            }
            for e in entries
        ],
        "avg_views": avg,
        "health": round(avg / subs, 3) if subs else 0,
        "top_video_title": (top or {}).get("title"),
        "top_video_views": (top or {}).get("view_count"),
    }


FORMAT_PATTERNS = [
    ("versus format", lambda t: bool(re.search(r"\bvs\.?\b|\bversus\b", t))),
    ("24 hours as / a day as format",
     lambda t: ("24 hours as" in t or "a day as" in t or "one day as" in t
                or "day in the life" in t or "24h as" in t)),
    # Word boundaries are load bearing here (Dec 4, 2026): the
    # raw substring "story of" hides inside "history of", and
    # stray history titles were counted inside The Story Of, a
    # format they do not belong to. A phrase only counts when
    # it stands as its own words in the title.
    ("the story of / life of format",
     lambda t: bool(re.search(r"\bstory of\b|\blife of\b|\buntold story\b", t))),
    ("rise and fall format",
     lambda t: ("rise and fall" in t or "rise & fall" in t
                or "how he built" in t or "how she built" in t)),
    ("what happened to format", lambda t: "what happened" in t),
    ("why question format", lambda t: t.startswith("why ")),
    ("how question format", lambda t: t.startswith("how ")),
    ("question title", lambda t: t.rstrip().endswith("?")),
    ("numbered list format",
     lambda t: bool(re.search(r"\btop \d+\b|^\d+ (best|worst|greatest|scariest|biggest|deadliest|most)", t))),
    ("I tried / first person experiment format",
     lambda t: bool(re.match(r"i (tried|spent|lived|survived|tested|joined|became|bought|built)", t))),
    ("full story / complete timeline format",
     lambda t: ("full story" in t or "complete timeline" in t
                or "entire history" in t or "the whole story" in t)),
    ("dark side format", lambda t: "dark side" in t),
    # Same word boundary guard: "unexplained" is not a video
    # being explained, and the substring said it was.
    ("explained format", lambda t: bool(re.search(r"\bexplained\b", t))),
    ("documentary labelled format",
     lambda t: bool(re.search(r"\bdocumentary\b", t))),
    ("the last / the only format",
     lambda t: ("the last " in t or "the only " in t)),
    ("from X to Y transformation format",
     lambda t: bool(re.search(r"\bfrom .+ to ", t))),
]


def format_signals(fast_videos):
    counts = {}
    for label, test in FORMAT_PATTERNS:
        hits = [v for v in fast_videos if test((v["title"] or "").lower())]
        if len(hits) >= MIN_FORMAT_COUNT:
            counts[label] = {
                "count": len(hits),
                "examples": [v["title"] for v in hits[:3]],
            }
    return dict(sorted(counts.items(), key=lambda kv: kv[1]["count"],
                       reverse=True))


def load_backlog():
    """The unmeasured backlog: channels found by earlier runs that no
    run has measured yet. Returns {channel_id: slot} in the same slot
    shape discovery builds, so the two pools merge without ceremony."""
    backlog = {}
    if BACKLOG_PATH.exists():
        try:
            old = json.loads(BACKLOG_PATH.read_text())
            for c in old.get("channels", []):
                cid = c.get("channel_id")
                if cid:
                    backlog[cid] = {
                        "name": c.get("name"),
                        "url": c.get("url")
                        or f"https://www.youtube.com/channel/{cid}",
                        "hits": c.get("hits") or 0,
                        "best_views": c.get("best_views") or 0,
                        "source_query": c.get("source_query"),
                        "queries": c.get("queries") or [],
                        "date_found": c.get("date_found"),
                        "thin_since": c.get("thin_since"),
                        "from_backlog": True,
                    }
        except json.JSONDecodeError:
            backlog = {}
    return backlog


def main():
    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y-%m-%d")
    DATA.mkdir(exist_ok=True)

    tracked = set()
    channels_file = HERE / "channels.json"
    if channels_file.exists():
        tracked = {c.get("channel_id")
                   for c in json.loads(channels_file.read_text())
                   if c.get("channel_id")}

    existing = {}
    if CANDIDATES_PATH.exists():
        try:
            old = json.loads(CANDIDATES_PATH.read_text())
            for c in old.get("candidates", []):
                if c.get("channel_id"):
                    existing[c["channel_id"]] = c
        except json.JSONDecodeError:
            existing = {}

    # The merged candidate store starts from what is already on file;
    # measurements below land in it one by one and checkpoints write
    # it out as they go, so no run is all or nothing.
    merged = {}
    for cid, old in existing.items():
        if cid not in tracked:
            merged[cid] = old

    # ---- discovery -------------------------------------------------
    # The backlog rides in first: yesterday's unmeasured finds are
    # this run's first class citizens, and a rediscovery only adds
    # hits and queries to the slot it already holds.
    found = load_backlog()
    backlog_loaded = len(found)
    for cid in list(found):
        if cid in tracked or cid in EXCLUDE_IDS:
            del found[cid]
    queries_run, queries_failed = 0, 0
    for q in QUERIES:
        try:
            entries = search(q)
            queries_run += 1
        except Exception as exc:
            queries_failed += 1
            print(f"search failed: {q}: {exc}")
            continue
        for e in entries:
            cid, name = e.get("channel_id"), e.get("channel")
            if not cid or not name:
                continue
            if cid in tracked or cid in EXCLUDE_IDS:
                continue
            if name.strip().lower() in EXCLUDE_NAMES:
                continue
            slot = found.setdefault(cid, {
                "name": name,
                "url": f"https://www.youtube.com/channel/{cid}",
                "hits": 0,
                "best_views": 0,
                "source_query": q,
                "queries": [],
            })
            slot["hits"] += 1
            if q not in slot["queries"]:
                slot["queries"].append(q)
            slot["best_views"] = max(slot["best_views"],
                                     e.get("view_count") or 0)
        print(f"searched: {q} (unique channels so far: {len(found)})")

    # A channel measured thin (no subscriber count read, or no
    # videos at all) is not re-pulled until THIN_RETRY_DAYS have
    # passed; its slot stays in the backlog with the stamp on it.
    # Few video channels are measured, not thinned (see the few
    # video rule at the measurement below).
    thin_cutoff = (now - timedelta(days=THIN_RETRY_DAYS)).strftime("%Y-%m-%d")
    queue = {
        cid: slot for cid, slot in found.items()
        if not (slot.get("thin_since") and slot["thin_since"] > thin_cutoff)
    }
    # Growth first (widened 2026-12-04): channels not yet on file
    # outrank refreshes of known candidates, so every run spends
    # its pulls measuring the new catch before re-measuring the
    # old. Inside each class the order is the standing one, hits
    # then best views. When the backlog drains, refreshes resume
    # on their own.
    ranked = sorted(queue.items(),
                    key=lambda kv: (kv[0] not in merged,
                                    kv[1]["hits"], kv[1]["best_views"]),
                    reverse=True)
    pull = ranked[:MAX_STAT_PULLS]

    def save_state():
        candidates = sorted(merged.values(), key=lambda c: c["health"],
                            reverse=True)
        CANDIDATES_PATH.write_text(json.dumps(
            {"generated_at": datetime.now(timezone.utc).isoformat(),
             "count": len(candidates), "candidates": candidates},
            indent=2))
        waiting = []
        for cid, slot in found.items():
            if cid in merged or cid in tracked:
                continue
            waiting.append({
                "channel_id": cid,
                "name": slot.get("name"),
                "url": slot["url"],
                "hits": slot.get("hits") or 0,
                "best_views": slot.get("best_views") or 0,
                "source_query": slot.get("source_query"),
                "queries": slot.get("queries") or [],
                "date_found": slot.get("date_found") or stamp,
                "thin_since": slot.get("thin_since"),
            })
        waiting.sort(key=lambda c: c["best_views"], reverse=True)
        BACKLOG_PATH.write_text(json.dumps(
            {"generated_at": datetime.now(timezone.utc).isoformat(),
             "count": len(waiting), "channels": waiting}, indent=2))
        return candidates, waiting

    # ---- measurement ----------------------------------------------
    measured = {}
    fast_videos = []
    for i, (cid, slot) in enumerate(pull, 1):
        st = None
        best = None
        pull_error = None
        for _try in range(THIN_PULL_TRIES):
            try:
                st = channel_stats(slot["url"])
                pull_error = None
            except Exception as exc:
                pull_error = exc
                st = None
                continue
            if st["subscribers"] and (
                    best is None
                    or len(st["videos"]) > len(best["videos"])):
                best = st
            if st["subscribers"] and len(st["videos"]) >= 3:
                break
        if best is not None:
            st = best
        if st is None:
            print(f"stats failed: {slot['name']}: {pull_error}")
            continue
        subs = st["subscribers"]
        # The few video rule (2026-12-05, the Story of X lesson):
        # the old floor stamped every channel under 3 videos thin,
        # so a two video channel whose one video broke out hard
        # (232,251 views on 1,060 subscribers) could never be
        # measured at all. A channel that reads true on subscribers
        # and carries at least one video is now measured on the
        # videos it has, best pull winning, and its video count
        # rides on the candidate record below. Scale is judged at
        # the promotion gate on that count, the way Sketch Theory
        # Facts was held on evidence, not hidden at discovery.
        if not subs or len(st["videos"]) < 1:
            # Thin is a measurement result, not a disappearance: the
            # slot stays in the backlog, stamped, and is retried only
            # after the wait. A zero or missing subscriber count is a
            # failed read, never a number on file.
            slot["thin_since"] = stamp
            print(f"skip (thin data): {slot['name']}")
            continue
        st["channel_id"] = st["channel_id"] or cid
        rcid = st["channel_id"]
        measured[rcid] = (slot, st)
        titles = [v["title"] for v in st["videos"] if v.get("title")]
        prev = merged.get(rcid, {})
        merged[rcid] = {
            "channel_id": rcid,
            "name": st["name"] or slot["name"],
            "url": slot["url"],
            "avatar_url": st.get("avatar_url") or prev.get("avatar_url"),
            "subscribers": st["subscribers"],
            "avg_views": st["avg_views"],
            "health": st["health"],
            "video_count": len(st["videos"]),
            "top_video_title": st["top_video_title"],
            "top_video_views": st["top_video_views"],
            "source_query": prev.get("source_query") or slot["source_query"],
            "queries": sorted(set(prev.get("queries", [])
                                  + slot["queries"])),
            "date_found": (prev.get("date_found")
                           or slot.get("date_found") or stamp),
            "last_checked": stamp,
            "category": categorise(st["description"], titles),
        }
        # Fast pool: the latest uploads (newest first) whose views reach
        # at least FAST_RATIO of the subscriber count. No date filter:
        # flat extraction returns no upload dates in this pipeline.
        for v in st["videos"]:
            if v.get("views"):
                ratio = v["views"] / subs
                if ratio >= FAST_RATIO:
                    fast_videos.append({**v, "ratio": ratio,
                                        "channel": st["name"]})
        print(f"measured: {st['name']}: subs={subs} avg={st['avg_views']} "
              f"health={st['health']}")
        if i % CHECKPOINT_EVERY == 0:
            save_state()
            print(f"checkpoint: {len(merged)} candidates on file")

    fast_videos.sort(key=lambda v: v["ratio"], reverse=True)
    signals = format_signals(fast_videos[:150])

    # ---- final write ----------------------------------------------
    candidates, waiting = save_state()

    strong = [c for c in candidates if c["health"] >= 1.0]
    lines = [
        f"\n## Radar sweep {stamp}",
        "",
        f"- Queries run: {queries_run} ({queries_failed} failed) of "
        f"{len(QUERIES)} seeded",
        f"- Unique untracked channels found: {len(found)} "
        f"({backlog_loaded} carried in the unmeasured backlog)",
        f"- Channels measured this run: {len(measured)}",
        f"- Candidates on file after merge: {len(candidates)} "
        f"({len(strong)} at health 1.0 or above)",
        f"- Unmeasured backlog after this run: {len(waiting)}",
        f"- Fast moving recent videos sampled: {len(fast_videos)}",
        "",
        "### Top candidates this run",
        "",
    ]
    fresh = sorted(measured.values(), key=lambda kv: kv[1]["health"],
                   reverse=True)[:10]
    for slot, st in fresh:
        lines.append(
            f"- {st['name']}: subs {st['subscribers']}, avg views "
            f"{st['avg_views']}, health {st['health']}, top video "
            f"\"{st['top_video_title']}\" ({st['top_video_views']} views), "
            f"found via \"{slot['source_query']}\"")
    lines += ["", "### Format signals", ""]
    if signals:
        for label, info in signals.items():
            lines.append(f"- {label}: {info['count']} of the fast sample")
            for ex in info["examples"]:
                lines.append(f"  - {ex}")
    else:
        lines.append("- none cleared the repeat bar in this run")
    lines.append("")
    with open(LOG_PATH, "a") as fh:
        fh.write("\n".join(lines))

    print(f"\nqueries run {queries_run}, channels found {len(found)}, "
          f"measured {len(measured)}, candidates on file {len(candidates)}, "
          f"health >= 1.0: {len(strong)}, backlog waiting: {len(waiting)}")
    print("format signals:", json.dumps(
        {k: v["count"] for k, v in signals.items()}, indent=1))

    # Stage ladder (Radar v2, stages.py): birth watch, stage scoring
    # and format clustering ride the daily sweep. A stages failure
    # must never fail the sweep, so it is wrapped and only warns.
    try:
        import stages

        stages.run_all()
    except Exception as exc:
        print(f"STAGES WARN: {exc}")

    # Niche layer (niches.py): category families crossed with the
    # format clusters stages just wrote, scored on demand, freshness,
    # consistency and an internal money estimate. Engine only. A
    # niches failure must never fail the sweep either.
    try:
        import niches

        niches.run_all()
    except Exception as exc:
        print(f"NICHES WARN: {exc}")

    # Market factory (marketdrafts.py): winning formats and
    # outliers birth Predict market drafts, audited against the
    # four standing rules. Drafts only, nothing on chain, nothing
    # published. A market factory failure must never fail the
    # sweep either.
    try:
        import marketdrafts

        marketdrafts.run_all()
    except Exception as exc:
        print(f"MARKETDRAFTS WARN: {exc}")

    # Outlier catcher (outlier.py): channels under one year old
    # whose biggest video runs at least five times their
    # subscriber count, merged into the candidate file above.
    # An outlier failure must never fail the sweep either.
    try:
        import outlier

        outlier.run()
    except Exception as exc:
        print(f"OUTLIER WARN: {exc}")


if __name__ == "__main__":
    sys.exit(main())
