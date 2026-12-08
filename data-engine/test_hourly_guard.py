#!/usr/bin/env python3
"""Synthetic proof for the collector rounded count guard in
hourly.py (Wave C, 2026-12-05).

Feeds the guard the shapes the house has proven, and the shapes a
healthy collector reads every hour:

  exact readings pass, including small counts and counts that
  merely end in zeros below the guard floor;
  the poisoned shapes are refused, including a rounded reading
  that stands ABOVE the last exact one (556,000 after an exact
  555,812, the case the downstream velocity guard cannot see)
  and a rounded reading between exact neighbours (17,000,000
  between 16,999,812 and 17,123,456, the proven poisoned shape
  from the pass at ts 1796448742).

The refusal log is pointed at a throwaway file for the run, so a
proof run never writes a line into data/refused-readings.jsonl.

Run: ~/workspace/tools/venv/bin/python test_hourly_guard.py
"""
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hourly  # noqa: E402

hourly.REFUSED_LOG = Path(tempfile.mkdtemp()) / "refused.jsonl"

CASES = [
    # (views, expected: True writes, False refused)
    (555_812, True),    # exact, the reading before the poisoned one
    (556_000, False),   # rounded, standing ABOVE the last exact one
    (556_103, True),    # exact, the series resumes
    (16_999_812, True),  # exact neighbour below
    (17_000_000, False),  # rounded, between exact neighbours
    (17_123_456, True),  # exact neighbour above
    (2_700_000, False),  # poisoned shape from the marked pass
    (739_000, False),    # poisoned shape from the marked pass
    (92_000, False),     # smallest poisoned shape in the marked pass
    (232_885, True),     # exact live count, Story of X top video
    (130_432, True),     # exact average figure from the promotion record
    (9_842, True),       # small exact count, below the guard floor
    (9_000, True),       # small count on a clean thousand, below the floor
    (10_001, True),      # exact count just above the floor
]

failed = []
for views, expected in CASES:
    got = hourly.guard_reading("synthetic", views, ts=0)
    mark = "ok" if got == expected else "FAIL"
    if got != expected:
        failed.append(views)
    print(f"{mark}: views={views} guard={'write' if got else 'refuse'} "
          f"expected={'write' if expected else 'refuse'}")

logged = hourly.REFUSED_LOG.read_text().strip().splitlines()
refused_cases = sum(1 for _v, e in CASES if not e)
print(f"refusal log lines: {len(logged)} (expected {refused_cases})")
if len(logged) != refused_cases:
    failed.append("log-count")

if failed:
    print(f"GUARD PROOF FAILED: {failed}")
    sys.exit(1)
print("GUARD PROOF PASSED: exact readings write, rounded shapes refuse")
