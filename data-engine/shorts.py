#!/usr/bin/env python3
"""ViewMint data engine, Shorts layer (launch wave, 2026-12-04).

The board's health is a long form measure and stays one: this pass
reads every tracked channel's Shorts feed separately and stores, per
channel, how many Shorts the feed holds and the average views of its
latest 8 Shorts, the same latest 8 method the long form health uses.
The two never mix: nothing here touches history.jsonl, the snapshot
or the metrics, so a channel's health can never be moved by a Short.

A channel whose feed reads empty stores an honest zero (count 0, no
average), and the site renders no Shorts line for it at all. A feed
that cannot be read stores status "error" with a zero count, and the
run summary names it; the site still renders no line, never a gap
dressed as a number.

Writes data/shorts-latest.json.
Run with the tools venv python: ~/workspace/tools/venv/bin/python shorts.py
"""
import json
import statistics
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")
OUT = HERE / "data" / "shorts-latest.json"
FEED_CAP = 1000  # entries read per feed; a feed that fills it is capped
RECENT_N = 8


def fetch_shorts(url):
    cmd = [
        YTDLP,
        "--no-check-certificate",
        "--extractor-args", "youtube:player_client=android",
        "--flat-playlist",
        "--playlist-end", str(FEED_CAP),
        "-J",
        url.rstrip("/") + "/shorts",
    ]
    out = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[-300:])
    return json.loads(out.stdout)


def measure(ch):
    cid = ch.get("channel_id")
    rec = {
        "channel_id": cid,
        "name": ch.get("name"),
        "count": 0,
        "capped": False,
        "avg_views_recent": None,
        "recent": [],
        "status": "empty",
    }
    try:
        info = fetch_shorts(ch["url"])
        entries = [e for e in info.get("entries", []) if e]
        rec["count"] = len(entries)
        rec["capped"] = len(entries) >= FEED_CAP
        recent = []
        for e in entries[:RECENT_N]:
            recent.append(
                {
                    "id": e.get("id"),
                    "title": e.get("title"),
                    "views": e.get("view_count"),
                }
            )
        views = [r["views"] for r in recent if isinstance(r["views"], int)]
        rec["recent"] = recent
        rec["avg_views_recent"] = (
            round(statistics.mean(views)) if views else None
        )
        rec["status"] = "ok" if entries else "empty"
    except Exception as exc:
        # YouTube's own word for a channel with no Shorts at all is
        # an error line, not an empty feed: "This channel does not
        # have a shorts tab". That is the honest zero, not a failed
        # read, and it is stored as empty.
        if "does not have a shorts tab" in str(exc):
            rec["status"] = "empty"
        else:
            rec["status"] = "error"
            rec["error"] = str(exc)
    print(
        f"{rec['status']} {rec['name']}: shorts={rec['count']} "
        f"avg={rec['avg_views_recent']}",
        flush=True,
    )
    return rec


def main():
    channels = json.loads((HERE / "channels.json").read_text())
    with ThreadPoolExecutor(max_workers=3) as pool:
        records = list(pool.map(measure, channels))
    by_id = {r["channel_id"]: r for r in records if r["channel_id"]}
    OUT.write_text(
        json.dumps(
            {
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "channels": by_id,
            },
            indent=1,
        )
        + "\n"
    )
    have = sum(1 for r in records if r["count"] > 0)
    errors = [r["name"] for r in records if r["status"] == "error"]
    print(
        f"shorts: {len(records)} channels measured, {have} with Shorts, "
        f"{len(records) - have} with none"
    )
    if errors:
        print("unreadable feeds:", ", ".join(errors))


if __name__ == "__main__":
    main()
