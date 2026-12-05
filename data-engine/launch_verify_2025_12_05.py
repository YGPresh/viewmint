#!/usr/bin/env python3
"""Promotion verification pass, 2026-12-05 (the head's ruling under
the founder's brain instruction: verified radar finds no longer wait
for the founder's word; the head rules on measurement).

Scope: the 17 candidates that cleared the bar in the Dec 5 radar
sweep (radar-log.md, Dec 5 sections). Eight came through the script
and spotter legs and already sit in data/radar-candidates.json. The
nine from the X/social leg were verified by the sweep worker on
YouTube but never written into the candidates file, so their channel
ids were resolved fresh for this pass (search resolution, then
confirmed by matching the sweep's own subscriber reads).

For each channel this reads the exact subscriber count, the channel
description and the creation date from the official YouTube Data API
(the house settlement source), and the latest videos through the
yt-dlp house route, then recomputes health the board's way: average
views of the latest 8 videos divided by subscribers.

Writes data/launch-verify-2026-12-05.json with one record per
channel. Nothing is promoted by this script; the promotion call is
made on its output, on the record, never on stale stored numbers.

Run with the tools venv python:
~/workspace/tools/venv/bin/python launch_verify_2025_12_05.py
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
    ("Schulze Sports Stories", "UCuK9EsD9_g-pc0phqs_jG7Q", "radar script"),
    ("Stopapupa", "UCstDUVOrb-5fbrgGsyhH4lw", "radar script"),
    ("Honorable Mention", "UCxHLw2kabqW3lJUEl8v1qkg", "radar script"),
    ("CrimeFiles C4", "UCFJhbxFG4moVwrimaGYTcrA", "radar script"),
    ("Magicimals", "UCoytcz-q2FUpXSi-qjX8WHg", "radar script"),
    ("Sketch Theory Facts", "UCUx2uNge9K2vr0-qTIbL_MA", "radar script"),
    ("Born in Lore", "UCBV6H_ZzQHW8O1h7NoiaW_w", "x/social leg"),
    ("Sim Terminal", "UCu_HEJvy-KDN3b8PcApNTFQ", "x/social leg"),
    ("Hidden Warworks", "UCgFBk95Tg_ElJ9yXOv8BADQ", "x/social leg"),
    ("Iron Behemoth", "UC51z1Rn0zevAK9xWpfMg_ZA", "x/social leg"),
    ("The Scale Room", "UCdB_qOVeY6nl-8-DHpADV-g", "x/social leg"),
    ("Sleepy UK History", "UCI56Iu0wy0ryDb-MCyKiueg", "x/social leg"),
    ("Vikings Life", "UCZkXbMH4DMKbpzh846FOqPQ", "x/social leg"),
    ("Arnas St", "UC1Mxw3Cv_KLo_PJ3EzCAIRg", "x/social leg"),
    ("facelessjourney", "UCFlfi6wlVpk7yH750Tev9Ag", "x/social leg"),
    ("ChessEXE", "UCkZcy-i6QMmlF4xAk2SaU2g", "spotter:DailyYTNiches"),
    ("WhatWouldYouDo", "UCKqEnBgqyHACPgp_7XA3eIA", "spotter:DailyYTNiches"),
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
    print(f"measuring {len(TARGETS)} Dec 5 bar clearers", flush=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        records = list(pool.map(measure, TARGETS))
    out = {
        "generated_at": "2026-12-05",
        "records": records,
    }
    path = DATA / "launch-verify-2026-12-05.json"
    path.write_text(json.dumps(out, indent=1))
    print(f"wrote {path} with {len(records)} records")


if __name__ == "__main__":
    main()
