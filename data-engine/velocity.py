#!/usr/bin/env python3
"""ViewMint velocity layer.

Reads data/video-history.jsonl (one view count per video per check,
written by snapshot.py seeds and hourly.py) and computes the movement
numbers the site shows: gains over one hour, 24 hours and 7 days, the
current speed in views per hour, the top video series per channel for
the interactive chart, the top movers for the homepage strip, and the
activity events (milestone crossings and the biggest gainer).

A gain is only reported when a real baseline check exists near the
window edge. Otherwise the value is null and the site shows the
window as still building. Nothing is ever estimated or filled in.

Writes data/velocity-latest.json.
Run with the tools venv python: ~/workspace/tools/venv/bin/python velocity.py
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
HISTORY = DATA / "video-history.jsonl"
OUT = DATA / "velocity-latest.json"

HOUR = 3600
# (window, minimum baseline age, maximum baseline age). The baseline is
# the real check closest to the window edge inside those bounds: checks
# land when they land, so a "24 hour" gain may span 21 to 30 real
# hours. Anything outside the bounds stays null and shows as building.
WINDOWS = {
    "gain1h": (1 * HOUR, 0.5 * HOUR, 3 * HOUR),
    "gain4h": (4 * HOUR, 2 * HOUR, 8 * HOUR),
    "gain24h": (24 * HOUR, 12 * HOUR, 48 * HOUR),
    "gain7d": (7 * 24 * HOUR, 3.5 * 24 * HOUR, 10 * 24 * HOUR),
    "gain30d": (30 * 24 * HOUR, 15 * 24 * HOUR, 45 * 24 * HOUR),
}
MILESTONES = [100_000, 250_000, 500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000]
MAJOR_SPEED = 50_000  # views per hour
MAJOR_GAIN = 50_000   # views gained since the previous check


def rounded_pass_ts():
    """Timestamps of collector passes marked rounded in
    data/rounded-passes.json (Wave C, 2026-12-05). The raw history
    is append only and is never rewritten, so a poisoned pass stays
    in the file; this sidecar is how every reader knows to skip
    it. A missing or unreadable sidecar means no marked passes."""
    path = DATA / "rounded-passes.json"
    if not path.exists():
        return set()
    try:
        data = json.loads(path.read_text())
    except Exception:
        return set()
    return {p["ts"] for p in data.get("passes", []) if p.get("ts") is not None}


def load_points():
    by_video = {}
    if not HISTORY.exists():
        return by_video
    skip_ts = rounded_pass_ts()
    for line in HISTORY.read_text().splitlines():
        line = line.strip()
        if not line:
            continue
        r = json.loads(line)
        if r.get("ts") in skip_ts:
            # A reading from a marked rounded pass is not an exact
            # count and never enters the speed maths, whichever
            # side of the running highest it stands on.
            continue
        by_video.setdefault(r["video_id"], []).append(r)
    for pts in by_video.values():
        pts.sort(key=lambda r: r["ts"])
        # View counts never fall. A read below the running max is a bad
        # read (the extractor sometimes returns a rounded placeholder,
        # e.g. exactly 17,000,000 between real 17.64M reads), and one
        # such point inflates speed into a phantom major breakout.
        # Keep the series monotonic; raw history keeps every read.
        kept = []
        for p in pts:
            if kept and p["views"] < kept[-1]["views"]:
                continue
            kept.append(p)
        pts[:] = kept
    return by_video


def gain(points, now, window, min_age, max_age):
    if len(points) < 2:
        return None
    last = points[-1]
    target = now - window
    best = None
    best_dist = None
    for p in points[:-1]:
        age = now - p["ts"]
        if min_age <= age <= max_age:
            dist = abs(p["ts"] - target)
            if best_dist is None or dist < best_dist:
                best, best_dist = p, dist
    if best is None:
        return None
    return last["views"] - best["views"]


def speed(points):
    if len(points) < 2:
        return None
    a, b = points[-2], points[-1]
    gap_h = (b["ts"] - a["ts"]) / HOUR
    if gap_h < 0.3 or gap_h > 3:
        return None
    return round((b["views"] - a["views"]) / gap_h)


def peak_speed_24h(points, now):
    """The hottest single stretch in the last day: the fastest views
    per hour between any two checks an honest distance apart."""
    best = None
    for a, b in zip(points, points[1:]):
        if now - b["ts"] > 24 * HOUR:
            continue
        gap_h = (b["ts"] - a["ts"]) / HOUR
        if gap_h < 0.3 or gap_h > 3:
            continue
        s = (b["views"] - a["views"]) / gap_h
        if best is None or s > best:
            best = s
    return round(best) if best is not None else None


def main():
    by_video = load_points()
    if not by_video:
        print("no video history yet")
        return
    now = max(p["ts"] for pts in by_video.values() for p in pts)

    metrics = json.loads((DATA / "metrics-latest.json").read_text())
    snapshots = sorted(DATA.glob("snapshot-*.json"))
    snap = json.loads(snapshots[-1].read_text())
    title_by_video = {}
    top_by_channel = {}
    name_by_channel = {c["channel_id"]: c["name"] for c in metrics.get("channels", [])}
    for rec in snap:
        vids = [v for v in rec.get("latest_videos", []) if v.get("id") and isinstance(v.get("views"), int)]
        for v in vids:
            title_by_video[v["id"]] = v.get("title", "")
        if vids:
            top_by_channel[rec["channel_id"]] = max(vids, key=lambda v: v["views"])["id"]

    channels = {}
    for cid, vid in top_by_channel.items():
        pts = by_video.get(vid, [])
        if not pts:
            continue
        channels[cid] = {
            "videoId": vid,
            "gain1h": gain(pts, now, *WINDOWS["gain1h"]),
            "gain4h": gain(pts, now, *WINDOWS["gain4h"]),
            "gain24h": gain(pts, now, *WINDOWS["gain24h"]),
            "gain7d": gain(pts, now, *WINDOWS["gain7d"]),
            "gain30d": gain(pts, now, *WINDOWS["gain30d"]),
            "speed": speed(pts),
            "peakSpeed24h": peak_speed_24h(pts, now),
            "series": [{"t": p["ts"], "v": p["views"]} for p in pts],
        }

    # New upload watch: videos discovered in their first 48 hours
    # (registered by hourly.py --discover-new) ride along here with
    # their own movement, counted from the first check we ever took.
    uploads_file = DATA / "new-uploads.json"
    uploads = {}
    if uploads_file.exists():
        uploads = json.loads(uploads_file.read_text())
    for vid, info in uploads.items():
        cid = info["channel_id"]
        first_seen = info["first_seen"]
        if now - first_seen > 48 * HOUR:
            continue
        pts = by_video.get(vid, [])
        if not pts or cid not in channels:
            continue
        channels[cid]["newUpload"] = {
            "videoId": vid,
            "title": info.get("title", ""),
            "firstSeen": first_seen,
            "thumbnail": info.get("thumbnail")
            or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
            "views": pts[-1]["views"],
            "gainSinceFirst": pts[-1]["views"] - pts[0]["views"] if len(pts) >= 2 else None,
            "speed": speed(pts),
        }

    movers = sorted(
        (cid for cid, m in channels.items() if m["gain24h"] is not None),
        key=lambda cid: channels[cid]["gain24h"],
        reverse=True,
    )[:5]

    events = []
    for vid, info in uploads.items():
        if now - info["first_seen"] <= 24 * HOUR:
            title = (info.get("title") or "")
            if len(title) > 70:
                title = title[:67] + "…"
            events.append({
                "ts": info["first_seen"],
                "channelId": info["channel_id"],
                "kind": "upload",
                "text": f"{name_by_channel.get(info['channel_id'], info['channel_id'])} posted a new video: {title}",
            })
    for cid, m in channels.items():
        pts = by_video.get(m["videoId"], [])
        if len(pts) < 2:
            continue
        prev, last = pts[-2], pts[-1]
        for ms in MILESTONES:
            if prev["views"] < ms <= last["views"]:
                events.append({
                    "ts": last["ts"],
                    "channelId": cid,
                    "kind": "milestone",
                    "text": f"{name_by_channel.get(cid, cid)} top video crossed {ms:,} views",
                })
    if movers:
        top = movers[0]
        g = channels[top]["gain24h"]
        if g and g > 0:
            events.append({
                "ts": now,
                "channelId": top,
                "kind": "gainer",
                "text": f"{name_by_channel.get(top, top)} is the biggest mover of the day, up {g:,} views in 24 hours",
            })
    events.sort(key=lambda e: e["ts"], reverse=True)
    events = events[:8]

    major = None
    for cid, m in channels.items():
        pts = by_video.get(m["videoId"], [])
        if m["speed"] is not None and len(pts) >= 2:
            last_gain = pts[-1]["views"] - pts[-2]["views"]
            if m["speed"] >= MAJOR_SPEED and last_gain >= MAJOR_GAIN:
                major = {"channelId": cid, "videoId": m["videoId"], "speed": m["speed"], "gain": last_gain}
                break

    out = {
        "generatedAt": now,
        "lastChecked": now,
        "channels": channels,
        "movers": movers,
        "events": events,
        "majorBreakout": major,
    }
    OUT.write_text(json.dumps(out, indent=1))
    print(f"velocity written: {len(channels)} channels, movers {len(movers)}, events {len(events)}, major {bool(major)}")


if __name__ == "__main__":
    main()
