#!/usr/bin/env python3
"""Fold hand verified catches into the radar candidate file.

Two catch streams live outside the sweep today: the spotter system
(spotters.md, catches called out on X and verified by hand) and the
Nexlev fresh hunts (nexlev-fresh-hunt-*.md). Neither had ever landed
in data/radar-candidates.json, so the discovery layer could not see
them. This script measures every catch below with the radar's own
channel_stats pull and merges it into the candidate file in the
radar's own record shape, stamped with its source. A catch that
cannot be measured (no subscriber count, or under 3 videos) is
reported and left out: a failed read is never written as a number.

Run once per catch list update:
  ~/workspace/tools/venv/bin/python fold_catches.py
"""
import json
import statistics
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))

import radar  # noqa: E402


def full_pull_stats(url):
    """Last resort for a hand verified catch: one full (non flat)
    extraction of the /videos page. Only the playlist level
    subscriber count is trusted; entry level counts on this road
    have been seen garbled (a verified 1,720 read back as 172), so
    a missing playlist count fails the pull honestly."""
    out = subprocess.run(
        [radar.YTDLP, "--no-check-certificate",
         "--extractor-args", "youtube:player_client=android",
         "--playlist-end", str(radar.RECENT_N), "-J",
         url.rstrip("/") + "/videos"],
        capture_output=True, text=True, timeout=300)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[-300:])
    info = json.loads(out.stdout)
    entries = [e for e in (info.get("entries") or []) if e]
    subs = info.get("channel_follower_count")
    views = [(e.get("view_count") or 0) for e in entries[:radar.RECENT_N]]
    avg = round(statistics.mean(views)) if views else 0
    top = max(entries, key=lambda e: e.get("view_count") or 0,
              default=None)
    return {
        "channel_id": info.get("channel_id"),
        "name": info.get("channel"),
        "avatar_url": radar.fetch_avatar(url),
        "description": info.get("description") or "",
        "subscribers": subs,
        "videos": [
            {"id": e.get("id"), "title": e.get("title"),
             "views": e.get("view_count"),
             "upload_date": e.get("upload_date")}
            for e in entries
        ],
        "avg_views": avg,
        "health": round(avg / subs, 3) if subs else 0,
        "top_video_title": (top or {}).get("title"),
        "top_video_views": (top or {}).get("view_count"),
    }

# (channel page URL, source label). Spotter catches are the verified
# and unverified names standing in spotters.md on 2026-12-04; the
# hunt catches are the verified shortlist of nexlev-fresh-hunt-
# 2026-12-04.md. Every one is re-measured here before it lands.
CATCHES = [
    ("https://www.youtube.com/@WildlifeCanada0", "spotter:DailyYTNiches"),
    ("https://www.youtube.com/@Mr.Silence_Crime", "spotter:DailyYTNiches"),
    ("https://www.youtube.com/@reallymcsleepy", "spotter:DailyYTNiches"),
    ("https://www.youtube.com/@WhatWouldYouDooooo", "spotter:DailyYTNiches"),
    ("https://www.youtube.com/@ChessEXEyt", "spotter:DailyYTNiches"),
    ("https://www.youtube.com/@AtlasOne-h2b", "nexlev-hunt-2026-12-04"),
    ("https://www.youtube.com/@MostlyTeeth", "nexlev-hunt-2026-12-04"),
    ("https://www.youtube.com/@infinitestoriesalf", "nexlev-hunt-2026-12-04"),
    ("https://www.youtube.com/@Stick_Orbit", "nexlev-hunt-2026-12-04"),
]


def main():
    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y-%m-%d")

    tracked = set()
    channels_file = HERE / "channels.json"
    if channels_file.exists():
        tracked = {c.get("channel_id")
                   for c in json.loads(channels_file.read_text())
                   if c.get("channel_id")}

    merged = {}
    if radar.CANDIDATES_PATH.exists():
        old = json.loads(radar.CANDIDATES_PATH.read_text())
        for c in old.get("candidates", []):
            if c.get("channel_id"):
                merged[c["channel_id"]] = c

    folded, failed = [], []
    for url, source in CATCHES:
        # The android flat pull drops the subscriber count or the
        # view counts on some attempts (the same flakiness the board
        # snapshot fights). A hand verified catch earns retries: up
        # to 3 pulls, accepting the first that returns a subscriber
        # count, at least 3 videos, and at least one video carrying
        # real views. An all zero view read on a living channel is
        # a broken read, never a measurement.
        st, last_exc = None, None
        for attempt in range(3):
            try:
                cand = radar.channel_stats(url)
            except Exception as exc:
                last_exc = exc
                continue
            vids = cand.get("videos") or []
            if (cand.get("subscribers") and len(vids) >= 3
                    and any((v.get("views") or 0) > 0 for v in vids)):
                st = cand
                break
            st = st or cand
        if not (st and st.get("subscribers")
                and len(st.get("videos") or []) >= 3
                and any((v.get("views") or 0) > 0
                        for v in st.get("videos") or [])):
            try:
                alt = full_pull_stats(url)
                if (alt.get("subscribers")
                        and len(alt.get("videos") or []) >= 3
                        and any((v.get("views") or 0) > 0
                                for v in alt.get("videos") or [])):
                    st = alt
                    print(f"full pull rescued {url}")
            except Exception as exc:
                last_exc = exc
        if st is None:
            failed.append((url, source, f"pull failed: {last_exc}"))
            print(f"FAILED {url} ({source}): {last_exc}")
            continue
        cid = st.get("channel_id")
        subs = st.get("subscribers")
        if (not cid or not subs or len(st.get("videos") or []) < 3
                or not any((v.get("views") or 0) > 0
                           for v in st.get("videos") or [])):
            failed.append((url, source,
                           f"thin data: subs={subs}, "
                           f"videos={len(st.get('videos') or [])}"))
            print(f"THIN {url} ({source}): subs={subs}")
            continue
        if cid in tracked:
            failed.append((url, source, "already on the board"))
            print(f"BOARD {st['name']} ({source}): already tracked")
            continue
        titles = [v["title"] for v in st["videos"] if v.get("title")]
        prev = merged.get(cid, {})
        merged[cid] = {
            "channel_id": cid,
            "name": st["name"] or prev.get("name"),
            "url": f"https://www.youtube.com/channel/{cid}",
            "avatar_url": st.get("avatar_url") or prev.get("avatar_url"),
            "subscribers": subs,
            "avg_views": st["avg_views"],
            "health": st["health"],
            "top_video_title": st["top_video_title"],
            "top_video_views": st["top_video_views"],
            "source_query": prev.get("source_query") or source,
            "queries": sorted(set(prev.get("queries", []) + [source])),
            "date_found": prev.get("date_found") or stamp,
            "last_checked": stamp,
            "category": radar.categorise(st["description"], titles),
            "source": source,
        }
        folded.append((st["name"], subs, st["health"], source))
        print(f"folded: {st['name']}: subs={subs} "
              f"avg={st['avg_views']} health={st['health']} ({source})")

    candidates = sorted(merged.values(), key=lambda c: c["health"],
                        reverse=True)
    radar.CANDIDATES_PATH.write_text(json.dumps(
        {"generated_at": now.isoformat(), "count": len(candidates),
         "candidates": candidates}, indent=2))

    lines = [
        f"\n## Catch fold-in {stamp}",
        "",
        f"- Catches attempted: {len(CATCHES)}",
        f"- Folded into candidates: {len(folded)}",
        f"- Left out: {len(failed)}",
        "",
    ]
    for name, subs, health, source in folded:
        lines.append(f"- {name}: subs {subs}, health {health}, "
                     f"via {source}")
    for url, source, why in failed:
        lines.append(f"- NOT FOLDED {url} ({source}): {why}")
    lines.append("")
    with open(radar.LOG_PATH, "a") as fh:
        fh.write("\n".join(lines))

    print(f"\nfolded {len(folded)}, left out {len(failed)}, "
          f"candidates on file {len(candidates)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
