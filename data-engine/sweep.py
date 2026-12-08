#!/usr/bin/env python3
"""ViewMint target sweep, v1.
Searches strong evergreen niches for owner run channels in the hungry
middle, then pulls live numbers for each candidate and ranks by health:
recent views measured against subscriber count. Declining channels and
the removed six never appear. Public data only, via yt-dlp.
"""
import json
import statistics
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
YTDLP = str(Path.home() / "workspace" / "tools" / "venv" / "bin" / "yt-dlp")

KEYWORDS = [
    "true crime documentary",
    "history documentary",
    "car history documentary",
    "space documentary",
    "scary stories narration",
    "wildlife documentary",
    "football documentary",
    "scam documentary",
    "geography documentary",
    "ancient history documentary",
]

EXCLUDE_IDS = {
    "UCUK74RLhbjr7K3BwcK27fDA",
    "UC1LFwBRy9-ENQ5I20vxw08g",
    "UC-93l1ug0guTtZh0S7F7K6Q",
    "UCEHYEnOkKZJgxcGhPQvFF_Q",
    # Magicimals, removed from the board 2026-12-05 by the founder's
    # ruling: made for kids content, excluded by the category law.
    "UCoytcz-q2FUpXSi-qjX8WHg",
}
EXCLUDE_NAMES = {
    "culture covered", "rare car storys", "mma connect",
    "robbers iq", "spacedust", "insane curiosity",
    "magicimals",
}

SEEDS = [
    ("JustThoughtLounge", "https://www.youtube.com/channel/UCzhYQIZPJhiiBWQHMSX5MDQ"),
    ("Big Car", "https://www.youtube.com/@BigCar2"),
    ("Crime Zone", "https://www.youtube.com/@TheCrimeZone"),
    ("Beyond Creepy", "https://www.youtube.com/channel/UCW9QJjdFT9IdCjGpf1U74GQ"),
]


def run_json(args):
    out = subprocess.run([YTDLP, "--no-check-certificate",
                          "--extractor-args", "youtube:player_client=android",
                          "--flat-playlist", "-J"] + args,
                         capture_output=True, text=True, timeout=300)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[-300:])
    return json.loads(out.stdout)


def channel_stats(url):
    info = run_json(["--playlist-end", "8", url.rstrip("/") + "/videos"])
    entries = [e for e in info.get("entries", []) if e]
    views = [e.get("view_count") for e in entries if e.get("view_count") is not None]
    return {
        "channel_id": info.get("channel_id"),
        "name": info.get("channel"),
        "subscribers": info.get("channel_follower_count"),
        "recent_views": views,
        "avg_recent_views": round(statistics.mean(views)) if views else None,
        "median_recent_views": round(statistics.median(views)) if views else None,
    }


def main():
    found = {}
    for kw in KEYWORDS:
        try:
            data = run_json(["--playlist-end", "12", f"ytsearch12:{kw}"])
        except Exception as exc:
            print(f"search failed for {kw}: {exc}")
            continue
        for e in data.get("entries", []) or []:
            cid, name = e.get("channel_id"), e.get("channel")
            if not cid or not name:
                continue
            if cid in EXCLUDE_IDS or name.strip().lower() in EXCLUDE_NAMES:
                continue
            slot = found.setdefault(cid, {"name": name, "hits": 0})
            slot["hits"] += 1
    ranked = sorted(found.items(), key=lambda kv: kv[1]["hits"], reverse=True)
    candidates = [(name, f"https://www.youtube.com/channel/{cid}")
                  for cid, s in ranked[:24] for name in [s["name"]]]
    seen_urls = {u for _, u in candidates}
    for name, url in SEEDS:
        if url not in seen_urls:
            candidates.append((name, url))
    results = []
    for name, url in candidates:
        try:
            st = channel_stats(url)
        except Exception as exc:
            print(f"stats failed for {name}: {exc}")
            continue
        st["url"] = url
        subs, avg = st["subscribers"], st["avg_recent_views"]
        st["views_to_subs"] = round(avg / subs, 3) if subs and avg else None
        results.append(st)
        print(f"{st['name']}: subs={subs} avg_recent={avg} ratio={st['views_to_subs']}")
    healthy = [r for r in results
               if r["subscribers"] and 60000 <= r["subscribers"] <= 1200000
               and r["views_to_subs"] is not None and r["views_to_subs"] >= 0.07]
    healthy.sort(key=lambda r: (r["views_to_subs"], r["subscribers"]), reverse=True)
    (HERE / "sweep-results.json").write_text(json.dumps(
        {"all": results, "healthy": healthy}, indent=2))
    print("\n=== HEALTHY, IN BAND ===")
    for r in healthy:
        print(f"{r['name']} | subs {r['subscribers']} | avg recent views "
              f"{r['avg_recent_views']} | ratio {r['views_to_subs']} | {r['url']}")


if __name__ == "__main__":
    main()
