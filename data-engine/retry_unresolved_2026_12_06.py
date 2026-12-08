#!/usr/bin/env python3
"""Retry for the 5 chatter names the first pass could not resolve,
2026-12-06 radar sweep. Wider search (10 results, looser match), then
the full house verification for any channel that resolves. Writes
data/chatter-retry-2026-12-06.json. A name that still does not resolve
is NOT a find and is NOT reported as one.
"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")
sys.path.insert(0, str(HERE))
from verify_chatter_2026_12_06 import (  # noqa: E402
    api_channel, norm, oldest_upload_date,
)
import snapshot  # noqa: E402
import statistics  # noqa: E402

NAMES = [
    ("Best Nameless Gunman Stories", "chinnylab Dec 3"),
    ("Top Stories Point", "chinnylab Dec 3"),
    ("Faded Singapore", "chinnylab Dec 3"),
    ("Clear Stand", "chinnylab Dec 3"),
    ("Rover Explains", "realcostofai Dec 1"),
]


def resolve_wide(name):
    out = subprocess.run(
        [YTDLP, "--no-check-certificate", "--extractor-args",
         "youtube:player_client=android", "--flat-playlist", "-J",
         f"ytsearch10:{name}"],
        capture_output=True, text=True, timeout=120,
    )
    if out.returncode != 0:
        return None, f"search failed: {out.stderr.strip()[-200:]}"
    try:
        data = json.loads(out.stdout)
    except Exception as exc:
        return None, f"search parse failed: {exc}"
    seen = []
    for e in data.get("entries", []) or []:
        if not e:
            continue
        ch = e.get("channel") or e.get("uploader") or ""
        cid = e.get("channel_id")
        seen.append((ch, cid))
        if not cid:
            continue
        if norm(name) in norm(ch) or norm(ch) in norm(name):
            return cid, None
    return None, "no matching channel in wider search; saw: " + "; ".join(
        f"{c} ({i or 'no id'})" for c, i in seen[:6])


def verify(item):
    name, origin = item
    rec = {"name": name, "origin": origin}
    cid, err = resolve_wide(name)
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
        records = list(pool.map(verify, NAMES))
    path = DATA / "chatter-retry-2026-12-06.json"
    path.write_text(json.dumps(
        {"generated_at": "2026-12-06", "records": records}, indent=1))
    print(f"wrote {path} with {len(records)} records")


if __name__ == "__main__":
    main()
