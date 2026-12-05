#!/usr/bin/env python3
"""Backfill thumbnails for the new upload watch.

Every registration in data/new-uploads.json gains the video's
thumbnail URL (the same i.ytimg.com shape the site already uses
for top video thumbnails), so the channel pages' New Upload Watch
cards can show the picture, not bare text. Registrations made
after 2026-12-03 carry the thumbnail from discovery in hourly.py;
this fills in the ones registered before. Idempotent: entries
that already carry a thumbnail are left untouched.

Run with the tools venv python:
  ~/workspace/tools/venv/bin/python backfill_upload_thumbnails.py
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
UPLOADS = DATA / "new-uploads.json"


def main():
    if not UPLOADS.exists():
        print("no new-uploads.json yet")
        return
    uploads = json.loads(UPLOADS.read_text())
    filled = 0
    for vid, info in uploads.items():
        if not info.get("thumbnail"):
            info["thumbnail"] = f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"
            filled += 1
    UPLOADS.write_text(json.dumps(uploads, indent=1))
    print(f"thumbnails: {filled} filled, {len(uploads)} registrations total")


if __name__ == "__main__":
    main()
