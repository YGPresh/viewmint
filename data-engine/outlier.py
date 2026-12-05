#!/usr/bin/env python3
"""ViewMint outlier catcher.
Sweeps niche seed searches and keeps only the sharpest shape in
the discovery world: a channel under one year old whose biggest
video runs at least five times its subscriber count. Those are
the channels breaking out before anyone has priced them in.

Method, all house roads:
  - Discovery: yt-dlp seed searches, the same flat android
    extraction radar.py runs (run_json and search are imported
    from radar, not reimplemented).
  - Measurement: radar.channel_stats, the same latest 8 pull the
    radar settles on, so subscribers, average views and health
    mean exactly what they mean everywhere else in the engine.
  - Age: birthwatch.posting_start, the uploads playlist probe
    that reads the channel's first ever upload date. "Under one
    year old" means the first upload landed inside the last 365
    days. A channel whose first upload date cannot be read is
    NOT kept: young is a claim, and an unproven claim is not
    evidence.

A catch is kept only when it clears every bar:
  biggest video views >= RATIO_MIN x subscribers, and
  first upload inside AGE_MAX_DAYS days.
Catches merge into data/radar-candidates.json in the radar's own
record shape (the radar sweep reads that file), never duplicating
a channel already on file and never proposing a board channel or
a house removed channel. Each run appends its evidence to
data/radar-log.md, one line per catch with the numbers behind it.

Run standalone with the tools venv python:
  ~/workspace/tools/venv/bin/python outlier.py
radar.py also calls run() at the tail of the daily sweep, wrapped
so an outlier failure can never fail the sweep.
"""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))

import radar  # noqa: E402  (run_json, search, channel_stats, categorise, exclusions)
import birthwatch  # noqa: E402  (posting_start, the first upload probe)

CANDIDATES_PATH = DATA / "radar-candidates.json"
LOG_PATH = DATA / "radar-log.md"

RATIO_MIN = 5.0        # biggest video at least 5x the subscriber count
AGE_MAX_DAYS = 365     # first upload inside the last year
RESULTS_PER_QUERY = 20
MIN_BIG_VIEWS = 10000  # a surfaced video under this never earns a pull
MAX_PULLS = 45         # channel measurement pulls per run
MAX_AGE_PROBES = 20    # first upload probes per run (ratio passers only)

SEED_QUERIES = [
    "faceless history documentary",
    "true crime documentary narration",
    "space documentary channel",
    "geography documentary",
    "animal documentary channel",
    "business story documentary",
    "sports story documentary",
    "scary stories narration",
    "reddit stories channel",
    "mystery documentary channel",
    "car history documentary",
    "celebrity story documentary",
    "science documentary channel",
    "war history documentary",
    "ocean documentary",
    "crime psychology documentary",
]


def _load_candidates():
    if CANDIDATES_PATH.exists():
        try:
            old = json.loads(CANDIDATES_PATH.read_text())
            return old, {c["channel_id"]: c
                         for c in old.get("candidates", [])
                         if c.get("channel_id")}
        except json.JSONDecodeError:
            pass
    return None, {}


def run():
    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y-%m-%d")
    DATA.mkdir(exist_ok=True)

    tracked = set()
    channels_file = HERE / "channels.json"
    if channels_file.exists():
        tracked = {c.get("channel_id")
                   for c in json.loads(channels_file.read_text())
                   if c.get("channel_id")}
    _, existing = _load_candidates()

    # ---- discovery: group surfaced videos by channel ------------
    found = {}
    queries_run, queries_failed = 0, 0
    for q in SEED_QUERIES:
        try:
            entries = radar.search(q)
            queries_run += 1
        except Exception as exc:
            queries_failed += 1
            print(f"outlier search failed: {q}: {exc}")
            continue
        for e in entries:
            cid, name = e.get("channel_id"), e.get("channel")
            if not cid or not name:
                continue
            if cid in tracked or cid in radar.EXCLUDE_IDS:
                continue
            if name.strip().lower() in radar.EXCLUDE_NAMES:
                continue
            slot = found.setdefault(cid, {
                "name": name,
                "url": f"https://www.youtube.com/channel/{cid}",
                "best_views": 0,
                "best_title": None,
                "source_query": q,
                "queries": [],
            })
            if q not in slot["queries"]:
                slot["queries"].append(q)
            views = e.get("view_count") or 0
            if views > slot["best_views"]:
                slot["best_views"] = views
                slot["best_title"] = e.get("title")
        print(f"outlier searched: {q} "
              f"(unique channels so far: {len(found)})")

    pull = sorted(
        ((cid, s) for cid, s in found.items()
         if s["best_views"] >= MIN_BIG_VIEWS),
        key=lambda kv: kv[1]["best_views"], reverse=True)[:MAX_PULLS]

    # ---- measurement and the two bars ----------------------------
    catches, already, probes = [], 0, 0
    for cid, slot in pull:
        try:
            st = radar.channel_stats(slot["url"])
        except Exception as exc:
            print(f"outlier stats failed: {slot['name']}: {exc}")
            continue
        subs = st["subscribers"]
        if not subs or len(st["videos"]) < 3:
            print(f"outlier skip (thin data): {slot['name']}")
            continue
        st["channel_id"] = st["channel_id"] or cid
        big_views, big_title = slot["best_views"], slot["best_title"]
        if (st["top_video_views"] or 0) > big_views:
            big_views, big_title = st["top_video_views"], st["top_video_title"]
        ratio = big_views / subs if subs else 0
        if ratio < RATIO_MIN:
            continue
        if probes >= MAX_AGE_PROBES:
            print(f"outlier age probe cap reached, "
                  f"unproven: {st['name']}")
            continue
        probes += 1
        probe = birthwatch.posting_start(st["channel_id"])
        first = probe.get("earliest_upload_date")
        if not first:
            print(f"outlier unproven age: {st['name']} "
                  f"(ratio {ratio:.1f}x, first upload unreadable)")
            continue
        try:
            first_dt = datetime.strptime(first, "%Y-%m-%d").replace(
                tzinfo=timezone.utc)
        except ValueError:
            continue
        age_days = (now - first_dt).days
        if age_days > AGE_MAX_DAYS:
            print(f"outlier too old: {st['name']} "
                  f"(first upload {first}, {age_days} days)")
            continue
        if st["channel_id"] in existing:
            already += 1
            print(f"outlier already on file: {st['name']}")
            continue
        titles = [v["title"] for v in st["videos"] if v.get("title")]
        catches.append({
            "channel_id": st["channel_id"],
            "name": st["name"] or slot["name"],
            "url": slot["url"],
            "avatar_url": st.get("avatar_url"),
            "subscribers": subs,
            "avg_views": st["avg_views"],
            "health": st["health"],
            "top_video_title": big_title,
            "top_video_views": big_views,
            "source_query": slot["source_query"],
            "queries": sorted(set(slot["queries"])),
            "date_found": stamp,
            "last_checked": stamp,
            "category": radar.categorise(st["description"], titles),
            "_evidence": {
                "ratio": round(ratio, 2),
                "first_upload": first,
                "age_days": age_days,
                "total_videos": probe.get("total_video_count"),
            },
        })
        print(f"outlier CATCH: {st['name']}: subs {subs}, biggest "
              f"{big_views} ({ratio:.1f}x), first upload {first}")

    # ---- merge into the radar candidate file ---------------------
    if catches:
        merged = dict(existing)
        for c in catches:
            merged[c["channel_id"]] = {
                k: v for k, v in c.items() if not k.startswith("_")}
        candidates = sorted(merged.values(),
                              key=lambda c: c["health"], reverse=True)
        CANDIDATES_PATH.write_text(json.dumps(
            {"generated_at": now.isoformat(), "count": len(candidates),
             "candidates": candidates}, indent=2))
        lines = [f"\n## Outlier catch {stamp}", "",
                 f"- New catches: {len(catches)} "
                 f"(already on file: {already})", ""]
        for c in catches:
            ev = c["_evidence"]
            lines.append(
                f"- {c['name']}: subs {c['subscribers']}, biggest video "
                f"\"{c['top_video_title']}\" ({c['top_video_views']} "
                f"views, {ev['ratio']}x subs), avg views "
                f"{c['avg_views']}, health {c['health']}, first upload "
                f"{ev['first_upload']} ({ev['age_days']} days old), "
                f"found via \"{c['source_query']}\"")
        lines.append("")
        with open(LOG_PATH, "a") as fh:
            fh.write("\n".join(lines))

    print(f"\noutlier summary: {queries_run} searches "
          f"({queries_failed} failed), {len(found)} channels surfaced, "
          f"{len(pull)} pulled, {probes} age probes, "
          f"{len(catches)} new catches, {already} already on file")
    return catches


def main():
    run()


if __name__ == "__main__":
    main()
