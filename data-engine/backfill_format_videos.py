#!/usr/bin/env python3
"""Backfill per channel basket videos into data/formats-latest.json.

Bami's catch, 2026-12-04: the format pages named only the channel
on each member row; the videos that actually make up the format
were nowhere on the row. stages.py format_groups now emits each
member channel's matched videos itself (the videos whose titles
put the channel in the group), but formats-latest.json on disk was
written by the older run and carries no per channel videos.

This bridge reruns the engine's own format_groups and
merge_baskets over the same stored inputs the last stages run
used: the board and cohort pools rebuilt from their snapshot
files by stages' own pool functions, the radar candidates file,
the stored birth watch (the same records a skip_birth run
reuses), and the scored channel rows stored in
data/stages-latest.json. No network, no new pulls, no estimates.

It writes nothing on trust: every recomputed group must match the
published group exactly (same member channels, same video_count,
same combined_views) and every basket likewise (same members,
same channel_count, same combined_views). Any mismatch leaves
formats-latest.json untouched and names the failure. Once
stages.py runs again in the daily sweep this bridge is a no op:
the engine output already carries the videos.

Run:
  ~/workspace/tools/venv/bin/python backfill_format_videos.py
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))

import stages  # noqa: E402


def main():
    published = json.loads((DATA / "formats-latest.json").read_text())
    stored = json.loads((DATA / "stages-latest.json").read_text())
    channel_rows = stored.get("channels", [])

    birth = []
    birth_file = DATA / "birth-watch-latest.json"
    if birth_file.exists():
        try:
            birth = json.loads(birth_file.read_text()).get("channels", [])
        except json.JSONDecodeError:
            birth = []

    # The same merge stages.py main performs: one record per
    # channel, richest pool wins (board, cohort, birth, radar).
    merged, seen_ids = [], set()
    pools = stages.pool_board() + stages.pool_cohort() + birth + \
        stages.pool_candidates()
    for ch in pools:
        if ch["channel_id"] in seen_ids:
            continue
        seen_ids.add(ch["channel_id"])
        merged.append(ch)

    groups = stages.format_groups(merged, channel_rows)
    baskets = stages.merge_baskets(groups, channel_rows)

    failures = []
    pub_groups = {g["key"]: g for g in published.get("groups", [])}
    new_groups = {g["key"]: g for g in groups}
    if set(pub_groups) != set(new_groups):
        failures.append(
            f"group set differs: published {sorted(pub_groups)} "
            f"against recomputed {sorted(new_groups)}")
    for key, pub in pub_groups.items():
        new = new_groups.get(key)
        if new is None:
            continue
        checks = [
            ("video_count", pub.get("video_count"), new.get("video_count")),
            ("combined_views", pub.get("combined_views"),
             new.get("combined_views")),
            ("channels",
             sorted(c["channel_id"] for c in pub.get("channels", [])),
             sorted(c["channel_id"] for c in new.get("channels", []))),
        ]
        for field, want, got in checks:
            if want != got:
                failures.append(f"{key} {field}: published {want} "
                                f"against recomputed {got}")
        if not any(f.startswith(key) for f in failures):
            n = sum(len(c.get("videos") or [])
                    for c in new.get("channels", []))
            print(f"GROUP OK   {key}: {n} member videos, counts and "
                  f"combined views reproduced exactly")

    pub_baskets = {b["id"]: b for b in published.get("baskets", [])}
    new_baskets = {b["id"]: b for b in baskets}
    if set(pub_baskets) != set(new_baskets):
        failures.append(
            f"basket set differs: published {sorted(pub_baskets)} "
            f"against recomputed {sorted(new_baskets)}")
    for bid, pub in pub_baskets.items():
        new = new_baskets.get(bid)
        if new is None:
            continue
        checks = [
            ("channel_count", pub.get("channel_count"),
             new.get("channel_count")),
            ("combined_views", pub.get("combined_views"),
             new.get("combined_views")),
            ("channels",
             sorted(c["channel_id"] for c in pub.get("channels", [])),
             sorted(c["channel_id"] for c in new.get("channels", []))),
        ]
        for field, want, got in checks:
            if want != got:
                failures.append(f"basket {bid} {field}: published "
                                f"{want} against recomputed {got}")
        if not any(f.startswith(f"basket {bid}") for f in failures):
            n = sum(len(c.get("videos") or [])
                    for c in new.get("channels", []))
            print(f"BASKET OK  {bid}: {n} member videos across "
                  f"{len(new.get('channels', []))} channels")

    if failures:
        print("NOT WRITTEN. Proof failures:")
        for f in failures:
            print("  -", f)
        return 1

    out = {
        "generated_at": published.get("generated_at"),
        "groups": groups,
        "baskets": baskets,
    }
    (DATA / "formats-latest.json").write_text(json.dumps(out, indent=1))
    print("wrote data/formats-latest.json with per channel videos "
          "on every group and basket member")
    return 0


if __name__ == "__main__":
    sys.exit(main())
