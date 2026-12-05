#!/usr/bin/env python3
"""Resolve channel names to channel IDs via YouTube search results page."""
import json, subprocess, sys

YTDLP = "/home/hatch/workspace/tools/venv/bin/yt-dlp"
BASE = [YTDLP, "--no-check-certificate",
        "--extractor-args", "youtube:player_client=android",
        "-J", "--flat-playlist", "--no-warnings", "--playlist-end", "5"]

for name in sys.argv[1:]:
    q = name.replace(" ", "+") + "+YouTube"
    url = f"https://www.youtube.com/results?search_query={q}"
    r = subprocess.run(BASE + [url], capture_output=True, text=True, timeout=180)
    if r.returncode != 0:
        print(f"{name} | SEARCH FAILED")
        continue
    try:
        data = json.loads(r.stdout)
    except Exception:
        print(f"{name} | PARSE FAILED")
        continue
    hits = []
    for e in data.get("entries", []):
        if e and e.get("channel_id"):
            hits.append(f"{e.get('channel')} | {e.get('channel_id')} | @{e.get('uploader_id','')} | subs={e.get('channel_follower_count')}")
    print(f"{name} :: " + (" ;; ".join(hits) if hits else "no channel hit"))
