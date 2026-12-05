#!/usr/bin/env python3
"""ViewMint format member avatar backfill.

Format members are mostly channels the radar measured once: radar
candidates, cohort entries and birth watch finds. The radar pipeline
never stored candidate avatars (its yt-dlp pull does not surface
one), so when the site build enriched the 161 member rows it could
only find real avatars for the board channels, whose daily snapshots
carry one. 54 of the 77 unique members fell back to designed
initials tiles (2026-12-02 UI upgrade audit).

This script closes the gap at the source. For every channel that
appears as a member of any format in data/formats-latest.json, it
records the channel's true avatar into data/member-avatars.json,
keyed by channel id. Avatars the house already holds (the newest
board snapshot, the newest cohort snapshot, the pipeline records
themselves) are carried in first; every member still missing one is
fetched from its public channel page with snapshot.fetch_avatar,
the same helper the daily snapshot and the cohort collector use.
Nothing is guessed and no picture is ever borrowed from another
channel: a member whose page yields no avatar stays out of the map,
is listed under "missing" in the output, and keeps the site's
initials fallback.

The site build (scripts/build-data.mjs) reads the map as the base
layer of its member enrichment, under the fresher pipeline records.
The pipeline itself now stores avatar_url whenever it measures a
candidate (radar.py, stages.py birth watch, birthwatch.py), so new
members arrive with their picture and this map only has to cover
the backlog. Re running the script refreshes the backlog entries.

Run with the tools venv python:
  ~/workspace/tools/venv/bin/python backfill_avatars.py
"""
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))

from snapshot import fetch_avatar  # noqa: E402

OUT_PATH = DATA / "member-avatars.json"


def format_members():
    """Every unique channel standing in any format, baskets and
    groups, from the stage engine's published format file."""
    formats = json.loads((DATA / "formats-latest.json").read_text())
    members = {}
    for group in (formats.get("baskets") or []) + (formats.get("groups") or []):
        for c in group.get("channels") or []:
            cid = c.get("channel_id")
            if cid and cid not in members:
                members[cid] = {
                    "name": c.get("name"),
                    "url": f"https://www.youtube.com/channel/{cid}",
                }
    return members


def known_avatars():
    """Avatars the house already holds, oldest source first so the
    fresher ones win: the stored map, the pipeline records, the
    newest cohort snapshot, the newest board snapshot."""
    known = {}

    def note(cid, url, source):
        if cid and url:
            known[cid] = {"avatar_url": url, "source": source}

    if OUT_PATH.exists():
        try:
            old = json.loads(OUT_PATH.read_text())
            for cid, rec in (old.get("avatars") or {}).items():
                note(cid, rec.get("avatar_url"), rec.get("source") or "map")
        except json.JSONDecodeError:
            pass

    candidates = DATA / "radar-candidates.json"
    if candidates.exists():
        for c in json.loads(candidates.read_text()).get("candidates", []):
            note(c.get("channel_id"), c.get("avatar_url"), "radar candidate")

    for name in ("birth-watch.json", "birth-watch-latest.json"):
        path = DATA / name
        if path.exists():
            try:
                for c in json.loads(path.read_text()).get("channels", []):
                    note(c.get("channel_id"), c.get("avatar_url"),
                         "birth watch")
            except json.JSONDecodeError:
                pass

    for pattern, source in (("cohort-snapshot-*.json", "cohort snapshot"),
                            ("snapshot-*.json", "board snapshot")):
        snaps = sorted(DATA.glob(pattern))
        if snaps:
            for rec in json.loads(snaps[-1].read_text()):
                note(rec.get("channel_id"), rec.get("avatar_url"), source)
    return known


def main():
    now = datetime.now(timezone.utc)
    members = format_members()
    known = known_avatars()

    avatars = {}
    missing = []
    fetched = 0
    for cid, m in sorted(members.items(), key=lambda kv: kv[1]["name"] or ""):
        held = known.get(cid)
        if held:
            avatars[cid] = {
                "avatar_url": held["avatar_url"],
                "name": m["name"],
                "source": held["source"],
                "fetched_at": now.isoformat(),
            }
            continue
        url = None
        for _ in range(2):
            url = fetch_avatar(m["url"])
            if url:
                break
            time.sleep(1.0)
        if url:
            fetched += 1
            avatars[cid] = {
                "avatar_url": url,
                "name": m["name"],
                "source": "backfill fetch",
                "fetched_at": now.isoformat(),
            }
            print(f"fetched: {m['name']}")
        else:
            missing.append({"channel_id": cid, "name": m["name"],
                            "url": m["url"]})
            print(f"NO AVATAR: {m['name']} ({cid})")
        time.sleep(0.3)

    OUT_PATH.write_text(json.dumps(
        {"generated_at": now.isoformat(), "count": len(avatars),
         "avatars": avatars, "missing": missing}, indent=1) + "\n")
    print(f"\nmembers {len(members)}, with avatar {len(avatars)} "
          f"({fetched} fetched this run), missing {len(missing)}")
    for m in missing:
        print(f"missing: {m['name']} {m['channel_id']}")


if __name__ == "__main__":
    main()
