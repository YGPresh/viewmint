#!/usr/bin/env python3
"""Verify a YouTube channel's numbers with yt-dlp: subs, video count,
total views, latest 8 video avg views, first upload date, recent titles."""
import json, subprocess, sys
from datetime import date

YTDLP = "/home/hatch/workspace/tools/venv/bin/yt-dlp"
BASE = [YTDLP, "--no-check-certificate",
        "--extractor-args", "youtube:player_client=android",
        "-J", "--flat-playlist", "--no-warnings"]

def run(url):
    r = subprocess.run(BASE + [url], capture_output=True, text=True, timeout=300)
    if r.returncode != 0:
        return None, r.stderr[-500:]
    try:
        return json.loads(r.stdout), ""
    except Exception:
        return None, r.stdout[-500:]

def verify(name, url):
    ch, err = run(url)
    if not ch:
        print(f"## {name}: CHANNEL FETCH FAILED: {err}")
        return
    subs = ch.get("channel_follower_count")
    vids, verr = run(url.rstrip("/") + "/videos")
    if not vids or "entries" not in vids:
        print(f"## {name}: VIDEOS FETCH FAILED: {verr}")
        return
    entries = [e for e in vids["entries"] if e and e.get("_type") != "url" or e.get("view_count") is not None]
    # flat playlist entries carry view_count and upload_date
    entries = [e for e in vids["entries"] if e]
    views = [e.get("view_count") for e in entries if isinstance(e.get("view_count"), int)]
    dates = [e.get("upload_date") for e in entries if e.get("upload_date")]
    titles = [e.get("title") for e in entries[:8] if e.get("title")]
    latest8 = views[:8]
    avg8 = sum(latest8) / len(latest8) if latest8 else 0
    total = sum(views)
    first = min(dates) if dates else None
    first_age = None
    if first:
        d = date(int(first[:4]), int(first[4:6]), int(first[6:8]))
        first_age = (date.today() - d).days
    health = avg8 / subs if subs else None
    print(f"## {name}")
    print(f"  url: {url}")
    print(f"  subs: {subs} | videos seen: {len(entries)} | total views (seen): {total}")
    print(f"  latest 8 avg views: {avg8:,.0f} | health (avg8/subs): {health:.2f}" if health else f"  latest 8 avg: {avg8:,.0f}")
    print(f"  first upload: {first} ({first_age} days ago)" if first else "  first upload: unknown")
    print(f"  recent titles: {' | '.join(titles)}")

if __name__ == "__main__":
    # args: Name|url pairs, one per line from stdin, or argv pairs
    pairs = []
    if len(sys.argv) > 2:
        pairs = [(sys.argv[i], sys.argv[i+1]) for i in range(1, len(sys.argv), 2)]
    else:
        for line in sys.stdin:
            line = line.strip()
            if line and "|" in line:
                n, u = line.split("|", 1)
                pairs.append((n.strip(), u.strip()))
    for n, u in pairs:
        try:
            verify(n, u)
        except Exception as e:
            print(f"## {n}: ERROR {e}")
