#!/usr/bin/env python3
"""ViewMint stage ladder backtest.

Runs the locked stage rules backwards over the stored history and
answers one question with evidence: for the channels the board
already flags as carrying a breakout video, would the ladder have
flagged them at Spark or Climb, and when, instead of only noticing
them once they were already big?

Sources, all stored, nothing fetched:
  data/history.jsonl        one record per board channel per day
                            (subscribers and latest videos per day)
  data/video-history.jsonl  view points per video across the hourly
                            checks, used for the speed half of Climb
  data/metrics-latest.json  the breakout flags as the board calls
                            them today

The rules are imported from stages.py so the backtest can never
drift from the live ladder. Writes data/backtest-latest.json and
prints a markdown section for the build log.

Run with the tools venv python:
  ~/workspace/tools/venv/bin/python backtest.py
"""
import json
import statistics
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))

from radar import categorise  # noqa: E402
from stages import (  # noqa: E402
    CLIMB_RATIO, OUTLIER_RATIO, SMALL_MAX_SUBS, SPARK_RATIO,
    family_thresholds, interval_speeds,
)


def day_channels(records, audit):
    out = []
    for rec in records:
        videos = [{"id": v.get("id"), "title": v.get("title"),
                   "views": v.get("views")}
                  for v in rec.get("latest_videos", []) if v.get("id")]
        ev = audit.get(rec["channel_id"], {})
        out.append({
            "channel_id": rec["channel_id"],
            "name": rec.get("name"),
            "subscribers": rec.get("subscribers"),
            "category": categorise(ev.get("description"),
                                   ev.get("titles") or
                                   [v["title"] for v in videos]),
            "videos": videos,
        })
    return out


def avg_of(videos):
    views = [v["views"] for v in videos[:8]
             if isinstance(v.get("views"), int)]
    return round(statistics.mean(views)) if views else 0


def first_strong_held(points, subs):
    """First timestamp where speed is strong across two checks and
    rising, the speed half of Climb, replayed in time order."""
    speeds = []
    for a, b in zip(points, points[1:]):
        gap_h = (b["ts"] - a["ts"]) / 3600
        if 0.3 <= gap_h <= 3:
            speeds.append((b["ts"], (b["views"] - a["views"]) / gap_h))
    floor = max(50.0, 0.02 * (subs or 0))
    for i in range(1, len(speeds)):
        if (speeds[i][1] >= floor and speeds[i - 1][1] >= floor
                and speeds[i][1] >= speeds[i - 1][1]):
            return speeds[i][0], round(speeds[i][1])
    return None, None


def main():
    days = {}
    for line in (DATA / "history.jsonl").read_text().splitlines():
        if line.strip():
            rec = json.loads(line)
            days.setdefault(rec["date"], {})[rec["channel_id"]] = rec
    dates = sorted(days.keys())

    audit = {}
    audit_path = DATA / "category-audit-2026-12-01.json"
    if audit_path.exists():
        for e in json.loads(audit_path.read_text()):
            audit[e["channel_id"]] = e

    points_by_video = {}
    for line in (DATA / "video-history.jsonl").read_text().splitlines():
        if line.strip():
            r = json.loads(line)
            points_by_video.setdefault(r["video_id"], []).append(r)
    for pts in points_by_video.values():
        pts.sort(key=lambda r: r["ts"])

    metrics = json.loads((DATA / "metrics-latest.json").read_text())
    breakouts = [c for c in metrics["channels"]
                 if "breakout_video" in (c.get("flags") or [])]

    results = []
    for bc in breakouts:
        cid = bc["channel_id"]
        name = bc["name"]
        stage_hits = []  # (when, stage, how)
        big_marks = []   # (when, what) when the video was already big
        outlier_best = None  # (date, ratio of top video to own average)
        latest_subs = None
        top_video_id = None
        for date in dates:
            rec = days[date].get(cid)
            if not rec:
                continue
            chans = day_channels(list(days[date].values()), audit)
            bars = family_thresholds(chans).get(
                next((c["category"] for c in chans
                      if c["channel_id"] == cid), "Unclassified"),
                {"spark": SPARK_RATIO, "climb": CLIMB_RATIO})
            subs = rec.get("subscribers")
            latest_subs = subs or latest_subs
            vids = [v for v in rec.get("latest_videos", [])
                    if isinstance(v.get("views"), int)]
            if not vids or not subs:
                continue
            top = max(vids, key=lambda v: v["views"])
            top_video_id = top["id"]
            ratio = top["views"] / subs
            avg = avg_of(rec.get("latest_videos", []))
            ratio_avg = round(top["views"] / avg, 2) if avg else None
            if ratio_avg is not None and (
                    outlier_best is None or ratio_avg > outlier_best[1]):
                outlier_best = (date, ratio_avg)
            small = subs <= SMALL_MAX_SUBS
            if ratio >= bars["climb"]:
                stage_hits.append((date, "climb",
                                   f"top video ratio {round(ratio, 2)} "
                                   f"at or above the climb bar "
                                   f"{bars['climb']}"))
            elif small and ratio >= bars["spark"]:
                stage_hits.append((date, "spark",
                                   f"small channel, top video ratio "
                                   f"{round(ratio, 2)} at or above the "
                                   f"spark bar {bars['spark']}"))
            for mark in (500_000, 1_000_000):
                if top["views"] >= mark:
                    big_marks.append((date, f"top video already at "
                                            f"{top['views']} views"))
                    break
        # Speed half of Climb, replayed over the hourly points of the
        # channel's current top video.
        speed_when, speed_val = (None, None)
        if top_video_id and top_video_id in points_by_video:
            speed_when, speed_val = first_strong_held(
                points_by_video[top_video_id], latest_subs)
            if speed_when:
                when = datetime.fromtimestamp(
                    speed_when, timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
                stage_hits.append((when, "climb",
                                   f"speed {speed_val} views per hour, "
                                   f"strong across two checks and rising"))
        stage_hits.sort(key=lambda h: h[0])
        first = stage_hits[0] if stage_hits else None
        results.append({
            "channel_id": cid,
            "name": name,
            "health_today": bc.get("health"),
            "first_stage": ({"when": first[0], "stage": first[1],
                             "how": first[2]} if first else None),
            "all_hits": [{"when": h[0], "stage": h[1], "how": h[2]}
                         for h in stage_hits],
            "already_big": big_marks[0] if big_marks else None,
            "outlier": ({"first_date": outlier_best[0],
                         "ratio_avg": outlier_best[1],
                         "bar": OUTLIER_RATIO,
                         "fires": outlier_best[1] >= OUTLIER_RATIO}
                        if outlier_best else None),
        })

    out = {"generated_at": datetime.now(timezone.utc).isoformat(),
           "history_dates": dates,
           "breakout_channels": len(results),
           "results": results}
    (DATA / "backtest-latest.json").write_text(json.dumps(out, indent=1))

    print(f"Backtest over history dates {dates}: "
          f"{len(results)} breakout channels\n")
    for r in results:
        f = r["first_stage"]
        if f:
            print(f"- {r['name']} (health today {r['health_today']}): "
                  f"first flagged {f['stage'].upper()} on {f['when']}, "
                  f"{f['how']}")
        else:
            print(f"- {r['name']} (health today {r['health_today']}): "
                  f"the ladder never fires on the stored history")
        if r["already_big"]:
            print(f"  already big: {r['already_big'][0]}, "
                  f"{r['already_big'][1]}")
        o = r.get("outlier")
        if o:
            print(f"  outlier feed: top video at {o['ratio_avg']}x the "
                  f"channel average (bar {o['bar']}x), "
                  f"{'fires' if o['fires'] else 'does not fire'}")
    flagged = sum(1 for r in results if r["first_stage"])
    outlying = sum(1 for r in results
                   if r.get("outlier") and r["outlier"]["fires"])
    print(f"\nFlagged at Spark or Climb: {flagged} of {len(results)}")
    print(f"Caught by the outlier feed: {outlying} of {len(results)}")


if __name__ == "__main__":
    main()
