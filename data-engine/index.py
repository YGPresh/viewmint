#!/usr/bin/env python3
"""ViewMint basket index layer.

One question runs this module: how big is a whole basket right
now, in one number a stranger can read? Every format group, named
basket and style basket in data/formats-latest.json gets an index
level built from its members' combined daily views, the flow the
stage engine already counts. The level is the basket's combined
daily views in hundreds: points equal daily views divided by
100, so a basket pulling 100,000 views a day stands at exactly
1,000. That makes 1,000 a graduation line a basket climbs to on
real numbers, not a birthday every basket is handed on its first
day: a basket that has not climbed there yet sits honestly below
it, and the biggest baskets in the house stand far above it. The
day movement reads in points and percent, from the level's own
day to day change.

The daily flow for a day is measured, never estimated. The daily
stores (data/history.jsonl for the board, data/member-history.jsonl
for off board members) hold one record per channel per day with
the view counts of its latest videos. For each pair of records of
the same channel landing 12 to 48 hours apart, the basket videos
present in both records give a real gain over that span, scaled
to 24 hours and summed across the basket's members: the same
honesty window velocity.py uses for the board's 24 hour gains.
A day only counts as an honest day when the measured videos cover
at least half of the basket's current combined views, across at
least 3 videos and at least 2 member channels. Below that bar
the day carries no point, and a basket with no honest day carries
no index at all: the site then shows nothing, never a guessed
figure.

A flow needs two exact readings. The snapshot marks every video
whose exact read failed and whose rounded flat count had to stand
(views_exact false), and a video with a rounded reading at either
end of a pair contributes no gain to that pair's flow: a gain
computed against a rounded count is fiction in either direction,
so it never enters the flow. Its views still count toward the
day's coverage, because the rounded reading still pins the video
within its rounding, and the day stands or falls on the videos
observed, not on the videos whose gain could be measured.

Once a day's measurement is computed it is frozen. Measurements
append to data/index-history.jsonl the first time they are made
and are never rewritten, even if basket membership shifts later:
an index that quietly rewrites its own past is worth nothing.
The level series is rebuilt from those frozen measurements on
every run, so the whole history always reads under the one
shape. New days append as the daily stores grow.

Outputs:
  data/index-latest.json    one entry per basket that carries an
                            index: level, day change in points
                            and percent, first counted date, the
                            full counted series
  data/index-history.jsonl  the frozen day measurements, append
                            only

Run standalone with the tools venv python:
  ~/workspace/tools/venv/bin/python index.py
The data publish runs it after stages.py, before the site build.
"""
import json
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
FORMATS = DATA / "formats-latest.json"
STORES = [DATA / "history.jsonl", DATA / "member-history.jsonl"]
HISTORY = DATA / "index-history.jsonl"
OUT = DATA / "index-latest.json"

POINTS_PER_VIEW = 1.0 / 100.0
GRADUATION = 1000.0
MIN_GAP_H = 12.0
MAX_GAP_H = 48.0
MIN_COVERAGE = 0.5
MIN_VIDEOS = 3
MIN_CHANNELS = 2


def level(daily_views):
    """The index level for one counted day: the day's combined
    daily views in hundreds, one decimal."""
    return round(daily_views * POINTS_PER_VIEW, 1)


def parse_ts(rec):
    raw = rec.get("taken_at") or rec.get("date")
    if not raw:
        return None
    try:
        if len(raw) == 10:
            dt = datetime.fromisoformat(raw).replace(tzinfo=timezone.utc)
        else:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt.timestamp()


def load_timelines():
    """channel_id -> sorted [(ts, {video_id: (views, exact)})] from
    the daily stores. exact is the snapshot's views_exact flag:
    True for an exact count, False for a rounded flat count that
    had to stand, None for records written before the flag existed.
    Duplicate records at the same timestamp keep the first."""
    timelines = {}
    for store in STORES:
        if not store.exists():
            continue
        for line in store.read_text().splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
            except ValueError:
                continue
            cid = rec.get("channel_id")
            ts = parse_ts(rec)
            if not cid or ts is None:
                continue
            views = {}
            for v in rec.get("latest_videos") or []:
                if v.get("id") and isinstance(v.get("views"), int):
                    views[v["id"]] = (v["views"], v.get("views_exact"))
            if views:
                timelines.setdefault(cid, []).append((ts, views))
    for cid, pts in timelines.items():
        pts.sort(key=lambda p: p[0])
        deduped = []
        for ts, views in pts:
            if deduped and abs(deduped[-1][0] - ts) < 60:
                continue
            deduped.append((ts, views))
        timelines[cid] = deduped
    return timelines


def channel_flows(timeline, wanted):
    """Per end date, this channel's 24h flow over the wanted videos
    and the current views those measured videos carry.
    Returns {date: (flow24, covered_views, n_videos)}.
    A video is left out of a pair's gain when either end carries a
    rounded flat count (exact flag False): its gain over that pair
    is not a measurement, so it counts for nothing in the flow.
    Its views still count toward coverage, because the rounded
    reading still pins the video, but it does not count as a
    measured video for the day's bar."""
    flows = {}
    for (t1, v1), (t2, v2) in zip(timeline, timeline[1:]):
        hours = (t2 - t1) / 3600.0
        if hours < MIN_GAP_H or hours > MAX_GAP_H:
            continue
        gain = 0
        covered = 0
        n = 0
        for vid, want_views in wanted.items():
            if vid in v1 and vid in v2:
                covered += want_views or 0
                if v1[vid][1] is False or v2[vid][1] is False:
                    continue
                gain += v2[vid][0] - v1[vid][0]
                n += 1
        if n == 0:
            continue
        date = datetime.fromtimestamp(t2, tz=timezone.utc).strftime("%Y-%m-%d")
        flow24 = gain * 24.0 / hours
        prev = flows.get(date)
        if prev is None or covered > prev[1]:
            flows[date] = (flow24, covered, n)
    return flows


def basket_points(basket, timelines):
    """{date: (daily_views, coverage)} for one basket, honest days
    only."""
    combined = basket.get("combined_views") or 0
    per_date = {}
    for ch in basket.get("channels") or []:
        cid = ch.get("channel_id")
        wanted = {}
        for v in ch.get("videos") or []:
            if v.get("id"):
                wanted[v["id"]] = v.get("views") or 0
        if not cid or not wanted or cid not in timelines:
            continue
        for date, (flow24, covered, n) in channel_flows(
            timelines[cid], wanted
        ).items():
            slot = per_date.setdefault(
                date, {"flow": 0.0, "covered": 0, "videos": 0, "channels": 0}
            )
            slot["flow"] += flow24
            slot["covered"] += covered
            slot["videos"] += n
            slot["channels"] += 1
    points = {}
    for date, slot in per_date.items():
        if combined <= 0:
            continue
        coverage = slot["covered"] / combined
        if (
            coverage >= MIN_COVERAGE
            and slot["videos"] >= MIN_VIDEOS
            and slot["channels"] >= MIN_CHANNELS
        ):
            points[date] = (round(slot["flow"]), round(coverage, 3))
    return points


def load_frozen():
    frozen = {}
    if HISTORY.exists():
        for line in HISTORY.read_text().splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
            except ValueError:
                continue
            frozen[(rec["key"], rec["date"])] = rec
    return frozen


def main():
    if not FORMATS.exists():
        print("index: formats-latest.json not found, nothing to build")
        return
    formats = json.loads(FORMATS.read_text())
    timelines = load_timelines()
    frozen = load_frozen()

    baskets = []
    for b in formats.get("baskets") or []:
        baskets.append(("basket:" + (b.get("id") or ""), "basket", b))
    for g in formats.get("groups") or []:
        baskets.append(("group:" + (g.get("key") or ""), "group", g))
    for b in formats.get("style_baskets") or []:
        sid = b.get("id") or b.get("key") or ""
        baskets.append(("style:" + sid, "style", b))

    new_lines = []
    out = {"generated_at": datetime.now(timezone.utc).isoformat(), "indexes": {}}
    carried, waiting = [], []
    for key, kind, basket in baskets:
        if key.split(":", 1)[1] == "":
            continue
        points = basket_points(basket, timelines)
        # Frozen measurements win for their date; fresh points fill
        # the rest. The level series is rebuilt from the merged
        # measurements under the one shape on every run.
        merged = {}
        for (k, date), rec in frozen.items():
            if k == key:
                merged[date] = (rec["daily_views"], rec["coverage"])
        for date, pt in points.items():
            if (key, date) not in frozen:
                merged[date] = pt
                new_lines.append(
                    json.dumps(
                        {
                            "key": key,
                            "date": date,
                            "daily_views": pt[0],
                            "coverage": pt[1],
                        }
                    )
                )
        dates = sorted(merged)
        name = basket.get("name") or basket.get("label") or key
        if not dates:
            waiting.append(name)
            continue
        series = [
            {
                "date": d,
                "value": level(merged[d][0]),
                "daily_views": merged[d][0],
            }
            for d in dates
        ]
        last = series[-1]
        change_points = None
        change_pct = None
        if len(series) >= 2:
            prev = series[-2]
            change_points = round(last["value"] - prev["value"], 1)
            if prev["value"]:
                change_pct = round(
                    (last["value"] / prev["value"] - 1) * 100, 1
                )
        out["indexes"][key] = {
            "kind": kind,
            "name": name,
            "value": last["value"],
            "change_points": change_points,
            "change_pct": change_pct,
            "base_date": dates[0],
            "daily_views": last["daily_views"],
            "graduated": last["value"] >= GRADUATION,
            "series": series,
        }
        carried.append((name, last["value"], change_pct))

    if new_lines:
        with HISTORY.open("a") as fh:
            fh.write("\n".join(new_lines) + "\n")
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    print(f"index: {len(carried)} baskets carry an index, "
          f"{len(waiting)} honestly without one")
    for name, value, pct in sorted(carried, key=lambda c: -c[1]):
        move = f"{pct:+.1f}%" if pct is not None else "first day counted"
        print(f"  {name}: {value} ({move})")
    for name in waiting:
        print(f"  no index yet: {name}")


if __name__ == "__main__":
    main()
