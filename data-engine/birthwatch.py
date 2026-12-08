#!/usr/bin/env python3
"""ViewMint birth watch, light patrol.

The full birth watch inside stages.py rides the daily radar sweep:
26 seed queries, 40 channel pulls, the whole stage engine behind it.
That is far too heavy to run every few hours, and a birth does not
wait for the daily sweep. This patrol is the light version of the
same hunt, built to run every 3 hours: 10 seed queries, 10 results
each, at most 20 channel pulls, and nothing kept unless it carries a
genuine Spark signal under the existing stage scoring in stages.py,
and then passes the TRUE BABY test below.

The baby test (Bami's ruling, 2026-12-03, corrected the same day):
a baby is a channel that STARTED POSTING recently, inside the last
90 days, so when one of its early videos blows, the format carried
it, not a loyal audience. Channel creation date is never the test,
because people post on old accounts for trust score reasons; the
test is posting behaviour alone, the age of the first upload, read
from the uploads playlist by posting_start(). The total upload
count is recorded on every find but never decides: a small channel
that started posting long ago is an established poster, and its
blowing videos belong to the radar and heat lane, which already
catches them. A Spark find that fails the baby test is not
discarded silently: it leaves the watch and is named in the run
log as heat only, not a baby, so the radar lane can still see it. Kept babies also feed the format
birth check: two or more unrelated babies blowing on the same title
skeleton is a FORMAT BIRTH candidate, flagged in the run log and in
data/birth-format-flags.json, and carried by Peace into the stages
and market factory lane. No market draft is ever made here.

Query choice, from the house evidence on file (data/radar-log.md and
the 2026-12-02 birth watch run inside stages.py):
  gaming documentary            kept Sakharu Baguette in the birth run
  video game documentary essay  kept Arch in the birth run
  boxing story documentary      The Ring Historian, 10,300 subs,
                                health 25.4, loudest small channel in
                                both December sweeps
  sports story documentary      Sport X, 32,400 subs, health 7.85
  true crime documentary        Deeply Criminal, 4,090 subs
  unsolved mystery documentary  NEW Unsolved Mysteries, health 5.16
  AI news documentary           AM I? at 22,900 subs, Species | AGI
  reddit stories narration      Crimes Of Reddit, 40,700 subs
  ancient history documentary   World Tour, health 4.58
  mystery stories documentary   Sleepy Mystery Channel, 30,300 subs

Widened 2026-12-06 (the head's brief, on the founder catching the
bias: four of the five nursery babies are true crime, because the
light patrol hunts around crime heavy seeds). The patrol now also
seeds one query per tracked FORMAT FAMILY on the board, phrased in
that family's own title words, taken from the real member titles in
data/formats-latest.json (36 families, 33 unique phrases after
dedupe: "the entire history of" serves two families, "why does"
serves two, "true horror stories" serves two). A format family
cuts across territories, so a baby blowing on any family's recipe
in any niche is found, not only babies in the crime and
documentary neighbourhoods. The volume rule does not move: the
costly part of a patrol is the channel pulls, and MAX_LIGHT_PULLS
stays 20; the family queries run at 5 results each against the
territory queries' 10, so the wider net costs searches, never
pulls. The keep bar does not move either: Spark plus the TRUE
BABY test, exactly as before.

Everything is deduped against what the house already knows: the
tracked 35 in channels.json, the radar cohort, every candidate in
data/radar-candidates.json, the last full birth watch, and the finds
already riding this watch. Survivors are pulled and filtered exactly
the way stages.birth_watch filters (subscribers at or under
BIRTH_MAX_SUBS, young or small), then scored by
stages.score_channels against the family bars from the latest full
stage run. Only a channel with at least one video at the spark stage
is kept. A find with no Spark signal is dropped silently and never
accumulated; a clean zero is a valid patrol.

Outputs:
  data/birth-watch.json   the active kept finds, each with the
                          first seen timestamp of its first keep.
                          Entries older than 48 hours fall off.
                          hourly.py rides their top videos in
                          dedicated slots for those 48 hours.
  data/radar-log.md       one short light run section per patrol
  data/birth-history.jsonl and data/first-seen.json are updated for
                          kept finds, the same as the full run, so
                          speed builds across patrols.

Public data only, via yt-dlp, same invocation as the house pipeline.
Run with the tools venv python:
  ~/workspace/tools/venv/bin/python birthwatch.py
"""
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
sys.path.insert(0, str(HERE))

import stages  # noqa: E402
from radar import EXCLUDE_IDS, EXCLUDE_NAMES, categorise  # noqa: E402
from snapshot import fetch_avatar  # noqa: E402

BIRTH_WATCH_PATH = DATA / "birth-watch.json"
WATCH_EXITS_PATH = DATA / "birth-watch-exits.json"
WATCH_WINDOW = 48 * 3600  # a kept find rides the hourly set 48 hours


def record_exits(before, after, now_ts):
    """Write the reason for every exit from the baby list into
    data/birth-watch-exits.json at the moment the exit happens
    (Wave C, 2026-12-05). The list shrank from 3 channels to 1 in
    a day with no reason stored anywhere, and a list that decides
    what the company watches next cannot change in silence. An
    entry leaves this watch in exactly one way in this patrol:
    its 48 hour window ends and the patrol does not keep it
    again, so that is the reason written, with the moment it was
    seen leaving. Exits from before this record existed are
    carried in the same file, marked as not recorded at the time,
    never invented after the fact."""
    after_ids = {e["channel_id"] for e in after}
    exits = []
    if WATCH_EXITS_PATH.exists():
        try:
            exits = json.loads(WATCH_EXITS_PATH.read_text()).get("exits", [])
        except json.JSONDecodeError:
            exits = []
    known = {(e.get("channel_id"), e.get("left_at")) for e in exits}
    changed = False
    for e in before:
        cid = e["channel_id"]
        if cid in after_ids:
            continue
        key = (cid, now_ts)
        if key in known:
            continue
        exits.append({
            "channel_id": cid,
            "name": e.get("name"),
            "left_at": now_ts,
            "reason": "watch_window_ended",
            "reason_plain": (
                "The 48 hour watch window for this find ended and "
                "the patrol did not keep it again, so it left the "
                "baby list."
            ),
            "first_seen": e.get("first_seen"),
        })
        known.add(key)
        changed = True
        print(f"baby list exit recorded: {e.get('name')}: "
              f"watch window ended")
    if changed:
        WATCH_EXITS_PATH.write_text(json.dumps(
            {"exits": exits}, indent=1))
    return exits

LIGHT_QUERIES = [
    "boxing story documentary",
    "sports story documentary",
    "true crime documentary",
    "unsolved mystery documentary",
    "AI news documentary",
    "reddit stories narration",
    "gaming documentary",
    "video game documentary essay",
    "ancient history documentary",
    "mystery stories documentary",
]
LIGHT_RESULTS_PER_QUERY = 10
MAX_LIGHT_PULLS = 20

# One seed phrase per tracked format family (2026-12-06 widening),
# each phrased in the family's own title words from the real member
# titles in data/formats-latest.json. (family key, search phrase).
# Three phrases serve two families each, so 36 families ride 33
# unique searches; the patrol dedupes phrases at run time.
FAMILY_QUERIES = [
    ("pattern:how question format", "how does"),
    ("pattern:from X to Y transformation format", "from zero to"),
    ("pattern:question title", "what happens when"),
    ("pattern:documentary labelled format", "documentary"),
    ("pattern:full story / complete timeline format",
     "the entire history of"),
    ("pattern:the story of / life of format", "the story of"),
    ("pattern:explained format", "explained in minutes"),
    ("pattern:why question format", "why does"),
    ("pattern:the last / the only format", "the last"),
    ("pattern:versus format", "vs"),
    ("pattern:numbered list format", "top 10"),
    ("style:reddit stories format", "reddit stories"),
    ("pattern:rise and fall format", "rise and fall of"),
    ("skeleton:the x x x ever x", "the most ever"),
    ("pattern:what happened to format", "what happened to"),
    ("skeleton:how x x the x x x", "how police captured the"),
    ("skeleton:the entire history of x x", "the entire history of"),
    ("style:bodycam footage format", "bodycam"),
    ("pattern:dark side format", "dark side of"),
    ("pattern:I tried / first person experiment format", "i tried"),
    ("skeleton:why x x x x x", "why everyone"),
    ("skeleton:the x x x x x x", "the most"),
    ("skeleton:the x x x x", "the internet's"),
    ("skeleton:the x x in x history", "greatest in history"),
    ("skeleton:the x x x", "the forgotten"),
    ("skeleton:# x true x x x x", "true horror stories"),
    ("skeleton:# x x x x x", "ancient legends"),
    ("skeleton:youtube x x x x", "youtube just"),
    ("skeleton:the entire story of x so x explained in # x",
     "so far explained in"),
    ("skeleton:why x x x x x x x", "why does"),
    ("skeleton:why x x x x x x", "why nobody can"),
    ("skeleton:how x x x", "how it works"),
    ("skeleton:how x x x x x x", "how actually works"),
    ("skeleton:the x x", "the oldest"),
    ("skeleton:the x x x x x", "nobody talks about"),
    ("skeleton:# true x x x x x", "true horror stories"),
]
FAMILY_RESULTS_PER_QUERY = 5

# The TRUE BABY test (Bami's ruling, 2026-12-03, corrected the same
# day): ONE test, no arms. The first ever upload landed inside the
# last BABY_RECENT_START_DAYS days, at any video count (a fast
# poster is still a baby). An earlier few_videos count arm was
# removed on Bami's correction: what he wants is NEW channels that
# blow, and a small channel that started posting long ago is an
# established poster whose blowing videos the radar and heat lane
# already catches. The total upload count is still probed and
# recorded on every find; it just never decides the verdict.
BABY_RECENT_START_DAYS = 90

FORMAT_FLAGS_PATH = DATA / "birth-format-flags.json"


def known_ids(active_watch):
    """Every channel id the house already knows about, so a patrol
    only ever measures genuinely new channels."""
    known = set(active_watch)
    channels_file = HERE / "channels.json"
    if channels_file.exists():
        for c in json.loads(channels_file.read_text()):
            if c.get("channel_id"):
                known.add(c["channel_id"])
    cohort_file = DATA / "cohort.json"
    if cohort_file.exists():
        for c in json.loads(cohort_file.read_text()):
            if c.get("channel_id"):
                known.add(c["channel_id"])
    candidates_file = DATA / "radar-candidates.json"
    if candidates_file.exists():
        try:
            for c in json.loads(
                    candidates_file.read_text()).get("candidates", []):
                if c.get("channel_id"):
                    known.add(c["channel_id"])
        except json.JSONDecodeError:
            pass
    birth_latest = DATA / "birth-watch-latest.json"
    if birth_latest.exists():
        try:
            for c in json.loads(birth_latest.read_text()).get(
                    "channels", []):
                if c.get("channel_id"):
                    known.add(c["channel_id"])
        except json.JSONDecodeError:
            pass
    return known


def load_watch():
    if not BIRTH_WATCH_PATH.exists():
        return []
    try:
        data = json.loads(BIRTH_WATCH_PATH.read_text())
    except json.JSONDecodeError:
        return []
    return data.get("channels", [])


def family_bars():
    """The family spark and climb bars from the latest full stage
    run, so a light patrol grades on the same rulers as the daily
    engine. Falls back to the locked global bars inside
    stages.score_channels when no stage run exists yet."""
    path = DATA / "stages-latest.json"
    if path.exists():
        try:
            fams = json.loads(path.read_text()).get(
                "thresholds", {}).get("families", {})
            if fams:
                return fams
        except json.JSONDecodeError:
            pass
    return {}


def posting_start(channel_id):
    """Posting behaviour probe, the baby test's evidence: the
    channel's total public upload count and the date of its first
    ever upload, read from the uploads playlist (UU plus the channel
    id). The flat android extraction carries no upload dates, so the
    oldest video, the playlist's last item, is pulled in full for
    its upload_date. The count is the uploads playlist count, every
    public upload including Shorts and live replays. Each value
    stays None where the data could not be established."""
    out = {"total_video_count": None, "earliest_upload_date": None,
           "earliest_video_id": None}
    if not channel_id or not channel_id.startswith("UC"):
        return out
    uploads = ("https://www.youtube.com/playlist?list=UU"
               + channel_id[2:])
    try:
        info = stages.run_json(["--playlist-end", "1", uploads])
    except Exception as exc:
        print(f"baby probe count failed: {channel_id}: {exc}")
        return out
    count = info.get("playlist_count")
    if not isinstance(count, int) or count < 1:
        return out
    out["total_video_count"] = count
    try:
        last = stages.run_json(
            ["--playlist-items", str(count), uploads])
        entries = [e for e in (last.get("entries") or []) if e]
    except Exception as exc:
        print(f"baby probe oldest failed: {channel_id}: {exc}")
        return out
    if not entries:
        return out
    vid = entries[0].get("id")
    out["earliest_video_id"] = vid
    if not vid:
        return out
    try:
        full = subprocess.run(
            [stages.YTDLP, "--no-check-certificate",
             "--extractor-args", "youtube:player_client=android",
             "-J", f"https://www.youtube.com/watch?v={vid}"],
            capture_output=True, text=True, timeout=120)
        if full.returncode == 0:
            raw = json.loads(full.stdout).get("upload_date") or ""
            if len(raw) == 8 and raw.isdigit():
                out["earliest_upload_date"] = (
                    f"{raw[:4]}-{raw[4:6]}-{raw[6:]}")
    except Exception as exc:
        print(f"baby probe date failed: {channel_id}: {exc}")
    return out


def baby_verdict(probe, now_ts):
    """The TRUE BABY test on one probe result, a single test since
    Bami's correction of 2026-12-03: the channel's first ever upload
    landed inside the last BABY_RECENT_START_DAYS days. Returns
    (True, "recent_start") for a baby and (False, None) for heat
    only, not a baby. The total upload count is recorded on every
    find but never decides. A first upload date that could not be
    read cannot prove a recent start, so such a find is heat only."""
    raw = probe.get("earliest_upload_date")
    if not raw:
        return False, None
    try:
        first = datetime.strptime(raw, "%Y-%m-%d").replace(
            tzinfo=timezone.utc)
    except ValueError:
        return False, None
    age_days = (now_ts - int(first.timestamp())) // 86400
    if age_days <= BABY_RECENT_START_DAYS:
        return True, "recent_start"
    return False, None


def topic_shape(entry):
    """The spark video's topic in general words: the house category
    plus the skeleton's surviving subject words, placeholders out."""
    skel = entry.get("spark_skeleton") or ""
    words = [w for w in skel.split() if w not in ("x", "#")]
    topic = " ".join(words).strip()
    cat = entry.get("category") or "Unclassified"
    return f"{cat}: {topic}" if topic else cat


def _near_key(skel):
    """A looser skeleton key for near twin matching: the sorted
    subject words plus the placeholder count, order forgotten."""
    words = skel.split()
    subjects = sorted(w for w in words if w != "x")
    return " ".join(subjects) + f"|x{words.count('x')}"


def format_birth_flags(babies):
    """Cross match the kept babies' spark skeletons. Two or more
    unrelated baby channels on the same skeleton, exact, or on near
    twin skeletons sharing their subject words, is a FORMAT BIRTH
    candidate: babies have no loyal audience, so a shape that blows
    on babies is the format itself announcing. Flag dicts carry the
    skeleton and the channels carrying it; nothing is drafted."""
    exact, near = {}, {}
    for e in babies:
        skel = e.get("spark_skeleton")
        if not skel:
            continue
        slot = {"channel_id": e["channel_id"], "name": e["name"],
                "title": (e.get("top_video") or {}).get("title"),
                "skeleton": skel}
        exact.setdefault(skel, []).append(slot)
        near.setdefault(_near_key(skel), []).append(slot)
    flags, exact_sets = [], []
    for skel, slots in exact.items():
        ids = {s["channel_id"] for s in slots}
        if len(ids) >= 2:
            exact_sets.append(ids)
            flags.append({"skeleton": skel, "match": "exact",
                          "channels": slots})
    for _key, slots in near.items():
        ids = {s["channel_id"] for s in slots}
        skels = sorted({s["skeleton"] for s in slots})
        if len(ids) < 2 or len(skels) < 2:
            continue
        if any(ids <= s for s in exact_sets):
            continue
        flags.append({"skeleton": skels[0], "match": "near",
                      "skeletons": skels, "channels": slots})
    return flags


def new_format_flags(babies):
    """Format birth flags among the given babies that no earlier
    run has logged yet, so a standing birth is flagged once, not on
    every patrol. The flag state is saved as a side effect."""
    state = {"flagged": []}
    if FORMAT_FLAGS_PATH.exists():
        try:
            state = json.loads(FORMAT_FLAGS_PATH.read_text())
        except json.JSONDecodeError:
            pass
    seen = {f.get("key") for f in state.get("flagged", [])}
    out = []
    for f in format_birth_flags(babies):
        key = f["skeleton"] + "|" + ",".join(
            sorted(s["channel_id"] for s in f["channels"]))
        if key in seen:
            continue
        seen.add(key)
        state.setdefault("flagged", []).append({
            "key": key, "skeleton": f["skeleton"],
            "match": f["match"],
            "channels": [s["name"] for s in f["channels"]]})
        out.append(f)
    FORMAT_FLAGS_PATH.write_text(json.dumps(state, indent=1))
    return out


def patrol():
    now = datetime.now(timezone.utc)
    now_ts = int(now.timestamp())
    stamp = now.strftime("%Y-%m-%d")
    clock = now.strftime("%H:%M")
    DATA.mkdir(exist_ok=True)

    # The watch keeps only finds still inside their 48 hour window.
    active = [e for e in load_watch()
              if now_ts - e.get("first_seen", 0) <= WATCH_WINDOW]
    active_ids = {e["channel_id"] for e in active}
    known = known_ids(active_ids)

    # ---- discovery ------------------------------------------------
    # Territory seeds at 10 results each, then one seed per format
    # family at 5 results each, phrases deduped (three phrases
    # serve two families). The pull cap below is the volume that
    # matters, and it does not move.
    jobs = [(q, LIGHT_RESULTS_PER_QUERY, "territory")
            for q in LIGHT_QUERIES]
    seen_phrases = {q for q, _, _ in jobs}
    family_jobs = 0
    for _fam, phrase in FAMILY_QUERIES:
        if phrase in seen_phrases:
            continue
        seen_phrases.add(phrase)
        jobs.append((phrase, FAMILY_RESULTS_PER_QUERY, "family"))
        family_jobs += 1
    found = {}
    queries_run, queries_failed = 0, 0
    family_run, family_failed = 0, 0
    for q, n_results, kind in jobs:
        try:
            entries = stages.search(q, n_results)
            queries_run += 1
            if kind == "family":
                family_run += 1
        except Exception as exc:
            queries_failed += 1
            if kind == "family":
                family_failed += 1
            print(f"light search failed: {q}: {exc}")
            continue
        for e in entries:
            cid, name = e.get("channel_id"), e.get("channel")
            if not cid or not name:
                continue
            if cid in EXCLUDE_IDS:
                continue
            if name.strip().lower() in EXCLUDE_NAMES:
                continue
            slot = found.setdefault(cid, {
                "name": name,
                "url": f"https://www.youtube.com/channel/{cid}",
                "best_views": 0,
                "queries": [],
            })
            slot["best_views"] = max(slot["best_views"],
                                     e.get("view_count") or 0)
            if q not in slot["queries"]:
                slot["queries"].append(q)
        print(f"light searched: {q} (channels so far: {len(found)})")

    deduped_away = sum(1 for cid in found if cid in known)
    survivors = [(cid, s) for cid, s in found.items()
                 if cid not in known]
    survivors.sort(key=lambda kv: kv[1]["best_views"], reverse=True)
    pull = survivors[:MAX_LIGHT_PULLS]

    # ---- measurement, same young and small gate as the full watch --
    scored_in = []
    pulls_done = 0
    for cid, slot in pull:
        pulls_done += 1
        try:
            info, entries, subs = stages.channel_pull(slot["url"], n=30)
        except Exception as exc:
            print(f"light stats failed: {slot['name']}: {exc}")
            continue
        if not subs or subs > stages.BIRTH_MAX_SUBS or not entries:
            continue
        video_count = len(entries)
        young = video_count <= stages.YOUNG_MAX_VIDEOS
        small = subs <= stages.SMALL_MAX_SUBS
        if not (young or small):
            continue
        videos = [{"id": e.get("id"), "title": e.get("title"),
                   "views": e.get("view_count")}
                  for e in entries if e.get("id")]
        titles = [v["title"] for v in videos if v.get("title")]
        scored_in.append({
            "channel_id": info.get("channel_id") or cid,
            "name": info.get("channel") or slot["name"],
            "url": slot["url"],
            "avatar_url": fetch_avatar(slot["url"]),
            "source": "birth",
            "subscribers": subs,
            "category": categorise(info.get("description") or "",
                                   titles),
            "videos": videos[:stages.RECENT_N],
            "video_count": video_count,
            "young": young,
            "small": small,
            "found_via": slot["queries"],
        })
        print(f"light measured: {scored_in[-1]['name']}: subs={subs} "
              f"videos={video_count} young={young} small={small}")

    # ---- scoring, the house stage scoring unchanged ----------------
    first_seen = stages.load_first_seen()
    stages.update_first_seen(first_seen, scored_in, now_ts)
    points_by_video = stages.load_speed_points()
    channel_rows, _flagged, _outliers = stages.score_channels(
        scored_in, family_bars(), points_by_video, first_seen, now_ts)
    row_by_id = {r["channel_id"]: r for r in channel_rows}
    src_by_id = {c["channel_id"]: c for c in scored_in}

    kept = []
    heat_only = []
    for cid, row in row_by_id.items():
        sparks = [v for v in row["videos"] if v.get("stage") == "spark"]
        if not sparks:
            continue
        src = src_by_id[cid]
        best = max(sparks, key=lambda v: v.get("views") or 0)
        top = max(row["videos"], key=lambda v: v.get("views") or 0)
        # The TRUE BABY test: heat alone no longer keeps a find.
        probe = posting_start(cid)
        is_baby, arm = baby_verdict(probe, now_ts)
        entry = {
            "channel_id": cid,
            "name": row["name"],
            "url": src["url"],
            "avatar_url": src.get("avatar_url"),
            "category": row["category"],
            "subscribers": row["subscribers"],
            "video_count": row["video_count"],
            "young": row["young"],
            "small": row["small"],
            "first_seen": now_ts,
            "found_via": src.get("found_via", []),
            "found_by": "birthwatch-light",
            "spark_videos": sparks,
            "top_video": {
                "video_id": best.get("video_id"),
                "title": best.get("title"),
                "views": best.get("views"),
                "ratio_subs": best.get("ratio_subs"),
            },
            "top_video_by_views": {
                "video_id": top.get("video_id"),
                "title": top.get("title"),
                "views": top.get("views"),
            },
            "total_video_count": probe["total_video_count"],
            "earliest_upload_date": probe["earliest_upload_date"],
            "baby_arm": arm,
        }
        entry["spark_skeleton"] = stages.skeleton(best.get("title"))
        entry["topic_shape"] = topic_shape(entry)
        if is_baby:
            kept.append(entry)
            print(f"light KEPT BABY: {row['name']}: spark on "
                  f"\"{best.get('title')}\" ratio "
                  f"{best.get('ratio_subs')}, "
                  f"{probe['total_video_count']} total uploads, "
                  f"first upload {probe['earliest_upload_date']}, "
                  f"arm {arm}")
        else:
            heat_only.append(entry)
            print(f"light heat only, not a baby: {row['name']}: "
                  f"{probe['total_video_count']} total uploads, "
                  f"first upload {probe['earliest_upload_date']}")

    # ---- write the watch file --------------------------------------
    merged = {e["channel_id"]: e for e in active}
    for e in kept:
        merged[e["channel_id"]] = e  # first keep wins its first_seen
        if e["channel_id"] in active_ids:
            merged[e["channel_id"]]["first_seen"] = next(
                a["first_seen"] for a in active
                if a["channel_id"] == e["channel_id"])
    watch_out = sorted(merged.values(),
                       key=lambda e: e["first_seen"])
    # Every exit from the list is recorded with its reason at the
    # moment it happens, before the new list is written.
    record_exits(load_watch(), watch_out, now_ts)
    BIRTH_WATCH_PATH.write_text(json.dumps(
        {"generated_at": now.isoformat(), "channels": watch_out},
        indent=1))

    # Birth history points for kept finds, newest video first in the
    # pull, so their speed builds across patrols like the full run.
    if kept:
        with open(DATA / "birth-history.jsonl", "a") as fh:
            for e in kept:
                src = src_by_id[e["channel_id"]]
                if src["videos"]:
                    v = src["videos"][0]
                    if v.get("id") and isinstance(v.get("views"), int):
                        fh.write(json.dumps({
                            "ts": now_ts, "video_id": v["id"],
                            "channel_id": e["channel_id"],
                            "views": v["views"]}) + "\n")

    # ---- format birth check over the whole active baby set -------
    baby_entries = [e for e in watch_out if e.get("baby_arm")]
    flags = new_format_flags(baby_entries)

    # ---- log --------------------------------------------------------
    lines = [
        f"\n## Birth watch light run {stamp} ({clock} UTC)",
        "",
        f"- Mode: light patrol, {len(LIGHT_QUERIES)} territory seed "
        f"queries at {LIGHT_RESULTS_PER_QUERY} results each plus "
        f"{family_jobs} family seed queries at "
        f"{FAMILY_RESULTS_PER_QUERY} results each, covering all "
        f"{len(FAMILY_QUERIES)} tracked format families, at most "
        f"{MAX_LIGHT_PULLS} pulls",
        f"- Queries run: {queries_run} ({queries_failed} failed), "
        f"of which family queries {family_run} "
        f"({family_failed} failed)",
        f"- Channels found: {len(found)}",
        f"- Deduped away (already tracked, cohort, candidates or "
        f"on the watch): {deduped_away}",
        f"- Channels measured: {pulls_done} pulled, {len(scored_in)} "
        f"passed the young or small gate and were scored",
        f"- Kept as TRUE BABIES (Spark plus the baby test): "
        f"{len(kept)} (watch now holds {len(watch_out)} active "
        f"finds)",
        f"- Heat only, not a baby: {len(heat_only)}",
    ]
    if kept:
        lines += ["", "### Kept this patrol", ""]
        for e in kept:
            tv = e["top_video"]
            lines.append(
                f"- {e['name']}: \"{tv['title']}\" {tv['views']} "
                f"views, ratio {tv['ratio_subs']} of "
                f"{e['subscribers']} subscribers, via "
                f"{', '.join(e['found_via'])}; "
                f"{e['total_video_count']} total uploads, first "
                f"upload {e['earliest_upload_date']}, baby arm "
                f"{e['baby_arm']}, skeleton "
                f"\"{e['spark_skeleton']}\", topic "
                f"{e['topic_shape']}")
    if heat_only:
        lines += ["", "### Heat only, not a baby", ""]
        for e in heat_only:
            tv = e["top_video"]
            lines.append(
                f"- Heat only, not a baby: {e['name']}: "
                f"\"{tv['title']}\" {tv['views']} views, ratio "
                f"{tv['ratio_subs']} of {e['subscribers']} "
                f"subscribers, via {', '.join(e['found_via'])}; "
                f"{e['total_video_count']} total uploads, first "
                f"upload {e['earliest_upload_date']}")
    if flags:
        lines += ["", "### FORMAT BIRTH candidates", ""]
        for f in flags:
            names = ", ".join(s["name"] for s in f["channels"])
            lines.append(
                f"- FORMAT BIRTH candidate ({f['match']} match): "
                f"skeleton \"{f['skeleton']}\" carried by {names}")
    lines.append("")
    with open(DATA / "radar-log.md", "a") as fh:
        fh.write("\n".join(lines))

    print(f"\nlight patrol done: queries {queries_run} "
          f"(family {family_run}), "
          f"found {len(found)}, deduped {deduped_away}, "
          f"pulled {pulls_done}, scored {len(scored_in)}, "
          f"kept {len(kept)}, heat only {len(heat_only)}, "
          f"format birth flags {len(flags)}, "
          f"watch holds {len(watch_out)}")
    return {
        "queries_run": queries_run, "queries_failed": queries_failed,
        "found": len(found), "deduped_away": deduped_away,
        "pulled": pulls_done, "measured": len(scored_in),
        "kept": len(kept), "heat_only": len(heat_only),
        "format_birth_flags": len(flags),
        "watch_active": len(watch_out),
    }


def main():
    patrol()
    return 0


if __name__ == "__main__":
    sys.exit(main())
