#!/usr/bin/env python3
"""Launch wave verification pass (2026-12-04, Bami's launch ruling).

Freshly measures every channel the engine has caught but never put on
the board: the radar candidates whose stored health is 1.0 or above,
and the birth watch's kept babies. For each one it reads the exact
subscriber count, the channel description and the creation date from
the official YouTube Data API (the house settlement source), and the
latest videos through the yt-dlp house route, then recomputes health
the board's way: average views of the latest 8 videos divided by
subscribers.

Writes data/launch-verify-2026-12-04.json with one record per channel.
Nothing is promoted by this script; the promotion call is made on its
output, on the record, never on stale stored numbers.

Run with the tools venv python: ~/workspace/tools/venv/bin/python launch_verify.py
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


def measure(cand):
    cid = cand["channel_id"]
    rec = {
        "channel_id": cid,
        "name": cand.get("name"),
        "url": cand.get("url")
        or f"https://www.youtube.com/channel/{cid}",
        "source": cand.get("source"),
        "stored_health": cand.get("health"),
        "stored_subscribers": cand.get("subscribers"),
        "stored_avg_views": cand.get("avg_views"),
        "stored_category": cand.get("category"),
    }
    api = api_channel(cid)
    rec["api"] = api
    try:
        info = snapshot.fetch_channel(rec["url"])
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
        rec["avatar_url"] = snapshot.fetch_avatar(rec["url"])
    except Exception as exc:
        rec["fetch_error"] = str(exc)[-300:]
        rec["latest_titles"] = []
        rec["latest_views"] = []
        rec["avg_views_recent"] = None
        rec["avatar_url"] = cand.get("avatar_url")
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
    board = {
        c["channel_id"]
        for c in json.loads((HERE / "channels.json").read_text())
        if c.get("channel_id")
    }
    radar = json.loads((DATA / "radar-candidates.json").read_text())
    cands = {}
    for c in radar.get("candidates", []):
        if (c.get("health") or 0) >= 1.0 and c["channel_id"] not in board:
            c = dict(c)
            c["source"] = "radar"
            cands[c["channel_id"]] = c
    birth = json.loads((DATA / "birth-watch.json").read_text())
    for c in birth.get("channels", []):
        if c["channel_id"] in board or c["channel_id"] in cands:
            continue
        c = dict(c)
        c["source"] = "birth"
        # A baby's stored health proxy: its top spark video's ratio.
        top = c.get("top_video") or {}
        c["health"] = top.get("ratio_subs")
        c["avg_views"] = None
        cands[c["channel_id"]] = c
    print(f"measuring {len(cands)} caught channels", flush=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        records = list(pool.map(measure, cands.values()))
    out = {
        "generated_at": "2026-12-04",
        "records": records,
    }
    path = DATA / "launch-verify-2026-12-04.json"
    path.write_text(json.dumps(out, indent=1))
    print(f"wrote {path} with {len(records)} records")


if __name__ == "__main__":
    main()
