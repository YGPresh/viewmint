#!/usr/bin/env python3
"""Repair pass for the daily snapshot's exact view counts.

The first snapshot run under the exact views pass (2026-12-05,
Wave C) landed while the hourly collector and a data publish run
were pulling from YouTube side by side, and the extractor was
throttled: 199 of 797 listed videos kept the rounded flat count,
Story of X's top video among them. This pass tops the newest
snapshot up through the very code path the snapshot itself uses
(snapshot.exact_views_pass with only_missing), then rewrites the
dated snapshot file and today's lines of data/history.jsonl in
the same shape snapshot.py writes them, so the record the
metrics layer reads is exact wherever the exact read can be had
at all. Videos whose exact read still fails keep their flat
count and their views_exact false flag, in the open.

Run: ~/workspace/tools/venv/bin/python repair_exact_views.py
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))
import snapshot  # noqa: E402


def main():
    snaps = sorted(DATA.glob("snapshot-*.json"))
    if not snaps:
        print("no snapshot found")
        return 1
    path = snaps[-1]
    records = json.loads(path.read_text())
    stamp = records[0]["date"] if records else path.stem.replace("snapshot-", "")
    exact, fallback = snapshot.exact_views_pass(records, only_missing=True)
    print(f"repair pass on {path.name}: {exact} topped up exact, "
          f"{fallback} still on the flat count")
    path.write_text(json.dumps(records, indent=2))
    history_path = DATA / "history.jsonl"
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
    print(f"rewrote {path.name} and today's history lines")
    return 0


if __name__ == "__main__":
    sys.exit(main())
