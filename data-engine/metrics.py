#!/usr/bin/env python3
"""ViewMint data engine, metrics layer.
Reads data/history.jsonl (one record per channel per day, written by
snapshot.py) and computes the numbers every coin page and the trending
board will run on: subscriber level and change, recent average views,
health (recent average views divided by subscribers), new videos since
the previous snapshot, and spike or fade flags measured against each
channel's own baseline.
Writes data/metrics-latest.json and prints a short summary.
Run with the tools venv python: ~/workspace/tools/venv/bin/python metrics.py
"""
import json
import statistics
from pathlib import Path

HERE = Path(__file__).resolve().parent
HISTORY = HERE / "data" / "history.jsonl"
OUT = HERE / "data" / "metrics-latest.json"
RECENT_N = 8


def load_history():
    days = {}
    if not HISTORY.exists():
        return days
    for line in HISTORY.read_text().splitlines():
        line = line.strip()
        if not line:
            continue
        rec = json.loads(line)
        days.setdefault(rec["date"], {})[rec["channel_id"]] = rec
    return days


def avg_views(rec):
    vids = rec.get("latest_videos") or []
    views = [v.get("views") or 0 for v in vids[:RECENT_N]]
    return round(statistics.mean(views)) if views else 0


def median_views(rec):
    """Median of the same latest-8 window the average reads. One
    monster video bends the average; the median shows what a
    typical recent upload actually pulls, so the two ride together
    through the site data build (Dec 9 ledger item, pulled forward
    by Bami's Dec 4 launch ruling)."""
    vids = rec.get("latest_videos") or []
    views = [v.get("views") or 0 for v in vids[:RECENT_N]]
    return round(statistics.median(views)) if views else 0


def main():
    days = load_history()
    dates = sorted(days.keys())
    if not dates:
        print("no history yet")
        return
    latest_date = dates[-1]
    prev_date = dates[-2] if len(dates) > 1 else None
    latest = days[latest_date]
    prev = days.get(prev_date, {}) if prev_date else {}

    rows = []
    for cid, rec in latest.items():
        subs = rec.get("subscribers") or 0
        avg = avg_views(rec)
        med = median_views(rec)
        health = round(avg / subs, 3) if subs else 0
        p = prev.get(cid)
        subs_change = None
        avg_change_pct = None
        new_videos = None
        flags = []
        if p:
            subs_change = subs - (p.get("subscribers") or 0)
            p_avg = avg_views(p)
            if p_avg:
                avg_change_pct = round((avg - p_avg) / p_avg * 100, 1)
            old_ids = {v.get("id") for v in (p.get("latest_videos") or [])}
            new_videos = sum(
                1 for v in (rec.get("latest_videos") or []) if v.get("id") not in old_ids
            )
            if avg_change_pct is not None:
                if avg_change_pct >= 50:
                    flags.append("spike")
                elif avg_change_pct <= -40:
                    flags.append("fading")
        vids = rec.get("latest_videos") or []
        top = max((v.get("views") or 0 for v in vids), default=0)
        if avg and top >= 3 * avg:
            flags.append("breakout_video")
        rows.append(
            {
                "channel_id": cid,
                "name": rec.get("name"),
                "date": latest_date,
                "subscribers": subs,
                "subs_change_since_prev": subs_change,
                "avg_views_recent": avg,
                "median_views_recent": med,
                "avg_views_change_pct": avg_change_pct,
                "health": health,
                "new_videos_since_prev": new_videos,
                "top_recent_video_views": top,
                "flags": flags,
            }
        )

    rows.sort(key=lambda r: r["health"], reverse=True)
    OUT.write_text(json.dumps({"date": latest_date, "channels": rows}, indent=1))
    print(f"metrics for {latest_date} (previous day: {prev_date})")
    for r in rows:
        print(
            f"{r['name']}: subs {r['subscribers']} (change {r['subs_change_since_prev']}), "
            f"avg views {r['avg_views_recent']} (change {r['avg_views_change_pct']}%), "
            f"median views {r['median_views_recent']}, "
            f"health {r['health']}, new videos {r['new_videos_since_prev']}, flags {r['flags']}"
        )


if __name__ == "__main__":
    main()
