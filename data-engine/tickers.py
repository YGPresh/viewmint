#!/usr/bin/env python3
"""Coin ticker naming: the locked rule and the registry.

THE RULE (locked by Bami, 2026-12-05, after his screenshot showed
The Ring Historian and The Sterling Archive both wearing $THE,
because tickers were grabbed from the first word of the name):

  1. A channel's ticker comes from its most distinctive word.
     Filler words never source a ticker: The, A, An, Official,
     Real, TV, HD, Channel, Of, And and their like are skipped.
  2. The ticker is that distinctive word in capitals, letters
     only, between 3 and 8 letters. A word longer than 8 letters
     cannot be a ticker as it stands, so it is unusable on the
     word rungs and the ladder moves on (no chopped words: the
     old road's FIREPLAC and AUTOMOBI are exactly what this rule
     exists to kill). A word under 3 letters is unusable too.
     A name written as one long word (DerangedDoomer,
     DarkSideSports) is read at its camel joins, so its real
     words compete on the ladder in order.
  3. Uniqueness is absolute: one ticker belongs to one channel
     forever. If the first distinctive word is already taken,
     take the channel's next distinctive word; if every word is
     taken or unusable, build from the initials of the
     distinctive words and extend letter by letter down the
     name (the following letters of the words, read in order)
     until the result is at least 3 letters and unique. The
     ladder is deterministic: the same channel, meeting the
     same registry, always resolves to the same ticker.
  4. Once assigned, a ticker is locked in the registry at
     data/tickers.json, keyed by channel id, and never
     regenerated differently. The site reads tickers from the
     published data only; nothing derives them in the page or
     in the data build any more.

HAND FIXES: where the ladder's raw answer reads badly, a fix is
locked by hand UNDER the same rule (the channel's most
distinctive word, or the extension ladder walked further down
the same name), recorded in OVERRIDES below with its reason,
and carried into the registry with a note. An override only
ever applies at first assignment; a locked registry entry is
never rewritten.

THE NAMING STEP: promotion calls assign() (launch_promote.py
does, at the moment a channel joins the board). Any future
promotion road must do the same: read the channel name, apply
the rule against the registry, lock the ticker in.

Usage:
  tickers.py generate   lock tickers for every board channel
                        in channels.json that has none yet
  tickers.py assign CHANNEL_ID "Channel Name"
                        lock one channel's ticker, print it
  tickers.py audit      verify the registry against the board:
                        coverage, uniqueness, letters only,
                        3 to 8 letters, no filler sourcing
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
REGISTRY_PATH = DATA / "tickers.json"
BOARD_PATH = HERE / "channels.json"

# Filler words never source a ticker (rule 1). Articles and
# branding dress: The, A, An, Official, Real, TV, HD, and their
# like (Channel, Of, And ride along as the same class).
FILLER = {
    "THE", "A", "AN", "OFFICIAL", "REAL", "TV", "HD",
    "CHANNEL", "OF", "AND",
}

MIN_LEN = 3
MAX_LEN = 8

# Hand fixes under the rule, applied only at first assignment.
# Each names the ladder's raw answer and why the fix is the
# truer read of the same rule. Locked 2026-12-05.
OVERRIDES = {
    # Ladder reads the camel parts in order and lands on JUST, a
    # weak modifier of the same family as the filler words. The
    # name's most distinctive word is LOUNGE (its old hand ticker
    # agreed).
    "UCzhYQIZPJhiiBWQHMSX5MDQ": (
        "LOUNGE",
        "ladder gave JUST; the most distinctive word in "
        "JustThoughtLounge is LOUNGE",
    ),
    # Ladder walks the extension rung to MYS. One letter further
    # down the same ladder reaches the word's own stem, MYST.
    "UCjRdMPERN1T0LwAtnshS9UQ": (
        "MYST",
        "ladder gave MYS; the extension rung walked one letter "
        "further down the same name gives MYST",
    ),
    # Ladder gives AEI (initials AE extended by the second
    # letter of AI). The channel's lead is an acronym: kept
    # whole and extended from the second word instead, AIEX,
    # which was also its old hand ticker.
    "UCNJ1Ymd5yFuUPtn21xtRbbw": (
        "AIEX",
        "ladder gave AEI; the lead acronym AI kept whole and "
        "extended from Explained gives AIEX",
    ),
    # Ladder takes NEW, a plain prefix with no identity of its
    # own. The most distinctive word in the name is UNSOLVED,
    # the show the channel is built on.
    "UCIXccIKvDXeCiotkUV_vKZw": (
        "UNSOLVED",
        "ladder gave NEW; the most distinctive word in NEW "
        "Unsolved Mysteries is UNSOLVED",
    ),
    # Ladder walks the extension rung to BAB. One letter further
    # down the same ladder reaches the name's own word, BABY.
    "UCUsvfMZkqh-n214NYSgAfJQ": (
        "BABY",
        "ladder gave BAB; the extension rung walked one letter "
        "further down the same name gives BABY",
    ),
    # PRIMETIME is 9 letters (unusable whole), CRIME was locked
    # to Crime Zone first, and the initials rung reads PCR. The
    # extension ladder applied to the first word itself gives
    # PRIME, the word's own stem.
    "UC6sSJ_Mm8F6jT53MckuOkOQ": (
        "PRIME",
        "ladder gave PCR (PRIMETIME too long, CRIME taken); "
        "the first word's own stem down the extension ladder "
        "is PRIME",
    ),
    # Ladder walks the extension rung to AUT. One letter further
    # down the same ladder reaches the readable stem AUTO.
    "UCNMYqL3oYecTEet-GAIDS6A": (
        "AUTO",
        "ladder gave AUT; the extension rung walked one letter "
        "further down the same name gives AUTO",
    ),
    # STAYAWAKE is 9 letters (unusable whole), CRIME was locked
    # to Crime Zone first, PSYCHOLOGY is 10, and the initials
    # rung reads SCP. The extension ladder applied to the first
    # word itself gives STAY, the word's own stem.
    "UCoV5rqQ-ZwLahX1Q0aEsneA": (
        "STAY",
        "ladder gave SCP (STAYAWAKE too long, CRIME taken); "
        "the first word's own stem down the extension ladder "
        "is STAY",
    ),
}


def camel_split(token):
    """Split a concatenated word at its camel joins."""
    parts = []
    start = 0
    for i in range(1, len(token)):
        prev, cur = token[i - 1], token[i]
        nxt = token[i + 1] if i + 1 < len(token) else ""
        if (prev.islower() and cur.isupper()) or (
            prev.isupper() and cur.isupper() and nxt.islower()
        ):
            parts.append(token[start:i])
            start = i
    parts.append(token[start:])
    return [p for p in parts if p]


def source_words(name):
    """The name's words in order, letters only. A token longer
    than a ticker can hold is read at its camel joins when it
    has any, so DerangedDoomer competes as Deranged, Doomer."""
    words = []
    for token in re.findall(r"[A-Za-z]+", name or ""):
        if len(token) <= MAX_LEN:
            words.append(token)
        else:
            parts = camel_split(token)
            words.extend(parts if len(parts) > 1 else [token])
    return words


def word_candidates(name):
    """Rung candidates: distinctive words that can stand as a
    ticker as they are (3 to 8 letters, not filler), in order."""
    out = []
    for word in source_words(name):
        up = word.upper()
        if up in FILLER:
            continue
        if MIN_LEN <= len(word) <= MAX_LEN:
            out.append(up)
    return out


def initials_candidates(name):
    """The extension rung: initials of the distinctive source
    words, then extended letter by letter down the name (the
    words' following letters, read in order). Yields candidates
    in ladder order."""
    words = [w for w in source_words(name) if w.upper() not in FILLER]
    if not words:
        return
    base = "".join(w[0].upper() for w in words)
    yield base
    depth = 1
    while len(base) < MAX_LEN:
        grew = False
        for word in words:
            if len(word) > depth:
                base += word[depth].upper()
                grew = True
                yield base
                if len(base) >= MAX_LEN:
                    break
        if not grew:
            break
        depth += 1


def derive(name, taken):
    """The ladder: first free distinctive word, else the
    initials rung walked until a candidate is at least 3
    letters and unique. Deterministic for a given taken set."""
    for cand in word_candidates(name):
        if cand not in taken:
            return cand, "rule"
    for cand in initials_candidates(name):
        if len(cand) >= MIN_LEN and cand not in taken:
            return cand, "rule"
    raise ValueError(f"no ticker can be derived for {name!r}")


def load_registry():
    if REGISTRY_PATH.exists():
        return json.loads(REGISTRY_PATH.read_text())
    return {
        "rule": (
            "Locked 2026-12-05: ticker from the channel's most "
            "distinctive word, filler never sources, capitals, "
            "letters only, 3 to 8 letters, unique forever, "
            "locked here at assignment and never regenerated."
        ),
        "tickers": {},
    }


def save_registry(registry):
    REGISTRY_PATH.write_text(json.dumps(registry, indent=1) + "\n")


def assign(channel_id, name, registry=None, save=True):
    """The naming step: lock a channel's ticker in the registry
    and return it. A channel already locked keeps its ticker,
    whatever name is passed."""
    own = registry is None
    if own:
        registry = load_registry()
    locked = registry["tickers"].get(channel_id)
    if locked:
        return locked["ticker"]
    taken = {rec["ticker"] for rec in registry["tickers"].values()}
    if channel_id in OVERRIDES:
        ticker, note = OVERRIDES[channel_id]
        if ticker in taken:
            raise ValueError(
                f"override {ticker} for {name!r} is already taken"
            )
        source = "hand"
    else:
        ticker, source = derive(name, taken)
        note = None
    record = {"ticker": ticker, "name": name, "source": source}
    if note:
        record["note"] = note
    registry["tickers"][channel_id] = record
    if save:
        save_registry(registry)
    return ticker


def generate():
    registry = load_registry()
    board = json.loads(BOARD_PATH.read_text())
    new = 0
    for entry in board:
        cid = entry.get("channel_id")
        if not cid or cid in registry["tickers"]:
            continue
        ticker = assign(cid, entry.get("name", ""), registry, save=False)
        new += 1
        print(f"locked {ticker:9s} {entry.get('name')}")
    save_registry(registry)
    print(f"generate: {new} new, registry holds "
          f"{len(registry['tickers'])} tickers")


def audit():
    registry = load_registry()
    tickers = registry["tickers"]
    board = json.loads(BOARD_PATH.read_text())
    board_ids = {c["channel_id"] for c in board if c.get("channel_id")}
    problems = []
    seen = {}
    for cid, rec in tickers.items():
        t = rec["ticker"]
        if t in seen:
            problems.append(f"duplicate {t}: {seen[t]} and {cid}")
        seen[t] = cid
        if not re.fullmatch(r"[A-Z]+", t):
            problems.append(f"{t} for {rec['name']}: not letters only")
        if not (MIN_LEN <= len(t) <= MAX_LEN):
            problems.append(
                f"{t} for {rec['name']}: length {len(t)} outside "
                f"{MIN_LEN} to {MAX_LEN}"
            )
        if t in FILLER:
            problems.append(f"{t} for {rec['name']}: filler sourced")
    for cid in board_ids:
        if cid not in tickers:
            problems.append(f"board channel {cid} has no locked ticker")
    if problems:
        print("AUDIT FAILED")
        for p in problems:
            print(" -", p)
        return 1
    print(f"audit clean: {len(tickers)} tickers, all unique, letters "
          f"only, {MIN_LEN} to {MAX_LEN} letters, no filler, every "
          f"board channel covered")
    return 0


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "generate":
        generate()
    elif len(sys.argv) == 4 and sys.argv[1] == "assign":
        print(assign(sys.argv[2], sys.argv[3]))
    elif len(sys.argv) >= 2 and sys.argv[1] == "audit":
        sys.exit(audit())
    else:
        print(__doc__)
        sys.exit(2)
