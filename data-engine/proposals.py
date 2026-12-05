#!/usr/bin/env python3
"""Reader for the ViewMint Predict market proposal queue: the
crowd market door's records, written by the site's /propose
flow through the same intake machinery as submissions and
claims, on the queue's "proposals" shelf.

The queue is one structured file:
    { "version": 1, "submissions": [...], "claims": [...],
      "signups": [...], "fills": [...], "proposals": [...] }

Copies can exist in two places, exactly as intake.py reads
them: this engine's data/submissions-queue.json (the file
backend's copy) and the site repo's intake/queue.json (the
live site's GitHub backend). Pass --repo-file to a local
checkout of that file, or --api to fetch it through the
GitHub API with the same credential route intake.py uses.

Each proposal prints with:
  * the link resolved to a channel and a video, from the
    record's own courtesy resolution first and from parsing
    the pasted link itself where the record carries none,
  * the video's current views from OUR OWN measurement, where
    we hold it (the newest snapshot's latest videos, then the
    history store), never a guessed or third party figure,
  * the verdict the house fills in by hand: unchecked,
    verified, listed or refused. A fresh proposal is
    unchecked; this reader never changes a verdict.

Usage:
  proposals.py            list open proposals (verdict unchecked)
  proposals.py --all      list every proposal, any verdict
  proposals.py --json     print the enriched proposals as JSON
  proposals.py --merge    merge every known copy into
                          data/submissions-queue.json (dedupe by id)

Listing a verified proposal stays on the existing market
creation road; this reader's job ends at a clean, honest
queue for the house to work through.
"""

import json
import re
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
LOCAL_QUEUE = DATA / "submissions-queue.json"
GH_CONTENTS = (
    "https://api.github.com/repos/YGPresh/viewmint-site/contents/intake/queue.json"
)
KINDS = ("submissions", "claims", "signups", "fills", "proposals")
VERDICTS = ("unchecked", "verified", "listed", "refused")

VIDEO_RES = (
    re.compile(r"[?&]v=([A-Za-z0-9_-]{11})"),
    re.compile(r"youtu\.be/([A-Za-z0-9_-]{11})"),
    re.compile(r"youtube\.com/(?:shorts|live|embed|v)/([A-Za-z0-9_-]{11})"),
)
CHANNEL_RE = re.compile(r"(UC[A-Za-z0-9_-]{22})")


def empty_queue():
    return {"version": 1, **{kind: [] for kind in KINDS}}


def normalise(raw):
    if not isinstance(raw, dict):
        return empty_queue()
    return {"version": 1, **{kind: raw.get(kind) or [] for kind in KINDS}}


def load_file(path):
    try:
        return normalise(json.loads(Path(path).read_text(encoding="utf-8")))
    except Exception:
        return empty_queue()


def load_repo_via_api():
    """Fetch intake/queue.json from the site repo, using the
    stored custom.github credential the same way intake.py
    does. Returns an empty queue when the file is not there."""
    sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
    try:
        from dynamic_credentials import add_surrogate_to_request, read_json_response

        req = urllib.request.Request(
            GH_CONTENTS, headers={"Accept": "application/vnd.github.raw+json"}
        )
        add_surrogate_to_request(req, "custom.github", allowed_hosts=["api.github.com"])
        with urllib.request.build_opener().open(req, timeout=60) as resp:
            return normalise(read_json_response(resp))
    except Exception as e:
        print(f"proposals: repo copy not read ({e}); continuing with local copies")
        return empty_queue()


def merge(*queues):
    out = empty_queue()
    seen = {kind: set() for kind in KINDS}
    for q in queues:
        for kind in KINDS:
            for rec in q.get(kind, []):
                rid = rec.get("id")
                if rid and rid in seen[kind]:
                    # Copies can disagree on a proposal's verdict
                    # once the house has graded one copy; the
                    # record carrying a worked verdict wins over
                    # a stale unchecked copy.
                    if kind == "proposals":
                        kept = next(
                            (r for r in out[kind] if r.get("id") == rid), None
                        )
                        if kept is not None and verdict_of(kept) == "unchecked":
                            kept["verdict"] = verdict_of(rec)
                    continue
                if rid:
                    seen[kind].add(rid)
                out[kind].append(rec)
    for kind in KINDS:
        out[kind].sort(key=lambda r: r.get("createdAt") or "")
    return out


def gather(repo_file=None, use_api=False):
    queues = [load_file(LOCAL_QUEUE)]
    if repo_file:
        queues.append(load_file(repo_file))
    if use_api:
        queues.append(load_repo_via_api())
    return merge(*queues)


def verdict_of(rec):
    v = rec.get("verdict")
    return v if v in VERDICTS else "unchecked"


def is_test(rec):
    claim = ((rec.get("claim") or {}).get("text") or "")
    contact = rec.get("contact") or ""
    return "TEST" in claim.upper().split() or "test" in contact.lower()


# ---- our own measurement -------------------------------------------
# A video's current views count only where the engine itself
# measured it: the newest snapshot's latest video lists first,
# then the history store (its last record of the video wins).

def measured_videos():
    """videoId -> {views, title, channel_id, channel_name, source}"""
    index = {}
    snaps = sorted(DATA.glob("snapshot-*.json"))
    if snaps:
        try:
            snap = json.loads(snaps[-1].read_text(encoding="utf-8"))
            for ch in snap.get("channels") or []:
                for v in ch.get("latest_videos") or []:
                    if v.get("id"):
                        index[v["id"]] = {
                            "views": v.get("views"),
                            "title": v.get("title"),
                            "channel_id": ch.get("channel_id"),
                            "channel_name": ch.get("name"),
                            "source": snaps[-1].name,
                        }
        except Exception:
            pass
    hist = DATA / "history.jsonl"
    if hist.exists():
        try:
            for line in hist.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                row = json.loads(line)
                for v in row.get("latest_videos") or []:
                    if v.get("id") and v["id"] not in index:
                        index[v["id"]] = {
                            "views": v.get("views"),
                            "title": v.get("title"),
                            "channel_id": row.get("channel_id"),
                            "channel_name": row.get("name"),
                            "source": "history.jsonl",
                        }
        except Exception:
            pass
    return index


def measured_channels():
    """channelId -> channel name, from the newest snapshot."""
    names = {}
    snaps = sorted(DATA.glob("snapshot-*.json"))
    if snaps:
        try:
            snap = json.loads(snaps[-1].read_text(encoding="utf-8"))
            for ch in snap.get("channels") or []:
                if ch.get("channel_id"):
                    names[ch["channel_id"]] = ch.get("name")
        except Exception:
            pass
    return names


# ---- resolution ------------------------------------------------------

def parse_link(raw):
    """The pasted link itself, read plainly: a video id and a
    channel id where the text carries them."""
    text = raw or ""
    video_id = None
    for rx in VIDEO_RES:
        m = rx.search(text)
        if m:
            video_id = m.group(1)
            break
    if not video_id and re.fullmatch(r"[A-Za-z0-9_-]{11}", text.strip()):
        video_id = text.strip()
    m = CHANNEL_RE.search(text)
    return video_id, (m.group(1) if m else None)


def enrich(rec, videos, channel_names):
    inp = rec.get("input") or {}
    res = rec.get("resolved") or {}
    raw = inp.get("raw") or ""
    parsed_video, parsed_channel = parse_link(raw)
    video_id = inp.get("videoId") or res.get("videoId") or parsed_video
    channel_id = res.get("channelId") or parsed_channel
    measured = videos.get(video_id) if video_id else None
    if measured and not channel_id:
        channel_id = measured.get("channel_id")
    return {
        "id": rec.get("id"),
        "createdAt": rec.get("createdAt"),
        "verdict": verdict_of(rec),
        "test": is_test(rec),
        "link": inp.get("url") or raw,
        "linkType": inp.get("linkType"),
        "claim": (rec.get("claim") or {}).get("text"),
        "byWhen": (rec.get("claim") or {}).get("byWhen"),
        "contact": rec.get("contact"),
        "channel": {
            "id": channel_id,
            "name": res.get("channelName")
            or (measured or {}).get("channel_name")
            or channel_names.get(channel_id),
            "tracked": channel_id in channel_names if channel_id else False,
        },
        "video": (
            {
                "id": video_id,
                "title": res.get("videoTitle") or (measured or {}).get("title"),
                "views": measured.get("views") if measured else None,
                "viewsSource": measured.get("source") if measured else None,
            }
            if video_id
            else None
        ),
    }


def summarise(rows, show_all):
    open_rows = [r for r in rows if r["verdict"] == "unchecked"]
    print(
        f"proposal queue: {len(rows)} proposal(s) on file, "
        f"{len(open_rows)} open (unchecked)"
    )
    shown = rows if show_all else open_rows
    for r in shown:
        ch = r["channel"]
        tag = "TEST " if r["test"] else ""
        line = f"  {tag}PROPOSE [{r['verdict']}] {r['claim'] or '(no claim)'}"
        if r["byWhen"]:
            line += f"  (by {r['byWhen']})"
        print(line)
        print(f"          link    {r['link']}")
        ch_name = ch["name"] or "(name unresolved)"
        ch_id = ch["id"] or "(channel unresolved)"
        tracked = "tracked" if ch["tracked"] else "not tracked"
        print(f"          channel {ch_name}  {ch_id}  {tracked}")
        if r["video"]:
            v = r["video"]
            views = (
                f"{v['views']:,} views measured ({v['viewsSource']})"
                if v["views"] is not None
                else "views not measured by us"
            )
            print(f"          video   {v['title'] or v['id']}  {views}")
        print(
            f"          from {r['contact'] or '(no contact left)'}"
            f"  at {r['createdAt'] or ''}  id {r['id']}"
        )


def main(argv):
    repo_file = None
    if "--repo-file" in argv:
        repo_file = argv[argv.index("--repo-file") + 1]
    queue = gather(repo_file=repo_file, use_api="--api" in argv)
    if "--merge" in argv:
        LOCAL_QUEUE.write_text(json.dumps(queue, indent=2) + "\n", encoding="utf-8")
        print(f"proposals: merged queue written to {LOCAL_QUEUE}")
    videos = measured_videos()
    channel_names = measured_channels()
    rows = [enrich(r, videos, channel_names) for r in queue["proposals"]]
    if "--json" in argv:
        print(json.dumps(rows, indent=2))
    else:
        summarise(rows, show_all="--all" in argv)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
