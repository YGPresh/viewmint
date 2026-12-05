#!/usr/bin/env python3
"""Launch wave promotion (2026-12-04, Bami's launch ruling).

Reads data/launch-verify-2026-12-04.json (fresh API verified counts
and fresh latest 8 averages) and applies the launch rule:

  a caught channel joins the board when its subscriber count is
  verified through the official API AND its fresh health is 1.0 or
  above AND its category was verified from its real channel
  description and latest video titles (the labels below, each called
  on that evidence and printed for the record).

Channels that pass the numbers but fail category verification stay
in the discovery layer (data/rising-latest.json), with the reason
recorded in data/launch-promotion-2026-12-04.json. Birth babies that
do not promote ride the discovery layer too: they are what the birth
watch is watching. Nothing already on the board is ever removed.

THE NAMING STEP (locked 2026-12-05): the moment a channel joins
the board it receives its coin ticker from the naming rule in
tickers.py, locked into the registry at data/tickers.json. A
promoted channel never reaches the board without a locked
ticker, and a locked ticker is never regenerated.

Run with the tools venv python: ~/workspace/tools/venv/bin/python launch_promote.py
"""
import json
from pathlib import Path

import tickers

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"

# Category per channel name, verified 2026-12-04 from the channel's
# own API description and its latest video titles (see the verify
# file for the evidence). Channels absent here either failed the
# numbers or could not be honestly categorised.
CATEGORIES = {
    "The Ring Historian": "Sports Stories",
    "Hagerty Drivers Foundation": "Nature & Auto",
    "The Sterling Archive": "History",
    "George Clicks": "Business",
    "Dynasty Documentaries": "Sports Stories",
    "Fireplace Stories": "History",
    "More Than Athletes": "Sports Stories",
    "Sport X": "Sports Stories",
    "Species | Documenting AGI": "AI & Tech",
    "Selwen": "Gaming & Culture",
    "NEW Unsolved Mysteries": "True Crime & Mystery",
    "World Tour": "Travel",
    "Actual Space": "Space & Science",
    "Red Trailz": "Stories & Narration",
    "THE SQUIDD": "Nature & Auto",
    "Fight Story": "Sports Stories",
    "Deeply Criminal": "True Crime & Mystery",
    "Sleepy Mystery Channel": "True Crime & Mystery",
    "Crimes Of Reddit": "True Crime & Mystery",
    "babyjamie1": "Stories & Narration",
    "AM I?": "AI & Tech",
    "Sakharu Baguette": "Gaming & Culture",
    "Red File": "True Crime & Mystery",
    "I Finished A Video Game": "Gaming & Culture",
    "DarkSideSports": "Sports Stories",
    "Primetime Crime": "True Crime & Mystery",
    "Barely Sociable": "True Crime & Mystery",
    "Crackle Celebrity Insider": "Celebrity & Entertainment",
    "Her Crime Stories & Mysteries": "True Crime & Mystery",
    "automobilistic": "Nature & Auto",
    "STAYAWAKE - Crime & Psychology": "True Crime & Mystery",
    "Dr Insanity": "True Crime & Mystery",
    "Gaming Historian": "Gaming & Culture",
    "Big Company": "Business",
    "Piotrekz Productions": "Sports Stories",
    "Caught on Record": "True Crime & Mystery",
}

# Why a numbers passing channel was held in the discovery layer.
HELD = {
    "Tom O'Regan": (
        "category not verifiable: the description carries no signal "
        "and the latest titles mix history, chess and music comedy"
    ),
    "VICE Forever": (
        "category not verifiable: a mixed archive channel whose "
        "description and latest titles span business, money and "
        "society documentaries with no single honest label"
    ),
    "Nagorik Multimedia Group": (
        "category not verifiable: the description describes a cinema "
        "and music platform and the latest titles are re uploaded "
        "network episodes, not the channel's own true crime work"
    ),
}


def main():
    verify = json.loads((DATA / "launch-verify-2026-12-04.json").read_text())
    records = verify["records"]
    board_path = HERE / "channels.json"
    board = json.loads(board_path.read_text())
    board_ids = {c["channel_id"] for c in board if c.get("channel_id")}

    promoted = []
    rising = []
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
            rising.append(entry)
            if not numbers_pass:
                reason = (
                    "numbers no longer pass: fresh health "
                    f"{health} against the 1.0 bar"
                    if isinstance(health, (int, float))
                    else "subscriber count could not be verified"
                )
            else:
                reason = HELD.get(rec["name"], "category not verifiable")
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
            "warmth": "Launch wave promotion, API verified 2026-12-04",
        })
    board_path.write_text(json.dumps(board, indent=1) + "\n")

    rising.sort(key=lambda e: (e["health"] or 0), reverse=True)
    (DATA / "rising-latest.json").write_text(json.dumps({
        "generated_at": "2026-12-04",
        "channels": rising,
    }, indent=1) + "\n")
    (DATA / "launch-promotion-2026-12-04.json").write_text(
        json.dumps({"promoted": len(promoted), "records": report}, indent=1)
        + "\n"
    )
    print(f"promoted {len(promoted)}, discovery {len(rising)}, "
          f"board now {len(board)}")
    print("CATEGORIES block for build-data.mjs:")
    for entry in promoted:
        print(
            f'  "{entry["channel_id"]}": '
            f'{json.dumps(CATEGORIES[entry["name"]])}, // {entry["name"]}'
        )


if __name__ == "__main__":
    main()
