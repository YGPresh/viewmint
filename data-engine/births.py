#!/usr/bin/env python3
"""Coin births: the record of every format or style coin birth.

A birth is a public event on ViewMint, not plumbing. When a format
or a style basket clears the Spread bar and its coin is created on
chain, the minting road writes one entry here; the site reads this
file through build-data.mjs and shows the birth on the Formats page
and the homepage strip.

Honesty rules, standing:
  - An entry becomes "born" only when the coin exists on chain.
    born_on and minted_at come from the creation transaction
    itself, never from a plan.
  - scheduled_for is set only when a real mint date has been
    fixed; otherwise it stays null and no countdown is shown.
  - evidence is the engine's own reading (members, climbers,
    combined views) with its as_of date, never a rounded story.

Usage:
  python3 births.py show
  python3 births.py expect --id the-story-of --kind format \
      --name "The Story Of" --stage spread \
      --members 12 --climbers 3 --combined-views 12147200 \
      --combined-daily-views 45096 --as-of 2026-12-04
  python3 births.py born --id the-story-of \
      --minted-at 2026-12-05T01:02:03Z --coin-json coin.json \
      --members 12 --climbers 3 --combined-views 12147200 \
      --combined-daily-views 45096 --as-of 2026-12-05
  python3 births.py schedule --id the-story-of --date 2026-12-06

The coin JSON file carries the coin object exactly as the basket
record holds it (coin_id, coin_pda, create_sig, creator claim
pool, network, program).
"""

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

DATA = Path(__file__).parent / "data"
BIRTHS_FILE = DATA / "births.json"


def load():
    if BIRTHS_FILE.exists():
        return json.loads(BIRTHS_FILE.read_text())
    return {"updated": None, "births": []}


def save(record):
    record["updated"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    BIRTHS_FILE.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n")


def evidence_from(args):
    return {
        "as_of": args.as_of,
        "members": args.members,
        "climbers": args.climbers,
        "combined_views": args.combined_views,
        "combined_daily_views": args.combined_daily_views,
    }


def upsert(record, entry):
    for i, old in enumerate(record["births"]):
        if old["id"] == entry["id"]:
            record["births"][i] = entry
            return
    record["births"].append(entry)


def find(record, basket_id):
    for entry in record["births"]:
        if entry["id"] == basket_id:
            return entry
    return None


def cmd_show(args):
    record = load()
    print(json.dumps(record, indent=2, sort_keys=True))
    return 0


def cmd_expect(args):
    record = load()
    old = find(record, args.id) or {}
    entry = {
        "id": args.id,
        "kind": args.kind,
        "name": args.name,
        "status": "expected",
        "stage_at_birth": args.stage,
        "born_on": old.get("born_on"),
        "minted_at": old.get("minted_at"),
        "scheduled_for": old.get("scheduled_for"),
        "evidence": evidence_from(args),
        "coin": old.get("coin"),
    }
    if old.get("status") == "born":
        print(f"{args.id} is already born; expect refused")
        return 1
    upsert(record, entry)
    save(record)
    print(f"expected: {args.id} ({args.name})")
    return 0


def cmd_schedule(args):
    record = load()
    entry = find(record, args.id)
    if entry is None:
        print(f"no birth entry for {args.id}; run expect first")
        return 1
    entry["scheduled_for"] = args.date
    save(record)
    print(f"scheduled: {args.id} for {args.date}")
    return 0


def cmd_born(args):
    record = load()
    old = find(record, args.id) or {}
    coin = json.loads(Path(args.coin_json).read_text())
    entry = {
        "id": args.id,
        "kind": old.get("kind", args.kind),
        "name": old.get("name", args.name),
        "status": "born",
        "stage_at_birth": old.get("stage_at_birth", args.stage),
        "born_on": args.minted_at[:10],
        "minted_at": args.minted_at,
        "scheduled_for": None,
        "evidence": evidence_from(args),
        "coin": coin,
    }
    upsert(record, entry)
    save(record)
    print(f"born: {args.id} on {entry['born_on']} coin {coin.get('coin_pda')}")
    return 0


def add_evidence_args(p):
    p.add_argument("--members", type=int, required=True)
    p.add_argument("--climbers", type=int, required=True)
    p.add_argument("--combined-views", type=int, required=True)
    p.add_argument("--combined-daily-views", type=int, default=None)
    p.add_argument("--as-of", required=True)


def main():
    parser = argparse.ArgumentParser(description="ViewMint coin births record")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("show").set_defaults(fn=cmd_show)

    p = sub.add_parser("expect")
    p.add_argument("--id", required=True)
    p.add_argument("--kind", choices=["format", "style"], default="format")
    p.add_argument("--name", required=True)
    p.add_argument("--stage", default="spread")
    add_evidence_args(p)
    p.set_defaults(fn=cmd_expect)

    p = sub.add_parser("schedule")
    p.add_argument("--id", required=True)
    p.add_argument("--date", required=True, help="ISO date the mint is fixed for")
    p.set_defaults(fn=cmd_schedule)

    p = sub.add_parser("born")
    p.add_argument("--id", required=True)
    p.add_argument("--kind", choices=["format", "style"], default="format")
    p.add_argument("--name")
    p.add_argument("--stage", default="spread")
    p.add_argument("--minted-at", required=True,
                   help="ISO time of the coin creation transaction")
    p.add_argument("--coin-json", required=True,
                   help="file holding the coin object from the basket record")
    add_evidence_args(p)
    p.set_defaults(fn=cmd_born)

    args = parser.parse_args()
    raise SystemExit(args.fn(args))


if __name__ == "__main__":
    main()
