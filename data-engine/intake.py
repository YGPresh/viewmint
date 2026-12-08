#!/usr/bin/env python3
"""Reader for the ViewMint intake queue: channel submissions and
coin claims recorded by the site's /submit and /claim flows, plus
alert signups recorded by the site's soft signup forms.

The queue is one structured file:
    { "version": 1, "submissions": [...], "claims": [...],
      "signups": [...] }

Copies can exist in two places:
  * data/submissions-queue.json   this engine's own copy, written
                                  when the site runs with the file
                                  backend (INTAKE_QUEUE_FILE).
  * the site repo's intake/queue.json, written by the live site's
    GitHub backend. Pass --repo-file to a local checkout of that
    file, or let this script fetch it through the GitHub API with
    the same credential route gh_push.py uses.

Usage:
  intake.py              print a summary of pending items
  intake.py --merge      merge every known copy into
                         data/submissions-queue.json (dedupe by id)
  intake.py --json       print the merged queue as JSON

Submissions listed here are candidates for measurement only: they
join the same pool radar finds travel, and nothing here lists a
channel or creates a coin. Claims are pending human review.
Signups are the alerts and newsletter list: each record carries
the email, the surface it came from, the consent line version
the person accepted, and a status. Only an explicit
"unsubscribed" status takes an address off the list; the count
of signups on the list never includes an address that left.
"""

KINDS = ("submissions", "claims", "signups", "fills", "proposals")
import json
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
LOCAL_QUEUE = HERE / "data" / "submissions-queue.json"
GH_CONTENTS = (
    "https://api.github.com/repos/YGPresh/viewmint-site/contents/intake/queue.json"
)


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
    """Fetch intake/queue.json from the site repo, using the stored
    custom.github credential the same way gh_push.py does. Returns
    an empty queue when the file is not there yet."""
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
        print(f"intake: repo copy not read ({e}); continuing with local copies")
        return empty_queue()


def signup_status(rec):
    """A signup's standing. Only an explicit "unsubscribed" takes
    an address off the list; a record with no status (written
    before the field existed) reads as subscribed."""
    return "unsubscribed" if rec.get("status") == "unsubscribed" else "subscribed"


def _signup_state_time(rec):
    return (
        rec.get("unsubscribedAt")
        or rec.get("resubscribedAt")
        or rec.get("createdAt")
        or ""
    )


def merge(*queues):
    out = empty_queue()
    seen = {kind: set() for kind in KINDS}
    signup_slots = {}  # email -> index into out["signups"]
    for q in queues:
        for kind in KINDS:
            for rec in q.get(kind, []):
                if kind == "signups":
                    # One list entry per email, however many
                    # copies of the queue the merge reads. The
                    # store mutates a signup in place when the
                    # address leaves or rejoins, so copies can
                    # disagree; the record carrying the latest
                    # state change wins, and an address that left
                    # is never quietly counted back in by a stale
                    # copy.
                    email = (rec.get("email") or "").lower()
                    if email and email in signup_slots:
                        kept = out["signups"][signup_slots[email]]
                        if _signup_state_time(rec) > _signup_state_time(kept):
                            out["signups"][signup_slots[email]] = rec
                        continue
                    if email:
                        signup_slots[email] = len(out["signups"])
                    out["signups"].append(rec)
                    continue
                rid = rec.get("id")
                if rid and rid in seen[kind]:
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


def summarise(queue):
    subs = [s for s in queue["submissions"] if s.get("status") == "pending_measurement"]
    claims = [c for c in queue["claims"] if c.get("status") == "pending_review"]
    on_list = [s for s in queue["signups"] if signup_status(s) == "subscribed"]
    left = [s for s in queue["signups"] if signup_status(s) == "unsubscribed"]
    counts = (f"intake queue: {len(subs)} submission(s) pending measurement, "
              f"{len(claims)} claim(s) pending review, "
              f"{len(on_list)} alert signup(s) on the list")
    if left:
        counts += f", {len(left)} left the list"
    print(counts)
    for s in subs:
        ch = s.get("channel") or {}
        print(f"  SUBMIT  {s['input']['channelId']}  {ch.get('name') or '(name unverified)'}"
              f"  from {s['contact']['name']} <{s['contact']['email']}>"
              f"  preview {'verified' if ch.get('previewVerified') else 'UNVERIFIED'}")
    for c in claims:
        t = c.get("target") or {}
        p = c.get("proof") or {}
        print(f"  CLAIM   {t.get('type')} {t.get('name')} ({t.get('id')})"
              f"  by {c['claimant']['name']} <{c['claimant']['email']}>"
              f"  proof {p.get('method')} {'VERIFIED' if p.get('verified') else 'pending'}")
    for s in queue["signups"]:
        consent = s.get("consent") or {}
        status = signup_status(s)
        line = (f"  SIGNUP  {s.get('email')}  from {s.get('source') or 'unknown'}"
                f"  consent {consent.get('version') or 'unversioned'}"
                f"  at {s.get('createdAt') or ''}  status {status}")
        if status == "unsubscribed" and s.get("unsubscribedAt"):
            line += f"  left at {s['unsubscribedAt']}"
        print(line)


def main(argv):
    repo_file = None
    if "--repo-file" in argv:
        repo_file = argv[argv.index("--repo-file") + 1]
    queue = gather(repo_file=repo_file, use_api="--no-api" not in argv)
    if "--merge" in argv:
        LOCAL_QUEUE.write_text(json.dumps(queue, indent=2) + "\n", encoding="utf-8")
        print(f"intake: merged queue written to {LOCAL_QUEUE}")
    if "--json" in argv:
        print(json.dumps(queue, indent=2))
    else:
        summarise(queue)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
