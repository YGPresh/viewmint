#!/usr/bin/env python3
"""Promotion verification pass, 2026-12-06 (the head's ruling under
the founder's brain instruction: verified radar finds no longer wait
for the founder's word; the head rules on measurement).

Scope: the 33 channels that cleared the bar in the Dec 6 radar sweep
(radar-log.md, Dec 6 sections). Ten came through the script leg and
three through the spotter leg and already sit in
data/radar-candidates.json. The eleven from the chatter leg and the
nine from the Returbe board were verified by the sweep worker on
YouTube but never written into the candidates file, so their channel
ids were resolved fresh for this pass (search resolution, then
confirmed by matching the sweep's own subscriber reads and by the
API channel title).

For each channel this reads the exact subscriber count, the channel
description and the creation date from the official YouTube Data API
(the house settlement source), and the latest videos through the
yt-dlp house route, then recomputes health the board's way: average
views of the latest 8 videos divided by subscribers.

Writes data/launch-verify-2026-12-06.json with one record per
channel. Nothing is promoted by this script; the promotion call is
made on its output, on the record, never on stale stored numbers.

Run with the tools venv python:
~/workspace/tools/venv/bin/python launch_verify_2026_12_06.py
"""
import json
import statistics
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
YT_API = str(
    Path.home()
    / "workspace"
    / "custom-connectors"
    / "custom.youtube-data"
    / "bin"
    / "yt.py"
)
sys.path.insert(0, str(HERE))
import snapshot  # noqa: E402  (house yt-dlp route and avatar fetch)

# name, channel_id, how the sweep caught it
TARGETS = [
    # script leg: the sweep's top 10 this run
    ("statiqXP", "UCb7oOf_lW4d6fZqu5jglQow", "radar script"),
    ("ChessLibrary", "UC-BrA7VNSCYQ-qNLLRLDytQ", "radar script"),
    ("No Rewatch", "UCk4p2adfqKmHDJLY3bXmQhQ", "radar script"),
    ("DocuNation", "UCVWKX9FBuU_IMAj1m4Nm1pA", "radar script"),
    ("Three Reel Films", "UCfPEK2Yriy6vKW2aKG1DKvQ", "radar script"),
    ("StickMayhem", "UCMh_BNbRBmEeNgStI_0A8LQ", "radar script"),
    ("Luci Hunt", "UCDy87p0ZJBuGPcSl_hFcMzg", "radar script"),
    ("The Muskegon Mosaic", "UCy9BIOHS3P4ewZvmBy5Skaw", "radar script"),
    ("Black Box Archives", "UCKP8tASyzlO-HAZGdCOKtLQ", "radar script"),
    ("Tom Compagnoni", "UCJ_Xq2X9Qq7qUpjeXdXNKqw", "radar script"),
    # chatter leg: Chinny Lab Dec 3 / Real Cost of AI Dec 1 /
    # youcanbuildthings, verified on YouTube by the sweep worker
    ("The Red Shift Scrolls", "UC0ar2ZRPB5_AVT_yK1QsvfA", "chatter leg"),
    ("Grim Ledger", "UC0n45uOFmFbJyhmOvotyUHg", "chatter leg"),
    ("POV Wealth Pathways", "UCQm6HkGvqVL_pPkivik9xFA", "chatter leg"),
    ("Retro Refactored", "UCORk-yAJnuzbpHiH6KelTJA", "chatter leg"),
    ("PlanetIF", "UCyAdgyZa96XMtWXrpVIv12Q", "chatter leg"),
    ("American Court TV", "UCCt0j40IopgCcWPrT0S-RZw", "chatter leg"),
    ("Barracks Bag", "UCAaaRZ9MlSrFA1E9FduixDg", "chatter leg"),
    ("Read Before Dark", "UCniGTAVNlOuaYzaC8cjzeiw", "chatter leg"),
    ("StickMania", "UCHyBPUGGDkdjZp2UuDAyo0Q", "chatter leg"),
    ("ByShowFact", "UCQhOmFsZcEiLLyiwAOiZk6g", "chatter leg"),
    ("Rover Explains", "UCGkq4FXex_Rmvdj4dJK1oaA", "chatter leg"),
    # Returbe Dec 2026 board, verified on YouTube by the sweep worker
    ("Overruled!", "UCZgRIos-Sj8VokR1MsVfZBA", "returbe board"),
    ("youSeeWhy", "UCq8rVKhgERlnS9WrRH5Djhw", "returbe board"),
    ("Screen Thinking", "UCj9ftYjBKAbBQ-VUL5bcwqw", "returbe board"),
    ("Rocketyard", "UC78iYFv67Hdts38Yr1bMIUA", "returbe board"),
    ("SECTION VI", "UCTVYaQJd4YZUuP3FonfvNcQ", "returbe board"),
    ("Warm Inside", "UCVQiVCgJktOFsaKZDZP4Qew", "returbe board"),
    ("SuperScale", "UCLShdv3pSBK2k66WvO2prLA", "returbe board"),
    ("No Way Up", "UCyUell2zZMCU1Qb-cKxo7Lw", "returbe board"),
    ("Spil ;)", "UC6zV6YTKY8LP_-siGVAS3gA", "returbe board"),
    # spotter leg: the three Dec 4 DailyYTNiches catches,
    # re-verified live today
    ("Wildlife Canada", "UCIpt3xNuCcrl0Je2t3L0pkg", "spotter:DailyYTNiches"),
    ("Mr. Silence", "UCQJgSVcwIyWiBu3gsw2IK5Q", "spotter:DailyYTNiches"),
    ("mcsleepy", "UCglObDYigVob8uQZCnppWgg", "spotter:DailyYTNiches"),
]


def api_channel(channel_id):
    """Exact counts and snippet from the official API. None on failure."""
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
        }
    except Exception:
        return None


def measure(target):
    name, cid, source = target
    url = f"https://www.youtube.com/channel/{cid}"
    rec = {
        "channel_id": cid,
        "name": name,
        "url": url,
        "source": source,
    }
    api = api_channel(cid)
    rec["api"] = api
    try:
        info = snapshot.fetch_channel(url)
        entries = [e for e in info.get("entries", []) if e]
        views = [
            e.get("view_count")
            for e in entries
            if isinstance(e.get("view_count"), int)
        ]
        rec["latest_titles"] = [e.get("title") for e in entries[:8]]
        rec["latest_views"] = views[:10]
        rec["avg_views_recent"] = (
            round(statistics.mean(views[:8])) if views else None
        )
        rec["avatar_url"] = snapshot.fetch_avatar(url)
    except Exception as exc:
        rec["fetch_error"] = str(exc)[-300:]
        rec["latest_titles"] = []
        rec["latest_views"] = []
        rec["avg_views_recent"] = None
        rec["avatar_url"] = None
    subs = api.get("subscribers") if api else None
    if subs and rec["avg_views_recent"]:
        rec["health"] = round(rec["avg_views_recent"] / subs, 3)
    else:
        rec["health"] = None
    print(
        f"{rec['name']}: subs={subs} avg={rec['avg_views_recent']} "
        f"health={rec['health']}",
        flush=True,
    )
    return rec


def main():
    print(f"measuring {len(TARGETS)} Dec 6 bar clearers", flush=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        records = list(pool.map(measure, TARGETS))
    out = {
        "generated_at": "2026-12-06",
        "records": records,
    }
    path = DATA / "launch-verify-2026-12-06.json"
    path.write_text(json.dumps(out, indent=1))
    print(f"wrote {path} with {len(records)} records")


if __name__ == "__main__":
    main()
