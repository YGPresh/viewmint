#!/usr/bin/env python3
"""Founder catch promotion, 2026-12-05.

The founder spotted Story of X (@storyofeks) by eye and asked why
the radar never caught it. The verification record stands at
data/launch-verify-2026-12-05-story-of-x.json (official API counts,
the board's own health method, category read from the channel's
description and latest titles, kids and meta checks on evidence).

The ruling applies the same house rule the Dec 5 launch promotions
passed (see launch_promote_2025_12_05.py): subscriber count verified
through the official API, fresh health at or above the 1.0 bar,
category verified from the real description and latest titles, and
the shape owner run, not a network, a distributor, a re upload
operation or a meta channel. Story of X clears every gate:

  subscribers 1,060 (API exact), health 123.049 (the average of its
  two long videos, 130,432 views, over 1,060 subscribers), category
  Gaming & Culture on the Born in Lore precedent (whole life stories
  of game characters), comments open on adult game stories (not made
  for kids), and no meta signal anywhere in the description or
  titles.

Scale was judged the way the Dec 5 pass judged it: Sketch Theory
Facts was held at 13 subscribers with a 239 view average, where the
ratio is noise. Story of X stands at 1,060 subscribers with a
232,251 view breakout carrying 1,976 likes and 129 comments, at or
above the promoted band of the same day (CrimeFiles C4 joined at
474 subscribers and a 20,143 average). The honest caution is
catalogue depth only: two long videos, eight days of publishing.
The gates carry no video count bar, and the numbers are not noise,
so the channel is promoted and the depth is written on the record.

Effects: the ticker locks through tickers.assign, the channel joins
channels.json, the audit record lands at
data/launch-promotion-2026-12-05-story-of-x.json, and the channel
leaves the discovery layer if it ever stood there. Nothing already
on the board is touched, and no market is touched: the L7 market's
watched videos stay exactly as they are.

Run with the tools venv python:
~/workspace/tools/venv/bin/python founder_catch_promote_2026_12_05.py
"""
import json
from pathlib import Path

import tickers

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"

CHANNEL_ID = "UCpYlbN5NYXLT6TXxuLAef5A"
CATEGORY = "Gaming & Culture"


def main():
    verify = json.loads(
        (DATA / "launch-verify-2026-12-05-story-of-x.json").read_text())
    rec = verify["records"][0]
    api = rec["api"]
    subs = api["subscribers"]
    health = rec["health"]

    numbers_pass = (
        isinstance(subs, int) and subs > 0
        and isinstance(health, (int, float)) and health >= 1.0
    )
    if not numbers_pass:
        raise SystemExit(
            f"numbers no longer pass: subs {subs}, health {health}")

    entry = {
        "channel_id": rec["channel_id"],
        "name": rec["name"],
        "url": rec["url"],
        "avatarUrl": rec.get("avatar_url"),
        "subscribers": subs,
        "avgViews": rec.get("avg_views_recent"),
        "health": health,
        "publishedAt": api.get("published_at"),
        "source": rec.get("source"),
    }

    # The naming step: the ticker locks before the channel can
    # stand on the board, and a locked ticker is never regenerated.
    registry = tickers.load_registry()
    entry["ticker"] = tickers.assign(
        entry["channel_id"], entry["name"], registry, save=False)
    tickers.save_registry(registry)

    board_path = HERE / "channels.json"
    board = json.loads(board_path.read_text())
    board_ids = {c["channel_id"] for c in board if c.get("channel_id")}
    added = False
    if entry["channel_id"] not in board_ids:
        board.append({
            "channel_id": entry["channel_id"],
            "name": entry["name"],
            "url": entry["url"],
            "warmth": "Founder catch promotion, API verified 2026-12-05",
        })
        board_path.write_text(json.dumps(board, indent=1) + "\n")
        added = True

    # The discovery layer is merged, never replaced: the promoted
    # channel leaves it, everyone else keeps their place.
    rising_path = DATA / "rising-latest.json"
    if rising_path.exists():
        old = json.loads(rising_path.read_text())
        kept = [c for c in old.get("channels", [])
                if c["channel_id"] != entry["channel_id"]]
        if len(kept) != len(old.get("channels", [])):
            rising_path.write_text(json.dumps({
                "generated_at": old.get("generated_at"),
                "channels": kept,
            }, indent=1) + "\n")

    report = {
        **entry,
        "outcome": "promoted",
        "category": CATEGORY,
        "combined_daily_views": rec.get("combined_daily_views"),
        "videos": rec.get("videos"),
        "category_evidence": rec.get("category_evidence"),
        "kids_check": rec.get("kids_check"),
        "meta_check": rec.get("meta_check"),
        "scale_note": (
            "two long videos and eight days of publishing: the one "
            "honest caution on this record. Judged against the Dec 5 "
            "holds, the numbers are not noise (1,060 subscribers, a "
            "232,251 view breakout with 1,976 likes and 129 "
            "comments), so the caution is recorded, not held."
        ),
    }
    (DATA / "launch-promotion-2026-12-05-story-of-x.json").write_text(
        json.dumps({"promoted": 1, "records": [report]}, indent=1) + "\n")

    print(f"promoted {entry['name']} as ${entry['ticker']}, "
          f"board now {len(board)}, board append happened: {added}")
    print("CATEGORIES block for build-data.mjs:")
    print(f'  "{entry["channel_id"]}": {json.dumps(CATEGORY)}, '
          f'// {entry["name"]}')


if __name__ == "__main__":
    main()
