#!/usr/bin/env python3
"""ViewMint upload date backfill (one-off helper, not a pipeline).

The flat android extraction the whole pipeline rides returns no
upload dates (every upload_date in the daily snapshots is null), so
video age has rested on the first seen clock in stages.py. A probe
on 2026-12-02 (7 board videos across 7 channels, recorded in the
data gaps log) showed a full, non flat watch page pull does carry a
usable upload_date, consistent with its unix timestamp on all 7,
with 2 of the 7 needing one retry after a transient format error.

This script records upload dates for the board's current top videos
(the highest viewed of each channel's latest videos in the newest
snapshot) into data/upload-dates.json. It changes no existing
pipeline behaviour: nothing else reads the file yet, no existing
file is written, and the first seen clock stands untouched. Every
date in the output comes from an actual extraction in the run that
wrote it; a video whose pull fails twice is listed under "missing"
with its error, never given an invented date.

Run with the tools venv python:
  ~/workspace/tools/venv/bin/python backfill_upload_dates.py
"""
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")


def fetch_upload_date(video_id):
    """Full watch page pull, the same command shape as
    stages.fetch_engagement, reading only the date fields. One
    retry: the probe showed a transient 'format is not available'
    error that clears on a second attempt."""
    last_exc = None
    for _ in range(2):
        out = subprocess.run(
            [YTDLP, "--no-check-certificate",
             "--extractor-args", "youtube:player_client=android",
             "-J", f"https://www.youtube.com/watch?v={video_id}"],
            capture_output=True, text=True, timeout=120)
        if out.returncode == 0:
            info = json.loads(out.stdout)
            return info.get("upload_date"), info.get("timestamp")
        last_exc = RuntimeError(out.stderr.strip()[-200:])
        time.sleep(1.0)
    raise last_exc


def board_top_videos():
    """The top video of every channel on the board, from the newest
    snapshot: the highest viewed of its latest videos."""
    snaps = sorted(DATA.glob("snapshot-*.json"))
    if not snaps:
        return None, []
    out = []
    for rec in json.loads(snaps[-1].read_text()):
        if rec.get("error") or not rec.get("channel_id"):
            continue
        videos = [v for v in rec.get("latest_videos", [])
                  if v.get("id") and isinstance(v.get("views"), int)]
        if not videos:
            continue
        top = max(videos, key=lambda v: v["views"])
        out.append({
            "channel_id": rec["channel_id"],
            "channel": rec.get("name"),
            "video_id": top["id"],
            "title": top.get("title"),
            "views": top["views"],
        })
    return snaps[-1].name, out


def main():
    now = datetime.now(timezone.utc)
    snap_name, tops = board_top_videos()
    if not tops:
        print("no board snapshot or no top videos found")
        return 1
    videos, missing = {}, []
    for t in tops:
        try:
            upload_date, ts = fetch_upload_date(t["video_id"])
        except Exception as exc:
            missing.append({**t, "error": str(exc)})
            print(f"MISSING {t['channel']}: {t['video_id']}: {exc}")
            continue
        if not upload_date:
            missing.append({**t, "error": "extraction returned no "
                                          "upload_date"})
            print(f"MISSING {t['channel']}: {t['video_id']}: "
                  f"no upload_date in extraction")
            continue
        iso = (f"{upload_date[:4]}-{upload_date[4:6]}-"
               f"{upload_date[6:8]}")
        videos[t["video_id"]] = {
            "upload_date": upload_date,
            "upload_date_iso": iso,
            "timestamp": ts,
            "channel_id": t["channel_id"],
            "channel": t["channel"],
            "title": t["title"],
            "views_at_snapshot": t["views"],
            "extracted_at": now.isoformat(),
        }
        print(f"OK {t['channel']}: {t['video_id']} uploaded {iso}")
        time.sleep(1.0)
    out_path = DATA / "upload-dates.json"
    out_path.write_text(json.dumps({
        "generated_at": now.isoformat(),
        "source_snapshot": snap_name,
        "route": "full (non flat) watch page pull per video, one "
                 "retry, same yt-dlp and flags as "
                 "stages.fetch_engagement",
        "videos": videos,
        "missing": missing,
    }, indent=1))
    print(f"wrote {out_path}: {len(videos)} dates recorded, "
          f"{len(missing)} missing")
    return 0


if __name__ == "__main__":
    sys.exit(main())
