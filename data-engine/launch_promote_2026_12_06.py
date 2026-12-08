#!/usr/bin/env python3
"""Radar promotion pass, 2026-12-06 (the head's ruling under the
founder's brain instruction: verified radar finds no longer wait
for the founder's word; the head rules on measurement and product
judgment).

Reads data/launch-verify-2026-12-06.json (fresh API verified counts
and fresh latest 8 averages for the 33 channels that cleared the
bar in the Dec 6 radar sweep) and applies the house rule, the same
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
reason recorded in data/launch-promotion-2026-12-06.json. Nothing
already on the board is ever removed.

THE NAMING STEP (locked 2026-12-06): the moment a channel joins
the board it receives its coin ticker from the naming rule in
tickers.py, locked into the registry at data/tickers.json. A
promoted channel never reaches the board without a locked
ticker, and a locked ticker is never regenerated.

Run with the tools venv python:
~/workspace/tools/venv/bin/python launch_promote_2026_12_06.py
"""
import json
from pathlib import Path

import tickers

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"

# Category per channel name, verified 2026-12-06 from the channel's
# own API description and its latest video titles (see the verify
# file for the evidence). Channels absent here either failed the
# numbers or could not be honestly categorised.
CATEGORIES = {
    "No Rewatch": "Stories & Narration",
    "StickMayhem": "History",
    "Black Box Archives": "History",
    "Tom Compagnoni": "Celebrity & Entertainment",
    "Grim Ledger": "Gaming & Culture",
    "POV Wealth Pathways": "Business",
    "Retro Refactored": "Gaming & Culture",
    "PlanetIF": "Stories & Narration",
    "American Court TV": "True Crime & Mystery",
    "Barracks Bag": "History",
    "Read Before Dark": "Stories & Narration",
    "StickMania": "Nature & Auto",
    "ByShowFact": "Space & Science",
    "Rover Explains": "Gaming & Culture",
    "Overruled!": "True Crime & Mystery",
    "youSeeWhy": "Space & Science",
    "Screen Thinking": "Stories & Narration",
    "Rocketyard": "Space & Science",
    "SECTION VI": "Gaming & Culture",
    "Warm Inside": "History",
    "SuperScale": "Gaming & Culture",
    "No Way Up": "History",
    "Spil ;)": "Gaming & Culture",
    "Wildlife Canada": "Nature & Auto",
    "Mr. Silence": "True Crime & Mystery",
    "mcsleepy": "Gaming & Culture",
}

# Why a channel was held in the discovery layer on this pass.
HELD = {
    "statiqXP": (
        "category not verifiable: the description is empty and the "
        "two titles span lost flash games and lost media sleep, no "
        "single honest label yet; 2 videos with one 970,000 view "
        "video carrying the fresh health of 255.789, recheck as the "
        "catalogue grows"
    ),
    "ChessLibrary": (
        "re-upload operation: the description says 'A Collection of "
        "Chess Videos' and all three titles are existing full "
        "documentaries (Kasparov-Karpov 1990, Game Over 2003, "
        "Bobby Fischer biography), not the channel's own work"
    ),
    "DocuNation": (
        "re-upload channel: the description says the channel "
        "'features' documentaries and the titles are other people's "
        "films, including a David Attenborough documentary"
    ),
    "Three Reel Films": (
        "held on scale and dormancy: 2 videos, nothing uploaded "
        "since 2016, the fresh health of 56.341 rests on one "
        "19,000 view video; recheck if the channel ever posts again"
    ),
    "Luci Hunt": (
        "re-upload channel: the description is empty and the 31 "
        "titles are full documentaries on unrelated topics "
        "(Packard, Mutter Museum, jellyfish, worms, super guns), "
        "no original work"
    ),
    "The Muskegon Mosaic": (
        "institutional channel: produced by the Muskegon Area ISD "
        "(a public school district), not an owner-run creator channel"
    ),
    "The Red Shift Scrolls": (
        "held on scale: 1 long video carries the whole channel "
        "(the other 3 uploads are Shorts); the fresh health of "
        "121.533 rests on the single 666,000 view video; the AI "
        "short film format is honest, recheck when the catalogue "
        "has a real base"
    ),
}


def main():
    verify = json.loads((DATA / "launch-verify-2026-12-06.json").read_text())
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
            "warmth": "Radar promotion, API verified 2026-12-06",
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
        "generated_at": "2026-12-06",
        "channels": rising,
    }, indent=1) + "\n")

    (DATA / "launch-promotion-2026-12-06.json").write_text(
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
