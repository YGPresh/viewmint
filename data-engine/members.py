#!/usr/bin/env python3
"""ViewMint format basket member collector.

The channels inside a live format basket (today Documentary Story
and The Story Of) were measured once by the radar, so the site has
no honest 24h gain for them and their member rows read as not
measured. This collector gives them a daily record of their own:

1. Reads the basket membership from data/formats-latest.json, the
   same basket data the site build (build-data.mjs) publishes from.
2. Collects every off board member's latest videos with the exact
   yt-dlp invocation snapshot.py uses (its fetch functions are
   imported, not copied). Members that already sit on the tracked
   board are skipped here: snapshot.py already records them daily
   in data/history.jsonl, and the site build reads both stores.
3. Writes the day's records to data/member-snapshot-YYYY-MM-DD.json
   (the name is chosen so nothing that globs snapshot-*.json or
   cohort-snapshot-*.json ever sees it) and keeps an append style
   store at data/member-history.jsonl, one record per channel per
   day, same day reruns replacing that day's lines.

The site build computes a member's real 24h gain from these daily
points (the channel's top video against the point closest to 24
hours earlier, inside a 12 to 48 hour window, the same honesty
bounds velocity.py uses). Until two such points exist the gain
stays null and the row reads as still measuring. Nothing is ever
estimated.

snapshot.py calls collect() at the end of its daily run; this file
also runs standalone:
  ~/workspace/tools/venv/bin/python members.py
"""
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))

from snapshot import fetch_channel  # noqa: E402


def basket_members():
    """Unique member channels across every live basket, in the
    shape build-data publishes: channel_id plus name."""
    formats = json.loads((DATA / "formats-latest.json").read_text())
    members = {}
    for basket in formats.get("baskets", []):
        for ch in basket.get("channels", []):
            cid = ch.get("channel_id")
            if cid and cid not in members:
                members[cid] = {"channel_id": cid, "name": ch.get("name")}
    return list(members.values())


def collect():
    members = basket_members()
    board = {
        c.get("channel_id")
        for c in json.loads((HERE / "channels.json").read_text())
    }
    todo = [m for m in members if m["channel_id"] not in board]
    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y-%m-%d")
    records = []
    for m in todo:
        url = f"https://youtube.com/channel/{m['channel_id']}"
        rec = {
            "date": stamp,
            "taken_at": now.isoformat(),
            "name": m["name"],
            "channel_id": m["channel_id"],
            "url": url,
            "subscribers": None,
            "latest_videos": [],
            "error": None,
        }
        try:
            info = fetch_channel(url)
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
        records.append(rec)
        status = "OK" if rec["error"] is None else "ERROR"
        print(f"MEMBER {status} {rec['name']}: subs={rec['subscribers']} videos={len(rec['latest_videos'])}")
        time.sleep(1.5)
    snap_path = DATA / f"member-snapshot-{stamp}.json"
    snap_path.write_text(json.dumps(records, indent=2))
    history_path = DATA / "member-history.jsonl"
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
    landed = sum(1 for r in records if r["error"] is None and r["latest_videos"])
    print(f"member pass done: {landed}/{len(records)} off board members with data, "
          f"{len(members)} basket members in total, wrote {snap_path}")
    return {"members": len(members), "attempted": len(records), "landed": landed}


if __name__ == "__main__":
    collect()
