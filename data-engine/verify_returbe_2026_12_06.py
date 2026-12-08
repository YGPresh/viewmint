#!/usr/bin/env python3
"""Returbe-board verification, 2026-12-06 radar sweep.

The 16 channels on Returbe's Dec 2026 low-competition board (data Dec 4)
plus 2Star, named in the article text. Same house verification as the
chatter leg: resolve by yt-dlp search, exact counts from the YouTube
Data API, latest videos through the yt-dlp house route, oldest video's
upload date from one non-flat read. Third-party figures are never
carried as fact. Writes data/returbe-verify-2026-12-06.json.
"""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))
from verify_chatter_2026_12_06 import verify  # noqa: E402

NAMES = [
    ("Overruled!", "returbe Dec 2026 board"),
    ("SuperScale", "returbe Dec 2026 board"),
    ("Kosta Karas", "returbe Dec 2026 board"),
    ("No Way Up", "returbe Dec 2026 board"),
    ("FixLab", "returbe Dec 2026 board"),
    ("youSeeWhy", "returbe Dec 2026 board"),
    ("Spil ;)", "returbe Dec 2026 board"),
    ("Screen Thinking", "returbe Dec 2026 board"),
    ("Pulso Animal", "returbe Dec 2026 board"),
    ("Rocketyard", "returbe Dec 2026 board"),
    ("Urbanomaly", "returbe Dec 2026 board"),
    ("Rare House Files", "returbe Dec 2026 board"),
    ("BrainWhiz", "returbe Dec 2026 board"),
    ("SECTION VI", "returbe Dec 2026 board"),
    ("TRACEFRAME", "returbe Dec 2026 board"),
    ("Warm Inside", "returbe Dec 2026 board"),
    ("2Star", "returbe Dec 2026 text"),
]


def main():
    with ThreadPoolExecutor(max_workers=3) as pool:
        records = list(pool.map(verify, NAMES))
    path = DATA / "returbe-verify-2026-12-06.json"
    path.write_text(json.dumps(
        {"generated_at": "2026-12-06", "records": records}, indent=1))
    print(f"wrote {path} with {len(records)} records")


if __name__ == "__main__":
    main()
