#!/usr/bin/env python3
"""ViewMint radar cohort collector.

The cohort is the set of radar candidates Bami approved for daily
tracking (data/cohort.json). They are NOT part of the tracked board:
they never enter channels.json, history.jsonl, metrics or the site
build. This collector only does two things each day:

1. Collects every cohort channel's latest videos and stats with the
   exact yt-dlp invocation snapshot.py uses (its fetch functions are
   imported, not copied), and writes the records to a dated file,
   data/cohort-snapshot-YYYY-MM-DD.json, kept apart from the board's
   snapshot files so nothing that globs snapshot-*.json ever sees it.
2. Appends one point per channel for its current top video to the
   board's append only store, data/video-history.jsonl, in the same
   line shape hourly.py writes, so velocity history for these videos
   starts building from the day the channel entered the cohort.
   velocity.py only ever reports on board channels, so these points
   stay inert until a channel graduates onto the board, at which
   point its history is already there.

snapshot.py calls collect() at the end of its daily run; this file
also runs standalone:
  ~/workspace/tools/venv/bin/python cohort.py
"""
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))

from snapshot import fetch_avatar, fetch_channel  # noqa: E402
from hourly import guard_reading, load_last_exact  # noqa: E402
# The Wave C rounded count guard (hourly.py): the extractor sometimes
# returns a rounded placeholder instead of the exact count, and this
# collector used to append whatever it returned. On 2026-12-06 its
# 06:03 UTC run wrote a whole pass of 26 rounded readings into the
# raw history (ts 1796537023, tenth pass in data/rounded-passes.json),
# three of which stood above their last exact counts and were kept by
# velocity. The guard below refuses such a reading before it is
# written, and logs the refusal in data/refused-readings.jsonl.


def collect():
    cohort = json.loads((DATA / "cohort.json").read_text())
    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y-%m-%d")
    ts = int(now.timestamp())
    records = []
    points = []
    refused = []
    last_exact = load_last_exact()
    for ch in cohort:
        rec = {
            "date": stamp,
            "taken_at": now.isoformat(),
            "name": ch["name"],
            "channel_id": ch.get("channel_id"),
            "url": ch["url"],
            "subscribers": None,
            "avatar_url": None,
            "latest_videos": [],
            "error": None,
        }
        try:
            rec["avatar_url"] = fetch_avatar(ch["url"])
            info = fetch_channel(ch["url"])
            entries = [e for e in info.get("entries", []) if e]
            rec["channel_id"] = info.get("channel_id") or rec["channel_id"]
            rec["subscribers"] = info.get("channel_follower_count")
            if rec["subscribers"] is None and entries:
                rec["subscribers"] = entries[0].get("channel_follower_count")
            for e in entries:
                rec["latest_videos"].append({
                    "id": e.get("id"),
                    "title": e.get("title"),
                    "views": e.get("view_count"),
                    "upload_date": e.get("upload_date"),
                    "duration": e.get("duration"),
                })
        except Exception as exc:
            rec["error"] = str(exc)
        records.append(rec)
        status = "OK" if rec["error"] is None else "ERROR"
        print(f"COHORT {status} {rec['name']}: subs={rec['subscribers']} videos={len(rec['latest_videos'])}")
        vids = [v for v in rec["latest_videos"] if v.get("id") and isinstance(v.get("views"), int)]
        if vids and rec["channel_id"]:
            top = max(vids, key=lambda v: v["views"])
            if guard_reading(top["id"], top["views"], last_exact.get(top["id"]), ts):
                points.append({
                    "ts": ts,
                    "video_id": top["id"],
                    "channel_id": rec["channel_id"],
                    "views": top["views"],
                })
            else:
                refused.append(top["id"])
        time.sleep(1.5)
    snap_path = DATA / f"cohort-snapshot-{stamp}.json"
    snap_path.write_text(json.dumps(records, indent=2))
    history_path = DATA / "video-history.jsonl"
    with open(history_path, "a") as fh:
        for p in points:
            fh.write(json.dumps(p) + "\n")
            fh.flush()  # A killed pass must never lose readings already collected (2026-12-07).
    landed = sum(1 for r in records if r["error"] is None and r["latest_videos"])
    print(f"cohort pass done: {landed}/{len(records)} channels with data, "
          f"{len(points)} history points appended, {len(refused)} rounded readings refused, wrote {snap_path}")
    return {"attempted": len(records), "landed": landed, "points": len(points), "refused": len(refused)}


if __name__ == "__main__":
    collect()
