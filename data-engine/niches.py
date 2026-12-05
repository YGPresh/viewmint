#!/usr/bin/env python3
"""ViewMint niche layer (engine only, nothing public facing).

A niche is a territory: one audited category family crossed with one
title skeleton format cluster. Channels live inside formats, formats
live inside niches, and niches are the ground the market watches from
above. This module builds niches only from what the engine already
holds, no new pulls:

  data/stages-latest.json    the scored universe, 152 channels with
                             per video views, ratios, stages, outlier
                             flags and first seen stamps
  data/formats-latest.json   the format groups (skeleton and house
                             pattern clusters) the niches cross with
  data/radar-candidates.json already inside the stages radar pool
  data/cohort.json           already inside the stages cohort pool
  data/birth-watch.json      the light patrol finds; any channel the
                             stages pools missed joins the universe
                             from its spark videos
  data/video-history.jsonl   measured view points, for honest gains
  data/snapshot-*.json and data/cohort-snapshot-*.json
                             daily channel snapshots, for consistency

Categories come only from the audited families the stages rows carry
(description plus latest titles, never the channel name). Channels
still Unclassified form no niche until they are classified.

THE SCORE, four parts, each 0 to 100, arithmetic written into the
output so anyone can audit it. Transparent parts, never one magic
number:

  DEMAND      combined recent views of the niche's own videos plus
              the gains measured in the history store, log scaled
              against the strongest niche of the run.
  FRESHNESS   copycat spread counted from our own records: distinct
              member channels whose first video on the niche's
              skeleton carries a first seen stamp, weighted by how
              recent the adoption is. TubeGen's freshness is a live
              search sample of about twenty results at score time;
              ours counts every adoption the first seen clock has
              ever recorded, which is the stronger evidence. Honest
              limit: the clock began 2026-12-02, so today every
              adoption is young and the recency weights barely bite;
              they will separate niches as the clock ages. Radar pool
              videos carry no clock stamp, so radar only members
              cannot add freshness until they enter a stamped pool.
  CONSISTENCY share of member channel days at health 1.0 or above
              across the daily snapshots. Upload regularity is NOT
              honestly measurable here (the flat extraction returns
              no upload dates), so consistency rests on health
              persistence alone and says so. Where too few members
              carry snapshot history, the part reads Building.
  MONEY       INTERNAL ONLY. A rough RPM band per family from public
              ranges, an estimate, never measured. Bami's ruling:
              RPM never appears on public coin pages. The band lives
              in this file under score.money.internal_estimate,
              clearly marked, and must be stripped before any use of
              this file toward the site.

VALIDATION GATE (TubeGen's lesson, our law): a niche is Proven only
when 3 or more unrelated channels each show a fresh outlier, a video
at 3x or more over its own channel's average, on the niche's skeleton
inside the recent window. Otherwise it is Forming. No niche is
crowned on one lucky video, and outlier videos with no first seen
stamp are reported but never counted toward the gate.

PRESET RECIPES are data: named lists of channel IDs over our own
fields, each with its recipe written beside it.

Outputs:
  data/niches-latest.json    niches with members, score parts, gate
                             labels, and the preset recipes
  data/radar-log.md          one dated niche section appended per run

radar.py calls run_all() after stages, wrapped so a failure here
never fails the sweep. Standalone:
  ~/workspace/tools/venv/bin/python niches.py
"""
import json
import math
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))

from radar import FORMAT_PATTERNS  # noqa: E402
from stages import OUTLIER_RATIO, skeleton  # noqa: E402

MIN_NICHE_CHANNELS = 2     # mirrors format_groups: a shape needs company
HEALTH_BAR = 1.0           # the house health line, metrics.py's own
GATE_OUTLIER_CHANNELS = 3  # the validation gate: 3 unrelated channels
FRESH_WINDOW_DAYS = 14     # "fresh" for gate outliers, by the clock
RECENT_ADOPT_DAYS = 7      # adoption window for freshness and recipes
SMALL_MAX_SUBS = 50_000    # TubeGen's recipe cap, kept as our own bar
QUIET_HEALTH = 1.5
QUIET_MAX_SUBS = 100_000

# Rough public RPM ranges per family, dollars per thousand monetised
# views. Estimates from published niche roundups, never measured by
# this engine. INTERNAL ONLY, see the module docstring.
FAMILY_RPM_USD = {
    "AI & Tech": (10, 22),
    "True Crime & Mystery": (6, 14),
    "Gaming & Culture": (3, 7),
    "Nature & Auto": (5, 11),
    "Business": (12, 25),
    "History": (6, 13),
    "Sports Stories": (5, 11),
    "Celebrity & Entertainment": (3, 7),
    "Space & Science": (8, 16),
    "Stories & Narration": (3, 7),
}


def load_json(path, default):
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text())
    except json.JSONDecodeError:
        return default


def slug(text):
    out = []
    for ch in text.lower():
        out.append(ch if ch.isalnum() else "-")
    return "".join(out).strip("-").replace("--", "-")


# ------------------------------------------------------------------
# Universe: stages rows, plus birth watch channels the pools missed
# ------------------------------------------------------------------

def load_universe():
    stages = load_json(DATA / "stages-latest.json", {})
    rows = {}
    for r in stages.get("channels", []):
        if r.get("channel_id"):
            rows[r["channel_id"]] = r
    birth = load_json(DATA / "birth-watch.json", {})
    added = 0
    for ch in birth.get("channels", []):
        cid = ch.get("channel_id")
        if not cid or cid in rows:
            continue
        videos = []
        for v in ch.get("spark_videos", []):
            videos.append({
                "video_id": v.get("video_id"),
                "title": v.get("title"),
                "views": v.get("views"),
                "ratio_subs": v.get("ratio_subs"),
                "ratio_avg": v.get("ratio_avg"),
                "speed": v.get("speed"),
                "stage": v.get("stage"),
                "outlier": bool(v.get("ratio_avg")
                                and v["ratio_avg"] >= OUTLIER_RATIO),
                "first_seen": v.get("first_seen"),
            })
        rows[cid] = {
            "channel_id": cid,
            "name": ch.get("name"),
            "source": "birth",
            "category": ch.get("category"),
            "subscribers": ch.get("subscribers"),
            "avg_views": None,
            "stage": None,
            "videos": videos,
        }
        added += 1
    return stages, rows, added


def row_health(row):
    subs, avg = row.get("subscribers"), row.get("avg_views")
    if subs and avg:
        return round(avg / subs, 3)
    return None


def group_keys_for(title):
    """The format group keys a title belongs to, computed with the
    exact functions stages used to build the groups."""
    keys = []
    skel = skeleton(title)
    if skel:
        keys.append(f"skeleton:{skel}")
    low = (title or "").lower()
    for label, test in FORMAT_PATTERNS:
        if test(low):
            keys.append(f"pattern:{label}")
    return keys


# ------------------------------------------------------------------
# Measured gains and snapshot health (consistency)
# ------------------------------------------------------------------

def load_video_gains():
    """video_id -> (points, gain) from the history store. A gain is
    only ever last minus first of real recorded points."""
    points = defaultdict(list)
    path = DATA / "video-history.jsonl"
    if path.exists():
        for line in path.read_text().splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
            except json.JSONDecodeError:
                continue
            if rec.get("video_id") and isinstance(rec.get("views"), int):
                points[rec["video_id"]].append((rec.get("ts") or 0,
                                                rec["views"]))
    gains = {}
    for vid, pts in points.items():
        if len(pts) >= 2:
            pts.sort()
            gains[vid] = pts[-1][1] - pts[0][1]
    return gains


def load_snapshot_health():
    """channel_id -> {date: health} from the daily snapshot files.
    Health per day is the house formula: mean views of the latest 8
    videos over that day's subscriber count."""
    health = defaultdict(dict)
    files = sorted(DATA.glob("snapshot-*.json")) + \
        sorted(DATA.glob("cohort-snapshot-*.json"))
    for path in files:
        entries = load_json(path, [])
        if not isinstance(entries, list):
            continue
        for e in entries:
            cid, subs = e.get("channel_id"), e.get("subscribers")
            if not cid or not subs:
                continue
            views = [v.get("views") for v in
                     (e.get("latest_videos") or [])[:8]
                     if isinstance(v.get("views"), int)]
            if not views:
                continue
            day = e.get("date") or path.stem.rsplit("-", 1)[-1]
            health[cid][day] = (sum(views) / len(views)) / subs
    return health, len(files)


# ------------------------------------------------------------------
# Niche construction and scoring
# ------------------------------------------------------------------

def adoption_weight(age_days):
    if age_days <= 2:
        return 1.0
    if age_days <= RECENT_ADOPT_DAYS:
        return 0.6
    return 0.3


def build_niches(rows, gains, snap_health, now_ts):
    formats = load_json(DATA / "formats-latest.json", {})
    groups = formats.get("groups", [])
    niches = []
    crossings = 0
    below_bar = 0
    unclassified_skipped = 0
    members_missing = 0
    for g in groups:
        by_cat = defaultdict(list)
        for c in g.get("channels", []):
            row = rows.get(c["channel_id"])
            if row is None:
                members_missing += 1
                continue
            cat = row.get("category")
            if not cat or cat == "Unclassified":
                unclassified_skipped += 1
                continue
            by_cat[cat].append(row)
        for cat, members in by_cat.items():
            crossings += 1
            if len(members) < MIN_NICHE_CHANNELS:
                below_bar += 1
                continue
            niches.append(score_niche(g, cat, members, gains,
                                      snap_health, now_ts))
    return niches, {
        "groups_considered": len(groups),
        "crossings_considered": crossings,
        "crossings_below_bar": below_bar,
        "unclassified_memberships_skipped": unclassified_skipped,
        "group_members_missing_from_universe": members_missing,
    }


def score_niche(group, category, members, gains, snap_health, now_ts):
    key = group["key"]
    recent_views = 0
    measured_gain = 0
    gain_videos = 0
    adopters = {}          # channel_id -> earliest first_seen in niche
    gate_channels = {}     # channel_id -> [outlier titles]
    undated_outliers = {}  # channel_id -> [outlier titles]
    examples = []
    for row in members:
        for v in row.get("videos", []):
            if key not in group_keys_for(v.get("title")):
                continue
            if isinstance(v.get("views"), int):
                recent_views += v["views"]
            vid = v.get("video_id")
            if vid and vid in gains:
                measured_gain += gains[vid]
                gain_videos += 1
            fs = v.get("first_seen")
            if fs:
                prev = adopters.get(row["channel_id"])
                if prev is None or fs < prev:
                    adopters[row["channel_id"]] = fs
            if v.get("outlier") and (v.get("ratio_avg") or 0) \
                    >= OUTLIER_RATIO:
                if fs and (now_ts - fs) <= FRESH_WINDOW_DAYS * 86400:
                    gate_channels.setdefault(
                        row["channel_id"], []).append(v.get("title"))
                elif not fs:
                    undated_outliers.setdefault(
                        row["channel_id"], []).append(v.get("title"))
            if len(examples) < 3 and v.get("title"):
                examples.append(v["title"])

    # Freshness: weighted adoption over the first seen clock.
    fresh_raw = 0.0
    adopt_recent = 0
    for fs in adopters.values():
        age_days = max(0.0, (now_ts - fs) / 86400)
        fresh_raw += adoption_weight(age_days)
        if age_days <= RECENT_ADOPT_DAYS:
            adopt_recent += 1

    # Consistency: health persistence across the daily snapshots.
    days_scored = 0
    days_healthy = 0
    members_with_history = 0
    for row in members:
        days = snap_health.get(row["channel_id"], {})
        if days:
            members_with_history += 1
        for h in days.values():
            days_scored += 1
            if h >= HEALTH_BAR:
                days_healthy += 1
    if members_with_history >= max(1, len(members) // 2) \
            and days_scored >= 4:
        consistency = {
            "status": "scored",
            "score": round(100 * days_healthy / days_scored),
            "days_scored": days_scored,
            "days_healthy": days_healthy,
            "members_with_history": members_with_history,
            "formula": "100 * member channel days at health >= 1.0 "
                       "/ member channel days scored, across the "
                       "daily snapshots",
            "upload_regularity": "not measurable: the flat "
                                 "extraction returns no upload "
                                 "dates, so no regularity figure "
                                 "is invented",
        }
    else:
        consistency = {
            "status": "building",
            "score": None,
            "days_scored": days_scored,
            "days_healthy": days_healthy,
            "members_with_history": members_with_history,
            "formula": "held as Building until at least half the "
                       "member channels carry snapshot history and "
                       "at least 4 channel days are scored",
            "upload_regularity": "not measurable: the flat "
                                 "extraction returns no upload "
                                 "dates, so no regularity figure "
                                 "is invented",
        }

    band = FAMILY_RPM_USD.get(category)
    money = {
        "status": "internal_only",
        "internal_only": True,
        "public": False,
        "internal_estimate": (
            {"rpm_band_usd": list(band),
             "basis": "rough public range for the family, an "
                      "estimate, never measured by this engine"}
            if band else
            {"rpm_band_usd": None,
             "basis": "no honest public band held for this family"}),
    }

    gate = "proven" if len(gate_channels) >= GATE_OUTLIER_CHANNELS \
        else "forming"
    return {
        "id": slug(category) + "--" + slug(group["label"]),
        "name": f"{category} × {group['label']}",
        "category": category,
        "format": {"key": key, "label": group["label"],
                   "kind": group["kind"],
                   "format_stage": group.get("stage")},
        "gate": gate,
        "gate_detail": {
            "rule": f"{GATE_OUTLIER_CHANNELS} or more unrelated "
                    f"channels, each with a fresh outlier at "
                    f"{OUTLIER_RATIO}x or more over its own average "
                    f"on this skeleton, first seen inside "
                    f"{FRESH_WINDOW_DAYS} days",
            "fresh_outlier_channels": len(gate_channels),
            "channels": sorted(
                (rows_name(members, cid), titles)
                for cid, titles in gate_channels.items()),
            "undated_outlier_channels_not_counted":
                len(undated_outliers),
        },
        "members": [
            {"channel_id": r["channel_id"], "name": r["name"],
             "source": r.get("source"),
             "subscribers": r.get("subscribers"),
             "health": row_health(r)}
            for r in sorted(members, key=lambda r: r["name"] or "")
        ],
        "member_count": len(members),
        "combined_recent_views": recent_views,
        "measured_gain": measured_gain,
        "gain_videos_measured": gain_videos,
        "adopters": len(adopters),
        "adopters_recent": adopt_recent,
        "score": {
            "demand": {
                "status": "scored",
                "score": None,  # filled after normalisation
                "raw": recent_views + max(0, measured_gain),
                "recent_views": recent_views,
                "measured_gain": measured_gain,
                "gain_videos_measured": gain_videos,
                "formula": "raw = combined recent views of the "
                           "niche's videos + measured gains from "
                           "the history store (floored at 0); score "
                           "= round(100 * log10(1 + raw) / log10(1 "
                           "+ strongest niche raw this run))",
            },
            "freshness": {
                "status": "scored",
                "score": None,  # filled after normalisation
                "raw": round(fresh_raw, 2),
                "adopters": len(adopters),
                "adopters_recent": adopt_recent,
                "formula": "raw = sum over adopting channels of "
                           "the recency weight of their first video "
                           "on this skeleton (1.0 inside 2 days, "
                           "0.6 inside 7, 0.3 older), counted from "
                           "the first seen clock over the whole "
                           "tracked history, not a live sample; "
                           "score = round(100 * raw / strongest "
                           "niche raw this run)",
            },
            "consistency": consistency,
            "money": money,
        },
        "examples": examples,
        "_adopters": adopters,
    }


def rows_name(members, cid):
    for r in members:
        if r["channel_id"] == cid:
            return r["name"]
    return cid


def normalise(niches):
    max_demand = max((n["score"]["demand"]["raw"] for n in niches),
                     default=0)
    max_fresh = max((n["score"]["freshness"]["raw"] for n in niches),
                    default=0)
    for n in niches:
        d = n["score"]["demand"]
        d["score"] = round(100 * math.log10(1 + d["raw"])
                           / math.log10(1 + max_demand)) \
            if max_demand else 0
        f = n["score"]["freshness"]
        f["score"] = round(100 * f["raw"] / max_fresh) \
            if max_fresh else 0
    rank = {"proven": 0, "forming": 1}
    niches.sort(key=lambda n: (rank[n["gate"]],
                               -n["score"]["demand"]["raw"]))
    return niches


# ------------------------------------------------------------------
# Preset recipes
# ------------------------------------------------------------------

def build_recipes(rows, niches, now_ts):
    small, climbers, quiet = [], [], []
    for row in rows.values():
        health = row_health(row)
        subs = row.get("subscribers")
        first_seens = [v["first_seen"] for v in row.get("videos", [])
                       if v.get("first_seen")]
        seen_recently = row.get("source") == "birth" or (
            first_seens
            and (now_ts - max(first_seens)) <= RECENT_ADOPT_DAYS * 86400)
        if subs and subs < SMALL_MAX_SUBS and health \
                and health > 1 and seen_recently:
            small.append(row["channel_id"])
        if row.get("stage") == "climb":
            climbers.append(row["channel_id"])
        has_outlier = any(v.get("outlier")
                          for v in row.get("videos", []))
        if subs and subs < QUIET_MAX_SUBS and health \
                and health >= QUIET_HEALTH \
                and not row.get("stage") and not has_outlier:
            quiet.append(row["channel_id"])

    spread_groups = {}
    for n in niches:
        recent = [cid for cid, fs in n["_adopters"].items()
                  if (now_ts - fs) <= RECENT_ADOPT_DAYS * 86400]
        if len(recent) >= 2:
            slot = spread_groups.setdefault(
                n["format"]["key"],
                {"label": n["format"]["label"], "channels": set()})
            slot["channels"].update(recent)
    spread_ids = set()
    for slot in spread_groups.values():
        spread_ids.update(slot["channels"])

    return [
        {
            "name": "Small and Travelling",
            "recipe": "subscribers under 50,000, ratio (average "
                      "views over subscribers) above 1, and seen "
                      "recently: a video first seen inside 7 days, "
                      "or found by the birth watch",
            "channel_ids": sorted(small),
            "count": len(small),
        },
        {
            "name": "Climbers",
            "recipe": "channel stage is Climb on the locked ladder "
                      "in the latest stages run",
            "channel_ids": sorted(climbers),
            "count": len(climbers),
        },
        {
            "name": "Spread Watch",
            "recipe": "adopters of a skeleton that gained 2 or more "
                      "new adopting channels inside 7 days, by the "
                      "first seen clock",
            "channel_ids": sorted(spread_ids),
            "count": len(spread_ids),
            "detail": [
                {"format": slot["label"],
                 "new_adopters": len(slot["channels"])}
                for slot in sorted(
                    spread_groups.values(),
                    key=lambda s: -len(s["channels"]))],
        },
        {
            "name": "Quiet Travellers",
            "recipe": "health at or above 1.5 on under 100,000 "
                      "subscribers, with no ladder stage and no "
                      "outlier video yet: travelling hard before "
                      "any breakout is flagged",
            "channel_ids": sorted(quiet),
            "count": len(quiet),
        },
    ]


# ------------------------------------------------------------------
# Main run
# ------------------------------------------------------------------

def run_all():
    now = datetime.now(timezone.utc)
    now_ts = int(now.timestamp())
    stamp = now.strftime("%Y-%m-%d")
    DATA.mkdir(exist_ok=True)

    stages, rows, birth_added = load_universe()
    gains = load_video_gains()
    snap_health, snap_files = load_snapshot_health()
    niches, coverage = build_niches(rows, gains, snap_health, now_ts)
    niches = normalise(niches)
    recipes = build_recipes(rows, niches, now_ts)
    for n in niches:
        del n["_adopters"]

    proven = [n for n in niches if n["gate"] == "proven"]
    forming = [n for n in niches if n["gate"] == "forming"]
    building = [n for n in niches
                if n["score"]["consistency"]["status"] == "building"]
    clock_stamps = [v["first_seen"] for r in rows.values()
                    for v in r.get("videos", []) if v.get("first_seen")]
    clock_start = min(clock_stamps) if clock_stamps else None

    out = {
        "generated_at": now.isoformat(),
        "method": {
            "definition": "a niche is one audited category family "
                          "crossed with one title skeleton format "
                          "cluster, with 2 or more member channels",
            "sources": {
                "stages-latest.json": stages.get("generated_at"),
                "formats-latest.json": load_json(
                    DATA / "formats-latest.json", {}).get(
                    "generated_at"),
                "birth_watch_channels_added": birth_added,
                "snapshot_files_read": snap_files,
                "history_store": "data/video-history.jsonl",
            },
            "gate_rule": f"Proven needs {GATE_OUTLIER_CHANNELS} or "
                         f"more unrelated channels with a fresh "
                         f"outlier at {OUTLIER_RATIO}x or more over "
                         f"their own average on the niche's "
                         f"skeleton, first seen inside "
                         f"{FRESH_WINDOW_DAYS} days; everything "
                         f"else is Forming",
            "freshness_basis": "copycat spread counted from the "
                               "first seen clock over the whole "
                               "tracked history, not a live search "
                               "sample",
            "first_seen_clock_start": clock_start,
        },
        "internal_fields_warning": "score.money is INTERNAL ONLY: a "
                                   "rough public RPM estimate, never "
                                   "measured, and per Bami's ruling "
                                   "it must never reach a public "
                                   "page. Strip it before any use "
                                   "of this file toward the site.",
        "counts": {
            "niches": len(niches),
            "proven": len(proven),
            "forming": len(forming),
            "consistency_building": len(building),
            **coverage,
        },
        "niches": niches,
        "recipes": recipes,
    }
    (DATA / "niches-latest.json").write_text(json.dumps(out, indent=1))

    lines = [
        f"\n## Niche layer {stamp}",
        "",
        f"- Niches built: {len(niches)} from "
        f"{coverage['groups_considered']} format groups crossed "
        f"with the audited families "
        f"({coverage['crossings_considered']} crossings, "
        f"{coverage['crossings_below_bar']} below the "
        f"{MIN_NICHE_CHANNELS} channel bar)",
        f"- Proven: {len(proven)}. Forming: {len(forming)}. "
        f"Consistency still Building on {len(building)} niches "
        f"(snapshot history is days old, not weeks)",
        f"- Freshness counts adoptions over the whole first seen "
        f"clock (began "
        f"{datetime.fromtimestamp(clock_start, timezone.utc).strftime('%Y-%m-%d') if clock_start else 'unknown'}), "
        f"not a live search sample; radar pool videos carry no "
        f"clock stamp and cannot count toward the gate",
        "",
        "### Proven niches",
        "",
    ]
    if proven:
        for n in proven:
            s = n["score"]
            lines.append(
                f"- {n['name']}: {n['member_count']} channels, "
                f"demand {s['demand']['score']}, freshness "
                f"{s['freshness']['score']}, consistency "
                f"{s['consistency']['score'] if s['consistency']['score'] is not None else 'Building'}, "
                f"{n['gate_detail']['fresh_outlier_channels']} "
                f"channels with fresh outliers")
    else:
        lines.append("- none yet: no niche has 3 unrelated channels "
                     "with fresh outliers on one skeleton")
    lines += ["", "### Strongest forming niches", ""]
    for n in forming[:8]:
        s = n["score"]
        lines.append(
            f"- {n['name']}: {n['member_count']} channels, demand "
            f"{s['demand']['score']}, freshness "
            f"{s['freshness']['score']}, "
            f"{n['gate_detail']['fresh_outlier_channels']} of "
            f"{GATE_OUTLIER_CHANNELS} gate channels")
    lines += ["", "### Preset recipes", ""]
    for r in recipes:
        lines.append(f"- {r['name']}: {r['count']} channels")
    lines.append("")
    with open(DATA / "radar-log.md", "a") as fh:
        fh.write("\n".join(lines))

    print(f"niches written: {len(niches)} niches, {len(proven)} "
          f"proven, {len(forming)} forming, consistency building "
          f"on {len(building)}, recipes "
          f"{[r['count'] for r in recipes]}")
    return out


def main():
    run_all()
    return 0


if __name__ == "__main__":
    sys.exit(main())
