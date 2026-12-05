#!/usr/bin/env python3
"""ViewMint market factory (engine only, drafts only).

Bami's ruling, December 2, 2026: winning formats and outliers birth
the Predict markets. Markets are drafted by the engine from signals,
never hand picked one by one. This module drafts; it never creates
anything on chain and never publishes anything to the site. Every
draft waits for Bami's ruling.

It builds only from what the engine already holds, no new pulls:

  data/stages-latest.json    scored channels, per video ratios and
                             stages, and the outlier feed (a video
                             at 3x or more over its channel average)
  data/formats-latest.json   the format groups and the two baskets
                             with their member channels
  data/niches-latest.json    niche context for each draft subject
  data/channels.json         the tracked board (names for history
                             channels the stages pools do not carry)
  data/video-history.jsonl   the measured history store: every pace,
                             gain and line in a draft is recomputed
                             from these points, never copied from a
                             headline figure
  data/velocity-latest.json  the hourly run's own read of the board
                             videos, used to cross check the series
  data/new-uploads.json      genuine new uploads the hourly watch
                             caught inside their first two days
  ../hackathon/markets.json  the markets already live, so the
                             factory never drafts a subject twice

DRAFT SHAPES, only where the data honestly supports them:

  BREAKOUT VIDEO  a fresh outlier (3x or more over its channel
                  average) on a tracked or basket channel: will it
                  reach a line by a date.
  FORMAT BASKET   a basket at Spread or above: will its hourly
                  watched member videos hold a combined line by a
                  date, the live W1 shape.
  NEXT UPLOAD     a genuine new upload on a channel in Climb or
                  carrying a fresh outlier: the live W3 shape.
  HEAD TO HEAD    two channels in the same format with comparable
                  measured speed: whose video gains more across a
                  stated window, the live W2 shape.

THE AUDIT. Every draft is tested against the four standing market
rules from hackathon/markets.md, on measured data only:

  1 Recency        the video sits in its channel's latest uploads
                   window (its position in the stages record). Where
                   a video was already large at its first recorded
                   point, the draft says its true upload age cannot
                   be established and passes on position alone, the
                   house precedent from the launch market audit.
  2 Live speed     the video's own hourly series must support the
                   movement: at least 3 recorded points spanning at
                   least 12 hours, the latest point fresh, a positive
                   measured pace. A headline the series contradicts
                   fails, and a video with no series fails: the
                   factory drafts only on measurement.
  3 Reachable line the line is set from the current count plus the
                   reference pace over the window, rounded to a
                   clean figure, and the arithmetic is written into
                   the draft. A line needing more than 1.8x the
                   fastest measured pace is fantasy and fails; a
                   line needing less than 0.35x the slowest measured
                   pace is already decided and fails.

PACES are the median of the per interval rates inside each window,
never the raw window gain over the window length. The December 2
launch audit caught why: a video seeded from a daily snapshot can
jump once by tens of thousands between its first two recorded
points, and a raw span pace reads that single jump as a daily
rate. The median interval rate ignores the one jump and reports
the pace the video actually holds hour to hour.
  4 Doubt          the outcome must be honestly uncertain today: the
                   required pace must sit inside the measured pace
                   band (0.4x the slowest to 1.6x the fastest). A
                   draft failing any rule is carried as REJECTED
                   with the failing rule named. Nothing is softened.

Outputs:
  data/market-drafts-latest.json   every draft and rejection, with
                                   the full line arithmetic and the
                                   four audit verdicts
  data/radar-log.md                one dated market factory section
                                   appended per run

radar.py calls run_all() after niches, wrapped so a failure here
never fails the sweep. Standalone:
  ~/workspace/tools/venv/bin/python marketdrafts.py
"""
import json
import math
import statistics
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
HACKATHON = HERE.parent / "hackathon"
WAT = timezone(timedelta(hours=1))
DAY = 86400

OUTLIER_RATIO = 3.0          # stages outlier bar, over channel average
TRACKED_SOURCES = {"board", "cohort", "birth"}
BREAKOUT_CAP = 6             # draft attempts per run, best ratio first
H2H_CAP = 3                  # head to head drafts per run
SINGLE_HORIZON_DAYS = 7      # breakout and next upload windows
BASKET_HORIZON_DAYS = 10     # basket window when no live market exists
H2H_WINDOW_DAYS = 7
MIN_SERIES_POINTS = 3
MIN_SERIES_SPAN_H = 12
BASKET_MIN_POINTS = 5        # a basket member video counts as hourly
                             # watched at this many recorded points
FRESH_POINT_H = 30           # latest history point must be this fresh


# ---------------------------------------------------------------- IO

def load_json(path, default):
    try:
        with open(path) as fh:
            return json.load(fh)
    except Exception:
        return default


def load_history():
    """video_id -> sorted [(ts, views)], plus video_id -> channel_id."""
    points = {}
    chan = {}
    path = DATA / "video-history.jsonl"
    if path.exists():
        with open(path) as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                except Exception:
                    continue
                vid = rec.get("video_id")
                ts = rec.get("ts")
                views = rec.get("views")
                if vid is None or ts is None or views is None:
                    continue
                points.setdefault(vid, []).append((int(ts), int(views)))
                if rec.get("channel_id"):
                    chan[vid] = rec["channel_id"]
    for vid in points:
        best = {}
        for ts, views in points[vid]:
            best[ts] = max(views, best.get(ts, 0))
        points[vid] = sorted(best.items())
    return points, chan


# ------------------------------------------------------------- series

class Series:
    """One video's measured points, and honest paces from them."""

    def __init__(self, points):
        self.pts = points or []

    def __bool__(self):
        return bool(self.pts)

    @property
    def n(self):
        return len(self.pts)

    @property
    def first(self):
        return self.pts[0] if self.pts else None

    @property
    def latest(self):
        return self.pts[-1] if self.pts else None

    @property
    def span_h(self):
        if len(self.pts) < 2:
            return 0.0
        return (self.pts[-1][0] - self.pts[0][0]) / 3600.0

    def views_at_or_before(self, ts):
        out = None
        for t, v in self.pts:
            if t <= ts:
                out = (t, v)
            else:
                break
        return out

    def interval_rates(self, since_ts=None):
        """Per day rate of every consecutive interval, optionally
        only intervals ending after since_ts."""
        rates = []
        for (t0, v0), (t1, v1) in zip(self.pts, self.pts[1:]):
            if t1 <= t0:
                continue
            if since_ts is not None and t1 <= since_ts:
                continue
            rates.append(((v1 - v0) / ((t1 - t0) / DAY),
                          v1 - v0, (t1 - t0) / DAY))
        return rates

    def pace(self, window_h):
        """Views per day over the trailing window: the median of
        the per interval rates inside it, so one snapshot spacing
        jump cannot set the pace. None when the series cannot
        honestly speak for the window; falls back to the full span
        when the span covers at least half the window, and says so
        in the basis."""
        if len(self.pts) < 2:
            return None
        now_ts = self.pts[-1][0]
        rates = self.interval_rates(now_ts - window_h * 3600)
        basis = f"median of {len(rates)} interval " \
                f"rate{'s' if len(rates) != 1 else ''} in the " \
                f"trailing {window_h}h"
        if not rates:
            if self.span_h >= window_h * 0.5 and self.span_h > 0:
                rates = self.interval_rates()
                basis = f"median of {len(rates)} interval " \
                        f"rate{'s' if len(rates) != 1 else ''} " \
                        f"over the full recorded span of " \
                        f"{self.span_h:.1f}h (shorter than the " \
                        f"{window_h}h window)"
            else:
                return None
        if not rates:
            return None
        return {"per_day": statistics.median(
                    [r[0] for r in rates]),
                "basis": basis,
                "gain": sum(r[1] for r in rates),
                "days": sum(r[2] for r in rates)}

    def paces(self):
        out = {}
        for label, h in (("pace_6h", 6), ("pace_12h", 12),
                         ("pace_24h", 24)):
            p = self.pace(h)
            if p is not None:
                out[label] = p
        if len(self.pts) >= 2 and self.span_h > 0:
            rates = self.interval_rates()
            if rates:
                out["pace_span"] = {
                    "per_day": statistics.median(
                        [r[0] for r in rates]),
                    "basis": f"median of {len(rates)} interval "
                             f"rates over the whole recorded "
                             f"life, {self.span_h:.1f}h",
                    "gain": sum(r[1] for r in rates),
                    "days": sum(r[2] for r in rates)}
        return out


def pace_band(paces):
    vals = [p["per_day"] for p in paces.values()]
    if not vals:
        return None
    return {"min": min(vals), "max": max(vals),
            "median": statistics.median(vals), "values": paces}


def reference_pace(paces):
    """The pace a line is set from: the longest honest recent
    window first (24h, then 12h, then 6h, then the whole span)."""
    for label in ("pace_24h", "pace_12h", "pace_6h", "pace_span"):
        if label in paces:
            return label, paces[label]
    return None, None


def clean_line(raw, floor_above):
    step = 5000 if raw < 1_000_000 else 25000
    line = int(math.floor(raw / step + 0.5)) * step
    while line <= floor_above:
        line += step
    return line


def fmt(n):
    return f"{int(round(n)):,}"


def date_text(ts):
    return datetime.fromtimestamp(ts, WAT).strftime("%B %-d, %Y")


def deadline_ts_for(date_dt):
    end = date_dt.replace(hour=23, minute=59, second=59)
    return int(end.timestamp())


# -------------------------------------------------------------- audit

def audit_single(meta, series, line, deadline_ts, now_ts, velocity):
    """The four standing rules for a single video draft. meta carries
    position (1 based in the latest window, or None), age_note and
    age_known (True when a genuine new upload record exists)."""
    audit = {}

    # 1 Recency
    if meta.get("position") is None:
        audit["recency"] = {
            "verdict": "fail",
            "detail": "the video does not appear in its channel's "
                      "latest uploads window in the stages record, "
                      "so its recency cannot be proven"}
    else:
        detail = (f"position {meta['position']} in the channel's "
                  f"latest uploads window")
        if meta.get("age_note"):
            detail += ". " + meta["age_note"]
        audit["recency"] = {"verdict": "pass", "detail": detail}

    # 2 Live speed
    problems = []
    if not series:
        problems.append("no recorded points in the history store")
    else:
        if series.n < MIN_SERIES_POINTS:
            problems.append(
                f"only {series.n} recorded points; no hourly series "
                f"stands behind the headline")
        if series.span_h < MIN_SERIES_SPAN_H:
            problems.append(
                f"recorded span is {series.span_h:.1f}h, under the "
                f"{MIN_SERIES_SPAN_H}h bar")
        age_h = (now_ts - series.latest[0]) / 3600.0
        if age_h > FRESH_POINT_H:
            problems.append(
                f"latest recorded point is {age_h:.0f}h old")
    paces = series.paces() if series else {}
    band = pace_band(paces)
    if band is not None and band["max"] <= 0:
        problems.append("the measured pace is zero or negative "
                        "across every window")
    # Headline cross check where the hourly run reads this video.
    if velocity and series:
        g = series.pace(24)
        if g is not None:
            head = velocity.get("gain24h")
            if head is not None:
                if head > 0 and g["gain"] <= 0:
                    problems.append(
                        f"the hourly headline claims {fmt(head)} "
                        f"gained in 24h but the series shows "
                        f"{fmt(g['gain'])}; the series governs")
                elif g["gain"] > 0 and head >= 3 * g["gain"]:
                    problems.append(
                        f"the hourly headline of {fmt(head)} gained "
                        f"in 24h is {head / g['gain']:.1f}x the "
                        f"series gain of {fmt(g['gain'])}; the "
                        f"series governs and the headline does not "
                        f"count as movement")
    if problems:
        audit["live_speed"] = {"verdict": "fail",
                               "detail": "; ".join(problems)}
    else:
        audit["live_speed"] = {
            "verdict": "pass",
            "detail": f"{series.n} recorded points over "
                      f"{series.span_h:.1f}h, latest "
                      f"{fmt(series.latest[1])} views, measured "
                      f"paces from {fmt(band['min'])} to "
                      f"{fmt(band['max'])} views a day"}

    # 3 Reachable line and 4 Doubt share the pace band arithmetic.
    if band is None or series is None or not series:
        for key in ("reachable_line", "doubt"):
            audit[key] = {"verdict": "fail",
                          "detail": "no measured pace band exists, "
                                    "so no line can be audited"}
        return audit, band, None
    now_v = series.latest[1]
    if band["max"] <= 0:
        for key in ("reachable_line", "doubt"):
            audit[key] = {
                "verdict": "fail",
                "detail": "no positive measured pace exists in "
                          "any window, so no line can stand"}
        return audit, band, None
    days_left = (deadline_ts - now_ts) / DAY
    required = (line - now_v) / days_left if days_left > 0 else None
    ref_label, ref = reference_pace(paces)
    arith = {"current_views": now_v, "line": line,
             "views_needed": line - now_v,
             "days_left": round(days_left, 2),
             "required_per_day": round(required, 1) if required else None,
             "pace_min_per_day": round(band["min"], 1),
             "pace_median_per_day": round(band["median"], 1),
             "pace_max_per_day": round(band["max"], 1),
             "reference_pace": {
                 "window": ref_label,
                 "per_day": round(ref["per_day"], 1),
                 "basis": ref["basis"]} if ref else None,
             "paces": {k: {"per_day": round(p["per_day"], 1),
                           "basis": p["basis"]}
                       for k, p in paces.items()}}
    if required is None or days_left <= 0:
        audit["reachable_line"] = {
            "verdict": "fail", "detail": "the deadline has passed"}
        audit["doubt"] = {"verdict": "fail",
                          "detail": "the deadline has passed"}
        return audit, band, arith
    if required > 1.8 * band["max"]:
        audit["reachable_line"] = {
            "verdict": "fail",
            "detail": f"fantasy: the line needs {fmt(required)} "
                      f"views a day against a fastest measured pace "
                      f"of {fmt(band['max'])} a day"}
    elif required < 0.35 * band["min"]:
        audit["reachable_line"] = {
            "verdict": "fail",
            "detail": f"already decided: the line needs only "
                      f"{fmt(required)} views a day against a "
                      f"slowest measured pace of "
                      f"{fmt(band['min'])} a day"}
    else:
        audit["reachable_line"] = {
            "verdict": "pass",
            "detail": f"the line needs {fmt(line - now_v)} more "
                      f"views in {days_left:.1f} days, "
                      f"{fmt(required)} a day, inside the measured "
                      f"band of {fmt(band['min'])} to "
                      f"{fmt(band['max'])} a day"}
    if required < 0.4 * band["min"]:
        audit["doubt"] = {
            "verdict": "fail",
            "detail": f"every measured pace clears the line with "
                      f"room: the slowest, {fmt(band['min'])} a "
                      f"day, is {(band['min'] / required):.1f}x the "
                      f"required pace"}
    elif required > 1.6 * band["max"]:
        audit["doubt"] = {
            "verdict": "fail",
            "detail": f"every measured pace misses the line: the "
                      f"required pace is "
                      f"{(required / band['max']):.1f}x the fastest "
                      f"measured pace of {fmt(band['max'])} a day"}
    else:
        clears = [k for k, p in paces.items()
                  if p["per_day"] >= required]
        misses = [k for k, p in paces.items()
                  if p["per_day"] < required]
        audit["doubt"] = {
            "verdict": "pass",
            "detail": f"the required pace of {fmt(required)} a day "
                      f"sits inside the measured band; windows "
                      f"clearing it: {', '.join(clears) or 'none'}; "
                      f"windows missing it: "
                      f"{', '.join(misses) or 'none'}"}
    return audit, band, arith


def verdict_status(audit):
    return ("DRAFT" if all(v["verdict"] == "pass"
                            for v in audit.values()) else "REJECTED")


def failing_rules(audit):
    return [k for k, v in audit.items() if v["verdict"] != "pass"]


# ------------------------------------------------------------ context

class Context:
    def __init__(self, now_ts):
        self.now_ts = now_ts
        self.stages = load_json(DATA / "stages-latest.json", {})
        self.formats = load_json(DATA / "formats-latest.json", {})
        self.niches = load_json(DATA / "niches-latest.json", {})
        self.velocity = load_json(DATA / "velocity-latest.json", {})
        self.new_uploads = load_json(DATA / "new-uploads.json", {})
        self.history, self.history_chan = load_history()
        board = load_json(HERE / "channels.json", [])
        self.board_names = {}
        if isinstance(board, list):
            for c in board:
                cid = c.get("channel_id") or c.get("id")
                if cid:
                    self.board_names[cid] = c.get("name") or cid
        # stages channel index: id -> channel row, and per channel
        # video_id -> (position, video row)
        self.chan_rows = {}
        self.video_pos = {}
        for c in self.stages.get("channels", []):
            cid = c.get("channel_id")
            if not cid:
                continue
            self.chan_rows[cid] = c
            for i, v in enumerate(c.get("videos", [])):
                self.video_pos[v.get("video_id")] = (i + 1, v, c)
        # basket membership: channel_id -> [basket names]
        self.basket_of = {}
        for b in self.formats.get("baskets", []):
            for c in b.get("channels", []):
                self.basket_of.setdefault(
                    c.get("channel_id"), []).append(b.get("name"))
        # format group membership per channel: channel_id -> labels
        self.groups_of = {}
        for g in self.formats.get("groups", []):
            for c in g.get("channels", []):
                self.groups_of.setdefault(
                    c.get("channel_id"), []).append(g.get("label"))
        # niche context: channel_id -> [niche names]
        self.niche_of = {}
        for n in self.niches.get("niches", []):
            for m in n.get("members", []):
                self.niche_of.setdefault(
                    m.get("channel_id"), []).append(n.get("name"))
        # velocity read per video id (the board's watched videos)
        self.velocity_by_video = {}
        for cid, row in (self.velocity.get("channels") or {}).items():
            vid = row.get("videoId")
            if vid:
                self.velocity_by_video[vid] = row
        # markets already live: every video id named anywhere in the
        # file, the basket ids covered, and their deadlines
        raw = load_json(HACKATHON / "markets.json", {})
        self.live_video_ids = set()
        self.live_basket_deadline = {}
        self.live_pairs = set()
        text = json.dumps(raw)
        for vid in list(self.history.keys()):
            if f'"{vid}"' in text:
                self.live_video_ids.add(vid)
        for mk in raw.get("markets", []) if isinstance(raw, dict) else []:
            if mk.get("kind") == "basket":
                self.live_basket_deadline["documentary-story"] = \
                    mk.get("deadlineTs")
            if mk.get("kind") == "headtohead":
                pair = frozenset(
                    x for x in (mk.get("videoA"), mk.get("videoB"))
                    if x)
                if pair:
                    self.live_pairs.add(pair)

    def series(self, video_id):
        return Series(self.history.get(video_id, []))

    def channel_name(self, cid, fallback=None):
        row = self.chan_rows.get(cid)
        if row and row.get("name"):
            return row["name"]
        return self.board_names.get(cid) or fallback or cid

    def meta_for(self, video_id):
        """Recency meta for one video: position in the latest window
        and the honest age note."""
        pos = self.video_pos.get(video_id)
        meta = {"position": pos[0] if pos else None}
        series = self.series(video_id)
        nu = self.new_uploads.get(video_id)
        if nu:
            meta["age_note"] = (
                f"A genuine new upload in our records, first seen "
                f"{date_text(nu['first_seen'])} at the start of its "
                f"recorded life")
            meta["age_known"] = True
        elif series:
            first_ts, first_v = series.first
            latest_v = series.latest[1]
            if first_v >= 100000 or (latest_v and
                                     first_v >= 0.5 * latest_v):
                meta["age_note"] = (
                    f"The video was already at {fmt(first_v)} views "
                    f"at its first recorded point on "
                    f"{date_text(first_ts)}, so its true upload age "
                    f"cannot be established from our data; its "
                    f"place in the recent window is what the "
                    f"records prove")
            meta["age_known"] = False
        return meta

    def context_for(self, cid):
        return {"baskets": self.basket_of.get(cid, []),
                "format_groups": self.groups_of.get(cid, []),
                "niches": self.niche_of.get(cid, [])}


# -------------------------------------------------------------- shapes

def draft_single(ctx, shape, video_id, channel_id, title, horizon_days,
                 extra):
    now_ts = ctx.now_ts
    series = ctx.series(video_id)
    meta = ctx.meta_for(video_id)
    deadline_date = (datetime.fromtimestamp(now_ts, WAT)
                     + timedelta(days=horizon_days))
    deadline_ts = deadline_ts_for(deadline_date)
    paces = series.paces() if series else {}
    band = pace_band(paces)
    if band is not None and series:
        _, ref = reference_pace(paces)
        raw_line = series.latest[1] + ref["per_day"] * (
            (deadline_ts - now_ts) / DAY)
        line = clean_line(raw_line, series.latest[1])
    else:
        line = None
    audit, band, arith = audit_single(
        meta, series, line if line is not None else 0, deadline_ts,
        now_ts, ctx.velocity_by_video.get(video_id))
    if line is None:
        audit["reachable_line"] = {
            "verdict": "fail",
            "detail": "no measured pace exists, so no line could "
                      "be set"}
        audit["doubt"] = {
            "verdict": "fail",
            "detail": "no measured pace exists, so doubt cannot "
                      "be judged"}
    channel = ctx.channel_name(channel_id)
    draft = {
        "shape": shape,
        "status": verdict_status(audit),
        "question": (
            f"Will the {channel} video \"{title}\" reach "
            f"{fmt(line) if line else 'an unset'} views by "
            f"{date_text(deadline_ts)}?"
            if line else
            f"Will the {channel} video \"{title}\" reach a line "
            f"by {date_text(deadline_ts)}? (no line could be set)"),
        "subject": {"type": "channel", "channel_id": channel_id,
                    "channel": channel,
                    **ctx.context_for(channel_id)},
        "video": {"video_id": video_id, "title": title,
                  "position_in_latest_window": meta.get("position"),
                  "first_seen": (ctx.video_pos.get(video_id)[1]
                                 .get("first_seen")
                                 if ctx.video_pos.get(video_id)
                                 else None)},
        "current": ({"views": series.latest[1],
                     "as_of": date_text(series.latest[0]),
                     "points": series.n,
                     "span_hours": round(series.span_h, 1)}
                    if series else {"views": None, "points": 0}),
        "line": line,
        "deadline": {"date": date_text(deadline_ts),
                     "ts": deadline_ts, "timezone": "WAT"},
        "line_arithmetic": arith,
        "audit": audit,
        "failing_rules": failing_rules(audit),
        "notes": extra,
    }
    return draft


def shape_next_upload(ctx, used, skipped):
    drafts = []
    for video_id, rec in sorted(
            ctx.new_uploads.items(),
            key=lambda kv: kv[1].get("first_seen", 0)):
        cid = rec.get("channel_id")
        row = ctx.chan_rows.get(cid, {})
        stage = row.get("stage")
        has_outlier = any(
            o.get("video_id") == video_id
            for o in ctx.stages.get("outliers", []))
        chan_outlier = any(
            o.get("channel_id") == cid
            for o in ctx.stages.get("outliers", []))
        if stage != "climb" and not chan_outlier:
            skipped.append(
                {"shape": "next_upload", "video_id": video_id,
                 "reason": "the channel is not in Climb and carries "
                           "no fresh outlier"})
            continue
        if video_id in ctx.live_video_ids:
            skipped.append(
                {"shape": "next_upload", "video_id": video_id,
                 "reason": "already carries a live market"})
            continue
        if video_id in used:
            skipped.append(
                {"shape": "next_upload", "video_id": video_id,
                 "reason": "already drafted in another shape"})
            continue
        used.add(video_id)
        why = ("channel stage is Climb" if stage == "climb"
               else "the channel carries a fresh outlier")
        if has_outlier:
            why += "; this upload is itself a fresh outlier"
        drafts.append(draft_single(
            ctx, "next_upload", video_id, cid,
            rec.get("title") or video_id, SINGLE_HORIZON_DAYS,
            [f"Drafted because the hourly watch caught this upload "
             f"inside its first two days and {why}."]))
    return drafts


def shape_breakout(ctx, used, skipped):
    drafts = []
    outliers = [o for o in ctx.stages.get("outliers", [])
                if (o.get("ratio_avg") or 0) >= OUTLIER_RATIO]
    outliers.sort(key=lambda o: -(o.get("ratio_avg") or 0))
    attempts = 0
    for o in outliers:
        video_id = o.get("video_id")
        cid = o.get("channel_id")
        tracked = o.get("source") in TRACKED_SOURCES
        in_basket = cid in ctx.basket_of
        if not tracked and not in_basket:
            skipped.append(
                {"shape": "breakout_video", "video_id": video_id,
                 "reason": f"source pool is {o.get('source')}, not "
                           f"tracked and not a basket channel"})
            continue
        if video_id in ctx.live_video_ids:
            skipped.append(
                {"shape": "breakout_video", "video_id": video_id,
                 "reason": "already carries a live market"})
            continue
        if video_id in used:
            skipped.append(
                {"shape": "breakout_video", "video_id": video_id,
                 "reason": "already drafted in another shape"})
            continue
        if attempts >= BREAKOUT_CAP:
            skipped.append(
                {"shape": "breakout_video", "video_id": video_id,
                 "reason": f"run cap of {BREAKOUT_CAP} breakout "
                           f"attempts reached"})
            continue
        attempts += 1
        used.add(video_id)
        drafts.append(draft_single(
            ctx, "breakout_video", video_id, cid,
            o.get("title") or video_id, SINGLE_HORIZON_DAYS,
            [f"Drafted from the stages outlier feed: "
             f"{o.get('ratio_avg')}x over its channel average of "
             f"{fmt(ctx.chan_rows.get(cid, {}).get('avg_views') or 0)} "
             f"views, pool {o.get('source')}."]))
    return drafts


def shape_basket(ctx):
    drafts = []
    for b in ctx.formats.get("baskets", []):
        stage = (b.get("stage") or "").lower()
        if stage not in ("spread", "wave"):
            continue
        member_ids = {c.get("channel_id")
                      for c in b.get("channels", [])}
        measured = []
        for video_id, pts in ctx.history.items():
            cid = ctx.history_chan.get(video_id)
            if cid in member_ids and len(pts) >= BASKET_MIN_POINTS:
                s = Series(pts)
                measured.append((video_id, cid, s))
        measured.sort(key=lambda x: -x[2].n)
        now_ts = ctx.now_ts
        live_deadline = ctx.live_basket_deadline.get(b.get("id"))
        if live_deadline:
            dl_date = (datetime.fromtimestamp(live_deadline, WAT)
                       + timedelta(days=7))
            horizon_note = (
                "a live market already covers this basket to "
                f"{date_text(live_deadline)}, so this draft targets "
                f"the following window")
        else:
            dl_date = (datetime.fromtimestamp(now_ts, WAT)
                       + timedelta(days=BASKET_HORIZON_DAYS))
            horizon_note = "no live market covers this basket yet"
        deadline_ts = deadline_ts_for(dl_date)
        days_left = (deadline_ts - now_ts) / DAY

        combined_now = sum(s.latest[1] for _, _, s in measured)
        per_video = []
        sum_min = sum_med = sum_max = 0.0
        live_count = 0
        for video_id, cid, s in measured:
            paces = s.paces()
            band = pace_band(paces)
            if band is None:
                continue
            ref_label, ref = reference_pace(paces)
            per_video.append(
                {"video_id": video_id, "channel_id": cid,
                 "channel": ctx.channel_name(cid),
                 "views": s.latest[1],
                 "pace_per_day": round(ref["per_day"], 1),
                 "pace_basis": ref["basis"],
                 "pace_window": ref_label})
            sum_min += band["min"]
            sum_med += ref["per_day"]
            sum_max += band["max"]
            if ref["per_day"] > 0:
                live_count += 1
        line = (clean_line(combined_now + sum_med * days_left,
                           combined_now)
                if measured and sum_med > 0 else None)

        audit = {}
        in_window = sum(
            1 for video_id, _, _ in measured
            if ctx.video_pos.get(video_id))
        if measured and in_window >= max(1, len(measured) // 2):
            audit["recency"] = {
                "verdict": "pass",
                "detail": f"the basket stands at stage "
                          f"{b.get('stage')}; {in_window} of "
                          f"{len(measured)} measured member videos "
                          f"sit in their channels' latest uploads "
                          f"windows"}
        else:
            audit["recency"] = {
                "verdict": "fail",
                "detail": "too few measured member videos sit in "
                          "their channels' latest uploads windows"}
        if len(measured) >= 3 and sum_med > 0 and live_count >= 3:
            audit["live_speed"] = {
                "verdict": "pass",
                "detail": f"{len(measured)} member videos carry "
                          f"real hourly series; combined reference "
                          f"pace {fmt(sum_med)} views a day"}
        else:
            audit["live_speed"] = {
                "verdict": "fail",
                "detail": f"only {len(measured)} member "
                          f"video{'s' if len(measured) != 1 else ''} "
                          f"carry a series at the "
                          f"{BASKET_MIN_POINTS} point bar and "
                          f"{live_count} of them are moving"}
        if line is None:
            for key in ("reachable_line", "doubt"):
                audit[key] = {"verdict": "fail",
                              "detail": "no combined measured pace "
                                        "exists, so no line could "
                                        "be set"}
            arith = None
        else:
            required = (line - combined_now) / days_left
            arith = {"combined_views_now": combined_now,
                     "measured_videos": len(measured),
                     "line": line,
                     "views_needed": line - combined_now,
                     "days_left": round(days_left, 2),
                     "required_per_day": round(required, 1),
                     "combined_pace_min_per_day": round(sum_min, 1),
                     "combined_pace_reference_per_day":
                         round(sum_med, 1),
                     "combined_pace_max_per_day": round(sum_max, 1)}
            if required > 1.8 * sum_max:
                audit["reachable_line"] = {
                    "verdict": "fail",
                    "detail": f"fantasy: the line needs "
                              f"{fmt(required)} views a day "
                              f"against a fastest combined measured "
                              f"pace of {fmt(sum_max)} a day"}
            elif required < 0.35 * sum_min:
                audit["reachable_line"] = {
                    "verdict": "fail",
                    "detail": f"already decided: the line needs "
                              f"only {fmt(required)} views a day "
                              f"against a slowest combined measured "
                              f"pace of {fmt(sum_min)} a day"}
            else:
                audit["reachable_line"] = {
                    "verdict": "pass",
                    "detail": f"the line needs "
                              f"{fmt(line - combined_now)} more "
                              f"views in {days_left:.1f} days, "
                              f"{fmt(required)} a day, inside the "
                              f"combined measured band of "
                              f"{fmt(sum_min)} to {fmt(sum_max)} "
                              f"a day"}
            if required < 0.4 * sum_min:
                audit["doubt"] = {
                    "verdict": "fail",
                    "detail": "every combined measured pace clears "
                              "the line with room"}
            elif required > 1.6 * sum_max:
                audit["doubt"] = {
                    "verdict": "fail",
                    "detail": "every combined measured pace "
                              "misses the line"}
            else:
                audit["doubt"] = {
                    "verdict": "pass",
                    "detail": f"the required pace of "
                              f"{fmt(required)} a day sits inside "
                              f"the combined measured band; the "
                              f"basket clears it if its current "
                              f"push holds and misses if the push "
                              f"fades"}
        drafts.append({
            "shape": "format_basket",
            "status": verdict_status(audit),
            "question": (
                f"Will the {len(measured)} hourly watched "
                f"video{'s' if len(measured) != 1 else ''} "
                f"of the {b.get('name')} "
                f"{'basket' if (b.get('name') or '').startswith('The ') else 'format basket'} hold "
                f"{fmt(line) if line else 'an unset'} combined "
                f"views by {date_text(deadline_ts)}?"),
            "subject": {"type": "format_basket",
                        "basket_id": b.get("id"),
                        "basket": b.get("name"),
                        "stage": b.get("stage"),
                        "channel_count": b.get("channel_count")},
            "videos": per_video,
            "current": {"combined_views": combined_now,
                        "measured_videos": len(measured)},
            "line": line,
            "deadline": {"date": date_text(deadline_ts),
                         "ts": deadline_ts, "timezone": "WAT"},
            "line_arithmetic": arith,
            "audit": audit,
            "failing_rules": failing_rules(audit),
            "notes": [
                "This draft prices the basket's hourly watched "
                "videos only, named in the draft, not the basket's "
                "full catalogue sum, because a market may only "
                "settle on data the engine actually collects.",
                horizon_note + "."],
        })
    return drafts


def shape_head_to_head(ctx, used):
    drafts = []
    groups = sorted(
        ctx.formats.get("groups", []),
        key=lambda g: (0 if (g.get("stage") or "").lower()
                        in ("spread", "wave") else 1,
                       -(g.get("channel_count") or 0)))
    now_ts = ctx.now_ts
    start = (datetime.fromtimestamp(now_ts, WAT).replace(
        hour=0, minute=0, second=0, microsecond=0)
        + timedelta(days=1))
    end = start + timedelta(days=H2H_WINDOW_DAYS)
    end_ts = int(end.timestamp()) - 1
    for g in groups:
        if len(drafts) >= H2H_CAP:
            break
        member_ids = [c.get("channel_id")
                      for c in g.get("channels", [])]
        cands = []
        for cid in member_ids:
            row = ctx.chan_rows.get(cid)
            if not row:
                continue
            best = None
            for v in row.get("videos", []):
                s = ctx.series(v.get("video_id"))
                if s.n >= BASKET_MIN_POINTS:
                    paces = s.paces()
                    band = pace_band(paces)
                    _, ref = reference_pace(paces)
                    if band and ref and ref["per_day"] > 0:
                        cand = (ref["per_day"], cid, v, s, band)
                        if best is None or cand[0] > best[0]:
                            best = cand
            if best:
                cands.append(best)
        cands.sort(key=lambda x: -x[0])
        paired = False
        for i in range(len(cands)):
            if paired:
                break
            for j in range(i + 1, len(cands)):
                a, b = cands[i], cands[j]
                ratio = a[0] / b[0] if b[0] else None
                if ratio is None or ratio > 2.5:
                    continue
                pair_ids = frozenset(
                    [a[2].get("video_id"), b[2].get("video_id")])
                if pair_ids in ctx.live_pairs:
                    continue
                if (a[2].get("video_id") in used
                        or b[2].get("video_id") in used):
                    continue
                used.add(a[2].get("video_id"))
                used.add(b[2].get("video_id"))
                drafts.append(build_h2h(ctx, g, a, b, start, end_ts))
                paired = True
                break
    return drafts


def build_h2h(ctx, g, a, b, start_dt, end_ts):
    now_ts = ctx.now_ts
    sides = []
    for pace_ref, cid, v, s, band in (a, b):
        paces = s.paces()
        ref_label, _ = reference_pace(paces)
        sides.append({
            "channel_id": cid, "channel": ctx.channel_name(cid),
            "video_id": v.get("video_id"), "title": v.get("title"),
            "views": s.latest[1], "points": s.n,
            "pace_6h": (round(paces["pace_6h"]["per_day"], 1)
                        if "pace_6h" in paces else None),
            "pace_per_day": round(pace_ref, 1),
            "pace_window": ref_label,
            "pace_min_per_day": round(band["min"], 1),
            "pace_max_per_day": round(band["max"], 1),
            "position_in_latest_window":
                ctx.video_pos.get(v.get("video_id"), (None,))[0],
            "_band": band, "_series": s})
    fast, slow = sides[0], sides[1]
    ratio = fast["pace_per_day"] / slow["pace_per_day"]
    days = H2H_WINDOW_DAYS
    arith = {
        "window_days": days,
        "faster": {"channel": fast["channel"],
                   "pace_per_day": fast["pace_per_day"],
                   "projected_gain": round(
                       fast["pace_per_day"] * days)},
        "slower": {"channel": slow["channel"],
                   "pace_per_day": slow["pace_per_day"],
                   "projected_gain": round(
                       slow["pace_per_day"] * days)},
        "pace_ratio": round(ratio, 2)}
    audit = {}
    if all(s["position_in_latest_window"] for s in sides):
        audit["recency"] = {
            "verdict": "pass",
            "detail": "both videos sit in their channels' latest "
                      "uploads windows"}
    else:
        audit["recency"] = {
            "verdict": "fail",
            "detail": "at least one video is missing from its "
                      "channel's latest uploads window"}
    fresh = all(
        (now_ts - s["_series"].latest[0]) <= FRESH_POINT_H * 3600
        and s["_band"]["median"] > 0 for s in sides)
    audit["live_speed"] = {
        "verdict": "pass" if fresh else "fail",
        "detail": (f"both videos carry live hourly series: "
                   f"{fast['channel']} at "
                   f"{fmt(fast['pace_per_day'])} views a day, "
                   f"{slow['channel']} at "
                   f"{fmt(slow['pace_per_day'])} a day"
                   if fresh else
                   "at least one video's series is stale or flat")}
    if ratio <= 2.85:
        audit["reachable_line"] = {
            "verdict": "pass",
            "detail": f"the contest itself is the line: the "
                      f"faster video's reference pace is "
                      f"{ratio:.2f}x the slower one's, inside the "
                      f"2.85x bar where a week is still a contest"}
    else:
        audit["reachable_line"] = {
            "verdict": "fail",
            "detail": f"a walkover, not a contest: the faster "
                      f"video's median pace is {ratio:.2f}x the "
                      f"slower one's"}
    trend_note = ""
    fp, sp = fast["_series"].paces(), slow["_series"].paces()
    if "pace_6h" in fp and "pace_6h" in sp:
        if (sp["pace_6h"]["per_day"] > fp["pace_6h"]["per_day"]):
            trend_note = ("; on the last 6 hours the slower "
                          "video is actually moving faster")
    if ratio <= 2.2 or trend_note:
        audit["doubt"] = {
            "verdict": "pass",
            "detail": f"over a {days} day window either shape can "
                      f"win: the surge holds, or it fades and the "
                      f"steady video takes it{trend_note}"}
    else:
        audit["doubt"] = {
            "verdict": "fail",
            "detail": f"the faster video leads on pace by "
                      f"{ratio:.2f}x with no trend evidence the "
                      f"gap closes inside a week"}
    for s in sides:
        del s["_band"], s["_series"]
    notes = ["YES when the first named video's gain across "
             "the window is strictly greater, NO otherwise, "
             "the W2 settlement shape."]
    live_sides = [s["channel"] for s in sides
                  if s["video_id"] in ctx.live_video_ids]
    if live_sides:
        notes.append(
            "Disclosure: " + " and ".join(live_sides) +
            " already feature in a live market on another "
            "question; this draft is a different question on "
            "the same video, and Bami's ruling decides whether "
            "both should stand.")
    return {
        "shape": "head_to_head",
        "status": verdict_status(audit),
        "question": (
            f"Will the {fast['channel']} video "
            f"\"{fast['title']}\" gain more views than the "
            f"{slow['channel']} video \"{slow['title']}\" between "
            f"{start_dt.strftime('%B %-d')} and "
            f"{date_text(end_ts)}?"),
        "subject": {"type": "format_group",
                    "format": g.get("label"),
                    "format_key": g.get("key"),
                    "format_stage": g.get("stage")},
        "videos": sides,
        "line": None,
        "window": {"start": start_dt.strftime("%Y-%m-%d"),
                   "end": date_text(end_ts),
                   "end_ts": end_ts, "timezone": "WAT"},
        "line_arithmetic": arith,
        "audit": audit,
        "failing_rules": failing_rules(audit),
        "notes": notes,
    }


# ---------------------------------------------------------------- run

def run_all():
    now = datetime.now(timezone.utc)
    now_ts = int(now.timestamp())
    stamp = now.strftime("%Y-%m-%d")
    DATA.mkdir(exist_ok=True)
    ctx = Context(now_ts)

    used = set()
    skipped = []
    drafts = []
    drafts += shape_next_upload(ctx, used, skipped)
    drafts += shape_breakout(ctx, used, skipped)
    drafts += shape_basket(ctx)
    drafts += shape_head_to_head(ctx, used)
    for i, d in enumerate(drafts, 1):
        d["id"] = f"D{i}"
        ordered = {"id": d.pop("id"), **d}
        drafts[i - 1] = ordered

    passed = [d for d in drafts if d["status"] == "DRAFT"]
    rejected = [d for d in drafts if d["status"] == "REJECTED"]
    by_shape = {}
    for d in drafts:
        by_shape.setdefault(d["shape"], {"draft": 0, "rejected": 0})
        by_shape[d["shape"]][
            "draft" if d["status"] == "DRAFT" else "rejected"] += 1
    fail_counts = {}
    for d in rejected:
        for r in d["failing_rules"]:
            fail_counts[r] = fail_counts.get(r, 0) + 1

    out = {
        "generated_at": now.isoformat(),
        "method": {
            "definition": "markets drafted by the engine from "
                          "winning formats and outliers, audited "
                          "against the four standing rules, waiting "
                          "for Bami's ruling; nothing on chain, "
                          "nothing published",
            "sources": {
                "stages-latest.json":
                    ctx.stages.get("generated_at"),
                "formats-latest.json":
                    ctx.formats.get("generated_at"),
                "niches-latest.json":
                    ctx.niches.get("generated_at"),
                "velocity_generated_at":
                    ctx.velocity.get("generatedAt"),
                "history_store": "data/video-history.jsonl",
                "live_markets_file": "../hackathon/markets.json",
            },
            "line_method": "current count plus the reference "
                           "pace over the window (the longest "
                           "honest recent window, 24h first), "
                           "rounded to a clean figure (5,000 "
                           "steps under a million, 25,000 above); "
                           "every pace is the median of the per "
                           "interval rates in its window, so one "
                           "snapshot spacing jump cannot set a "
                           "line",
            "audit_rules": {
                "recency": "the video sits in its channel's "
                           "latest uploads window; where it was "
                           "already large at its first recorded "
                           "point the draft states its true age "
                           "cannot be established",
                "live_speed": f"at least {MIN_SERIES_POINTS} "
                              f"recorded points spanning at "
                              f"least {MIN_SERIES_SPAN_H}h, "
                              f"latest point inside "
                              f"{FRESH_POINT_H}h, positive "
                              f"measured pace, headline cross "
                              f"checked against the series",
                "reachable_line": "required pace inside 0.35x "
                                  "the slowest to 1.8x the "
                                  "fastest measured pace",
                "doubt": "required pace inside 0.4x the "
                         "slowest to 1.6x the fastest measured "
                         "pace",
            },
        },
        "counts": {"drafts_total": len(drafts),
                   "passed": len(passed),
                   "rejected": len(rejected),
                   "by_shape": by_shape,
                   "rejections_by_rule": fail_counts,
                   "skipped": len(skipped)},
        "skipped": skipped,
        "drafts": drafts,
    }
    with open(DATA / "market-drafts-latest.json", "w") as fh:
        json.dump(out, fh, indent=1)

    lines = [
        "",
        f"## Market factory {stamp}",
        "",
        f"- Drafts produced: {len(drafts)} ({len(passed)} passed "
        f"the audit whole, {len(rejected)} rejected). "
        f"By shape: " + ", ".join(
            f"{k} {v['draft']} draft / {v['rejected']} rejected"
            for k, v in sorted(by_shape.items())),
    ]
    if fail_counts:
        lines.append(
            "- Rejections by rule: " + ", ".join(
                f"{k} {v}" for k, v in sorted(fail_counts.items())))
    lines.append(
        f"- Skipped before drafting: {len(skipped)} (already live, "
        f"not tracked, not eligible, or over the run cap); the "
        f"full list sits in market-drafts-latest.json")
    lines += ["", "### Drafts that passed the audit", ""]
    if passed:
        for d in passed:
            lines.append(f"- {d['question']}")
    else:
        lines.append("- none this run")
    lines += ["", "### Rejected drafts, with the failing rule", ""]
    if rejected:
        for d in rejected:
            lines.append(
                f"- [{d['shape']}] {d['question']} "
                f"REJECTED on: {', '.join(d['failing_rules'])}")
    else:
        lines.append("- none this run")
    lines += [
        "",
        "- Honest limits: the factory drafts only where an hourly "
        "series exists. The hourly watch covers the board's top "
        "videos, the basket members, new uploads and birth finds, "
        "so most radar pool outliers carry no series and their "
        "drafts are rejected on live speed until they are watched. "
        "Fresh format signals (how question, question title) "
        "feed the head to head and breakout shapes today; a "
        "format births a basket draft only at Spread or above.",
        "",
    ]
    with open(DATA / "radar-log.md", "a") as fh:
        fh.write("\n".join(lines))

    print(f"market drafts written: {len(drafts)} total, "
          f"{len(passed)} passed, {len(rejected)} rejected, "
          f"by shape {by_shape}, rejections by rule {fail_counts}, "
          f"skipped {len(skipped)}")
    return out


def main():
    run_all()
    return 0


if __name__ == "__main__":
    sys.exit(main())
