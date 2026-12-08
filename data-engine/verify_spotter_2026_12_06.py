#!/usr/bin/env python3
"""Spotter re-verification, 2026-12-06 radar sweep.

The three Dec 4 DailyYTNiches catches (Wildlife Canada, Mr. Silence,
mcsleepy) were verified Dec 4 and cleared the spotter bar, but the Dec 5
promotion pass scoped to that day's sweep and never carried them. Under
the brain instruction verified finds no longer wait, so this pass
re-verifies their live numbers today: resolve the @handle to a channel
id, exact counts from the YouTube Data API, latest videos through the
yt-dlp house route, oldest video's upload date from one non-flat read.
Never carries a spotter's figures as fact. Never reports earnings
estimates. Writes data/spotter-reverify-2026-12-06.json.
"""
import json
import statistics
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")
sys.path.insert(0, str(HERE))
from verify_chatter_2026_12_06 import (  # noqa: E402
    api_channel, oldest_upload_date,
)
import snapshot  # noqa: E402

TARGETS = [
    ("Wildlife Canada", "@WildlifeCanada0", "spotter:DailyYTNiches Dec 4"),
    ("Mr. Silence", "@Mr.Silence_Crime", "spotter:DailyYTNiches Dec 4"),
    ("mcsleepy", "@reallymcsleepy", "spotter:DailyYTNiches Dec 4"),
]


def resolve_handle(handle):
    out = subprocess.run(
        [YTDLP, "--no-check-certificate", "--extractor-args",
         "youtube:player_client=android", "--flat-playlist", "-J",
         f"https://www.youtube.com/{handle}"],
        capture_output=True, text=True, timeout=120,
    )
    if out.returncode != 0:
        return None, f"handle fetch failed: {out.stderr.strip()[-200:]}"
    try:
        data = json.loads(out.stdout)
    except Exception as exc:
        return None, f"handle parse failed: {exc}"
    cid = data.get("channel_id") or data.get("id")
    if not cid:
        return None, "no channel id in handle page"
    return cid, None


def verify(item):
    name, handle, origin = item
    rec = {"name": name, "handle": handle, "origin": origin}
    cid, err = resolve_handle(handle)
    if not cid:
        rec["error"] = err
        print(f"{name}: UNRESOLVED ({err})", flush=True)
        return rec
    rec["channel_id"] = cid
    rec["url"] = f"https://www.youtube.com/channel/{cid}"
    rec["api"] = api_channel(cid)
    try:
        info = snapshot.fetch_channel(rec["url"])
        entries = [e for e in info.get("entries", []) if e]
        views = [e.get("view_count") for e in entries
                 if isinstance(e.get("view_count"), int)]
        rec["latest_titles"] = [e.get("title") for e in entries[:8]]
        rec["latest_views"] = views[:10]
        rec["avg_views_recent"] = (
            round(statistics.mean(views[:8])) if views else None
        )
        rec["avatar_url"] = snapshot.fetch_avatar(rec["url"])
    except Exception as exc:
        rec["fetch_error"] = str(exc)[-300:]
        rec["latest_titles"] = []
        rec["latest_views"] = []
        rec["avg_views_recent"] = None
        rec["avatar_url"] = None
    api = rec["api"] or {}
    subs = api.get("subscribers")
    if subs and rec["avg_views_recent"]:
        rec["health"] = round(rec["avg_views_recent"] / subs, 3)
    else:
        rec["health"] = None
    n_videos, first = oldest_upload_date(cid)
    rec["playlist_video_count"] = n_videos
    rec["first_upload_date"] = first
    print(
        f"{name}: subs={subs} videos={api.get('video_count')} "
        f"total={api.get('total_views')} avg8={rec['avg_views_recent']} "
        f"health={rec['health']} first={first}",
        flush=True,
    )
    return rec


def main():
    with ThreadPoolExecutor(max_workers=3) as pool:
        records = list(pool.map(verify, TARGETS))
    path = DATA / "spotter-reverify-2026-12-06.json"
    path.write_text(json.dumps(
        {"generated_at": "2026-12-06", "records": records}, indent=1))
    print(f"wrote {path} with {len(records)} records")


if __name__ == "__main__":
    main()
