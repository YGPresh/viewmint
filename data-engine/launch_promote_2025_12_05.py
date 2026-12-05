#!/usr/bin/env python3
"""Radar promotion pass, 2026-12-05 (the head's ruling under the
founder's brain instruction: verified radar finds no longer wait
for the founder's word; the head rules on measurement and product
judgment).

Reads data/launch-verify-2026-12-05.json (fresh API verified counts
and fresh latest 8 averages for the 17 channels that cleared the
bar in the Dec 5 radar sweep) and applies the house rule, the same
road the Dec 4 launch promotions passed:

  a caught channel joins the board when its subscriber count is
  verified through the official API AND its fresh health is 1.0 or
  above AND its category was verified from its real channel
  description and latest video titles (the labels below, each called
  on that evidence and printed for the record) AND its shape is
  owner run, a creator's own channel and not a network, a
  distributor, a re upload operation, or a meta channel about other
  people's channels.

Channels that fail a check stay in the discovery layer
(data/rising-latest.json, merged, never overwritten away), with the
reason recorded in data/launch-promotion-2026-12-05.json. Nothing
already on the board is ever removed.

THE NAMING STEP (locked 2026-12-05): the moment a channel joins
the board it receives its coin ticker from the naming rule in
tickers.py, locked into the registry at data/tickers.json. A
promoted channel never reaches the board without a locked
ticker, and a locked ticker is never regenerated.

Run with the tools venv python:
~/workspace/tools/venv/bin/python launch_promote_2025_12_05.py
"""
import json
from pathlib import Path

import tickers

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"

# Category per channel name, verified 2026-12-05 from the channel's
# own API description and its latest video titles (see the verify
# file for the evidence). Channels absent here either failed the
# numbers or could not be honestly categorised.
CATEGORIES = {
    "Schulze Sports Stories": "Sports Stories",
    "Stopapupa": "Sports Stories",
    "Honorable Mention": "History",
    "CrimeFiles C4": "True Crime & Mystery",
    "Magicimals": "Stories & Narration",
    "Born in Lore": "Gaming & Culture",
    "Hidden Warworks": "History",
    "Iron Behemoth": "History",
    "The Scale Room": "Space & Science",
    "Vikings Life": "History",
    "ChessEXE": "Gaming & Culture",
    "WhatWouldYouDo": "Stories & Narration",
}

# Why a channel was held in the discovery layer on this pass.
HELD = {
    "Sleepy UK History": (
        "numbers no longer pass: fresh health 0.054 against the "
        "1.0 bar; one breakout video carries the channel while its "
        "latest eight videos average 1,350 views"
    ),
    "Sim Terminal": (
        "category not verifiable: the channel description is empty "
        "and the latest titles span planet science and zombie "
        "fiction simulations, no single honest label yet; the "
        "numbers are exceptional (fresh health 30.543) and the "
        "simulation skeleton is real, so it waits in the discovery "
        "layer for a recheck as the catalogue grows"
    ),
    "Sketch Theory Facts": (
        "held on scale: 13 subscribers and 5 videos; the fresh "
        "health of 18.385 rests on a 13 person denominator and one "
        "1,000 view video, so the ratio is noise at this size; the "
        "stickman history format itself is verified and honest, "
        "recheck when the channel has a real base"
    ),
    "Arnas St": (
        "meta channel: the description and latest titles are "
        "coaching and commentary about other people's faceless "
        "channels, not a format the channel itself rides"
    ),
    "facelessjourney": (
        "meta channel: the latest titles are tutorials about "
        "building other faceless AI channels and the description "
        "carries no signal; not a format channel itself"
    ),
}


def main():
    verify = json.loads((DATA / "launch-verify-2026-12-05.json").read_text())
    records = verify["records"]
    board_path = HERE / "channels.json"
    board = json.loads(board_path.read_text())
    board_ids = {c["channel_id"] for c in board if c.get("channel_id")}

    promoted = []
    held = []
    report = []
    for rec in records:
        api = rec.get("api") or {}
        subs = api.get("subscribers")
        health = rec.get("health")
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
        numbers_pass = (
            isinstance(subs, int) and subs > 0
            and isinstance(health, (int, float)) and health >= 1.0
        )
        if numbers_pass and rec["name"] in CATEGORIES:
            promoted.append(entry)
            report.append({**entry, "outcome": "promoted",
                           "category": CATEGORIES[rec["name"]]})
        else:
            held.append(entry)
            if rec["name"] in HELD:
                reason = HELD[rec["name"]]
            elif not numbers_pass:
                reason = (
                    "numbers no longer pass: fresh health "
                    f"{health} against the 1.0 bar"
                    if isinstance(health, (int, float))
                    else "subscriber count could not be verified"
                )
            else:
                reason = "category not verifiable"
            report.append({**entry, "outcome": "discovery only",
                           "reason": reason})

    # The naming step: every promoted channel holds a locked
    # ticker before it can stand on the board. assign() is a
    # no-op for a channel already locked, so a re-run of this
    # pass can never rename anyone.
    registry = tickers.load_registry()
    for entry in promoted:
        entry["ticker"] = tickers.assign(
            entry["channel_id"], entry["name"], registry, save=False
        )
    tickers.save_registry(registry)
    by_id = {e["channel_id"]: e for e in promoted}
    for rec in report:
        if rec["channel_id"] in by_id:
            rec["ticker"] = by_id[rec["channel_id"]]["ticker"]

    for entry in promoted:
        if entry["channel_id"] in board_ids:
            continue
        board.append({
            "channel_id": entry["channel_id"],
            "name": entry["name"],
            "url": entry["url"],
            "warmth": "Radar promotion, API verified 2026-12-05",
        })
    board_path.write_text(json.dumps(board, indent=1) + "\n")

    # The discovery layer is merged, never replaced: channels held
    # on earlier passes keep their place, today's held join them,
    # and anyone promoted today leaves it.
    rising_path = DATA / "rising-latest.json"
    rising = []
    if rising_path.exists():
        old = json.loads(rising_path.read_text())
        rising = [
            c for c in old.get("channels", [])
            if c["channel_id"] not in by_id
        ]
    held_ids = {e["channel_id"] for e in held}
    rising = [c for c in rising if c["channel_id"] not in held_ids]
    rising.extend(held)
    rising.sort(key=lambda e: (e["health"] or 0), reverse=True)
    rising_path.write_text(json.dumps({
        "generated_at": "2026-12-05",
        "channels": rising,
    }, indent=1) + "\n")

    (DATA / "launch-promotion-2026-12-05.json").write_text(
        json.dumps({"promoted": len(promoted), "records": report}, indent=1)
        + "\n"
    )
    print(f"promoted {len(promoted)}, discovery {len(held)}, "
          f"board now {len(board)}")
    print("CATEGORIES block for build-data.mjs:")
    for entry in promoted:
        print(
            f'  "{entry["channel_id"]}": '
            f'{json.dumps(CATEGORIES[entry["name"]])}, // {entry["name"]}'
        )


if __name__ == "__main__":
    main()
