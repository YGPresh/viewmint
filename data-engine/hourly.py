#!/usr/bin/env python3
"""ViewMint hourly collector.

Checks the current view counts of a small watched set of videos and
appends one line per video to data/video-history.jsonl. The watched
set is the top video of the top 15 channels by health, plus the top
video of every channel carrying a breakout flag, plus the top video
of every board channel named as a member of a format basket by the
stage engine, capped at 25 videos, so the hourly touch on YouTube
stays gentle.

Run with --all to check the top video of every tracked channel
instead. That wider pass is the discovery net and runs at publish
time, every six hours, so a breakout starting on a lower ranked
channel is still caught the same day.

Run with --discover-new at publish time to look at every channel's
newest video. A video we have never counted before whose upload is
less than 48 hours old joins the new upload watch in
data/new-uploads.json and rides the hourly set for its first two
days, because that is where tomorrow's breakout is born.

The light birth patrol (birthwatch.py) writes its Spark finds to
data/birth-watch.json. Their spark videos ride this set for their
first 48 hours too, in a few dedicated slots above the cap of 25
(BIRTH_WATCH_SLOTS), because a birth caught between daily sweeps is
exactly the video whose first two days of speed must not be missed.

Every video carrying a live Predict market (hackathon/markets.json,
deadline still ahead) rides the set until its deadline too, in the
market watch below. A market settles on a recorded point at or after
its deadline, and a market video that is not its channel's top video
would otherwise age out of the new upload watch and leave the
market with no deciding point, as the D1 Crime Zone video did in
December 2026.

Run with the tools venv python:
  ~/workspace/tools/venv/bin/python hourly.py [--all] [--discover-new]
"""
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")
WATCH_CAP = 25
TOP_CHANNELS = 15
BIRTH_WATCH_SLOTS = 5
BIRTH_WATCH_WINDOW = 48 * 3600


def top_video_by_channel():
    snapshots = sorted(DATA.glob("snapshot-*.json"))
    snap = json.loads(snapshots[-1].read_text())
    out = {}
    for rec in snap:
        vids = [v for v in rec.get("latest_videos", []) if v.get("id") and isinstance(v.get("views"), int)]
        if vids:
            top = max(vids, key=lambda v: v["views"])
            out[rec["channel_id"]] = {"video_id": top["id"], "title": top.get("title", "")}
    return out


def basket_member_ids():
    """Channel ids named as members of a format basket in the stage
    engine output (data/formats-latest.json). Empty when the stage
    engine has not run or no basket exists yet."""
    ids = set()
    path = DATA / "formats-latest.json"
    if not path.exists():
        return ids
    try:
        data = json.loads(path.read_text())
    except Exception:
        return ids
    for b in data.get("baskets", []):
        for c in b.get("channels", []):
            if c.get("channel_id"):
                ids.add(c["channel_id"])
    return ids


def watched_set(all_channels=False):
    metrics = json.loads((DATA / "metrics-latest.json").read_text())
    tops = top_video_by_channel()
    channels = metrics.get("channels", [])
    picked = {}
    if all_channels:
        for cid, info in tops.items():
            picked[cid] = info
        return picked
    for c in channels[:TOP_CHANNELS]:
        cid = c["channel_id"]
        if cid in tops:
            picked[cid] = tops[cid]
    for c in channels:
        if "breakout_video" in (c.get("flags") or []):
            cid = c["channel_id"]
            if cid in tops:
                picked[cid] = tops[cid]
    # Format basket members (Radar v2): a basket is only as honest
    # as the speed under it, so the top video of every board channel
    # named in a basket joins the set here, inside the same cap
    # discipline below. Basket members off the board are not in the
    # snapshot this set is built from; they ride the daily cohort
    # collection instead.
    for cid in basket_member_ids():
        if cid in tops:
            picked[cid] = tops[cid]
    # Cap the hourly set, keeping health order. Active new uploads
    # are added by main on top of the cap for their first 48 hours.
    if len(picked) > WATCH_CAP:
        ordered = [c["channel_id"] for c in channels if c["channel_id"] in picked]
        picked = {cid: picked[cid] for cid in ordered[:WATCH_CAP]}
    return picked


def load_birth_watch():
    """Active Spark finds from the light birth patrol
    (data/birth-watch.json), oldest first seen first. Missing or
    unreadable file means an empty watch, never an error."""
    path = DATA / "birth-watch.json"
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text())
    except Exception:
        return []
    out = [e for e in data.get("channels", [])
           if e.get("channel_id") and e.get("top_video", {}).get("video_id")]
    out.sort(key=lambda e: e.get("first_seen", 0))
    return out


def birth_watch_work(now, already_picked):
    """Dedicated hourly slots for birth watch finds inside their
    first 48 hours: at most BIRTH_WATCH_SLOTS videos, on top of the
    capped set, skipping any video already being collected."""
    work = []
    for e in load_birth_watch():
        if len(work) >= BIRTH_WATCH_SLOTS:
            break
        if now - e.get("first_seen", 0) > BIRTH_WATCH_WINDOW:
            continue
        tv = e["top_video"]
        if tv["video_id"] in already_picked:
            continue
        already_picked.add(tv["video_id"])
        work.append((e["channel_id"], {"video_id": tv["video_id"],
                                        "title": tv.get("title", "")}))
    return work


def video_channel_map():
    """Video id to channel id from the latest daily snapshot, used
    to stamp market watch points with the channel that owns the
    video (a basket market names no single channel)."""
    snapshots = sorted(DATA.glob("snapshot-*.json"))
    if not snapshots:
        return {}
    snap = json.loads(snapshots[-1].read_text())
    out = {}
    for rec in snap:
        for v in rec.get("latest_videos", []) or []:
            if v.get("id"):
                out[v["id"]] = rec["channel_id"]
    return out


def load_market_videos():
    """(channel id, video id) pairs for every video carrying a
    Predict market whose deadline has not passed, read from
    hackathon/markets.json. Missing or unreadable file means an
    empty watch, never an error."""
    path = HERE.parent / "hackathon" / "markets.json"
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text())
    except Exception:
        return []
    now = int(datetime.now(timezone.utc).timestamp())
    cmap = video_channel_map()
    out = []
    for m in data.get("markets", []):
        if m.get("kind") == "test":
            continue
        if (m.get("deadlineTs") or 0) <= now:
            continue
        vids = []
        if m.get("videoId"):
            vids.append(m["videoId"])
        vids.extend(m.get("videoIds") or [])
        if m.get("videoIdA"):
            vids.append(m["videoIdA"])
        if m.get("videoIdB"):
            vids.append(m["videoIdB"])
        for v in vids:
            out.append((cmap.get(v) or m.get("channelId"), v))
    return out


def market_watch_work(already_picked):
    """Hourly slots for market videos, on top of the capped set,
    skipping any video already being collected."""
    work = []
    for cid, vid in load_market_videos():
        if vid in already_picked:
            continue
        already_picked.add(vid)
        work.append((cid, {"video_id": vid, "title": ""}))
    return work


def load_uploads():
    path = DATA / "new-uploads.json"
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text())
    except Exception:
        return {}


def save_uploads(uploads):
    (DATA / "new-uploads.json").write_text(json.dumps(uploads, indent=1))


def fetch_full(video_id):
    cmd = [
        YTDLP,
        "--no-check-certificate",
        "--extractor-args", "youtube:player_client=android",
        "-J",
        f"https://www.youtube.com/watch?v={video_id}",
    ]
    out = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[-200:])
    return json.loads(out.stdout)


def fetch_views(video_id):
    info = fetch_full(video_id)
    views = info.get("view_count")
    if not isinstance(views, int):
        raise RuntimeError("no view_count in response")
    return views


# ------------------------------------------------------------------
# Rounded count guard (Wave C, 2026-12-05).
#
# The extractor sometimes returns a rounded placeholder instead of
# the exact count: a large count rounded to a clean thousand, for
# example exactly 556,000 where the exact series around it reads
# 555,812 and then 556,103, or exactly 17,000,000 between exact
# neighbours above and below it. One whole pass of those readings
# entered the raw history on 2026-12-02 (ts 1796448742, marked in
# data/rounded-passes.json) because this collector held no guard:
# it wrote whatever whole number the extractor returned. The only
# guard in the house sat downstream in velocity.py, where a read
# below the running highest is dropped before speed is worked out;
# that guard cannot see a rounded reading that stands ABOVE the
# last exact one, and it protects no other reader of the history.
#
# The guard therefore lives here, before any reading is written.
# A reading at or above ROUNDED_MIN_VIEWS that lands on a clean
# thousand is the rounded shape itself: the exact counts this
# collector reads from a full video page essentially never land on
# a clean thousand by chance (one time in a thousand), while every
# proven poisoned reading does. Such a reading is refused and
# logged in data/refused-readings.jsonl, never written to the
# history. Small counts below the floor pass untouched: rounding
# at that size would move a count by less than the floor's weight
# and the shape cannot be told apart from a true small count.
# ------------------------------------------------------------------
ROUNDED_MIN_VIEWS = 10_000
REFUSED_LOG = DATA / "refused-readings.jsonl"


def is_rounded_reading(views):
    """True when a view count carries the rounded shape: a large
    count standing on a clean thousand."""
    return (
        isinstance(views, int)
        and views >= ROUNDED_MIN_VIEWS
        and views % 1000 == 0
    )


def guard_reading(video_id, views, last_exact=None, ts=None):
    """The collector guard. Returns True when the reading may be
    written. A rounded reading is refused: the refusal is printed
    and appended to data/refused-readings.jsonl with the last exact
    reading it would have stood beside, so a refused count is never
    a silent hole."""
    if not is_rounded_reading(views):
        return True
    record = {
        "ts": ts if ts is not None else int(time.time()),
        "video_id": video_id,
        "views": views,
        "reason": "rounded_reading_refused",
        "last_exact_views": last_exact,
    }
    try:
        with open(REFUSED_LOG, "a") as fh:
            fh.write(json.dumps(record) + "\n")
    except Exception:
        pass
    print(
        f"REFUSED {video_id} views={views}: rounded reading, "
        f"last exact {last_exact}"
    )
    return False


def load_last_exact():
    """The last recorded view count per video in the raw history,
    skipping any pass marked rounded in data/rounded-passes.json,
    so a refusal is logged against the last exact reading, never
    against a poisoned one."""
    last = {}
    rounded_ts = set()
    sidecar = DATA / "rounded-passes.json"
    if sidecar.exists():
        try:
            for p in json.loads(sidecar.read_text()).get("passes", []):
                if p.get("ts") is not None:
                    rounded_ts.add(p["ts"])
        except Exception:
            rounded_ts = set()
    history_path = DATA / "video-history.jsonl"
    if history_path.exists():
        for line in history_path.read_text().splitlines():
            if not line.strip():
                continue
            try:
                r = json.loads(line)
            except Exception:
                continue
            if r.get("ts") in rounded_ts:
                continue
            if r.get("video_id") and isinstance(r.get("views"), int):
                last[r["video_id"]] = r["views"]
    return last


def newest_video_id(channel_url):
    cmd = [
        YTDLP,
        "--no-check-certificate",
        "--extractor-args", "youtube:player_client=android",
        "--flat-playlist",
        "--playlist-end", "1",
        "-J",
        f"{channel_url}/videos",
    ]
    out = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[-200:])
    entries = json.loads(out.stdout).get("entries") or []
    return entries[0]["id"] if entries else None


def discover_new():
    """Look at every channel's newest video. Register the ones we
    have never counted and whose upload is under 48 hours old."""
    now = int(datetime.now(timezone.utc).timestamp())
    known = set()
    history_path = DATA / "video-history.jsonl"
    if history_path.exists():
        for line in history_path.read_text().splitlines():
            if line.strip():
                known.add(json.loads(line)["video_id"])
    channels = json.loads((HERE / "channels.json").read_text())
    uploads = load_uploads()
    # Prune registrations older than a week; the watch itself is 48h.
    uploads = {v: i for v, i in uploads.items() if now - i["first_seen"] <= 7 * 24 * 3600}
    found = 0
    with open(history_path, "a") as fh:
        for ch in channels:
            try:
                vid = newest_video_id(ch["url"])
            except Exception as exc:
                print(f"ERR discover {ch['name']}: {str(exc)[:100]}")
                continue
            if not vid or vid in known or vid in uploads:
                continue
            try:
                info = fetch_full(vid)
            except Exception as exc:
                print(f"ERR fetch {vid}: {str(exc)[:100]}")
                continue
            views = info.get("view_count")
            if not isinstance(views, int):
                continue
            if not guard_reading(vid, views, ts=now):
                continue
            fresh = True
            stamp = info.get("upload_date")
            if stamp and len(stamp) == 8:
                uploaded = datetime.strptime(stamp, "%Y%m%d").replace(tzinfo=timezone.utc)
                fresh = (now - int(uploaded.timestamp())) <= 48 * 3600
            if not fresh:
                print(f"skip {vid}: newest for {ch['name']} but not a fresh upload")
                continue
            uploads[vid] = {
                "channel_id": ch["channel_id"],
                "title": info.get("title", ""),
                "first_seen": now,
                "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
            }
            fh.write(json.dumps({"ts": now, "video_id": vid, "channel_id": ch["channel_id"], "views": views}) + "\n")
            fh.flush()  # A killed pass must never lose readings already collected (2026-12-07).
            found += 1
            print(f"NEW UPLOAD {ch['name']}: {info.get('title', '')[:60]} views={views}")
            time.sleep(1.5)
    save_uploads(uploads)
    print(f"discover done: {found} new uploads registered, {len(uploads)} on the watch")
    return 0


def main():
    if "--discover-new" in sys.argv:
        return discover_new()
    all_channels = "--all" in sys.argv
    picked = watched_set(all_channels)
    work = list(picked.items())
    if not all_channels:
        now = int(datetime.now(timezone.utc).timestamp())
        picked_videos = {info["video_id"] for info in picked.values()}
        for vid, info in load_uploads().items():
            if now - info["first_seen"] <= 48 * 3600 and vid not in picked_videos:
                work.append((info["channel_id"], {"video_id": vid, "title": info.get("title", "")}))
                picked_videos.add(vid)
        # Birth watch finds ride in their dedicated slots above the
        # cap for their first 48 hours (see load_birth_watch).
        work.extend(birth_watch_work(now, picked_videos))
        # Market videos ride until their deadline, so a deciding
        # point always exists at settlement (see load_market_videos).
        work.extend(market_watch_work(picked_videos))
    now = int(datetime.now(timezone.utc).timestamp())
    history_path = DATA / "video-history.jsonl"
    last_exact = load_last_exact()
    ok, failed, refused = 0, [], 0
    with open(history_path, "a") as fh:
        for cid, info in work:
            try:
                views = fetch_views(info["video_id"])
                if not guard_reading(
                    info["video_id"], views,
                    last_exact=last_exact.get(info["video_id"]), ts=now,
                ):
                    refused += 1
                    continue
                fh.write(json.dumps({"ts": now, "video_id": info["video_id"], "channel_id": cid, "views": views}) + "\n")
                fh.flush()  # A killed pass must never lose readings already collected (2026-12-07).
                last_exact[info["video_id"]] = views
                ok += 1
                print(f"OK {info['video_id']} views={views}")
            except Exception as exc:
                failed.append((info["video_id"], str(exc)[:120]))
                print(f"ERR {info['video_id']}: {str(exc)[:120]}")
            time.sleep(1.5)
    print(f"hourly pass done: {ok} ok, {len(failed)} failed, {refused} refused as rounded, set size {len(work)}")
    if ok == 0 or len(failed) > len(work) // 2:
        print("COLLECTOR UNHEALTHY: too many failures")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
