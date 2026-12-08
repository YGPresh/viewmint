#!/usr/bin/env python3
"""Promotion verification pass, 2026-12-08 (the head's ruling under
the founder's brain instruction: verified radar finds no longer wait
for the founder's word; the head rules on measurement).

Scope: the 12 channels that cleared the bar in the Dec 8 radar sweep
(radar-log.md, Dec 8 section). Eleven came through the script leg and
sit in data/radar-candidates.json; SIRIUS is the birth-watch keep.
Chatter-leg clearers are verified by verify_chatter_2026_12_08.py and
join the promotion pass through that file, the way Dec 6 did.

For each channel this reads the exact subscriber count, the channel
description and the creation date from the official YouTube Data API
(the house settlement source), and the latest videos through the
yt-dlp house route, then recomputes health the board's way: average
views of the latest 8 videos divided by subscribers.

Writes data/launch-verify-2026-12-08.json with one record per
channel. Nothing is promoted by this script; the promotion call is
made on its output, on the record, never on stale stored numbers.

Run with the tools venv python:
~/workspace/tools/venv/bin/python launch_verify_2026_12_06.py
"""
import json
import statistics
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
YT_API = str(
    Path.home()
    / "workspace"
    / "custom-connectors"
    / "custom.youtube-data"
    / "bin"
    / "yt.py"
)
sys.path.insert(0, str(HERE))
import snapshot  # noqa: E402  (house yt-dlp route and avatar fetch)

# name, channel_id, how the sweep caught it
TARGETS = [
    # script leg: the sweep's top 10 this run, plus the one genuinely
    # new candidate found today (Invoxion) and the birth-watch keep
    ("Barry", "UCYsN_x61w6ENAyUfPHA-kqw", "radar script"),
    ("tales by ify", "UChQzbli9-2rZVHQoKn7Kczw", "radar script"),
    ("Tonton Channel", "UCJODCRb-P8icNUiqjpm71YQ", "radar script"),
    ("TheTimelessFootage", "UCor1eY7uOvifhsB79jPnQ9w", "radar script"),
    ("Atlas Current", "UCWujPJaNkXAACLQR9sxPNsA", "radar script"),
    ("Drawn In", "UChjc0HZTiBxm_rd7ludbeLQ", "radar script"),
    ("Trev M", "UCN33kGhi2C4fHKMJqU2txKg", "radar script"),
    ("Vaibhav Tripathi", "UC9exY-spW2_mtYjqpswGJ4g", "radar script"),
    ("Landfall", "UCy2hpI6ib2VHlAVCA1bSifA", "radar script"),
    ("Mythological Man", "UCrdQ8oyNq_D-fHNo6yQC44g", "radar script"),
    ("Invoxion", "UCAtJ7BLS0XVuWFOt7DXtBnw", "radar script"),
    ("SIRIUS", "UCHyptQKq5lxkSHlyOk6bubA", "birth watch"),
]


def api_channel(channel_id):
    """Exact counts and snippet from the official API. None on failure."""
    try:
        out = subprocess.run(
            ["python3", YT_API, "channel", channel_id],
            capture_output=True, text=True, timeout=60,
        )
        if out.returncode != 0:
            return None
        items = json.loads(out.stdout).get("response", {}).get("items", [])
        if not items:
            return None
        item = items[0]
        stats = item.get("statistics", {})
        snippet = item.get("snippet", {})
        subs = None
        if not stats.get("hiddenSubscriberCount"):
            raw = stats.get("subscriberCount")
            subs = int(raw) if raw is not None else None
        return {
            "subscribers": subs,
            "hidden_subs": bool(stats.get("hiddenSubscriberCount")),
            "title": snippet.get("title"),
            "description": (snippet.get("description") or "")[:1200],
            "published_at": snippet.get("publishedAt"),
            "video_count": int(stats.get("videoCount") or 0) or None,
        }
    except Exception:
        return None


def measure(target):
    name, cid, source = target
    url = f"https://www.youtube.com/channel/{cid}"
    rec = {
        "channel_id": cid,
        "name": name,
        "url": url,
        "source": source,
    }
    api = api_channel(cid)
    rec["api"] = api
    try:
        info = snapshot.fetch_channel(url)
        entries = [e for e in info.get("entries", []) if e]
        views = [
            e.get("view_count")
            for e in entries
            if isinstance(e.get("view_count"), int)
        ]
        rec["latest_titles"] = [e.get("title") for e in entries[:8]]
        rec["latest_views"] = views[:10]
        rec["avg_views_recent"] = (
            round(statistics.mean(views[:8])) if views else None
        )
        rec["avatar_url"] = snapshot.fetch_avatar(url)
    except Exception as exc:
        rec["fetch_error"] = str(exc)[-300:]
        rec["latest_titles"] = []
        rec["latest_views"] = []
        rec["avg_views_recent"] = None
        rec["avatar_url"] = None
    subs = api.get("subscribers") if api else None
    if subs and rec["avg_views_recent"]:
        rec["health"] = round(rec["avg_views_recent"] / subs, 3)
    else:
        rec["health"] = None
    print(
        f"{rec['name']}: subs={subs} avg={rec['avg_views_recent']} "
        f"health={rec['health']}",
        flush=True,
    )
    return rec


def main():
    print(f"measuring {len(TARGETS)} Dec 8 bar clearers", flush=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        records = list(pool.map(measure, TARGETS))
    out = {
        "generated_at": "2026-12-08",
        "records": records,
    }
    path = DATA / "launch-verify-2026-12-08.json"
    path.write_text(json.dumps(out, indent=1))
    print(f"wrote {path} with {len(records)} records")


if __name__ == "__main__":
    main()
