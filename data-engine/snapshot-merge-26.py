#!/usr/bin/env python3
"""Wave 1 merge (Dec 6, 2026): the full snapshot.py run died with
the service restart before writing anything. This script fetches
ONLY the board channels missing from today's snapshot file,
using snapshot.py's own fetch functions and record shape, merges
them into today's snapshot file and rewrites today's history
rows exactly as snapshot.py main() does (today's rows replaced
by the merged record set). The 83 records from this morning's
completed 06:30 run stand untouched. Cohort and member phases
are not run here; they refresh on the next full daily snapshot.
"""
import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("snapshot", HERE / "snapshot.py")
snap = importlib.util.module_from_spec(spec)
spec.loader.exec_module(snap)

now = datetime.now(timezone.utc)
stamp = now.strftime("%Y-%m-%d")
data_dir = HERE / "data"
snap_path = data_dir / f"snapshot-{stamp}.json"
existing = json.loads(snap_path.read_text())
have = {r["channel_id"] for r in existing}
channels = json.loads((HERE / "channels.json").read_text())
missing = [c for c in channels if c.get("channel_id") not in have]
print(f"existing {len(existing)}; board {len(channels)}; missing {len(missing)}", flush=True)

new_records = []
for ch in missing:
    rec = {
        "date": stamp,
        "taken_at": now.isoformat(),
        "name": ch["name"],
        "channel_id": ch.get("channel_id"),
        "url": ch["url"],
        "subscribers": None,
        "avatar_url": None,
        "latest_videos": [],
        "error": None,
    }
    try:
        rec["avatar_url"] = snap.fetch_avatar(ch["url"])
        info = snap.fetch_channel(ch["url"])
        entries = [e for e in info.get("entries", []) if e]
        rec["channel_id"] = info.get("channel_id") or rec["channel_id"]
        rec["subscribers"] = info.get("channel_follower_count")
        if rec["subscribers"] is None and entries:
            rec["subscribers"] = entries[0].get("channel_follower_count")
        for e in entries:
            rec["latest_videos"].append({
                "id": e.get("id"),
                "title": e.get("title"),
                "views": e.get("view_count"),
                "upload_date": e.get("upload_date"),
                "duration": e.get("duration"),
            })
    except Exception as exc:
        rec["error"] = str(exc)
    if rec["subscribers"] is None:
        rec["subscribers"] = snap.fetch_subscribers_api(rec["channel_id"])
    new_records.append(rec)
    status = "OK" if rec["error"] is None else "ERROR"
    print(f"{status} {rec['name']}: subs={rec['subscribers']} videos={len(rec['latest_videos'])}", flush=True)

exact, fallback = snap.exact_views_pass(new_records)
print(f"exact views pass (new only): {exact} exact, {fallback} kept the flat count", flush=True)

records = existing + new_records
snap_path.write_text(json.dumps(records, indent=2))
history_path = data_dir / "history.jsonl"
kept = []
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
print(f"Wrote {snap_path} with {len(records)} records; history rows for {stamp} replaced", flush=True)
