#!/usr/bin/env python3
"""ViewMint stage ladder and birth watch (Radar v2 detection).

One question runs this module: is something being born right now, and
how far up the ladder has it climbed? The ladder Bami locked on
2026-12-02, with ratio, speed and spread as the rulers and raw view
counts never trusted on their own:

  SPARK   a young or small channel video whose views have reached at
          least the channel's subscriber count early, with speed
          rising where speed is measurable.
  CLIMB   a video whose views are at or above 5 times the channel's
          subscriber count, or whose speed is strong, held across two
          checks and still rising.
  SPREAD  a format level stage: 3 or more unrelated channels running
          the same title skeleton, with at least 2 of them climbing.
  WAVE    a format basket doing a million or more combined views per
          day, measured from real speed checks, never estimated.

Birth watch: date sorted search (ytsearchdate) is not supported by
this yt-dlp build (probed 2026-12-02, both the counted and uncounted
scheme fail, and a search URL carrying the upload date sort filter
returns relevance results because the extractor ignores it). So the
watch hunts with the house ytsearch invocation across the board's
families plus the AI coding and code to video neighbourhood, then
filters hard for young and small channels. A young channel's /videos
tab is newest first by construction, so its newest upload is the
fresh candidate. The first seen clock in data/first-seen.json starts
each video's age from our first sighting, because the flat android
extraction this pipeline uses returns no upload dates.

Pools scored every run: the tracked board (latest snapshot), the
radar cohort (latest cohort snapshot), the radar candidates (top
video and averages only, which is all that file carries), and the
birth watch finds. Categories come only from a channel's description
plus its latest titles, scored by radar.categorise, never from the
channel name. A gain or a speed is only ever reported from real
checks in the history stores; where no honest baseline exists the
value stays null.

Outputs:
  data/stages-latest.json    per channel stages, flagged videos,
                             outliers and suspects
  data/formats-latest.json   format groups from title skeletons and
                             the house pattern labels, plus the named
                             baskets merged from format-baskets.json
  data/birth-watch-latest.json   the raw birth watch finds of the run
  data/birth-history.jsonl   view points for birth watch videos, so
                             their speed builds across runs
  data/first-seen.json       the first seen clock
  data/radar-log.md          one dated stage section appended per run

radar.py calls run_all() at the end of the daily sweep, wrapped so a
failure here never fails the sweep. Standalone:
  ~/workspace/tools/venv/bin/python stages.py [--skip-birth]
"""
import json
import re
import statistics
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")
sys.path.insert(0, str(HERE))

from radar import (  # noqa: E402
    EXCLUDE_IDS, EXCLUDE_NAMES, FORMAT_PATTERNS, categorise, run_json,
)
from snapshot import fetch_avatar  # noqa: E402

RECENT_N = 8  # matches metrics.py and radar.py

# The locked ladder, global starting numbers.
SPARK_RATIO = 1.0
CLIMB_RATIO = 5.0
# Outlier bar: a video far above its channel's own average views.
# Built at 5x, tuned once to 3x on the 2026-12-02 backtest: at 5x
# the feed caught only 2 of the board's 10 proven breakout videos,
# while 3x is the bar metrics.py itself has always used for its
# breakout flag and catches 8 of the 10 on honest averages. The
# Spark and Climb bars were left exactly as locked; the two genuine
# subscriber ratio breakouts in the stored history fired on them.
OUTLIER_RATIO = 3.0
WAVE_DAILY_VIEWS = 1_000_000
SPREAD_MIN_CHANNELS = 3
SPREAD_MIN_CLIMBERS = 2

# Birth watch shape.
YOUNG_MAX_VIDEOS = 20
SMALL_MAX_SUBS = 50_000
BIRTH_MAX_SUBS = 500_000
BIRTH_RESULTS_PER_QUERY = 20
MAX_BIRTH_PULLS = 40
# Engagement sample for the fakeness filter. Built at 25 pulls,
# widened to 100 on 2026-12-02 and spread across the scored pools
# by round robin (see engagement_pass): at 25, sorted by views, the
# sample was nearly all board giants and the quieter pools were
# never checked at all. 100 full pulls at one per second of sleep
# plus fetch time keeps a full stages run inside a few extra
# minutes, which the daily sweep can afford. The light birth watch
# (birthwatch.py) never calls this pass and stays light.
MAX_ENGAGEMENT_PULLS = 100

# Fakeness filter, first pass bars. A video with real hunger almost
# always carries likes near or above 3 in every 1000 views and some
# comments; far below both at high views reads as bought or botted.
SUSPECT_MIN_VIEWS = 100_000
SUSPECT_LIKE_RATIO = 0.003
SUSPECT_COMMENT_RATIO = 0.0002

BIRTH_QUERIES = [
    # The board's families, hunted for fresh blood.
    "true crime documentary",
    "unsolved mystery documentary",
    "AI news documentary",
    "sports story documentary",
    "boxing story documentary",
    "history documentary",
    "ancient history documentary",
    "gaming documentary",
    "video game documentary essay",
    "reddit stories narration",
    "scary stories narration",
    "business story documentary",
    "company rise and fall documentary",
    "car story documentary",
    "space documentary",
    "celebrity life story documentary",
    # The AI coding and code to video neighbourhood.
    "vibe coding",
    "claude code builds an app",
    "ai coded this game",
    "coding a game with ai",
    "ai builds a website from scratch",
    "watch ai write code",
    "programmed by ai",
    "code to video",
    "ai coding agent",
    "built an app with claude code",
]


def search(query, count):
    data = run_json(["--playlist-end", str(count),
                     f"ytsearch{count}:{query}"])
    return [e for e in (data.get("entries") or []) if e]


def channel_pull(url, n=30):
    """One /videos pull: subscribers, description and up to n latest
    videos, newest first. Same shape as radar.channel_stats, deeper."""
    info = run_json(["--playlist-end", str(n), url.rstrip("/") + "/videos"])
    entries = [e for e in (info.get("entries") or []) if e]
    subs = info.get("channel_follower_count")
    if subs is None and entries:
        subs = entries[0].get("channel_follower_count")
    return info, entries, subs


def fetch_engagement(video_id):
    """Full watch page pull for like and comment counts."""
    out = subprocess.run(
        [YTDLP, "--no-check-certificate",
         "--extractor-args", "youtube:player_client=android",
         "-J", f"https://www.youtube.com/watch?v={video_id}"],
        capture_output=True, text=True, timeout=120)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[-200:])
    info = json.loads(out.stdout)
    return info.get("like_count"), info.get("comment_count")


def avg_of(videos):
    views = [v["views"] for v in videos[:RECENT_N]
             if isinstance(v.get("views"), int)]
    return round(statistics.mean(views)) if views else 0


# ------------------------------------------------------------------
# Pools
# ------------------------------------------------------------------

def pool_board():
    snaps = sorted(DATA.glob("snapshot-*.json"))
    if not snaps:
        return []
    audit = {}
    audit_path = DATA / "category-audit-2026-12-01.json"
    if audit_path.exists():
        for e in json.loads(audit_path.read_text()):
            audit[e["channel_id"]] = e
    out = []
    for rec in json.loads(snaps[-1].read_text()):
        if rec.get("error") or not rec.get("channel_id"):
            continue
        videos = [{"id": v.get("id"), "title": v.get("title"),
                   "views": v.get("views")}
                  for v in rec.get("latest_videos", []) if v.get("id")]
        ev = audit.get(rec["channel_id"], {})
        out.append({
            "channel_id": rec["channel_id"],
            "name": rec.get("name"),
            "url": rec.get("url"),
            "source": "board",
            "subscribers": rec.get("subscribers"),
            "category": categorise(ev.get("description"),
                                   ev.get("titles") or
                                   [v["title"] for v in videos]),
            "videos": videos,
            "video_count": None,
        })
    return out


def pool_cohort():
    snaps = sorted(DATA.glob("cohort-snapshot-*.json"))
    if not snaps:
        return []
    meta = {}
    cohort_file = DATA / "cohort.json"
    if cohort_file.exists():
        for e in json.loads(cohort_file.read_text()):
            meta[e["channel_id"]] = e
    out = []
    for rec in json.loads(snaps[-1].read_text()):
        if rec.get("error") or not rec.get("channel_id"):
            continue
        videos = [{"id": v.get("id"), "title": v.get("title"),
                   "views": v.get("views")}
                  for v in rec.get("latest_videos", []) if v.get("id")]
        m = meta.get(rec["channel_id"], {})
        out.append({
            "channel_id": rec["channel_id"],
            "name": rec.get("name"),
            "url": rec.get("url"),
            "source": "cohort",
            "subscribers": rec.get("subscribers"),
            "category": m.get("category") or categorise(
                "", [v["title"] for v in videos]),
            "videos": videos,
            "video_count": None,
        })
    return out


def pool_candidates():
    path = DATA / "radar-candidates.json"
    if not path.exists():
        return []
    out = []
    for c in json.loads(path.read_text()).get("candidates", []):
        videos = []
        if c.get("top_video_title"):
            videos.append({"id": c.get("top_video_id"),
                           "title": c["top_video_title"],
                           "views": c.get("top_video_views")})
        out.append({
            "channel_id": c["channel_id"],
            "name": c.get("name"),
            "url": c.get("url"),
            "source": "radar",
            "subscribers": c.get("subscribers"),
            "category": c.get("category") or "Unclassified",
            "videos": videos,
            "video_count": None,
            "avg_override": c.get("avg_views"),
            # The engine's own discovery notes on this channel:
            # the queries that found it. A radar record holds
            # only the channel's top video, so these notes are
            # part of the evidence the style detector may use,
            # never on their own (see format_groups).
            "found_by": ((c.get("source_query") or "") + " "
                         + " ".join(c.get("queries") or [])),
            # A house verified main dress, where the style
            # inventory has one on record for this channel.
            "main_dress": c.get("main_dress"),
            "main_dress_source": c.get("main_dress_source"),
        })
    return out


# ------------------------------------------------------------------
# Birth watch
# ------------------------------------------------------------------

def birth_watch(tracked_ids):
    found = {}
    queries_run, queries_failed = 0, 0
    for q in BIRTH_QUERIES:
        try:
            entries = search(q, BIRTH_RESULTS_PER_QUERY)
            queries_run += 1
        except Exception as exc:
            queries_failed += 1
            print(f"birth search failed: {q}: {exc}")
            continue
        for e in entries:
            cid, name = e.get("channel_id"), e.get("channel")
            if not cid or not name:
                continue
            if cid in tracked_ids or cid in EXCLUDE_IDS:
                continue
            if name.strip().lower() in EXCLUDE_NAMES:
                continue
            slot = found.setdefault(cid, {
                "name": name,
                "url": f"https://www.youtube.com/channel/{cid}",
                "best_views": 0,
                "queries": [],
            })
            slot["best_views"] = max(slot["best_views"],
                                     e.get("view_count") or 0)
            if q not in slot["queries"]:
                slot["queries"].append(q)
        print(f"birth searched: {q} (channels so far: {len(found)})")

    ranked = sorted(found.items(), key=lambda kv: kv[1]["best_views"],
                    reverse=True)
    # The head of the list is where a young channel's outsized fresh
    # video shows; a spaced sample of the tail keeps the net wide.
    pull = ranked[:25] + ranked[30::7]
    pull = pull[:MAX_BIRTH_PULLS]

    kept = []
    for cid, slot in pull:
        try:
            info, entries, subs = channel_pull(slot["url"], n=30)
        except Exception as exc:
            print(f"birth stats failed: {slot['name']}: {exc}")
            continue
        if not subs or subs > BIRTH_MAX_SUBS or not entries:
            continue
        video_count = len(entries)
        young = video_count <= YOUNG_MAX_VIDEOS
        small = subs <= SMALL_MAX_SUBS
        if not (young or small):
            continue
        videos = [{"id": e.get("id"), "title": e.get("title"),
                   "views": e.get("view_count")}
                  for e in entries if e.get("id")]
        titles = [v["title"] for v in videos if v.get("title")]
        kept.append({
            "channel_id": info.get("channel_id") or cid,
            "name": info.get("channel") or slot["name"],
            "url": slot["url"],
            "avatar_url": fetch_avatar(slot["url"]),
            "source": "birth",
            "subscribers": subs,
            "category": categorise(info.get("description") or "", titles),
            "videos": videos[:RECENT_N],
            "video_count": video_count,
            "young": young,
            "small": small,
            "found_via": slot["queries"],
        })
        print(f"birth kept: {kept[-1]['name']}: subs={subs} "
              f"videos={video_count} young={young} small={small}")
    summary = {
        "queries_run": queries_run,
        "queries_failed": queries_failed,
        "channels_found": len(found),
        "channels_pulled": len(pull),
        "channels_kept": len(kept),
        "route": "ytsearch with young and small channel filters "
                 "(ytsearchdate unsupported on this yt-dlp build)",
    }
    return kept, summary


# ------------------------------------------------------------------
# First seen clock and speed
# ------------------------------------------------------------------

def load_first_seen():
    path = DATA / "first-seen.json"
    if path.exists():
        try:
            return json.loads(path.read_text())
        except json.JSONDecodeError:
            return {}
    return {}


def update_first_seen(first_seen, channels, now_ts):
    changed = 0
    for ch in channels:
        for v in ch["videos"]:
            vid = v.get("id")
            if vid and vid not in first_seen:
                first_seen[vid] = {
                    "first_seen": now_ts,
                    "channel_id": ch["channel_id"],
                    "title": v.get("title"),
                }
                changed += 1
    if changed:
        (DATA / "first-seen.json").write_text(json.dumps(first_seen))
    return changed


def load_speed_points():
    # Passes marked rounded in data/rounded-passes.json (Wave C,
    # 2026-12-05) are skipped: the raw history is never rewritten,
    # and a rounded reading is not an exact count, so it never
    # enters the speed maths here either.
    skip_ts = set()
    sidecar = DATA / "rounded-passes.json"
    if sidecar.exists():
        try:
            skip_ts = {p["ts"] for p in
                       json.loads(sidecar.read_text()).get("passes", [])
                       if p.get("ts") is not None}
        except Exception:
            skip_ts = set()
    by_video = {}
    for name in ("video-history.jsonl", "birth-history.jsonl"):
        path = DATA / name
        if not path.exists():
            continue
        for line in path.read_text().splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue
            if r.get("ts") in skip_ts:
                continue
            by_video.setdefault(r["video_id"], []).append(r)
    for pts in by_video.values():
        pts.sort(key=lambda r: r["ts"])
    return by_video


def interval_speeds(points):
    """Views per hour for each honest interval between checks, using
    the same gap discipline as velocity.py (0.3 to 3 hours apart)."""
    out = []
    for a, b in zip(points, points[1:]):
        gap_h = (b["ts"] - a["ts"]) / 3600
        if 0.3 <= gap_h <= 3:
            out.append((b["views"] - a["views"]) / gap_h)
    return out


def speed_info(points, subs):
    speeds = interval_speeds(points)
    if not speeds:
        return {"speed": None, "rising": None, "strong_held": False}
    latest = speeds[-1]
    rising = None
    if len(speeds) >= 2:
        rising = latest > speeds[-2]
    floor = max(50.0, 0.02 * (subs or 0))
    held = (len(speeds) >= 2 and speeds[-1] >= floor
            and speeds[-2] >= floor and speeds[-1] >= speeds[-2])
    return {"speed": round(latest), "rising": rising, "strong_held": held}


# ------------------------------------------------------------------
# Thresholds per family
# ------------------------------------------------------------------

def family_thresholds(channels):
    """Per family bars, scaled from the family's own median top video
    ratio against the global median, clamped so a family bar never
    drifts far from the locked global numbers. A family needs at
    least 5 measured channels before its own bar is trusted."""
    def top_ratio(ch):
        subs = ch.get("subscribers")
        if not subs:
            return None
        views = [v["views"] for v in ch["videos"]
                 if isinstance(v.get("views"), int)]
        return max(views) / subs if views else None

    by_family, all_ratios = {}, []
    for ch in channels:
        r = top_ratio(ch)
        if r is None:
            continue
        by_family.setdefault(ch["category"], []).append(r)
        all_ratios.append(r)
    global_median = statistics.median(all_ratios) if all_ratios else 1.0
    out = {}
    for fam, ratios in by_family.items():
        entry = {"spark": SPARK_RATIO, "climb": CLIMB_RATIO,
                 "samples": len(ratios), "own_bar": False}
        if len(ratios) >= 5 and global_median > 0:
            factor = statistics.median(ratios) / global_median
            factor = min(1.6, max(0.6, factor))
            entry = {
                "spark": round(SPARK_RATIO * factor, 2),
                "climb": round(CLIMB_RATIO * factor, 2),
                "samples": len(ratios),
                "own_bar": True,
                "factor": round(factor, 2),
            }
        out[fam] = entry
    return out


# ------------------------------------------------------------------
# Stage scoring
# ------------------------------------------------------------------

def score_channels(channels, thresholds, points_by_video, first_seen,
                   now_ts):
    flagged, outliers, channel_rows = [], [], []
    for ch in channels:
        subs = ch.get("subscribers")
        avg = ch.get("avg_override") or avg_of(ch["videos"])
        bars = thresholds.get(ch["category"],
                              {"spark": SPARK_RATIO, "climb": CLIMB_RATIO})
        young = bool(ch.get("young")) or (
            ch.get("video_count") is not None
            and ch["video_count"] <= YOUNG_MAX_VIDEOS)
        small = bool(ch.get("small")) or (
            subs is not None and subs <= SMALL_MAX_SUBS)
        best_stage = None
        scored = []
        for v in ch["videos"]:
            views = v.get("views")
            if not isinstance(views, int) or not subs:
                continue
            ratio_subs = round(views / subs, 3)
            ratio_avg = round(views / avg, 3) if avg else None
            pts = points_by_video.get(v.get("id") or "", [])
            sp = speed_info(pts, subs)
            stage = None
            reason = None
            if ratio_subs >= bars["climb"] or sp["strong_held"]:
                stage = "climb"
                reason = (f"ratio {ratio_subs} at or above the climb "
                          f"bar {bars['climb']}" if ratio_subs >= bars["climb"]
                          else "strong speed held across two checks "
                               "and rising")
            elif ((young or small) and ratio_subs >= bars["spark"]
                  and sp["rising"] is not False):
                stage = "spark"
                reason = (f"young or small channel, ratio {ratio_subs} "
                          f"at or above the spark bar {bars['spark']}")
            is_outlier = ratio_avg is not None and ratio_avg >= OUTLIER_RATIO
            seen = first_seen.get(v.get("id") or "", {})
            row = {
                "video_id": v.get("id"),
                "title": v.get("title"),
                "views": views,
                "ratio_subs": ratio_subs,
                "ratio_avg": ratio_avg,
                "speed": sp["speed"],
                "speed_rising": sp["rising"],
                "stage": stage,
                "stage_reason": reason,
                "outlier": is_outlier,
                "first_seen": seen.get("first_seen"),
            }
            scored.append(row)
            if stage or is_outlier:
                enriched = {**row, "channel_id": ch["channel_id"],
                            "channel": ch["name"],
                            "source": ch["source"],
                            "category": ch["category"],
                            "subscribers": subs}
                flagged.append(enriched)
                if is_outlier:
                    outliers.append(enriched)
            if stage == "climb":
                best_stage = "climb"
            elif stage == "spark" and best_stage != "climb":
                best_stage = "spark"
        channel_rows.append({
            "channel_id": ch["channel_id"],
            "name": ch["name"],
            "url": ch.get("url"),
            "source": ch["source"],
            "category": ch["category"],
            "subscribers": subs,
            "avg_views": avg,
            "video_count": ch.get("video_count"),
            "young": young,
            "small": small,
            "stage": best_stage,
            "videos": scored,
        })
    flagged.sort(key=lambda r: (r["stage"] != "climb",
                                -(r["ratio_subs"] or 0)))
    outliers.sort(key=lambda r: -(r["ratio_avg"] or 0))
    return channel_rows, flagged, outliers


# ------------------------------------------------------------------
# Format clustering: title skeletons and the house pattern labels
# ------------------------------------------------------------------

COMMON_WORDS = {
    "the", "a", "an", "of", "to", "in", "on", "at", "and", "or", "for",
    "with", "from", "into", "i", "me", "my", "we", "you", "he", "she",
    "it", "they", "his", "her", "their", "this", "that", "how", "why",
    "what", "when", "who", "vs", "vs.", "full", "story", "life", "day",
    "days", "hours", "hour", "documentary", "explained", "history",
    "rise", "fall", "last", "only", "dark", "side", "top", "best",
    "worst", "real", "true", "inside", "behind", "secret", "untold",
    "complete", "entire", "whole", "part", "episode", "new", "first",
    "one", "two", "three", "man", "woman", "men", "world", "never",
    "ever", "got", "gets", "get", "made", "make", "makes", "became",
    "become", "took", "take", "went", "goes", "came", "found", "find",
    "left", "lost", "won", "killed", "dead", "death", "murder",
    "mystery", "case", "crime", "video", "channel", "watch", "see",
}


def skeleton(title):
    """Strip a title down to its reusable shape: numbers become #,
    names and subjects (capitalised words past the first that are not
    common words) become x, bracketed asides are dropped."""
    if not title:
        return None
    t = re.sub(r"\[[^\]]*\]|\([^)]*\)", " ", title)
    words = re.findall(r"[A-Za-z0-9$']+", t)
    out = []
    for i, w in enumerate(words):
        lw = w.lower().strip("'")
        if any(ch.isdigit() for ch in w) or w.startswith("$"):
            out.append("#")
        elif (i > 0 and w[0].isupper() and lw not in COMMON_WORDS
              and len(lw) > 2):
            out.append("x")
        else:
            out.append(lw)
    skel = " ".join(out).strip()
    if len(skel.split()) < 3 or skel.replace("x", "").strip() == "":
        return None
    return skel


# Promise signals beyond the title (Dec 4, 2026, Bami's
# grouping rule, corrected the same day). A format is grouped
# by the PROMISE: the repeatable recipe a viewer is
# guaranteed, proven by title skeletons and structure across
# unrelated channels. Some promises are carried by the footage
# or the source rather than the title's words: bodycam, the
# moment it went wrong; CCTV, the moment it happened; reddit
# stories, other people's true stories read aloud. Those are
# recipes, and they group. Audiovisual style alone (stickman,
# whiteboard, AI narration) is NOT a recipe and never groups:
# it is evidence and a tag inside a recipe, and the house's
# own production styles (the stickman pipeline, the StarBox
# comic style, the AI Geek pack, the UGC kit, the creature
# workflow) are never seeded as formats. Formats come from
# measured data only. Niche is likewise a tag on a group,
# never the grouping itself.
#
# A promise here is called only from evidence the engine
# actually holds: a channel's own description (the Dec 1
# category audit carries the board's descriptions), its video
# titles, and, for radar candidates whose record holds a
# single video, the discovery queries that found the channel,
# and then only when the channel's own top title names the
# same promise. Each entry: label, the phrase a description
# must carry, the phrase a title must carry.
STYLE_PATTERNS = [
    ("reddit stories format",
     r"reddit (stories|story|posts|threads)|stories from reddit",
     r"\breddit\b"),
    ("bodycam footage format", r"body ?cam", r"body ?cam"),
    ("cctv footage format",
     r"\bcctv\b|caught on camera", r"\bcctv\b|caught on camera"),
    ("dashcam footage format", r"dash ?cam", r"dash ?cam"),
]

# Audiovisual style tags: recorded as evidence on groups a
# channel already belongs to, never as membership. Two
# channels sharing a style but running different promises are
# two formats, not one.
AV_STYLE_TAGS = [
    ("stickman animation", r"stick ?(man|figure)"),
    ("whiteboard", r"whiteboard"),
    ("ai narration", r"ai (narrat|voice)|narrated by ai|ai voiceover"),
    ("hand drawn animation", r"hand ?drawn"),
    ("stop motion", r"stop motion|claymation"),
]


def style_memberships(ch, desc):
    """The styles one channel honestly evidences, with the
    videos that carry each style and how the call was made.
    A channel qualifies on its description (its declared
    method, so all its held videos ride), or on repetition in
    its own titles (two or more naming the style, so only
    those videos ride), or, for a single video record, on
    that title plus the discovery queries naming the style."""
    vids = [v for v in ch["videos"] if isinstance(v.get("views"), int)]
    if not vids:
        return {}
    desc_low = (desc or "").lower()
    found_by = (ch.get("found_by") or "").lower()
    out = {}
    for label, desc_pat, title_pat in STYLE_PATTERNS:
        if desc_pat and desc_low and re.search(desc_pat, desc_low):
            out[label] = {"videos": vids, "evidence": "channel description"}
            continue
        if not title_pat:
            continue
        hits = [v for v in vids
                if re.search(title_pat, (v.get("title") or "").lower())]
        if len(hits) >= 2:
            out[label] = {"videos": hits,
                          "evidence": f"{len(hits)} of its titles"}
        elif (len(hits) == 1 and len(vids) == 1 and found_by
              and re.search(title_pat, found_by)):
            out[label] = {
                "videos": hits,
                "evidence": "its top title, and the discovery "
                            "queries that found the channel",
            }
    return out


def format_groups(channels, channel_rows):
    stage_by_video = {}
    daily_by_video = {}
    stage_by_channel = {}
    for row in channel_rows:
        stage_by_channel[row["channel_id"]] = row.get("stage")
        for v in row["videos"]:
            if v.get("video_id"):
                stage_by_video[v["video_id"]] = v.get("stage")
                if v.get("speed"):
                    daily_by_video[v["video_id"]] = v["speed"] * 24
    groups = {}

    def add(key, label, kind, ch, video):
        g = groups.setdefault(key, {
            "key": key, "label": label, "kind": kind,
            "channels": {}, "videos": [], "combined_views": 0,
            "daily_views": 0, "daily_known": False,
            "climbers": 0, "sparkers": 0, "examples": [],
            "climb_channels": set(), "spark_channels": set(),
            "niches": {},
        })
        # Per channel membership: the very videos that put this
        # channel in the group ride along with it, so the format
        # page can name them. A format is its videos; a member row
        # that names only the channel hides what the format is
        # made of (Bami's catch, 2026-12-04).
        if ch["channel_id"] not in g["channels"]:
            # Niche is a tag on the group, counted once per
            # member channel, never the grouping itself.
            cat = ch.get("category") or "Unclassified"
            g["niches"][cat] = g["niches"].get(cat, 0) + 1
        rec = g["channels"].setdefault(
            ch["channel_id"], {"name": ch["name"], "videos": []})
        # Tag evidence (Dec 4, 2026): where a video's own tags
        # name the format it already belongs to, record the
        # call in the group's evidence. No held video record
        # carries tags today, so this route records nothing
        # yet; it stands ready for the day the pulls carry
        # them, and the call is never guessed without them.
        tags = video.get("tags")
        if tags:
            blob = " ".join(str(t).lower() for t in tags)
            hit = False
            if kind == "pattern":
                test = dict(FORMAT_PATTERNS).get(label)
                hit = bool(test and test(blob))
            elif kind == "skeleton":
                fixed = [w for w in label.split() if w not in ("x", "#")]
                hit = bool(fixed) and all(w in blob for w in fixed)
            elif kind == "style":
                pat = {l: tp for l, _, tp in STYLE_PATTERNS}.get(label)
                hit = bool(pat and re.search(pat, blob))
            if hit:
                ev = evidence_by_group.setdefault(key, {})
                if ch["channel_id"] not in ev:
                    ev[ch["channel_id"]] = {
                        "channel": ch["name"],
                        "how": "a video's tags name the format"}
        if video.get("title"):
            rec["videos"].append({
                "id": video.get("id"),
                "title": video.get("title"),
                "views": video.get("views"),
            })
        g["videos"].append(video)
        g["combined_views"] += video.get("views") or 0
        st = stage_by_video.get(video.get("id") or "")
        if st == "climb":
            g["climbers"] += 1
        elif st == "spark":
            g["sparkers"] += 1
        cst = stage_by_channel.get(ch["channel_id"])
        if cst == "climb":
            g["climb_channels"].add(ch["channel_id"])
        elif cst == "spark":
            g["spark_channels"].add(ch["channel_id"])
        d = daily_by_video.get(video.get("id") or "")
        if d:
            g["daily_views"] += d
            g["daily_known"] = True
        if len(g["examples"]) < 3 and video.get("title"):
            g["examples"].append(video["title"])

    # Channel descriptions the engine holds: the Dec 1 category
    # audit carries the board's, verified from each channel's
    # own description. No other pool stores one, so description
    # evidence reaches the board only, and the style detector
    # falls back on titles and discovery notes elsewhere.
    desc_by_channel = {}
    audit_path = DATA / "category-audit-2026-12-01.json"
    if audit_path.exists():
        for e in json.loads(audit_path.read_text()):
            if e.get("channel_id") and e.get("description"):
                desc_by_channel[e["channel_id"]] = e["description"]
    evidence_by_group = {}

    for ch in channels:
        for v in ch["videos"]:
            if not isinstance(v.get("views"), int):
                continue
            skel = skeleton(v.get("title"))
            if skel:
                add(f"skeleton:{skel}", skel, "skeleton", ch, v)
            low = (v.get("title") or "").lower()
            for label, test in FORMAT_PATTERNS:
                if test(low):
                    add(f"pattern:{label}", label, "pattern", ch, v)
        for label, rec in style_memberships(
                ch, desc_by_channel.get(ch["channel_id"])).items():
            key = f"style:{label}"
            for v in rec["videos"]:
                add(key, label, "style", ch, v)
            evidence_by_group.setdefault(key, {})[ch["channel_id"]] = {
                "channel": ch["name"], "how": rec["evidence"]}

    # Corroboration, never membership (Dec 4, 2026): where a
    # member channel's own description names the format it
    # already belongs to, the call is recorded in the group's
    # evidence so it is provable. An audiovisual style showing
    # in a member's description or titles is likewise recorded
    # as a style tag inside the recipe's evidence; it groups
    # nothing on its own. Membership evidence recorded earlier
    # outranks a tag for the same channel.
    for g in groups.values():
        for cid, rec in g["channels"].items():
            ev = evidence_by_group.setdefault(g["key"], {})
            if cid in ev:
                continue
            desc = (desc_by_channel.get(cid) or "").lower()
            if desc and g["kind"] == "pattern":
                test = dict(FORMAT_PATTERNS).get(g["label"])
                if test and test(desc):
                    ev[cid] = {"channel": rec["name"],
                               "how": "its description names the format"}
                    continue
            if desc and g["kind"] == "skeleton":
                fixed = [w for w in g["label"].split()
                         if w not in ("x", "#")]
                if fixed and all(w in desc for w in fixed):
                    ev[cid] = {"channel": rec["name"],
                               "how": "its description names the format"}
                    continue
            titles_blob = " ".join(
                (v.get("title") or "") for v in rec["videos"]).lower()
            for tag, pat in AV_STYLE_TAGS:
                in_desc = bool(desc and re.search(pat, desc))
                if in_desc or re.search(pat, titles_blob):
                    ev[cid] = {
                        "channel": rec["name"],
                        "how": f"style tag: {tag} ("
                               + ("its description" if in_desc
                                  else "its titles") + ")"}
                    break

    # Two proofs, one format (Bami's ruling, same pass): where a
    # style group and a title group are substantially the same
    # group, they are one format carrying two proofs, never two
    # formats. Substantially the same is measured symmetrically
    # (Jaccard on the channel sets at one half or above): a
    # small style cluster merely sitting inside a giant title
    # bucket is not the same format, and an earlier smaller set
    # share test folded exactly that case before it was caught
    # in this pass's own output. The style group folds into
    # the title group, which keeps its name and gains the
    # style as a second proof.
    def _fold_style_into(sg, tg):
        have = {(cid, v.get("id") or v.get("title"))
                for cid, rec in tg["channels"].items()
                for v in rec["videos"]}
        for cid, rec in sg["channels"].items():
            trec = tg["channels"].setdefault(
                cid, {"name": rec["name"], "videos": []})
            for v in rec["videos"]:
                full = next((x for x in sg["videos"]
                             if (x.get("id") or x.get("title"))
                             == (v.get("id") or v.get("title"))), None)
                if full is None or (cid, full.get("id") or full.get("title")) in have:
                    continue
                have.add((cid, full.get("id") or full.get("title")))
                trec["videos"].append({
                    "id": full.get("id"), "title": full.get("title"),
                    "views": full.get("views")})
                tg["videos"].append(full)
                tg["combined_views"] += full.get("views") or 0
                st = stage_by_video.get(full.get("id") or "")
                if st == "climb":
                    tg["climbers"] += 1
                elif st == "spark":
                    tg["sparkers"] += 1
                d = daily_by_video.get(full.get("id") or "")
                if d:
                    tg["daily_views"] += d
                    tg["daily_known"] = True
                if len(tg["examples"]) < 3 and full.get("title"):
                    tg["examples"].append(full["title"])
        tg["climb_channels"] |= sg["climb_channels"]
        tg["spark_channels"] |= sg["spark_channels"]
        tg.setdefault("styles", []).append(sg["label"])
        evidence_by_group.setdefault(tg["key"], {}).update(
            evidence_by_group.get(sg["key"], {}))

    style_keys = [k for k, g in groups.items() if g["kind"] == "style"]
    title_keys = [k for k, g in groups.items()
                  if g["kind"] in ("skeleton", "pattern")]
    for skey in style_keys:
        sg = groups[skey]
        sset = set(sg["channels"])
        best_key, best_j = None, 0.0
        for tkey in title_keys:
            tset = set(groups[tkey]["channels"])
            union = len(sset | tset)
            j = len(sset & tset) / union if union else 0.0
            if j > best_j:
                best_key, best_j = tkey, j
        if best_key and best_j >= 0.5:
            _fold_style_into(sg, groups[best_key])
            del groups[skey]

    out = []
    for g in groups.values():
        n_channels = len(g["channels"])
        if n_channels < 2:
            continue
        daily = g["daily_views"] if g["daily_known"] else None
        # The format ladder, derived from member evidence (Dec 4,
        # 2026, Bami's catch: the track read SPARK 0, CLIMB 0,
        # FORMING 16 while member channels carried live stage
        # scores). The old derivation had only three exits: wave,
        # spread, or forming. Spark and climb existed only at
        # video and channel level, and the spread gate counted
        # climbing videos inside the group, so a format whose
        # members were climbing on the strength of their best
        # videos still fell to forming. The ladder's own words
        # govern now, the same words the stages file prints:
        # spread is 3 or more channels on one skeleton with at
        # least 2 of them climbing, and a channel's stage is its
        # best video's stage. A format takes the highest stage
        # its members honestly support: wave on a million
        # combined views a day, spread on the channel count and
        # climbing channels above, climb when a member channel
        # is at climb or a video inside the group is, spark
        # when a member channel is at spark or a video inside
        # the group is, forming when no member evidence reaches
        # any bar. Nothing is rounded up: a stage with no
        # qualifying format stays at zero on the track.
        n_climb_ch = len(g["climb_channels"])
        n_spark_ch = len(g["spark_channels"])
        if daily is not None and daily >= WAVE_DAILY_VIEWS:
            stage = "wave"
        elif (n_channels >= SPREAD_MIN_CHANNELS
              and n_climb_ch >= SPREAD_MIN_CLIMBERS):
            stage = "spread"
        elif n_climb_ch >= 1 or g["climbers"] >= 1:
            stage = "climb"
        elif n_spark_ch >= 1 or g["sparkers"] >= 1:
            stage = "spark"
        else:
            stage = "forming"
        out.append({
            "key": g["key"],
            "label": g["label"],
            "kind": g["kind"],
            "stage": stage,
            "channel_count": n_channels,
            "channels": [{"channel_id": cid, "name": rec["name"],
                          "videos": sorted(
                              rec["videos"],
                              key=lambda v: -(v.get("views") or 0))}
                         for cid, rec in sorted(
                             g["channels"].items(),
                             key=lambda kv: kv[1]["name"])],
            "video_count": len(g["videos"]),
            "combined_views": g["combined_views"],
            "combined_daily_views": daily,
            "climbers": g["climbers"],
            "sparkers": g["sparkers"],
            "climb_channels": n_climb_ch,
            "spark_channels": n_spark_ch,
            "niches": g["niches"],
            "examples": g["examples"],
            # A second proof where a style folded into this
            # title led group, and the evidence trail for
            # every style call. Both stay inside the engine;
            # the site build strips the evidence and keeps
            # the style names.
            "styles": g.get("styles") or [],
            "evidence": sorted(
                evidence_by_group.get(g["key"], {}).values(),
                key=lambda e: e["channel"] or ""),
        })
    rank = {"wave": 0, "spread": 1, "climb": 2, "spark": 3, "forming": 4}
    out.sort(key=lambda g: (rank.get(g["stage"], 3),
                            -(g["combined_daily_views"] or 0),
                            -g["combined_views"]))
    return out


def merge_baskets(groups, channel_rows):
    """Named baskets live in data/format-baskets.json (curated by
    hand, drafted from real group output). That file is the living
    source for basket definitions: name, recipe, the group keys a
    basket is built from, and extra_channel_ids, the individual
    channels added by hand on top of those groups. It is NOT a
    member list and never was: a basket's members are computed
    here, from its groups plus its extra channels, and the true
    member list of every basket is the one published in
    data/formats-latest.json. The field was renamed from
    channel_ids to extra_channel_ids on 2026-12-05 (Wave C),
    after a sweep read the empty extra list of Documentary Story
    as an empty basket: a rebuild reads the groups through the
    keys, so the true groups publish, never emptied ones. The old
    name is still read as a fallback so no older copy of the file
    can silently drop its extra channels. Each basket points at one
    or more group keys and may add explicit channels; its live
    numbers are computed here from the groups and channel rows."""
    path = DATA / "format-baskets.json"
    if not path.exists():
        return []
    try:
        curated = json.loads(path.read_text())
    except json.JSONDecodeError:
        return []
    by_key = {g["key"]: g for g in groups}
    row_by_id = {r["channel_id"]: r for r in channel_rows}
    baskets = []
    for b in curated:
        members, seen = [], set()
        combined_views, daily, daily_known = 0, 0, False
        climbers = 0
        sparkers = 0
        styles = []
        for key in b.get("group_keys", []):
            g = by_key.get(key)
            if not g:
                continue
            for s in g.get("styles") or []:
                if s not in styles:
                    styles.append(s)
            combined_views += g["combined_views"]
            if g["combined_daily_views"] is not None:
                daily += g["combined_daily_views"]
                daily_known = True
            for c in g["channels"]:
                if c["channel_id"] not in seen:
                    seen.add(c["channel_id"])
                    members.append({
                        "channel_id": c["channel_id"],
                        "name": c["name"],
                        "videos": list(c.get("videos") or []),
                    })
                else:
                    # A second group of the same basket matched
                    # more of this channel's videos: the basket
                    # member carries the union, deduped by video.
                    m = next(x for x in members
                             if x["channel_id"] == c["channel_id"])
                    have = {v.get("id") for v in m["videos"]}
                    for v in c.get("videos") or []:
                        if v.get("id") not in have:
                            m["videos"].append(v)
                            have.add(v.get("id"))
                    m["videos"].sort(key=lambda v: -(v.get("views") or 0))
        for cid in b.get("extra_channel_ids",
                         b.get("channel_ids", [])):
            if cid in seen:
                continue
            row = row_by_id.get(cid)
            if not row:
                continue
            seen.add(cid)
            members.append({"channel_id": cid, "name": row["name"],
                            "videos": []})
            top = max((v["views"] for v in row["videos"]
                       if isinstance(v.get("views"), int)), default=0)
            combined_views += top
        for m in members:
            row = row_by_id.get(m["channel_id"])
            if row and row.get("stage") == "climb":
                climbers += 1
            elif row and row.get("stage") == "spark":
                sparkers += 1
        niches = {}
        for m in members:
            row = row_by_id.get(m["channel_id"])
            cat = (row or {}).get("category") or "Unclassified"
            niches[cat] = niches.get(cat, 0) + 1
        daily_val = daily if daily_known else None
        # The same member derived ladder as the groups (see
        # format_groups): a basket takes the highest stage its
        # member channels honestly support, never a rung above
        # the evidence.
        if daily_val is not None and daily_val >= WAVE_DAILY_VIEWS:
            stage = "wave"
        elif len(members) >= SPREAD_MIN_CHANNELS and climbers >= SPREAD_MIN_CLIMBERS:
            stage = "spread"
        elif climbers >= 1:
            stage = "climb"
        elif sparkers >= 1:
            stage = "spark"
        elif members:
            stage = "forming"
        else:
            stage = None
        baskets.append({
            "id": b["id"],
            "name": b["name"],
            "recipe": b["recipe"],
            "stage": stage,
            "channel_count": len(members),
            "channels": sorted(members, key=lambda c: c["name"]),
            "combined_views": combined_views,
            "combined_daily_views": daily_val,
            "climbers": climbers,
            "sparkers": sparkers,
            "styles": styles,
            "niches": niches,
            "group_keys": b.get("group_keys", []),
            "coin": b.get("coin"),
        })
    return baskets


# ------------------------------------------------------------------
# Style baskets: style coins, their own instrument
# ------------------------------------------------------------------

STYLE_BASKET_MIN_CHANNELS = 10
STYLE_BASKET_MIN_CLIMBERS = 2
# Only the styles the house has verified counts for are
# started (Bami's ruling, Dec 4, 2026). Every other style
# waits for the radar to settle it.
STYLE_BASKETS_STARTED = ["bodycam led documentary",
                         "ai narrated documentary"]
STYLE_BASKET_NAMES = {
    "bodycam led documentary": "Bodycam Led Documentary",
    "ai narrated documentary": "AI Narrated Documentary",
}


def style_baskets(channels, channel_rows):
    """A style basket groups every measured channel whose MAIN
    DRESS is one style, across all niches, the pools kept
    separate from the format baskets (a channel may stand in
    both). The dress must be provable from evidence the engine
    holds: a house verified main dress mark from the style
    inventory, the channel's own description declaring the
    method, most of its held titles running it, or, for a
    single video record, its top title together with the
    discovery notes. Graduation is barred higher than a
    format's because the definition is softer: at least 10
    unrelated channels in the dress, at least 2 of them
    climbing on the ladder, and real combined daily views
    behind it. A basket below the bar still stands in the
    data with its needs named, never rounded up."""
    row_by_id = {r["channel_id"]: r for r in channel_rows}
    # Style basket coin records live in data/style-baskets.json,
    # the curated source beside format-baskets.json: a style
    # basket's coin stands there once it exists on chain, and
    # every stage rebuild carries it into formats-latest.json.
    style_defs = {}
    style_path = DATA / "style-baskets.json"
    if style_path.exists():
        try:
            for d in json.loads(style_path.read_text()):
                style_defs[d["id"]] = d
        except json.JSONDecodeError:
            style_defs = {}
    desc_by_channel = {}
    audit_path = DATA / "category-audit-2026-12-01.json"
    if audit_path.exists():
        for e in json.loads(audit_path.read_text()):
            if e.get("channel_id") and e.get("description"):
                desc_by_channel[e["channel_id"]] = e["description"]

    def dress_evidence(label, ch):
        if ch.get("main_dress") == label:
            src = ch.get("main_dress_source")
            if src:
                return f"main dress mark: {src}"
            return "house verified main dress mark"
        desc = (desc_by_channel.get(ch["channel_id"]) or "").lower()
        vids = [v for v in ch["videos"]
                if isinstance(v.get("views"), int)]
        if label == "bodycam led documentary":
            if re.search(r"body ?cam", desc):
                return "channel description"
            hits = [v for v in vids
                    if re.search(r"body ?cam",
                                 (v.get("title") or "").lower())]
            if hits and len(vids) >= 2 and len(hits) * 2 >= len(vids):
                return "most of its titles"
            if (len(vids) == 1 and hits and re.search(
                    r"body ?cam", (ch.get("found_by") or "").lower())):
                return "top title and discovery notes"
        elif label == "ai narrated documentary":
            if re.search(r"ai (narrat|voice|generated)|narrated by ai"
                         r"|ai voiceover", desc):
                return "channel description"
        return None

    out = []
    for label in STYLE_BASKETS_STARTED:
        members, evidence = [], []
        combined_views, daily, daily_known = 0, 0.0, False
        climbers, sparkers = 0, 0
        niches = {}
        for ch in channels:
            how = dress_evidence(label, ch)
            if not how:
                continue
            vids = [v for v in ch["videos"]
                    if isinstance(v.get("views"), int)]
            members.append({
                "channel_id": ch["channel_id"], "name": ch["name"],
                "videos": [{"id": v.get("id"), "title": v.get("title"),
                            "views": v.get("views")} for v in vids],
            })
            evidence.append({"channel": ch["name"], "how": how})
            combined_views += sum(v.get("views") or 0 for v in vids)
            cat = ch.get("category") or "Unclassified"
            niches[cat] = niches.get(cat, 0) + 1
            row = row_by_id.get(ch["channel_id"])
            if row:
                if row.get("stage") == "climb":
                    climbers += 1
                elif row.get("stage") == "spark":
                    sparkers += 1
                for v in row["videos"]:
                    if v.get("speed"):
                        daily += v["speed"] * 24
                        daily_known = True
        daily_val = daily if daily_known else None
        n = len(members)
        if daily_val is not None and daily_val >= WAVE_DAILY_VIEWS:
            stage = "wave"
        elif n >= SPREAD_MIN_CHANNELS and climbers >= SPREAD_MIN_CLIMBERS:
            stage = "spread"
        elif climbers >= 1:
            stage = "climb"
        elif sparkers >= 1:
            stage = "spark"
        elif n:
            stage = "forming"
        else:
            stage = None
        needs = []
        if n < STYLE_BASKET_MIN_CHANNELS:
            needs.append(f"{STYLE_BASKET_MIN_CHANNELS - n} more "
                         f"unrelated channels in the dress")
        if climbers < STYLE_BASKET_MIN_CLIMBERS:
            needs.append(f"{STYLE_BASKET_MIN_CLIMBERS - climbers} "
                         f"more climbing channels")
        if daily_val is None or daily_val <= 0:
            needs.append("combined daily views not yet measured")
        out.append({
            "id": re.sub(r"[^a-z0-9]+", "-", label).strip("-"),
            "name": STYLE_BASKET_NAMES[label],
            "label": label,
            "kind": "style-basket",
            "stage": stage,
            "graduated": not needs,
            "needs": needs,
            "channel_count": n,
            "channels": sorted(members, key=lambda c: c["name"] or ""),
            "combined_views": combined_views,
            "combined_daily_views": daily_val,
            "climbers": climbers,
            "sparkers": sparkers,
            "niches": niches,
            "coin": (style_defs.get(
                re.sub(r"[^a-z0-9]+", "-", label).strip("-")) or {}).get("coin"),
            "evidence": sorted(evidence,
                               key=lambda e: e["channel"] or ""),
        })
    return out


# ------------------------------------------------------------------
# Fakeness filter
# ------------------------------------------------------------------

def engagement_pass(flagged, channels_by_id):
    """Full pulls for flagged videos, spread across the scored
    pools. Each pool's candidates are ranked by views, then the
    pools are dealt round robin (loudest board, loudest cohort,
    loudest birth, and around again) so the sample covers the whole
    board instead of only its biggest videos. A suspect mark is a
    warning label, never a promotion and never a public claim."""
    targets = [f for f in flagged
               if (f.get("ratio_subs") or 0) >= 1.0
               and f.get("video_id")]
    by_pool = {}
    for f in targets:
        by_pool.setdefault(f.get("source") or "unknown", []).append(f)
    pools = []
    for pool in by_pool.values():
        pool.sort(key=lambda f: -(f["views"] or 0))
        pools.append(pool)
    pools.sort(key=len, reverse=True)
    targets = []
    depth = 0
    while len(targets) < sum(len(p) for p in pools):
        for pool in pools:
            if depth < len(pool):
                targets.append(pool[depth])
        depth += 1
    suspects = []
    checked = 0
    for f in targets:
        if checked >= MAX_ENGAGEMENT_PULLS:
            break
        views = f.get("views") or 0
        if views < SUSPECT_MIN_VIEWS:
            continue
        checked += 1
        try:
            likes, comments = fetch_engagement(f["video_id"])
        except Exception as exc:
            print(f"engagement failed {f['video_id']}: {exc}")
            continue
        if likes is None and comments is None:
            continue
        like_ratio = (likes or 0) / views
        comment_ratio = (comments or 0) / views
        f["like_ratio"] = round(like_ratio, 5)
        f["comment_ratio"] = round(comment_ratio, 5)
        if like_ratio < SUSPECT_LIKE_RATIO and comment_ratio < SUSPECT_COMMENT_RATIO:
            f["suspect"] = True
            f["suspect_reason"] = (
                f"likes {like_ratio:.4f} and comments "
                f"{comment_ratio:.5f} per view at {views} views, far "
                f"below what real viewing leaves behind")
            suspects.append(f)
        time.sleep(1.0)
    return suspects, checked


# ------------------------------------------------------------------
# Main run
# ------------------------------------------------------------------

def run_all(skip_birth=False):
    now = datetime.now(timezone.utc)
    now_ts = int(now.timestamp())
    stamp = now.strftime("%Y-%m-%d")
    DATA.mkdir(exist_ok=True)

    board = pool_board()
    cohort = pool_cohort()
    candidates = pool_candidates()
    tracked_ids = {c["channel_id"] for c in board}

    birth, birth_summary = [], {"route": "skipped this run"}
    if not skip_birth:
        birth, birth_summary = birth_watch(tracked_ids)
        (DATA / "birth-watch-latest.json").write_text(json.dumps(
            {"generated_at": now.isoformat(), "summary": birth_summary,
             "channels": birth}, indent=1))
        # Birth points: the newest video of each kept channel joins
        # the birth history store, so its speed builds across runs.
        hist_path = DATA / "birth-history.jsonl"
        with open(hist_path, "a") as fh:
            for ch in birth:
                if ch["videos"]:
                    v = ch["videos"][0]
                    if v.get("id") and isinstance(v.get("views"), int):
                        fh.write(json.dumps({
                            "ts": now_ts, "video_id": v["id"],
                            "channel_id": ch["channel_id"],
                            "views": v["views"]}) + "\n")
    else:
        prev = DATA / "birth-watch-latest.json"
        if prev.exists():
            try:
                birth = json.loads(prev.read_text()).get("channels", [])
                birth_summary = {"route": "reused the stored birth "
                                          "watch from the last full run"}
            except json.JSONDecodeError:
                birth = []

    # One row per channel: the pools overlap (a cohort channel is
    # still a radar candidate, and the birth watch can refind both),
    # and a channel counted twice would inflate combined views and
    # flag lists. Richest record wins: board, then cohort, then
    # birth, then radar (top video only).
    merged, seen_ids = [], set()
    for ch in board + cohort + birth + candidates:
        if ch["channel_id"] in seen_ids:
            continue
        seen_ids.add(ch["channel_id"])
        merged.append(ch)
    channels = merged
    # Main dress overlay: the style basket marks live in their
    # own file (data/main-dress.json), written only by hand from
    # house verified evidence. The radar candidates file is
    # rewritten by the sweeps and lost these marks twice in one
    # evening, so the overlay is stamped onto whichever pool
    # record won the merge, and the marks survive every sweep.
    dress_path = DATA / "main-dress.json"
    if dress_path.exists():
        try:
            dress_data = json.loads(dress_path.read_text())
            marks = dress_data.get("marks", {})
            for ch in channels:
                m = marks.get(ch["channel_id"])
                if m:
                    ch["main_dress"] = m.get("dress")
                    ch["main_dress_source"] = m.get("source")
            # House seeded channels ride the overlay too: any
            # seeded record whose id no pool already carries
            # joins the merged set, so a sweep rewriting the
            # candidates file can no longer drop them.
            have = {c["channel_id"] for c in channels}
            for rec in dress_data.get("channels", []):
                if rec.get("channel_id") and rec["channel_id"] not in have:
                    channels.append(rec)
                    have.add(rec["channel_id"])
        except json.JSONDecodeError:
            pass
    first_seen = load_first_seen()
    new_seen = update_first_seen(first_seen, channels, now_ts)
    points_by_video = load_speed_points()
    thresholds = family_thresholds(channels)
    channel_rows, flagged, outliers = score_channels(
        channels, thresholds, points_by_video, first_seen, now_ts)
    by_id = {c["channel_id"]: c for c in channels}
    suspects, eng_checked = engagement_pass(flagged, by_id)
    suspect_ids = {f["video_id"] for f in suspects}
    for row in channel_rows:
        for v in row["videos"]:
            if v.get("video_id") in suspect_ids:
                v["suspect"] = True
    groups = format_groups(channels, channel_rows)
    baskets = merge_baskets(groups, channel_rows)
    sbaskets = style_baskets(channels, channel_rows)

    stages_out = {
        "generated_at": now.isoformat(),
        "ladder": {
            "spark": "views at or above the family spark bar on a "
                     "young or small channel, speed not falling",
            "climb": "views at or above the family climb bar, or "
                     "strong speed held across two checks and rising",
            "spread": "3 or more channels on one title skeleton, at "
                      "least 2 of them climbing",
            "wave": "a basket at a million or more combined views "
                    "per day from real speed checks",
        },
        "thresholds": {"global": {"spark": SPARK_RATIO,
                                  "climb": CLIMB_RATIO},
                       "families": thresholds},
        "pools": {"board": len(board), "cohort": len(cohort),
                  "radar": len(candidates), "birth": len(birth)},
        "birth_watch": birth_summary,
        "new_first_seen": new_seen,
        "engagement_checked": eng_checked,
        "channels": channel_rows,
        "flagged_videos": flagged,
        "outliers": outliers,
        "suspects": suspects,
    }
    (DATA / "stages-latest.json").write_text(
        json.dumps(stages_out, indent=1))
    (DATA / "formats-latest.json").write_text(json.dumps(
        {"generated_at": now.isoformat(), "groups": groups,
         "baskets": baskets, "style_baskets": sbaskets}, indent=1))

    sparks = [f for f in flagged if f["stage"] == "spark"]
    climbs = [f for f in flagged if f["stage"] == "climb"]
    spreads = [g for g in groups if g["stage"] == "spread"]
    waves = [g for g in groups if g["stage"] == "wave"]
    lines = [
        f"\n## Stage ladder {stamp}",
        "",
        f"- Pools scored: board {len(board)}, cohort {len(cohort)}, "
        f"radar {len(candidates)}, birth {len(birth)}",
        f"- Birth watch: {birth_summary.get('channels_found', 0)} "
        f"channels found, {birth_summary.get('channels_kept', 0)} kept "
        f"as young or small",
        f"- New videos on the first seen clock: {new_seen}",
        f"- Sparks: {len(sparks)}. Climbs: {len(climbs)}. "
        f"Outliers at 5x channel average: {len(outliers)}. "
        f"Suspects flagged: {len(suspects)} of {eng_checked} "
        f"engagement checks",
        f"- Format groups at Spread: {len(spreads)}. At Wave: "
        f"{len(waves)}. Baskets: {len(baskets)}",
        "",
        "### Loudest climbs",
        "",
    ]
    for f in climbs[:10]:
        lines.append(
            f"- {f['channel']} ({f['source']}): \"{f['title']}\" "
            f"{f['views']} views, ratio {f['ratio_subs']} of "
            f"{f['subscribers']} subscribers")
    lines += ["", "### Sparks on young or small channels", ""]
    for f in sparks[:10]:
        lines.append(
            f"- {f['channel']} ({f['source']}): \"{f['title']}\" "
            f"{f['views']} views, ratio {f['ratio_subs']} of "
            f"{f['subscribers']} subscribers")
    if spreads or waves:
        lines += ["", "### Formats at Spread or Wave", ""]
        for g in spreads + waves:
            lines.append(
                f"- {g['label']}: {g['stage']}, {g['channel_count']} "
                f"channels, {g['combined_views']} combined views")
    if suspects:
        lines += ["", "### Suspects, engagement far below views", ""]
        for f in suspects[:10]:
            lines.append(
                f"- {f['channel']}: \"{f['title']}\" "
                f"({f['suspect_reason']})")
    lines.append("")
    with open(DATA / "radar-log.md", "a") as fh:
        fh.write("\n".join(lines))

    print(f"stages written: {len(channel_rows)} channels scored, "
          f"{len(sparks)} sparks, {len(climbs)} climbs, "
          f"{len(outliers)} outliers, {len(suspects)} suspects, "
          f"{len(groups)} format groups, {len(baskets)} baskets")
    return stages_out


def main():
    skip_birth = "--skip-birth" in sys.argv
    run_all(skip_birth=skip_birth)
    return 0


if __name__ == "__main__":
    sys.exit(main())
