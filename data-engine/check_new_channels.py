#!/usr/bin/env python3
"""One off check for Bami's named channels, 2026-11-30.
Fetches each channel the same way snapshot.py does, computes the latest
8 video average views and the health ratio, and writes the results to
data/new-channels-check.json. Read only: it does not touch channels.json.
"""
import json
import statistics
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")

CHANNELS = [
    ("@Chase-H-AI", "AI/Tech", "approach"),
    ("@AlexFinnOfficial", "AI/Tech", "approach"),
    ("@indydevdan", "AI/Tech", "approach"),
    ("@ColeMedin", "AI/Tech", "approach"),
    ("@WesRoth", "AI/Tech", "approach"),
    ("@TheAiGrid", "AI/Tech", "approach"),
    ("@NeverKnowsBest", "Gaming", "approach"),
    ("@aiexplained-official", "AI/Tech", "approach"),
    ("@GregIsenberg", "Business/AI", "pool"),
    ("@Nookrium", "Gaming", "pool"),
]


def fetch(handle):
    url = f"https://www.youtube.com/{handle}/videos"
    cmd = [
        YTDLP,
        "--no-check-certificate",
        "--extractor-args", "youtube:player_client=android",
        "--flat-playlist",
        "--playlist-end", "10",
        "-J",
        url,
    ]
    out = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[-300:])
    return json.loads(out.stdout)


def main():
    rows = []
    for handle, category, lane in CHANNELS:
        row = {"handle": handle, "category": category, "lane": lane}
        try:
            info = fetch(handle)
            entries = [e for e in info.get("entries", []) if e]
            subs = info.get("channel_follower_count")
            if subs is None and entries:
                subs = entries[0].get("channel_follower_count")
            views = [e.get("view_count") or 0 for e in entries[:8]]
            avg = round(statistics.mean(views)) if views else 0
            row.update(
                {
                    "channel_id": info.get("channel_id"),
                    "name": info.get("channel") or info.get("title"),
                    "url": f"https://www.youtube.com/channel/{info.get('channel_id')}",
                    "subscribers": subs,
                    "videos_seen": len(entries),
                    "latest8_views": views,
                    "avg_views_recent": avg,
                    "health": round(avg / subs, 3) if subs else 0,
                    "error": None,
                }
            )
        except Exception as exc:  # keep going, report the failure on the row
            row.update({"channel_id": None, "error": str(exc)})
        rows.append(row)
        print(
            f"{handle}: name {row.get('name')}, subs {row.get('subscribers')}, "
            f"avg8 {row.get('avg_views_recent')}, health {row.get('health')}, "
            f"error {row.get('error')}"
        )
    out_path = HERE / "data" / "new-channels-check.json"
    out_path.write_text(json.dumps(rows, indent=1))
    print(f"wrote {out_path}")


if __name__ == "__main__":
    main()
