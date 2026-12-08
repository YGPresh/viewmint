#!/usr/bin/env python3
"""Radar promotion pass, 2026-12-08 (the head's ruling under the
founder's brain instruction: verified radar finds no longer wait
for the founder's word; the head rules on measurement and product
judgment).

Reads data/launch-verify-2026-12-08.json (fresh API verified counts
and fresh latest 8 averages for the 12 script-leg and birth-watch
channels that cleared the bar in the Dec 8 radar sweep) and
data/chatter-verify-2026-12-08.json (the 48 chatter-leg names
verified on YouTube itself today: the never-run Dec 7 list plus
today's new names from the Returbe Dec 2026 board, the Returbe
6-patterns article and the becomeviral data-chart piece), and
applies the house rule, the same road the Dec 5 and Dec 6 launch
promotions passed:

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
reason recorded in data/launch-promotion-2026-12-08.json. Channels
that fail the numbers bar are recorded with their reason but do
not enter the discovery layer. Names that could not be resolved
to a channel at all are not finds and appear only in the radar
log. Nothing already on the board is ever removed.

THE NAMING STEP (locked 2026-12-06): the moment a channel joins
the board it receives its coin ticker from the naming rule in
tickers.py, locked into the registry at data/tickers.json. A
promoted channel never reaches the board without a locked
ticker, and a locked ticker is never regenerated.

The CATEGORIES block is applied to both build-data.mjs copies
(site/scripts/build-data.mjs and repo-starter/scripts/build-data.mjs),
the way Dec 6 did. The hackathon/public-repo copy is a stale
submission snapshot and is left untouched.

Run with the tools venv python:
~/workspace/tools/venv/bin/python launch_promote_2026_12_08.py
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import tickers

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
ROOT = HERE.parent

# Category per channel name, verified 2026-12-08 from the channel's
# own API description and its latest video titles (see the verify
# files for the evidence). Channels absent here either failed the
# numbers or could not be honestly categorised.
CATEGORIES = {
    # script leg
    "Drawn In": "Stories & Narration",
    "Mythological Man": "History",
    "Invoxion": "Stories & Narration",
    # chatter leg
    "Gribnax": "History",
    "Telltale Boats": "History",
    "Film Reflections": "Celebrity & Entertainment",
    "Lerius": "Gaming & Culture",
    "Bit by Bit Explained": "Space & Science",
    "Deep Past": "History",
    "Forgotten US Military": "History",
    "Maybe Smart": "Stories & Narration",
    "rooked": "Stories & Narration",
    "Headlamp Guy": "Stories & Narration",
    "Okeanos History": "History",
    "Otto Stories": "Celebrity & Entertainment",
    "ApexMorph": "Nature & Auto",
    "Lazarus Films": "Stories & Narration",
    "Lived Inside": "History",
    "Breachfall": "History",
    "SB docs": "Stories & Narration",
    "Colossal Feats": "History",
    "TRZ_FTB": "Stories & Narration",
    "Mr. Company": "Business",
    "Pulso Animal": "Nature & Auto",
}

# Why a channel was held in the discovery layer on this pass.
HELD = {
    # script leg
    "Barry": (
        "re-upload: the single video is 'A Football Life | Lawrence "
        "Taylor', an NFL Films title, on a channel with an empty "
        "description and one video total; not the channel's own work, "
        "and the fresh health of 621.642 rests on that one video"
    ),
    "tales by ify": (
        "held on scale: 1 video carries the whole channel (the "
        "1,600,000 view African folktales story); the description is "
        "the channel's own, recheck when the catalogue has a real base"
    ),
    "Tonton Channel": (
        "held on scale: 2 videos, the fresh health of 114.65 rests on "
        "the single 1,800,000 view missing-people documentary; "
        "recheck when the catalogue grows"
    ),
    "TheTimelessFootage": (
        "re-upload/archive channel: the description says it is a "
        "curated archive sharing non-fiction film from the past, and "
        "the three titles are episodes of an existing History of Rock "
        "'n' Roll documentary series, not the channel's own work"
    ),
    "Atlas Current": (
        "category not verifiable and scale: 4 subscribers, the "
        "description promises USA news commentary but the titles mix "
        "political news rants with survival documentaries (Nazino "
        "Island, Greely, Tromelin, Andes), no single honest label"
    ),
    "Trev M": (
        "re-upload channel: the description is empty and the 15 "
        "titles are other people's lectures and films (Arkani-Hamed, "
        "Feynman, BBC Horizon documentaries), not the channel's own "
        "work"
    ),
    "Vaibhav Tripathi": (
        "category not verifiable: the description is 'discussion over "
        "frontier tech and people' and the 4 titles span "
        "superintelligence, US socialists and China's AI masterplan, "
        "no single honest label yet"
    ),
    "Landfall": (
        "held on scale: 2 videos, the fresh health of 27.914 rests on "
        "the 873,000 view '6 Boys Vanished at Sea' video; the channel "
        "is young (first upload 2026-10-13) and original, recheck when "
        "the catalogue has a real base"
    ),
    "SIRIUS": (
        "category not verifiable: the 19 titles are 'disturbing' "
        "listicles spanning movies, games, Reddit icebergs, TikTok "
        "mysteries and true crime, no single honest label; also the "
        "birth-watch young flag conflicts with the API channel "
        "creation date 2022-11-22"
    ),
    # chatter leg
    "ROOM 13": (
        "compilation channel: the description says it is home to "
        "scary videos and paranormal footage caught on camera, and "
        "the 108 titles are numbered scary-video compilations, not "
        "the channel's own work"
    ),
    "Kosta Karas": (
        "category not verifiable (same as Dec 6): personal essays "
        "mixing college life, AI and job rejection, no single honest "
        "label"
    ),
    "Urbanomaly": (
        "category not verifiable (same as Dec 6): description empty, "
        "titles span celebrity mansions and architecture criticism, "
        "no single honest label yet"
    ),
    "TRACEFRAME": (
        "held on scale: 3 subscribers, 1 video, a 'TraceFrame Beta Is "
        "Live' product promo, not a channel"
    ),
    "Data Doggo": (
        "held on scale and dormancy: 3 videos, first upload "
        "2019-10-23, nothing since; the author's own abandoned "
        "data-chart experiment"
    ),
}


def apply_categories(entries):
    """Append the new CATEGORIES entries to both live build-data.mjs
    copies, before the closing brace of the CATEGORIES map. Verifies
    both files still parse with node."""
    for rel in ("site/scripts/build-data.mjs",
                "repo-starter/scripts/build-data.mjs"):
        path = ROOT / rel
        text = path.read_text()
        m = re.search(r"(const CATEGORIES = \{.*?)(\n\};)", text, re.S)
        if not m:
            raise SystemExit(f"CATEGORIES map not found in {path}")
        block = m.group(1)
        lines = []
        for cid, cat, name in entries:
            if f'"{cid}"' in block:
                continue
            lines.append(f'  "{cid}": {json.dumps(cat)}, // {name}')
        if not lines:
            print(f"{rel}: categories already present")
            continue
        new = block + "\n" + "\n".join(lines) + m.group(2)
        path.write_text(text[:m.start()] + new + text[m.end():])
        out = subprocess.run(["node", "--check", str(path)],
                             capture_output=True, text=True)
        if out.returncode != 0:
            raise SystemExit(f"node --check failed for {path}: "
                             f"{out.stderr[-300:]}")
        print(f"{rel}: added {len(lines)} categories, parses clean")


def main():
    launch = json.loads((DATA / "launch-verify-2026-12-08.json")
                        .read_text())
    chatter = json.loads((DATA / "chatter-verify-2026-12-08.json")
                         .read_text())
    records = list(launch["records"])
    for rec in chatter["records"]:
        if not rec.get("channel_id"):
            continue  # unresolved: not a find, radar log only
        rec = dict(rec)
        rec.setdefault("source", rec.get("origin", "chatter leg"))
        records.append(rec)

    board_path = HERE / "channels.json"
    board = json.loads(board_path.read_text())
    board_ids = {c["channel_id"] for c in board if c.get("channel_id")}

    promoted = []
    held = []
    below_bar = []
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
        elif numbers_pass:
            held.append(entry)
            reason = HELD.get(
                rec["name"], "category not verifiable")
            report.append({**entry, "outcome": "discovery only",
                           "reason": reason})
        else:
            below_bar.append(entry)
            reason = (
                "numbers no longer pass: fresh health "
                f"{health} against the 1.0 bar"
                if isinstance(health, (int, float))
                else "subscriber count could not be verified"
            )
            if rec["name"] == "FixLab":
                reason += ("; and the resolved channel is a life-hack "
                           "channel, not Returbe's 6.5M-view FixLab")
            report.append({**entry, "outcome": "below bar",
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
            "warmth": "Radar promotion, API verified 2026-12-08",
        })
    board_path.write_text(json.dumps(board, indent=1) + "\n")

    # The discovery layer is merged, never replaced: channels held
    # on earlier passes keep their place, today's held join them,
    # and anyone promoted today leaves it. Below-bar channels do
    # not enter the discovery layer.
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
        "generated_at": "2026-12-08",
        "channels": rising,
    }, indent=1) + "\n")

    (DATA / "launch-promotion-2026-12-08.json").write_text(
        json.dumps({"promoted": len(promoted),
                    "held": len(held),
                    "below_bar": len(below_bar),
                    "records": report}, indent=1)
        + "\n"
    )
    print(f"promoted {len(promoted)}, held {len(held)}, "
          f"below bar {len(below_bar)}, board now {len(board)}")
    print("CATEGORIES block for build-data.mjs:")
    cat_entries = []
    for entry in promoted:
        cat_entries.append((entry["channel_id"],
                            CATEGORIES[entry["name"]], entry["name"]))
        print(
            f'  "{entry["channel_id"]}": '
            f'{json.dumps(CATEGORIES[entry["name"]])}, // {entry["name"]}'
        )
    apply_categories(cat_entries)


if __name__ == "__main__":
    main()
