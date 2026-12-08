#!/usr/bin/env python3
"""Chatter-leg verification, 2026-12-08 radar sweep.

Verifies channels named in today's web/social chatter on YouTube
itself, the way the Dec 6 sweep did: resolve the name to a channel id
by yt-dlp search, read exact subscribers / video count / total views /
creation date from the official YouTube Data API (the house
settlement source), read the latest videos through the yt-dlp house
route, and take the oldest video's upload date from a single non-flat
video read for the young test.

Sources today:
- Returbe Dec 2026 faceless-niches blog (data Dec 4): the "one real
  channel per niche" table names not covered by the Dec 6 Returbe
  pass, plus Dummyology and Forgotten US Military named in the body.
  (Hidden Warworks and The Scale Room from the same table are already
  on the board.)
- "30 New Faceless YouTube Niches" transcript (youtubetotranscript):
  Liberal Pools, Cow Quiz, Creepy Wits, Stories of the Imperium,
  Dumbarium, Simple World, Epic Old West Stories.
- "I Found 4 Faceless Channels the YouTube Algorithm Is Secretly
  Pushing" (YouTube, Dec 5): Maybe Smart, StickBait. (Born in Lore
  and Rover Explains from the same video are already on the board.)
- Razvan Paraschiv Instagram carousel (Dec 6), 13 faceless names:
  rooked, Headlamp Guy, Okeanos History, Otto Stories, ApexMorph,
  Lazarus Films, Paul Deep Water, Lived Inside, Breachfall, SB docs,
  Colossal Feats, TRZ_FTB, Mr. Company.
- Retries of the three Dec 6 unresolved Chinny Lab names: Top
  Stories Point, Faded Singapore, Clear Stand.

Never carries a third party's figures as fact. Never reports earnings
estimates. Writes data/chatter-verify-2026-12-08.json.
"""
import json
import statistics
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")
YT_API = str(
    Path.home() / "workspace" / "custom-connectors"
    / "custom.youtube-data" / "bin" / "yt.py"
)
sys.path.insert(0, str(HERE))
import snapshot  # noqa: E402

NAMES = [
    # Returbe Dec 2026 table + body
    ("Gribnax", "returbe Dec 2026 table"),
    ("Killer Confessions", "returbe Dec 2026 table"),
    ("ROOM 13", "returbe Dec 2026 table"),
    ("Primitive Secrets", "returbe Dec 2026 table"),
    ("Rough Cut Pete", "returbe Dec 2026 table"),
    ("Telltale Boats", "returbe Dec 2026 table"),
    ("wildlifechroniclesTV", "returbe Dec 2026 table"),
    ("Film Reflections", "returbe Dec 2026 table"),
    ("Lerius", "returbe Dec 2026 table"),
    ("Crime Effect", "returbe Dec 2026 table"),
    ("Bit by Bit Explained", "returbe Dec 2026 table"),
    ("Deep Past", "returbe Dec 2026 table"),
    ("Dummyology", "returbe Dec 2026 body"),
    ("Forgotten US Military", "returbe Dec 2026 body"),
    # 30 new faceless niches transcript
    ("Liberal Pools", "30 niches transcript"),
    ("Cow Quiz", "30 niches transcript"),
    ("Creepy Wits", "30 niches transcript"),
    ("Stories of the Imperium", "30 niches transcript"),
    ("Dumbarium", "30 niches transcript"),
    ("Simple World", "30 niches transcript"),
    ("Epic Old West Stories", "30 niches transcript"),
    # 4 faceless channels video
    ("Maybe Smart", "4 faceless channels video"),
    ("StickBait", "4 faceless channels video"),
    # Razvan Paraschiv carousel Dec 6
    ("rooked", "razvan carousel Dec 6"),
    ("Headlamp Guy", "razvan carousel Dec 6"),
    ("Okeanos History", "razvan carousel Dec 6"),
    ("Otto Stories", "razvan carousel Dec 6"),
    ("ApexMorph", "razvan carousel Dec 6"),
    ("Lazarus Films", "razvan carousel Dec 6"),
    ("Paul Deep Water", "razvan carousel Dec 6"),
    ("Lived Inside", "razvan carousel Dec 6"),
    ("Breachfall", "razvan carousel Dec 6"),
    ("SB docs", "razvan carousel Dec 6"),
    ("Colossal Feats", "razvan carousel Dec 6"),
    ("TRZ_FTB", "razvan carousel Dec 6"),
    ("Mr. Company", "razvan carousel Dec 6"),
    # Dec 6 unresolved retries
    ("Top Stories Point", "chinnylab Dec 3 retry"),
    ("Faded Singapore", "chinnylab Dec 3 retry"),
    ("Clear Stand", "chinnylab Dec 3 retry"),
    # Today's chatter, Dec 8 searches
    ("Kosta Karas", "returbe Dec 2026 table"),
    ("FixLab", "returbe Dec 2026 table"),
    ("Pulso Animal", "returbe Dec 2026 table"),
    ("Urbanomaly", "returbe Dec 2026 table"),
    ("TRACEFRAME", "returbe Dec 2026 table"),
    ("Sealed Time", "returbe 6 patterns Nov 27"),
    ("The Price of Empire", "returbe 6 patterns Nov 27"),
    ("Warrior Archives", "returbe 6 patterns Nov 27"),
    ("Data Doggo", "becomeviral data-chart format"),
]


def norm(s):
    return "".join(c for c in (s or "").lower() if c.isalnum())


def resolve(name):
    """Channel id for a name: search videos, take the first whose
    channel title matches the name."""
    out = subprocess.run(
        [YTDLP, "--no-check-certificate", "--extractor-args",
         "youtube:player_client=android", "--flat-playlist", "-J",
         f"ytsearch5:{name}"],
        capture_output=True, text=True, timeout=120,
    )
    if out.returncode != 0:
        return None, f"search failed: {out.stderr.strip()[-200:]}"
    try:
        data = json.loads(out.stdout)
    except Exception as exc:
        return None, f"search parse failed: {exc}"
    for e in data.get("entries", []) or []:
        if not e:
            continue
        ch = e.get("channel") or e.get("uploader") or ""
        if norm(ch) == norm(name) or norm(name) in norm(ch):
            return e.get("channel_id"), None
    return None, "no matching channel in search results"


def api_channel(cid):
    out = subprocess.run(
        ["python3", YT_API, "channel", cid],
        capture_output=True, text=True, timeout=60,
    )
    if out.returncode != 0:
        return None
    items = json.loads(out.stdout).get("response", {}).get("items", [])
    if not items:
        return None
    item = items[0]
    stats = item.get("statistics", {})
    snippet = item.get("snippet", {})
    subs = None
    if not stats.get("hiddenSubscriberCount"):
        raw = stats.get("subscriberCount")
        subs = int(raw) if raw is not None else None
    return {
        "subscribers": subs,
        "hidden_subs": bool(stats.get("hiddenSubscriberCount")),
        "title": snippet.get("title"),
        "description": (snippet.get("description") or "")[:1200],
        "published_at": snippet.get("publishedAt"),
        "video_count": int(stats.get("videoCount") or 0) or None,
        "total_views": int(stats.get("viewCount") or 0) or None,
    }


def oldest_upload_date(cid):
    """Oldest video's upload date: full flat playlist, last entry,
    one non-flat video read."""
    out = subprocess.run(
        [YTDLP, "--no-check-certificate", "--extractor-args",
         "youtube:player_client=android", "--flat-playlist", "-J",
         f"https://www.youtube.com/channel/{cid}/videos"],
        capture_output=True, text=True, timeout=300,
    )
    if out.returncode != 0:
        return None, None
    try:
        data = json.loads(out.stdout)
    except Exception:
        return None, None
    entries = [e for e in data.get("entries", []) if e]
    if not entries:
        return None, None
    oldest = entries[-1]
    vid = oldest.get("id")
    if not vid:
        return len(entries), None
    out2 = subprocess.run(
        [YTDLP, "--no-check-certificate", "--extractor-args",
         "youtube:player_client=android", "-J",
         f"https://www.youtube.com/watch?v={vid}"],
        capture_output=True, text=True, timeout=120,
    )
    if out2.returncode != 0:
        return len(entries), None
    try:
        d2 = json.loads(out2.stdout)
    except Exception:
        return len(entries), None
    return len(entries), d2.get("upload_date")


def verify(item):
    name, origin = item
    rec = {"name": name, "origin": origin}
    cid, err = resolve(name)
    if not cid:
        rec["error"] = err
        print(f"{name}: UNRESOLVED ({err})", flush=True)
        return rec
    rec["channel_id"] = cid
    rec["url"] = f"https://www.youtube.com/channel/{cid}"
    rec["api"] = api_channel(cid)
    try:
        info = snapshot.fetch_channel(rec["url"])
        entries = [e for e in info.get("entries", []) if e]
        views = [e.get("view_count") for e in entries
                 if isinstance(e.get("view_count"), int)]
        rec["latest_titles"] = [e.get("title") for e in entries[:8]]
        rec["latest_views"] = views[:10]
        rec["avg_views_recent"] = (
            round(statistics.mean(views[:8])) if views else None
        )
        rec["avatar_url"] = snapshot.fetch_avatar(rec["url"])
    except Exception as exc:
        rec["fetch_error"] = str(exc)[-300:]
        rec["latest_titles"] = []
        rec["latest_views"] = []
        rec["avg_views_recent"] = None
        rec["avatar_url"] = None
    api = rec["api"] or {}
    subs = api.get("subscribers")
    if subs and rec["avg_views_recent"]:
        rec["health"] = round(rec["avg_views_recent"] / subs, 3)
    else:
        rec["health"] = None
    n_videos, first = oldest_upload_date(cid)
    rec["playlist_video_count"] = n_videos
    rec["first_upload_date"] = first
    print(
        f"{name}: subs={subs} videos={api.get('video_count')} "
        f"total={api.get('total_views')} avg8={rec['avg_views_recent']} "
        f"health={rec['health']} first={first}",
        flush=True,
    )
    return rec


def main():
    with ThreadPoolExecutor(max_workers=3) as pool:
        records = list(pool.map(verify, NAMES))
    path = DATA / "chatter-verify-2026-12-08.json"
    path.write_text(json.dumps(
        {"generated_at": "2026-12-08", "records": records}, indent=1))
    print(f"wrote {path} with {len(records)} records")


if __name__ == "__main__":
    main()
