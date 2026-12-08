#!/usr/bin/env python3
"""Video-title retry for the 8 Returbe names the channel-name search
got wrong or missed, 2026-12-06 radar sweep.

The channel-name search matched lookalikes (Spil -> Spill Sesh gossip,
TRACEFRAME -> a SaaS product, 2Star -> a music artist, SuperScale ->
an AI ad tool, FixLab -> a life-hack channel whose lifetime total
cannot hold Returbe's 6.5M video) or nothing at all. This pass searches
by each channel's breakout video title from Returbe's board, which
resolves the channel unambiguously, then runs the full house
verification. A name that still does not resolve is NOT a find.
Writes data/returbe-retry-2026-12-06.json.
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
    api_channel, norm, oldest_upload_date,
)
import snapshot  # noqa: E402

# name, breakout video title from Returbe's Dec 2026 board, origin
TARGETS = [
    ("SuperScale", "Why Ghost Rider Is The Only Thing Doctor Doom Fears",
     "returbe Dec 2026 board"),
    ("FixLab", "Which Is the Best Rust Remover Different Liquids Tested",
     "returbe Dec 2026 board"),
    ("No Way Up", "They Swam Right Over Him for 21 Years",
     "returbe Dec 2026 board"),
    ("Pulso Animal", "Eagle Attacks Baby Mountain Goat Then Its Mother Strikes Back",
     "returbe Dec 2026 board"),
    ("Rare House Files", "Foam House Builds In 1 Day and Heats For 0",
     "returbe Dec 2026 board"),
    ("TRACEFRAME", "Killer Husband Doesn't Realize His 911 Call Never Hung Up",
     "returbe Dec 2026 board"),
    ("Spil ;)", "GTA 6's Ending Is Worse Than You Think",
     "returbe Dec 2026 board"),
    ("2Star", "why GTA is trapped in three cities",
     "returbe Dec 2026 text"),
]


def resolve_by_video(name, video_title):
    out = subprocess.run(
        [YTDLP, "--no-check-certificate", "--extractor-args",
         "youtube:player_client=android", "--flat-playlist", "-J",
         f"ytsearch5:{video_title}"],
        capture_output=True, text=True, timeout=120,
    )
    if out.returncode != 0:
        return None, f"search failed: {out.stderr.strip()[-200:]}"
    try:
        data = json.loads(out.stdout)
    except Exception as exc:
        return None, f"search parse failed: {exc}"
    for e in data.get("entries", []) or []:
        if not e:
            continue
        title = e.get("title") or ""
        if norm(video_title)[:20] in norm(title) or norm(title)[:20] in norm(video_title):
            cid = e.get("channel_id")
            ch = e.get("channel") or e.get("uploader") or ""
            if cid:
                return cid, None
    return None, "breakout video not found in search results"


def verify(item):
    name, video_title, origin = item
    rec = {"name": name, "origin": origin,
           "resolved_via_video": video_title}
    cid, err = resolve_by_video(name, video_title)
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
    path = DATA / "returbe-retry-2026-12-06.json"
    path.write_text(json.dumps(
        {"generated_at": "2026-12-06", "records": records}, indent=1))
    print(f"wrote {path} with {len(records)} records")


if __name__ == "__main__":
    main()
