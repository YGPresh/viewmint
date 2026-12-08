#!/usr/bin/env python3
"""ViewMint data engine, v1.
Collects a daily snapshot for every channel in channels.json using yt-dlp
(public data only, no API key needed for this first pass).
Each run appends one JSON record per channel to data/history.jsonl and
writes a dated snapshot file under data/.
Run with the tools venv python: ~/workspace/tools/venv/bin/python snapshot.py
"""
import json
import re
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")
LATEST_VIDEOS = 10


def fetch_channel(url):
    cmd = [
        YTDLP,
        "--no-check-certificate",
        "--extractor-args", "youtube:player_client=android",
        "--flat-playlist",
        "--playlist-end", str(LATEST_VIDEOS),
        "-J",
        url.rstrip("/") + "/videos",
    ]
    out = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[-400:])
    return json.loads(out.stdout)


AVATAR_RE = re.compile(r'"avatar":\{"thumbnails":\[\{"url":"([^"]+)"')
PAGE_UA = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0 Safari/537.36"
    )
}


YT_API = str(
    Path.home()
    / "workspace"
    / "custom-connectors"
    / "custom.youtube-data"
    / "bin"
    / "yt.py"
)


def fetch_subscribers_api(channel_id):
    """Exact subscriber count from the official YouTube Data API.

    Fallback only, used when the yt-dlp read returns no follower
    count. Any failure returns None so the snapshot run never breaks
    on the API; a hidden count also returns None.
    """
    if not channel_id:
        return None
    try:
        out = subprocess.run(
            ["python3", YT_API, "channel", channel_id],
            capture_output=True, text=True, timeout=60,
        )
        if out.returncode != 0:
            return None
        items = json.loads(out.stdout).get("response", {}).get("items", [])
        if not items:
            return None
        stats = items[0].get("statistics", {})
        if stats.get("hiddenSubscriberCount"):
            return None
        raw = stats.get("subscriberCount")
        return int(raw) if raw is not None else None
    except Exception:
        return None


def fetch_exact_views(video_id):
    """The exact view count of one video, from a full video page
    extraction, the same route hourly.py reads. The flat playlist
    listing this snapshot is built from carries only rounded grid
    counts (a video at 234,422 exact reads as 234,000 there), and
    those rounded counts were flowing straight into the averages,
    medians and top video figures the channel pages print (Wave C,
    2026-12-05: Story of X printed an average of 130,000 from
    rounded counts while its own record held the exact 130,432).
    Any failure returns None and the caller keeps the flat count,
    marked as such on the record."""
    try:
        out = subprocess.run(
            [YTDLP, "--no-check-certificate",
             "--extractor-args", "youtube:player_client=android",
             "-J", f"https://www.youtube.com/watch?v={video_id}"],
            capture_output=True, text=True, timeout=120)
        if out.returncode != 0:
            return None
        views = json.loads(out.stdout).get("view_count")
        return views if isinstance(views, int) else None
    except Exception:
        return None


def exact_views_pass(records, only_missing=False):
    """Replace every listed video's rounded flat count with its
    exact count, in a small thread pool so the daily run stays
    minutes long. Each video record gains a views_exact flag: true
    when the printed count is the exact count, false when the
    exact read failed and the flat count had to stand. Returns
    (exact, fallback) counts for the run log. With only_missing,
    only videos whose count is not already marked exact are read,
    which is how a later repair pass tops up a finished snapshot
    without rereading the whole board."""
    from concurrent.futures import ThreadPoolExecutor

    jobs = []
    for rec in records:
        for v in rec.get("latest_videos", []):
            if v.get("id") and isinstance(v.get("views"), int):
                if only_missing and v.get("views_exact"):
                    continue
                jobs.append(v)
    if not jobs:
        return 0, 0
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda v: fetch_exact_views(v["id"]), jobs))
    retry = []
    exact = fallback = 0
    for v, views in zip(jobs, results):
        if views is None:
            retry.append(v)
        else:
            v["views"] = views
            v["views_exact"] = True
            exact += 1
    # A quarter of the first sweep can fail on a busy hour, when
    # the hourly collector and this run pull from YouTube side by
    # side and the extractor is throttled. Those failures are
    # passing weather, not bad videos: the first full run of this
    # pass left 199 of 797 counts on the rounded flat figure,
    # including the very top video the sweep had named. So every
    # failure is read once more, gently, two at a time, before
    # its flat count is allowed to stand.
    if retry:
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(
                lambda v: fetch_exact_views(v["id"]), retry))
        for v, views in zip(retry, results):
            if views is None:
                v["views_exact"] = False
                fallback += 1
            else:
                v["views"] = views
                v["views_exact"] = True
                exact += 1
    return exact, fallback


def fetch_avatar(url):
    """The channel page HTML carries the avatar image URL in its data.

    yt-dlp does not surface the avatar, so the page is read directly
    and the first avatar thumbnail is taken, resized to 176px. Any
    failure returns None and the site falls back to no image.
    """
    try:
        req = urllib.request.Request(url, headers=PAGE_UA)
        html = urllib.request.urlopen(req, timeout=30).read().decode(
            "utf-8", "replace"
        )
        m = AVATAR_RE.search(html)
        if not m:
            return None
        avatar = m.group(1).replace("\\u0026", "&")
        return re.sub(r"=s\d+-", "=s176-", avatar)
    except Exception:
        return None


def main():
    channels = json.loads((HERE / "channels.json").read_text())
    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y-%m-%d")
    data_dir = HERE / "data"
    data_dir.mkdir(exist_ok=True)
    records = []
    for ch in channels:
        rec = {
            "date": stamp,
            "taken_at": now.isoformat(),
            "name": ch["name"],
            "channel_id": ch.get("channel_id"),
            "url": ch["url"],
            "subscribers": None,
            "avatar_url": None,
            "latest_videos": [],
            "error": None,
        }
        try:
            rec["avatar_url"] = fetch_avatar(ch["url"])
            info = fetch_channel(ch["url"])
            entries = [e for e in info.get("entries", []) if e]
            rec["channel_id"] = info.get("channel_id") or rec["channel_id"]
            rec["subscribers"] = info.get("channel_follower_count")
            if rec["subscribers"] is None and entries:
                rec["subscribers"] = entries[0].get("channel_follower_count")
            for e in entries:
                rec["latest_videos"].append({
                    "id": e.get("id"),
                    "title": e.get("title"),
                    "views": e.get("view_count"),
                    "upload_date": e.get("upload_date"),
                    "duration": e.get("duration"),
                })
        except Exception as exc:
            rec["error"] = str(exc)
        if rec["subscribers"] is None:
            # yt-dlp gave no follower count for this channel (its
            # read failed or returned nothing). Fall back to the
            # official API's exact count before the record is
            # stored, so the board never shows a hole for a channel
            # whose count is publicly readable.
            rec["subscribers"] = fetch_subscribers_api(rec["channel_id"])
        records.append(rec)
        status = "OK" if rec["error"] is None else "ERROR"
        print(f"{status} {rec['name']}: subs={rec['subscribers']} videos={len(rec['latest_videos'])}")
    exact, fallback = exact_views_pass(records)
    print(f"exact views pass: {exact} exact, {fallback} kept the flat count")
    snap_path = data_dir / f"snapshot-{stamp}.json"
    snap_path.write_text(json.dumps(records, indent=2))
    history_path = data_dir / "history.jsonl"
    kept = []
    if history_path.exists():
        for line in history_path.read_text().splitlines():
            try:
                old = json.loads(line)
            except json.JSONDecodeError:
                continue
            if old.get("date") != stamp:
                kept.append(line)
    with open(history_path, "w") as fh:
        for line in kept:
            fh.write(line + "\n")
        for rec in records:
            fh.write(json.dumps(rec) + "\n")
    print(f"Wrote {snap_path}")
    # Radar cohort: collected daily alongside the board but kept
    # entirely apart from it (see cohort.py). A cohort failure must
    # never fail the board run, so it is wrapped and only warns.
    try:
        import cohort

        cohort.collect()
    except Exception as exc:
        print(f"COHORT WARN: {exc}")
    # Format basket members: collected daily alongside the board so
    # their member rows gain a real 24h figure (see members.py). A
    # member failure must never fail the board run either.
    try:
        import members

        members.collect()
    except Exception as exc:
        print(f"MEMBERS WARN: {exc}")


if __name__ == "__main__":
    sys.exit(main())
