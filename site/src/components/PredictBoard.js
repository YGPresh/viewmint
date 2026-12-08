"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import PredictTrade from "./PredictTrade";
import WordTrunc from "./WordTrunc";
import PredictFaucet from "./PredictFaucet";
import MoverThumb from "./MoverThumb";
import ChannelAvatar from "./ChannelAvatar";
import { HeroThumb, HeroFrame, WatchMark, openVideo } from "./HeroMarket";
import GrowFill from "./GrowFill";
import StarToggle from "./StarToggle";
import useMarketPrice from "./useMarketPrice";
import { useConnection } from "@solana/wallet-adapter-react";
import {
  getMarketPriceEntry,
  subscribeMarketPrice,
} from "./marketPrices";
import { raisePick } from "../lib/pickSide";
import { titleSegments } from "../lib/questionTitles";
import { relWords, localTime, localDateTime } from "./FreshLine";

// The Predict board, Wave 7 (the Bayse study build). Two
// floors. On top, a featured rail: the few hero contests,
// ending soonest and hottest, in the big card treatment,
// swipeable sideways. Under it, the whole list as compact
// cards in one strict pattern: a small picture, a names line,
// the SHORT question, one honest meta line, the race's own
// progress where the market runs to a line, and two equal
// pills carrying whole percentages read live from the chain.
// Nothing else stands on a compact face: no connect prompts,
// no settlement text, no explorer links; the chart, the rules
// as a public contract and the trade box live on the market's
// own view, which the deep link (/predict#market-M1) opens.
//
// Overlapping markets are carried structurally, never by
// sentences: a family with two or more members in the list
// stands as one family card with a View N markets count, and
// its family view lists the members at full size. The overlap
// chips (Same basket, Same video) ride the family card and
// the member cards as before.
//
// No card anywhere carries a trades count or a volume figure:
// the fill ledger that would make such a number real does not
// exist yet, and a borrowed number is how trust dies. Prices
// refresh in place on the panels' 30 second rhythm and flash
// only when they actually move.

const CATEGORY_ORDER = [
  "True Crime & Mystery",
  "Nature & Auto",
  "AI & Tech",
  "Gaming & Culture",
  "Format group",
  "Head to Head",
];

// How many list units stand before the Show more step. Twenty
// is the proven batch (the Bayse list renders in twenties);
// the step stays on this page, behind no wall.
const LIST_BATCH = 20;

const fmt = (n) =>
  n === null || n === undefined ? "…" : new Intl.NumberFormat("en-US").format(n);

const compact = (n) => {
  if (n === null || n === undefined) return "…";
  const trim = (v) => {
    const r = Math.round(v * 10) / 10;
    return Number.isInteger(r) ? `${r}` : r.toFixed(1);
  };
  if (Math.abs(n) >= 1000000) return `${trim(n / 1000000)}M`;
  if (Math.abs(n) >= 1000) return `${trim(n / 1000)}K`;
  return `${n}`;
};

function searchHaystack(m) {
  const parts = [
    m.question,
    m.channelName,
    m.channelNameB,
    m.videoTitle,
    m.videoTitleA,
    m.videoTitleB,
    m.category,
    m.tag,
    m.country,
  ];
  if (m.memberVideos) {
    for (const v of m.memberVideos) parts.push(v.channelName, v.videoTitle);
  }
  return parts.filter(Boolean).join(" ").toLowerCase();
}

// How many videos a basket market counts, from its own member
// list (six for W1, eight for D10).
function basketCount(m) {
  return (m.memberVideos && m.memberVideos.length) || m.videoIds?.length || 6;
}

// The SHORT display question, the same derivation the homepage
// hero card uses (HeroMarket, kept identical on purpose): the
// names line above it already carries the channels, so the
// question asks only the contest and the date. The full
// contract wording stays untouched on the market's own view
// and in its settlement rules.
function shortQuestion(m) {
  const by = (m.deadlineText || "").replace(/, \d{4}$/, "");
  if (m.kind === "headtohead")
    return `Which video gains more views by ${by}?`;
  if (m.kind === "basket" && m.threshold !== null && m.threshold !== undefined)
    return `Will these videos reach ${fmt(m.threshold)} combined views by ${by}?`;
  if (m.kind === "video" && m.threshold !== null && m.threshold !== undefined)
    return `Will this video reach ${fmt(m.threshold)} views by ${by}?`;
  // Every other kind is not a views race (the upload count
  // markets today): its stored question is the only honest
  // short form. Rebuilding one from a threshold printed
  // "Will this video reach 7 views?" for a market that asks
  // about new uploads, and a hole where a no threshold
  // market's number should be (Peace's walk, Dec 5, 2026).
  return m.question;
}

// The COMPACT card's question (Dec 4): the short question
// above without its date tail. On a compact card the meta
// line already carries the Ends date, so the date stood in
// two homes on one small card; the compact form asks only
// the contest and the line. It is a display derivation for
// the list's small cards only — the dated short question
// keeps the featured rail and the hero, and the full
// contract wording keeps the market's own view. Where the
// data carries no line to ask about, the compact form
// falls back to the stored question rather than inventing
// one.
function compactQuestion(m) {
  if (m.kind === "headtohead") return "Which video gains more views?";
  if (m.kind === "basket" && m.threshold !== null && m.threshold !== undefined)
    return `Will these videos reach ${fmt(m.threshold)} combined views?`;
  if (m.kind === "video" && m.threshold !== null && m.threshold !== undefined)
    return `Will this video reach ${fmt(m.threshold)} views?`;
  // Not a views race (the upload counts), or a market whose
  // data carries no line: the stored question stands, exactly
  // as in the short form above, rather than an invented one.
  return m.question;
}

// The names line of a compact card: the channels the picture
// cannot name by itself.
function namesLine(m) {
  if (m.kind === "headtohead")
    return `${m.channelName} vs ${m.channelNameB}`;
  if (m.kind === "basket") {
    const formatName = (m.channelName || "").replace(/\s+(basket|group)\b.*$/, "");
    return `${formatName} group · ${basketCount(m)} videos`;
  }
  return m.channelName;
}

// Family grouping: overlapping markets sit together under one
// family, and the grouping itself carries the meaning — no
// explanatory sentences about overlaps appear anywhere. W1
// and D10 are the same Documentary Story basket at two lines
// and deadlines; M4 and D13 share the Ho Young Won video (its
// line market and its head to head).
const FAMILIES = [
  {
    key: "violet",
    tone: "violet",
    ids: ["W1", "D10"],
    label: "One group, two markets · Documentary Story",
    chip: "Same group",
    anchor: "Format Basket",
  },
  {
    key: "amber",
    tone: "amber",
    ids: ["M4", "D13"],
    label: "One video, two markets · Ho Young Won",
    chip: "Same video",
    anchor: "AI & Tech",
  },
  {
    // Wave 4 (Dec 4, the launch wave): the NeverKnowsBest
    // line market L5 is built on a video that also stands
    // inside The Story Of basket market L7 — the settled
    // house pattern (the M3 video stands inside D10 the
    // same way), disclosed structurally like every family:
    // one accent, one card in the list, the chip on the
    // faces. The pair activates the moment both markets
    // stand in the data; until then the family simply has
    // no members present and renders nothing.
    key: "teal",
    tone: "teal",
    ids: ["L5", "L7"],
    label: "One group, one member's own market · The Story Of",
    chip: "Same group",
    anchor: "Format Basket",
  },
];

function familyOf(id) {
  return FAMILIES.find((f) => f.ids.includes(id)) || null;
}

// The overlap chip on the market's own view names the other
// market and leads to it (Dec 4): "Same video" alone was a
// riddle — same video as how? From the head to head, the
// shared video has its own market; from that market, the
// same video races in the head to head; the basket pair are
// one basket standing in two markets. One short line per
// direction, in the site's voice.
function familyLinkText(family, m) {
  if (family.key === "teal") {
    return m.kind === "basket"
      ? "One of these videos also has its own market"
      : "This video also stands in the group market";
  }
  if (family.key === "amber") {
    // Readability Wave A (Dec 4): on the head to head the
    // line names the video it belongs to. Two videos stand
    // on that card, and "this video" pointed at both; the
    // shared video is Ho Young Won's Fold 8 video, the one
    // M4 is built on. From M4 the card holds that one video
    // alone, so its line stands as it was.
    return m.kind === "headtohead"
      ? "The Fold 8 video also has its own market"
      : "This video also races in a head to head";
  }
  return "This group also has a second market";
}

// The settlement wording on a market's own view. The shared
// part of the rule — the hourly counting, the deadline count
// deciding, winners collecting on the market page — is said
// once at the top of the board (the Predict page's opening
// lines, the Social seat's sweep wording of Dec 5, 2026), so
// it is never repeated card after card here. What stands on
// each market's own view is only what settles that market:
// the line, and which side of it settles Yes.
function settleFull(m) {
  if (m.kind === "basket") {
    return `Each of the ${basketCount(m)} watched videos in this group is counted at the end, and the counts are added together. At or above ${fmt(m.threshold)} combined views the market settles Yes; below it, No.`;
  }
  if (m.kind === "headtohead") {
    return `Each video's gain is its count at the end of the window minus its count at the start. The video that gained more views decides the market: the ${m.channelName} video ahead settles Yes, the ${m.channelNameB} video ahead settles No.`;
  }
  if (m.kind === "video" && m.threshold !== null && m.threshold !== undefined) {
    return `At or above ${fmt(m.threshold)} views when the market ends, the market settles Yes; below it, No.`;
  }
  if (m.threshold !== null && m.threshold !== undefined) {
    return `At or above ${fmt(m.threshold)} when the market ends, the market settles Yes; below it, No.`;
  }
  return "The count we recorded at the deadline decides this market.";
}

// The crossed line (Dec 5, 2026, the Social seat's sweep
// wording; REWRITTEN by Rebuild Wave 2, Dec 6, 2026, on the
// founder's crossed markets close ruling): the moment a
// market's counted figure passes its target, the market
// stops taking new picks — settlement still happens on the
// count at the deadline, but no new pick is sold against a
// race whose line has already fallen. The old "the call
// stays open" words die everywhere with this wave: a crossed
// market says plainly that it is closed for new picks, on
// the compact card as a small Reached marker, and on the
// market's own view inside its details fold in the words
// below. The near crossed shape (at nine tenths of the way
// or beyond) keeps its warning, now carrying the same truth
// about what passing the line means.
// The line a market is read against (the sorts' standing
// rule, carried here Dec 7, 2026): an upload market with no
// threshold is a one post market by its own question, so
// its line is one post. Without this, the one post markets
// could never read as crossed: their counted post landed
// (L8's episode, Dec 6) and the card still invited picks
// against a decided call, under a December 4 as of stamp.
function lineOf(m) {
  if (m.threshold !== null && m.threshold !== undefined) return m.threshold;
  return m.kind === "upload" ? 1 : null;
}

function isCrossed(m) {
  const line = lineOf(m);
  return (
    line !== null &&
    m.currentViews !== null && m.currentViews !== undefined &&
    m.currentViews >= line
  );
}

function crossedNote(m, near) {
  const line = lineOf(m);
  if (
    line === null ||
    m.currentViews === null || m.currentViews === undefined
  ) {
    return null;
  }
  const share = m.currentViews / line;
  if (share < (near ? 0.9 : 1)) return null;
  const collect = `Winners collect after the count at the deadline is recorded.`;
  if (m.kind === "basket") {
    return share >= 1
      ? `These videos have passed their combined target, so this market is closed for new picks. ${collect}`
      : `These videos are close to their combined target. If they pass it, new picks close; the count at the deadline settles it.`;
  }
  if (m.kind === "video") {
    return share >= 1
      ? `This video has passed its target, so this market is closed for new picks. ${collect}`
      : `This video is close to its target. If it passes the target, new picks close; the count at the deadline settles it.`;
  }
  return share >= 1
    ? `This market has passed its target, so it is closed for new picks. ${collect}`
    : `This market is close to its target. If it passes the target, new picks close; the count at the deadline settles it.`;
}

const MONTHS = {
  January: 0, February: 1, March: 2, April: 3, May: 4, June: 5,
  July: 6, August: 7, September: 8, October: 9, November: 10, December: 11,
};

// The counted at stamp arrives as words stamped on the engine's
// own clock (UTC+1). Parse it back to a moment so the card can
// tell it in the visitor's own time.
function countedIso(m) {
  const match = (m.currentAsOf || "").match(/(\w+) (\d+), (\d+), (\d+):(\d+)/);
  if (!match || MONTHS[match[1]] === undefined) return null;
  const utc = Date.UTC(+match[3], MONTHS[match[1]], +match[2], +match[4] - 1, +match[5]);
  return new Date(utc).toISOString();
}

// Board strength (Dec 5, 2026, Predict Wave A): one measure
// orders the board and seats the featured rail, built only
// from figures the engine counted. The size of the story is
// the film's counted views (a race counts both films
// together). The deadline presses through urgency: the same
// story ending sooner stands higher. Liveness is the pace
// against the pace the line demands in the time left, read
// from the last counted check, so the measure is the same on
// every render of the same counted data. A call already past
// its line is fully live by this measure; a call with no line
// earns a small standing only when it is moving.
function pacePerHourOf(m) {
  // The same choice the compact progress row makes: the
  // hourly speed where it is moving, else the last day's
  // gain read as an hourly pace.
  if (typeof m.speedPerHour === "number" && m.speedPerHour > 0)
    return m.speedPerHour;
  if (typeof m.gain24h === "number") return m.gain24h / 24;
  if (typeof m.speedPerHour === "number") return m.speedPerHour;
  return 0;
}

function storyViewsOf(m) {
  if (m.kind === "headtohead")
    return (m.currentViewsA || 0) + (m.currentViewsB || 0);
  return m.currentViews || 0;
}

function callStrength(m, refSec) {
  const views = storyViewsOf(m);
  const size = Math.log10(views + 1);
  const pace = pacePerHourOf(m);
  const hoursLeft = m.deadlineTs
    ? Math.max((m.deadlineTs - refSec) / 3600, 1)
    : 24 * 14;
  const urgency = 1 / (1 + hoursLeft / 72);
  let live = 0;
  if (m.threshold !== null && m.threshold !== undefined && views > 0) {
    if (views >= m.threshold) {
      live = 1;
    } else {
      const needed = (m.threshold - views) / hoursLeft;
      live = needed > 0 ? Math.min(pace / needed, 1.5) / 1.5 : 0;
    }
  } else if (pace > 0) {
    live = 0.4;
  }
  return size * 10 + live * 7 + urgency * 4;
}

// The card's counted line, and — everywhere except the
// market's own view — the deadline riding it as plain text
// (Dec 4, Bami's final shape ruling): the Ends pill has left
// the card furniture, and its words join this line in the
// compact cards' own pattern, counted first, ends after,
// one meta line. On the market's own view the three line
// settle timeline above the rules already carries the
// closing time in full, so the ends words would be a
// duplicate there and the line stands exactly as it was.
// The ends words are the pill's own, word for word: Ends
// plus the live local deadline once mounted, the stamped
// deadline text before.
function CountedLine({ m, ends }) {
  const [now, setNow] = useState(null);
  useEffect(() => setNow(Date.now()), []);
  const iso = countedIso(m);
  const tail = ends
    ? ` · Ends ${now && m.deadlineTs ? localDateTime(m.deadlineTs) : m.deadlineText}`
    : "";
  if (!iso || !now) {
    return (
      <p className="mkt-counted">
        {ends ? `Counted at our last check${tail}` : "Counted at our last check."}
      </p>
    );
  }
  return (
    <p className="mkt-counted">
      Counted {relWords(iso, now)} · {localTime(iso)} your time{tail}
    </p>
  );
}

// The full question with its video titles coloured by side
// (Dec 5, Bami's ruling): the segments are split from the
// market's own stored titles, never guessed from the
// sentence, so only a true video title ever takes a colour.
function QuestionText({ m }) {
  return titleSegments(m).map((seg, i) =>
    seg.tone ? (
      <span key={i} className={`qt-${seg.tone}`}>
        {seg.text}
      </span>
    ) : (
      <Fragment key={i}>{seg.text}</Fragment>
    )
  );
}

function Stat({ label, value, tone }) {
  return (
    <span className={`mkt-stat${tone ? ` tone-${tone}` : ""}`}>
      <b className="num">{value}</b>
      <small>{label}</small>
    </span>
  );
}

// The big card treatment, unchanged in its parts: media band,
// the question whole, three key stats in fixed slots, the slim
// progress bar toward the line, the counted line, the
// settlement wording behind its toggle, the quiet links, then
// the trade panel. It stands in the featured rail, in the
// family view, and alone on the market's own view, where the
// detail prop adds the settlement timeline above the rules;
// the rules themselves fold shut there (Wave 2B, Dec 6,
// 2026) behind their standing "How this settles" head row.
// The pace parts of the opened market's progress bar (Dec 5,
// 2026, visual upgrade round): a marker on the bar and one
// line of words under it, both plain arithmetic on what the
// market already holds, the counted figure, the counted
// speed of the last check, and the deadline. The marker
// stands where the count lands by the deadline if that pace
// holds. The words state the pace the line asks from here
// and the landing the current pace points to. Where any
// input is missing, or the deadline has passed, the part
// that cannot be computed does not render: no figure stands
// here that the market's own data cannot carry. The clock
// is read after mount, like every other time on this board,
// so the server's render and the visitor's never disagree.
function usePace(m) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(Date.now() / 1000);
  }, []);
  if (now === null) return null;
  if (
    m.threshold === null || m.threshold === undefined ||
    m.currentViews === null || m.currentViews === undefined ||
    !m.deadlineTs
  ) {
    return null;
  }
  const hoursLeft = (m.deadlineTs - now) / 3600;
  if (hoursLeft <= 0) return null;
  const remaining = m.threshold - m.currentViews;
  const needPerHour = remaining > 0 ? remaining / hoursLeft : 0;
  const speed =
    typeof m.speedPerHour === "number" && m.speedPerHour > 0
      ? m.speedPerHour
      : null;
  const landing = speed !== null ? m.currentViews + speed * hoursLeft : null;
  const landingPct =
    landing !== null
      ? Math.max(0, Math.min((landing / m.threshold) * 100, 100))
      : null;
  return { hoursLeft, remaining, needPerHour, speed, landing, landingPct };
}

function PaceMarker({ m }) {
  const pace = usePace(m);
  if (!pace || pace.landingPct === null || pace.remaining <= 0) return null;
  // The marker and its label stay inside the bar's width at
  // every value (free roam addendum, Dec 6, 2026): at the
  // far right the old centred label ran past the card's
  // edge and was clipped, so near either end the label
  // shifts its anchor inward instead of centring.
  const pct = pace.landingPct;
  const labelShift = pct > 85 ? "-92%" : pct < 15 ? "-8%" : "-50%";
  return (
    <span
      className="pace-marker"
      style={{ left: `${pct}%` }}
      title="Where the count lands by the deadline if the pace of the last check holds"
      aria-hidden="true"
    >
      <span
        className="pace-marker-label vm-micro"
        style={{ transform: `translateX(${labelShift})` }}
      >
        If today repeats
      </span>
    </span>
  );
}

// The one pace unit (Tear Down Pass, Part 4.1): the pace
// stands as a phrase, not a figure — "gaining 59K a day" —
// in Small under the bar, one unit (a day) for every card
// on the board, so a pace can never be mistaken for a
// price. The phrase is built from a true day figure where
// the data carries one (the last day's counted gain);
// where it carries only the last check's hourly speed,
// that speed is read as the day's pace at the same rate,
// the forecast the pace marker itself makes. A pace at or
// under zero earns no phrase: the count and the share stay
// true on their own, and the market's own view carries the
// wordy explanation.
function pacePhrase(m) {
  if (typeof m.gain24h === "number" && m.gain24h > 0)
    return `gaining ${compact(m.gain24h)} a day`;
  if (typeof m.speedPerHour === "number" && m.speedPerHour > 0)
    return `gaining ${compact(m.speedPerHour * 24)} a day`;
  return null;
}

function PaceUnitLine({ m }) {
  const phrase = pacePhrase(m);
  if (!phrase) return null;
  return <p className="vm-small mkt-pace-unit">{phrase}</p>;
}

// The instruction card sets (Visual Rebuild Wave 2C, Dec 6,
// 2026; transformation spec Parts 3.1–3.3). One anatomy for
// every set: a step number in a 32px seed circle, the step
// in one Card title line, one Small support line, standing
// on --tint-quiet at radius 20 with 16px padding, riding a
// sideways rail at phone width (cards about 85 percent of
// the rail, the next card peeking, snap stops on every
// card). Nothing instructional floats and nothing covers a
// control: every set stands in the page flow. The words are
// the spec's, word for word.
const FIRST_VISIT_CARDS = [
  {
    title: "Pick a side, Yes or No",
    support: "You are calling what the real count does next.",
  },
  {
    title: "The real count settles it",
    support: "Real videos, real view counts, no guesses.",
  },
  {
    title: "Test money only, for now",
    support: "Every trade here is practice money. Nothing real moves.",
  },
];

// The avatar badge (Predict wave, Dec 7, 2026; arrangement B
// crowned by the founder from preview v6): the channel's real
// avatar as a disc centred exactly on its thumbnail's bottom
// left corner, ringed in clean white with a soft white halo,
// so any avatar pops on any picture. On a versus band the
// second lane's badge takes the end form: centred on its
// thumbnail's bottom RIGHT corner, so the two badges bookend
// the band (the founder's correction, Dec 7, 2026; centred
// on the second lane's bottom left it crowded the middle
// under the VS disc). The disc's dress lives
// in leap-predict.css under .thumb-badge; this span only
// carries the face and its size. The badge is decoration
// beside the channel name the card already prints, so it is
// hidden from the reading order.
function ThumbBadge({ src, name, size = 40, end = false }) {
  return (
    <span
      className={`thumb-badge${size <= 26 ? " sm" : ""}${end ? " end" : ""}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <ChannelAvatar src={src} name={name} size={size} />
    </span>
  );
}

// The opened basket market's video strip (Index wave task
// 4, Dec 6, 2026): the strip scrolls sideways through every
// video in the basket, and now says so — small round chevron
// buttons float on its left and right edges, a tap scrolls
// by one thumbnail, and each chevron fades out when the
// strip reaches its end. The next thumbnail keeps peeking
// sliced at the right edge, the standing hint.
function BasketStrip({ videos, avatarsByName }) {
  const stripRef = useRef(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const update = () => {
    const el = stripRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 2);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
  };
  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videos]);
  const step = (dir) => {
    const el = stripRef.current;
    if (!el) return;
    const cell = el.querySelector(".mkt-media-cell");
    const w = cell ? cell.getBoundingClientRect().width + 8 : 156;
    el.scrollBy({ left: dir * w, behavior: "smooth" });
  };
  return (
    <div className="mkt-basket-wrap">
      <div
        className="mkt-media basket basket-scroll"
        ref={stripRef}
        onScroll={update}
      >
        {videos.map((v) => (
          <div className="mkt-media-cell" key={v.videoId}>
            <HeroFrame videoId={v.videoId} name={v.channelName} watch mark="line" />
            <ThumbBadge
              src={avatarsByName ? avatarsByName[v.channelName] : undefined}
              name={v.channelName}
              size={32}
            />
          </div>
        ))}
      </div>
      <button
        type="button"
        className={`mkt-chev left${atStart ? " is-off" : ""}`}
        onClick={() => step(-1)}
        aria-label="Scroll the basket videos back"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14.5 5.5 8 12l6.5 6.5" />
        </svg>
      </button>
      <button
        type="button"
        className={`mkt-chev right${atEnd ? " is-off" : ""}`}
        onClick={() => step(1)}
        aria-label="Scroll the basket videos forward"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />
        </svg>
      </button>
    </div>
  );
}

function MarketCard({ m, boardIds, avatars, avatarsByName, focused, hero, detail, onOpen, index = 0 }) {
  const family = familyOf(m.id);
  const familySibling = family
    ? family.ids.find((id) => id !== m.id) || null
    : null;
  const [copied, setCopied] = useState(false);

  // The market's share link (Dec 7, 2026, item 14): the
  // /predict/m/<id> route carries the market's own share
  // picture and lands the visitor on this market, so every
  // copied or shared market link is that link.
  function shareUrl() {
    return `${window.location.origin}/predict/m/${m.id}`;
  }

  async function copyLink() {
    const url = shareUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.location.hash = `market-${m.id}`;
    }
  }

  async function shareMarket() {
    const url = shareUrl();
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "ViewMint Predict",
          text: shortQuestion(m),
          url,
        });
        return;
      } catch (e) {
        // A visitor closing their share sheet is not a
        // failure and earns no fallback; anything else
        // falls through to the copy road.
        if (e && e.name === "AbortError") return;
      }
    }
    copyLink();
  }

  const line = lineOf(m);
  const hasLine =
    line !== null &&
    m.currentViews !== null && m.currentViews !== undefined;
  const pct = hasLine ? Math.min((m.currentViews / line) * 100, 100) : null;
  // The media ternary's own conditions, named once. The
  // versus band says its kind with its two pictures and the
  // VS medallion, so it carries no label in any form; the
  // basket and single bands cannot say theirs, so they keep
  // one quiet text label at the card's top left (Dec 4,
  // Bami's final shape ruling).
  const isVersus = m.kind === "headtohead" && m.videoIdA && m.videoIdB;
  const isBasket = m.kind === "basket" && m.memberVideos;
  const isSingle = !isVersus && !isBasket && Boolean(m.videoId);

  // A tap on the card's own ground — its picture, its
  // question, its open space — opens the market's own view
  // (Dec 4 fix). The board's big cards carried no tap at
  // all, and the list's hash links never reached the board's
  // hash ear, because the router records a tapped hash with
  // pushState, which fires no hashchange; a tapped market
  // therefore landed the visitor back on the whole board.
  // The card's working parts keep their own taps: a tap
  // inside a link, a button, the settle toggle or the trade
  // panel's controls is theirs, never the card's. On the
  // market's own view the card wears no tap (it is already
  // open); there onOpen serves only the family chip below.
  const tappable = Boolean(onOpen) && !detail;
  function openFromCard(e) {
    if (
      e.target.closest(
        "a, button, summary, details, input, select, textarea"
      )
    ) {
      return;
    }
    onOpen(m.id);
  }

  return (
    <article
      className={`market-card mkt-card vm-card vm-rise-card${hero || detail ? " vm-hero" : ""}${focused ? " predict-focus" : ""}${hero ? " mkt-hero" : ""}${detail ? " mkt-detail" : ""}${tappable ? " mkt-openable" : ""}`}
      style={{ animationDelay: `${Math.min(index, 7) * 40}ms` }}
      id={`market-${m.id}`}
      onClick={tappable ? openFromCard : undefined}
    >
      {/* The kind label (Dec 4, Bami's final shape ruling):
          a versus card's two pictures and its VS medallion
          already say head to head, so the kind pill died on
          versus cards in every form — no pill, no row, no
          label. A basket or a single picture cannot say its
          kind, so those cards keep the kind as one small
          quiet line of plain text at the card's top left,
          the basket's video count riding the same line as
          text. No fill, no glass, nothing on the media. The
          words are the pills' own, word for word. */}
      {(isBasket || isSingle) && !detail && !hero && (
        <p className="mkt-card-kind">
          {m.category}
          {isBasket ? ` · ${basketCount(m)} videos` : ""}
        </p>
      )}
      {!detail && (m.kind === "headtohead" && m.videoIdA && m.videoIdB ? (
        <div className="mkt-media-wrap">
          <div className="mkt-media versus">
            <div className="mkt-media-cell">
              <HeroFrame videoId={m.videoIdA} name={m.channelName} watch mark="line" />
            </div>
            <div className="mkt-media-cell">
              <HeroFrame videoId={m.videoIdB} name={m.channelNameB} watch mark="line" />
            </div>
            <span className="vs-medallion">VS</span>
          </div>
          <ThumbBadge
            src={avatars ? avatars[m.channelId] : undefined}
            name={m.channelName}
          />
          <ThumbBadge
            src={avatars ? avatars[m.channelIdB] : undefined}
            name={m.channelNameB}
            end
          />
        </div>
      ) : m.kind === "basket" && m.memberVideos ? (
        <div className="mkt-media-wrap">
          <div className="mkt-media basket">
            {m.memberVideos.slice(0, 3).map((v) => (
              <div className="mkt-media-cell" key={v.videoId}>
                <HeroFrame videoId={v.videoId} name={v.channelName} watch mark="line" />
              </div>
            ))}
          </div>
          {m.memberVideos[0] && (
            <ThumbBadge
              src={
                avatarsByName
                  ? avatarsByName[m.memberVideos[0].channelName]
                  : undefined
              }
              name={m.memberVideos[0].channelName}
            />
          )}
        </div>
      ) : m.videoId ? (
        <div className="mkt-media-wrap">
          <div className="mkt-media">
            <HeroFrame videoId={m.videoId} name={m.channelName} watch mark="line" />
          </div>
          <ThumbBadge
            src={avatars ? avatars[m.channelId] : undefined}
            name={m.channelName}
          />
        </div>
      ) : null)}

      {/* The versus names block: each side's channel face
          stands beside its name (Dec 4) — the channel's real
          avatar from the board's published source, through
          the board's avatar component, with its designed
          initials tile where the data holds none. The video
          titles stay under the names, exactly where this
          morning's fix put them. */}
      {!detail && m.kind === "headtohead" && (m.videoTitleA || m.videoTitleB) && (
        <div className="mkt-vs-names">
          <div className="mkt-vs-side">
            <ChannelAvatar
              src={avatars ? avatars[m.channelId] : undefined}
              name={m.channelName}
              size={30}
            />
            <span className="mkt-vs-text">
              <span className="mkt-vs-name">{m.channelName}</span>
              {m.videoTitleA && (
                <span className="mkt-vs-title qt-a">{m.videoTitleA}</span>
              )}
            </span>
          </div>
          <div className="mkt-vs-side">
            <ChannelAvatar
              src={avatars ? avatars[m.channelIdB] : undefined}
              name={m.channelNameB}
              size={30}
            />
            <span className="mkt-vs-text">
              <span className="mkt-vs-name">{m.channelNameB}</span>
              {m.videoTitleB && (
                <span className="mkt-vs-title qt-b">{m.videoTitleB}</span>
              )}
            </span>
          </div>
        </div>
      )}

      {((m.tag && m.tag !== m.category) || family) && (
        <div className="mkt-top">
          {m.tag && m.tag !== m.category && <span className="mkt-tag">{m.tag}</span>}
          {family && (
            detail && familySibling ? (
              <Link
                className={`chip family-chip ${family.tone}`}
                href={`#market-${familySibling}`}
                onClick={() => onOpen && onOpen(familySibling)}
              >
                {familyLinkText(family, m)}
              </Link>
            ) : (
              <span className={`chip family-chip ${family.tone}`}>{family.chip}</span>
            )
          )}
        </div>
      )}

      {/* The opened market's header (Dec 7, 2026, the
          founder's reorder): the media band stands first,
          at the very top of the opened market — the two
          thumbnails side by side, the VS disc between
          them, the white line play marks, and the
          channels' badges bookending the band's bottom
          corners with the white glow, the left lane's
          badge at its bottom left, the right lane's at
          its bottom right. The question stands directly
          under the band. The band stood below the trade
          panel until today, and the eyebrow line that
          repeated the two channel names over the
          question dies in the same move. */}
      {detail && (
        <>
          {isVersus ? (
            <div className="mkt-media-wrap">
              <div className="mkt-media versus">
                <div className="mkt-media-cell">
                  <HeroFrame videoId={m.videoIdA} name={m.channelName} watch mark="line" />
                </div>
                <div className="mkt-media-cell">
                  <HeroFrame videoId={m.videoIdB} name={m.channelNameB} watch mark="line" />
                </div>
                <span className="vs-medallion">VS</span>
              </div>
              <ThumbBadge
                src={avatars ? avatars[m.channelId] : undefined}
                name={m.channelName}
              />
              <ThumbBadge
                src={avatars ? avatars[m.channelIdB] : undefined}
                name={m.channelNameB}
                end
              />
            </div>
          ) : isBasket ? (
            <BasketStrip videos={m.memberVideos} avatarsByName={avatarsByName} />
          ) : isSingle ? (
            <div className="mkt-media-wrap">
              <div className="mkt-media">
                <HeroFrame videoId={m.videoId} name={m.channelName} watch mark="line" />
              </div>
              <ThumbBadge
                src={avatars ? avatars[m.channelId] : undefined}
                name={m.channelName}
              />
            </div>
          ) : null}
        </>
      )}
      {/* A featured rail card asks the SHORT question, the
          same derivation the list and the hero use (Dec 4):
          the full contract wording in display type ate the
          whole screen on the D10 card. The full wording
          stands untouched on the market's own view and
          behind its How this settles. */}
      <h3 className="mkt-question vm-cardtitle">
        {hero ? shortQuestion(m) : <QuestionText m={m} />}
      </h3>

      {/* The stat row stands down on the featured card and
          on the opened view wherever the race block below
          carries the same figures (Tear Down Pass, Part
          4.6: one fact never wears two figures). It stays
          where no race block renders — a head to head, whose
          two counts are its race — and on the board's plain
          big cards. The deadline line that stood here moves
          under the race block, per Part 4.2. */}
      {!detail && !(pct !== null && hero) && (
      <div
        className={`mkt-stats${m.kind !== "headtohead" && pct !== null ? " two" : ""}`}
      >
        {m.kind === "headtohead" ? (
          <>
            {/* Gains first, totals second (Wave 2D, Dec 6,
                2026): a race is settled by the gains, so the
                opened view's stat row leads with them — each
                side's gain, then the leader and its margin —
                and the totals stand after, as the record they
                are. The gains themselves arrived with the
                TRUE VISUAL REBUILD data fix: the generator
                carries each side's window gain (gainA/gainB,
                from the history store's last point at or
                before the window start to its latest point). */}
            <Stat
              tone="a"
              label={`${m.channelName} gained`}
              value={
                m.gainA === null || m.gainA === undefined
                  ? "Not counted yet"
                  : compact(m.gainA)
              }
            />
            <Stat
              tone="b"
              label={`${m.channelNameB} gained`}
              value={
                m.gainB === null || m.gainB === undefined
                  ? "Not counted yet"
                  : compact(m.gainB)
              }
            />
            <Stat
              label={
                m.gainA === null || m.gainA === undefined ||
                m.gainB === null || m.gainB === undefined
                  ? "Race margin"
                  : m.gainA >= m.gainB
                    ? `${m.channelName} leads by`
                    : `${m.channelNameB} leads by`
              }
              value={
                m.gainA === null || m.gainA === undefined ||
                m.gainB === null || m.gainB === undefined
                  ? "Not counted yet"
                  : compact(Math.abs(m.gainA - m.gainB))
              }
            />
            <Stat tone="a" label={`${m.channelName} video, views so far`} value={compact(m.currentViewsA)} />
            <Stat tone="b" label={`${m.channelNameB} video, views so far`} value={compact(m.currentViewsB)} />
            <Stat
              label="Combined views"
              value={compact((m.currentViewsA || 0) + (m.currentViewsB || 0))}
            />
          </>
        ) : (
          <>
            {/* One fact, one home (Dec 4): where the progress
                line under this row carries the full current
                figure, the row's compact twin of that same
                figure stands down — the row keeps the Views
                counted stat and the day's movement. Only where
                no progress line renders does the stat carry
                the figure. */}
            {pct === null && (
              <Stat
                label={m.kind === "basket" ? "Combined views" : "Views"}
                value={compact(m.currentViews)}
              />
            )}
            <Stat label="The line" value={compact(m.threshold)} />
            {m.speedPerHour !== null && m.speedPerHour !== undefined ? (
              <Stat label="Views per hour" value={compact(m.speedPerHour)} />
            ) : (
              <Stat
                label="Gained in the last day"
                value={
                  m.gain24h === null || m.gain24h === undefined
                    ? "Not counted yet"
                    : compact(m.gain24h)
                }
              />
            )}
          </>
        )}
      </div>
      )}

      {/* A speed or gain figure under zero never stands naked
          (Dec 5, 2026): the number stays true, and this line
          names the cause whenever this card shows one. Only the
          figure the card actually displays counts: the speed
          when it stands, otherwise the day gain. Where the
          stat row stood down above, no such figure stands on
          the card, so the note stands down with it. */}
      {!detail && !(pct !== null && hero) &&
        m.kind !== "headtohead" &&
        (typeof m.speedPerHour === "number"
          ? m.speedPerHour < 0
          : typeof m.gain24h === "number" && m.gain24h < 0) && (
          <p style={{ color: "var(--muted)", fontSize: 13, margin: "8px 0 0" }}>
            YouTube sometimes takes back a few views when it clears
            out plays it does not trust, so a figure here can read a
            little under zero.
          </p>
        )}

      {detail && m.kind === "headtohead" && (
        <div className="mkt-progress">
          {/* The counted rows on the opened market carry
              no badges and no thumbnails (Dec 7, 2026, the
              founder's reorder, then item 22): the band
              above carries the faces and the pictures;
              these rows keep the name and the counts. */}
          <RaceTicketBody m={m} avatars={avatars} badges={false} media={false} />
        </div>
      )}

      {pct !== null && (
        <div className="mkt-progress">
          {/* The race block (Tear Down Pass, Part 4.1/4.2):
              the count family, named by the house dictionary.
              COUNTED SO FAR over the figure at Wow size, the
              line it chases as words beside it; SHARE OF THE
              LINE REACHED at the bar's left with the percent
              at the bar's right end, so the percent is the
              bar's own reading and never a free figure; the
              pace as a phrase under the bar. The old progress
              label line ("X of Y · Z%") dies here: every fact
              it carried now stands once, named. */}
          {!detail && (
            <span className="vm-micro mkt-figure-label">Counted so far</span>
          )}
          <span className="mkt-countline">
            <span
              className={`mkt-counted-figure num ${hero || detail ? "vm-wow-hero" : "vm-wow-row"}`}
            >
              {fmt(m.currentViews)}
            </span>
            <span className="vm-small mkt-needed">
              of {fmt(line)} needed
            </span>
          </span>
          {!detail && (
            <span className="mkt-barline">
              <span className="mkt-bar-pct num">{Math.floor(pct)}%</span>
            </span>
          )}
          {detail && (
            <span className="vm-small mkt-needed">
              {Math.floor(pct)}% of the line reached
            </span>
          )}
          <span className="mkt-progress-barwrap">
            <span className="line-progress">
              <GrowFill className="line-progress-fill" pct={Math.max(pct, 1.5)} />
            </span>
            {detail && <PaceMarker m={m} />}
          </span>
          {!detail && <PaceUnitLine m={m} />}
          {detail && <PaceUnitLine m={m} />}
        </div>
      )}

      {/* The deadline line (Part 4.2): under the race block,
          the settle rule in one Small sentence — the standing
          settle line's words, moved to the place the pass
          rules. */}

      {/* The settlement set (Wave 2C; spec 3.3): three
          instruction cards on a rail between the pace line
          and the trade panel, teaching how this market
          settles in the set's own words, written once for
          every market. The full contract text stays in the
          fold below; the cards teach, the fold carries the
          contract. */}

      {/* On the market's own view the crossed line folds
          into the settle panel below (Wave 2B): its words
          teach the same deadline rule the panel carries, so
          they stand inside it there, word for word. On the
          board's big cards it stands here as before. */}
      {!detail && crossedNote(m, true) && (
        <p className="mkt-crossed">{crossedNote(m, true)}</p>
      )}

      {/* The per card counted time line is cut on the
          rebuilt list and opened view (Tear Down Pass, Part
          1.2): the board's head states the counts' freshness
          once for the whole board, and the opened view's
          counted checks fold header carries its own freshest
          check. It stands only on the board's plain big
          cards, which are neither. */}
      {!detail && !hero && <CountedLine m={m} ends />}
      {/* Wave 2B (Dec 6, 2026): on the market's own view
          this block no longer stands open as a wall. It
          folds shut by default in the .vm-quiet dress (see
          the Wave 2B section of leap-predict.css), its head
          the one tappable summary row carrying its standing
          title, and its words unchanged inside. Wave 2C
          moves the opened view's copy of this fold below
          its trade panel, retitled "Full rules"; the board
          toggle here stands exactly as before, and the
          featured card carries neither fold nor links: its
          anatomy is picture, question, race bar, price pair
          (Part 1.2). */}
      {!detail && !hero && (
        <details className="mkt-details">
          <summary>How this settles</summary>
          <div className="guide mkt-settle-guide">
            <p>{settleFull(m)}</p>
          </div>
        </details>
      )}

      {!detail && !hero && (
        <div className="mkt-links">
          {m.channelId && boardIds.has(m.channelId) && (
            <Link href={`/channel/${m.channelId}`}>{m.channelName} page</Link>
          )}
          {m.channelIdB && boardIds.has(m.channelIdB) && (
            <Link href={`/channel/${m.channelIdB}`}>{m.channelNameB} page</Link>
          )}
          {m.videoId && (
            <a
              href={`https://youtube.com/watch?v=${m.videoId}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Watch the video
            </a>
          )}
          <button type="button" className="predict-linkbtn" onClick={copyLink}>
            {copied ? "Link copied" : "Copy market link"}
          </button>
        </div>
      )}

      <PredictTrade market={m} hero={hero} inCard detail={detail} />

      {/* The share door (Dec 7, 2026, item 14, the
          founder's override): the opened market's share
          control stands visible on the page as its own
          control, never folded into the Market details
          fold. It sits under the trade panel with the Copy
          market link, the panel's footer family; the fold
          keeps the dates, the channel and video links and
          the Solscan line. */}
      {detail && (
        <div className="mkt-share-row">
          <button type="button" className="mkt-share-btn" onClick={shareMarket}>
            Share this market
          </button>
          <button type="button" className="predict-linkbtn" onClick={copyLink}>
            {copied ? "Link copied" : "Copy market link"}
          </button>
        </div>
      )}

      {/* The opened view below its trade panel (Tear Down
          Pass, Part 1.3): opening the market elsewhere is
          one quiet Small line, never a panel; the settle
          timeline stands as the evidence tray; then the
          folds, evidence under the action — the full rules,
          the counted checks, the fees and terms, and on a
          basket market the videos being counted, each header
          telling the truth about what stands inside it
          (spec 2.3). */}
      {detail && (
        <>
          {/* ONE details fold (Rebuild Wave 2, Dec 6, 2026,
              the founder's word diet): the Full rules, Counted
              checks and Fees and terms folds merge into this
              single compact fold. Inside it, each fact keeps
              one short line or one short paragraph: the settle
              rule, the crossed state where it stands, the last
              counted check, the payout line, the fee, and on a
              basket the videos being counted. */}
          <div className="mkt-folds">
            <details className="mkt-details vm-quiet mkt-settle-fold">
              <summary>
                <span className="fold-name">Market details</span>
                <span className="vm-small fold-head-line">
                  rules, checks and fees in one place
                </span>
              </summary>
              <div className="guide mkt-settle-guide">
                <p>{settleFull(m)}</p>
                {crossedNote(m, true) && <p>{crossedNote(m, true)}</p>}
                {typeof m.currentViews === "number" && (
                  <CountedCheckLine m={m} />
                )}
                <p>
                  Payout: winners collect here after the end count is
                  recorded.
                </p>
                <p>
                  Fee: 2 percent on each trade, 1 percent to the market
                  creator and 1 percent to the protocol. This
                  runs with test money, not real money.
                </p>
                {/* ONE compact facts set (ruling 5g; shrunk again
                    by Rebuild Wave 2, Dec 6, 2026): two short lines
                    only — the doors on one, the opened and closes
                    dates on the other. The payout sentence that
                    rode the dates line moves into the details fold
                    below as its one short line, where the founder's
                    word diet put it. */}
                <div className="vm-small mkt-facts">
                  <p className="mkt-facts-line">
                    {m.channelId && boardIds.has(m.channelId) && (
                      <>
                        <Link href={`/channel/${m.channelId}`}>{m.channelName} page</Link>
                        {" · "}
                      </>
                    )}
                    {m.channelIdB && boardIds.has(m.channelIdB) && (
                      <>
                        <Link href={`/channel/${m.channelIdB}`}>{m.channelNameB} page</Link>
                        {" · "}
                      </>
                    )}
                    {m.videoId && (
                      <>
                        <a
                          href={`https://youtube.com/watch?v=${m.videoId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Watch the video
                        </a>
                        {" · "}
                      </>
                    )}
                    {isVersus && m.videoIdA && (
                      <>
                        <a
                          href={`https://youtube.com/watch?v=${m.videoIdA}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Watch video A
                        </a>
                        {" · "}
                        <a
                          href={`https://youtube.com/watch?v=${m.videoIdB}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Watch video B
                        </a>
                        {" · "}
                      </>
                    )}
                    {m.onChain && (
                      <>
                        {" · "}
                        <a
                          href={`https://solscan.io/account/${m.onChain.marketPda}?cluster=devnet`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Market on Solscan
                        </a>
                      </>
                    )}
                  </p>
                  <p className="mkt-facts-line">
                    Opened {m.startText ? m.startText.split(", 00:")[0] : "December 2, 2026"}
                    {" · "}Closes {m.deadlineText}
                  </p>
                </div>
                {isBasket && m.memberVideos && (
                  <>
                    <p className="vm-small mkt-fold-videos-head">
                      The videos being counted · {basketCount(m)} videos
                    </p>
                    <ul className="mkt-fold-videos">
                      {m.memberVideos.map((v) => (
                        <li key={v.videoId}>
                          <b>{v.channelName}</b>
                          {v.videoTitle ? ` — ${v.videoTitle}` : ""}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </details>
          </div>
        </>
      )}
    </article>
  );
}

// The counted check line inside the merged details fold
// (Rebuild Wave 2, Dec 6, 2026): the freshest check stated
// in one line — when it landed and the figure it counted.
// The engine's recorded history list does not stand in this
// board's data, so the line claims no history: it reports
// the latest recorded check, which is the truth the data
// holds. It replaces the standalone Counted checks fold and
// the Fees and terms fold, both retired into the one
// Market details fold in this wave.
function CountedCheckLine({ m }) {
  const [now, setNow] = useState(null);
  useEffect(() => setNow(Date.now()), []);
  const iso = countedIso(m);
  const when =
    iso && now
      ? `${relWords(iso, now)} · ${localTime(iso)} your time`
      : "at our last check";
  return (
    <p>
      Last check {when}: {fmt(m.currentViews)} views counted.
    </p>
  );
}

// The board's freshness line (Tear Down Pass, Part 1.2):
// when the counts were last refreshed, stated once for the
// whole board in its results line, from the freshest
// counted check the board's own data carries. The per card
// counted time lines die with this line's arrival.
function boardFreshLine(markets, now) {
  let latest = null;
  for (const m of markets) {
    const iso = countedIso(m);
    if (iso && (!latest || iso > latest)) latest = iso;
  }
  if (!latest || !now) return "Counts last refreshed at the last check";
  return `Counts last refreshed ${relWords(latest, now)} · ${localTime(latest)} your time`;
}

// The compact card's progress row (Dec 5, the founder's
// short card ruling): where a market races to a line, the
// list card now shows the race itself — a slim bar and one
// line carrying the counted figure, the line, the share of
// the way there, and the pace where the data carries one
// (the speed per hour where it is moving, else the last
// day's gain). It replaces the old "Now at" line, which
// named the count but never the line it races to. A race
// carries no line — its two counts stand in its lanes —
// and an upload market's data carries no counted figure
// yet, so the row stays off those cards rather than
// estimating one. A pace under zero stays off the row:
// the count and the share stay true, and the market's own
// view carries the wordy explanation.
function CompactProgress({ m }) {
  const line = lineOf(m);
  if (
    line === null ||
    m.currentViews === null || m.currentViews === undefined
  ) {
    return null;
  }
  const pct = Math.min((m.currentViews / line) * 100, 100);
  const pace = pacePhrase(m);
  return (
    <span className="tkt-race">
      {/* The word diet (Rebuild Wave 2, Dec 6, 2026, the
          founder's ruling that the cards carry too many
          words): the COUNTED SO FAR label and the SHARE OF
          THE LINE REACHED barline name die — the figure
          against its line and the bar with its percent say
          everything they said. What a card keeps: the
          counted figure against the line, the bar with its
          percent at the count line's right end, and the
          pace in one short line. */}
      <span className="tkt-countline">
        <span className="mkt-counted-figure vm-wow-row num">
          {fmt(m.currentViews)}
        </span>
        <span className="vm-small tkt-needed">
          of {fmt(line)} needed
        </span>
        <span className="tkt-bar-pct num">{Math.floor(pct)}%</span>
      </span>
      <span className="line-progress">
        <GrowFill className="line-progress-fill" pct={Math.max(pct, 1.5)} />
      </span>
      {pace && <span className="vm-small tkt-pace">{pace}</span>}
    </span>
  );
}

// The compact card's pills: two equal boxes carrying the live
// whole percentages. The Yes number is the rounded read; the
// No number is what remains of 100, so the pair always sums
// to 100 and never past it. Until the first chain read lands
// the boxes carry no number rather than a dead one — and since
// Fix Wave 6f they carry no placeholder character either: an
// empty pill with a soft pulse is the loading face, never an
// ellipsis standing where a price should be.
function CompactPills({ m }) {
  const { price, flash } = useMarketPrice(m);
  // Fault 62 (the Stranger, Dec 6, 2026): a crossed market's
  // card carried these live trade boxes beside its own
  // "Target reached · Closed for new picks" line — the
  // invitation standing next to the closure. A crossed card
  // carries no trade invitation anywhere on it; its closed
  // state is the whole message, so the pills never render.
  if (isCrossed(m)) return null;
  const yes = price === null ? null : Math.round(price * 100);
  if (yes === null) {
    return (
      <span className="mkt-row-pills">
        <span className="mkt-pill yes is-loading">Yes</span>
        <span className="mkt-pill no is-loading">No</span>
        <span className="mkt-row-pricenote">
          Prices load from the chain in a few seconds. Open the
          market to trade.
        </span>
      </span>
    );
  }
  return (
    <span className={`mkt-row-pills${flash ? ` flash-${flash}` : ""}`}>
      {/* A tap on a pill opens the market's own view with
          that side preselected (Dec 4): the pick is raised as
          the card's link navigates; a tap anywhere else on
          the card carries no pick. */}
      <span className="mkt-pill yes" onClick={() => raisePick(m.id, "yes")}>
        Yes <b className="num">{`${yes}%`}</b>
      </span>
      <span className="mkt-pill no" onClick={() => raisePick(m.id, "no")}>
        No <b className="num">{`${100 - yes}%`}</b>
      </span>
    </span>
  );
}

// The race ticket's sides and body (Wave 2D, Dec 6, 2026;
// the founder's race ruling, finding 55, under his Balance
// Law, finding 58): the versus card is rebuilt as ONE
// compact ticket, number led. Each side stands as one slim
// row — its picture as a supporting thumb at a fixed modest
// size in its true 16/9 shape (never a full width takeover
// on a list card), its channel name, its COUNTED SO FAR
// figure and its GAIN in the window, the two figures the
// race is actually decided by. Under the rows, one gain bar
// (side A's share of the combined gain against side B's),
// the leader line computed from the GAINS, never the
// totals, and the settling sentence standing whole. The
// price pair stands at the card's foot under the board's
// PRICE NOW naming, as on every ticket. Where the gains
// are not counted yet, no leader is invented: the line
// says so, and the totals still do not settle anything.
function RaceSide({ videoId, name, views, gain, avatarSrc, badges = true, media = true }) {
  return (
    <span className="race-side">
      {/* The counted row's picture (Dec 7, 2026, item 22):
          on the opened market the video already stands in
          the header media band, so the counted rows drop
          their repeated small thumbnails and keep exactly
          the yellow channel name, the counted figure and
          the gained figure. List tickets keep their
          pictures; the header band keeps its own. */}
      {media && (
      <span className="race-thumb-wrap">
        <span
          className="race-thumb is-watch"
          role="link"
          aria-label={`Watch ${name || "this video"} on YouTube`}
          onClick={(e) => openVideo(e, videoId)}
        >
          <MoverThumb videoId={videoId} name={name} />
          <WatchMark line />
        </span>
        {badges && <ThumbBadge src={avatarSrc} name={name} size={24} />}
      </span>
      )}
      <span className="race-side-text">
        <span className="race-side-name">{name}</span>
        <span className="race-side-figs num">
          {views !== null && views !== undefined ? (
            <>
              <b>{compact(views)}</b> counted so far
            </>
          ) : (
            "Not counted yet"
          )}
          {gain !== null && gain !== undefined && (
            <>
              {" · "}
              <b className="race-gain">{compact(gain)} gained</b>
            </>
          )}
        </span>
      </span>
    </span>
  );
}

function RaceTicketBody({ m, avatars, badges = true, media = true }) {
  const hasGains =
    m.gainA !== null && m.gainA !== undefined &&
    m.gainB !== null && m.gainB !== undefined;
  const totalGain = hasGains ? m.gainA + m.gainB : 0;
  const shareA = totalGain > 0 ? (m.gainA / totalGain) * 100 : 50;
  const leaderName = hasGains
    ? m.gainA >= m.gainB
      ? m.channelName
      : m.channelNameB
    : null;
  const leaderDiff = hasGains ? Math.abs(m.gainA - m.gainB) : null;
  return (
    <span className="race-body">
      <RaceSide
        videoId={m.videoIdA}
        name={m.channelName}
        views={m.currentViewsA}
        gain={m.gainA}
        avatarSrc={avatars ? avatars[m.channelId] : undefined}
        badges={badges} media={media}
      />
      <RaceSide
        videoId={m.videoIdB}
        name={m.channelNameB}
        views={m.currentViewsB}
        gain={m.gainB}
        avatarSrc={avatars ? avatars[m.channelIdB] : undefined}
        badges={badges} media={media}
      />
      {hasGains ? (
        <>
          <span className="race-bar" aria-hidden="true">
            <span className="race-bar-a" style={{ width: `${shareA}%` }} />
          </span>
          <span className="race-leader">
            {leaderName} leads by {compact(leaderDiff)}
          </span>
        </>
      ) : (
        <span className="race-leader">
          Gains are not counted yet, so no leader stands yet.
        </span>
      )}
    </span>
  );
}

// The ticket's head (Tear Down Pass, Part 1.2): a Micro
// line naming the channel, then the question at Card
// title, two lines at the most, and nothing else. The
// video's own title leaves the card entirely — the
// question already carries the video, and the title stands
// inside the opened market where the video itself stands.
// The one survival is the fallback path below: a head to
// head whose video ids the data does not carry has no
// lanes to name its fighters, so its titles stand under
// the names, as they always have on that path.
function TicketHead({ m, versus, avatarsByName }) {
  // A basket's head line (Predict wave, Dec 7, 2026, as drawn
  // in preview v1): the lead channel's face stands at the left
  // of the names line, with the +N disc riding its right edge
  // for the videos beyond the lead. The lead is the basket's
  // first member video, the same face the thumbnail badge
  // carries.
  const lead =
    m.kind === "basket" && m.memberVideos && m.memberVideos[0]
      ? m.memberVideos[0]
      : null;
  const rest = lead ? Math.max(basketCount(m) - 1, 0) : 0;
  return (
    <span className="tkt-text">
      {lead ? (
        <span className="tkt-names-row">
          <span className="tkt-lead">
            <ChannelAvatar
              src={avatarsByName ? avatarsByName[lead.channelName] : undefined}
              name={lead.channelName}
              size={24}
            />
            {rest > 0 && <span className="tkt-plus">+{rest}</span>}
          </span>
          <span className="tkt-names vm-micro">{namesLine(m)}</span>
        </span>
      ) : (
        <span className="tkt-names vm-micro">{namesLine(m)}</span>
      )}
      {!versus && m.kind === "headtohead" && (m.videoTitleA || m.videoTitleB) && (
        <span className="mkt-row-vtitles">
          {m.videoTitleA && (
            <span className="mkt-row-vtitle qt-a">{m.videoTitleA}</span>
          )}
          {m.videoTitleB && (
            <span className="mkt-row-vtitle qt-b">{m.videoTitleB}</span>
          )}
        </span>
      )}
      <span className="tkt-q vm-cardtitle">{compactQuestion(m)}</span>
    </span>
  );
}

// The ticket (Tear Down Pass, Part 1.2): the list card
// rebuilt with one job — to sell one call. Its anatomy, top
// to bottom, and nothing else: a Micro line naming the
// channel; the question at Card title, two lines at the
// most; the picture standing beside the question at real
// size in its own 16/9 shape (the well law, Catch 3: the
// picture's box is the picture's own shape, filled edge to
// edge, and the card is exactly as tall as its contents);
// the named number stack and the bar; the price pair as
// two quiet buttons at the card's foot, named once for the
// whole board by the line above the first card. The whole
// card is one tap to the market's own view; the watchlist
// bookmark stands outside that tap, on the market's
// channel. A basket carries no single channel, so a basket
// ticket carries no bookmark rather than a borrowed one.
//
// A head to head ticket keeps its two lanes under its
// head: a race has no single picture and no single count,
// and each lane — the video's picture at its true 16/9,
// its title, its own counted views — is that side's share
// of the anatomy, not a second job.
function CompactCard({ m, avatars, avatarsByName, onOpen, index = 0, slim = false }) {
  const versus = m.kind === "headtohead" && m.videoIdA && m.videoIdB;
  const cardFamily = familyOf(m.id);
  const thumbVideo =
    m.kind === "basket" && m.memberVideos && m.memberVideos[0]
      ? m.memberVideos[0]
      : m.videoId
        ? { videoId: m.videoId, channelName: m.channelName }
        : null;
  return (
    <article
      className={`mkt-row vm-card vm-rise-card${m.kind === "headtohead" ? " race-ticket" : ""}${index % 2 === 1 ? " alt-b" : " alt-a"}`}
      style={{ animationDelay: `${Math.min(index, 7) * 40}ms` }}
    >
      {/* The tap opens the market's own view through the
          board's own hand, not through the hash alone (Dec 4
          fix): the router records this link's hash with
          pushState, which fires no hashchange, so a board
          listening only for the hash never heard the tap.
          The link still writes the hash, so the address in
          the bar names the open market, and the pills' side
          pick, raised on the way in, still lands first. */}
      <Link
        className="mkt-row-link"
        href={`#market-${m.id}`}
        onClick={() => onOpen && onOpen(m.id)}
      >
        {m.kind === "headtohead" ? (
          <>
            <TicketHead m={m} versus avatarsByName={avatarsByName} />
            <RaceTicketBody m={m} avatars={avatars} />
          </>
        ) : (
          <span className="tkt-top">
            <TicketHead m={m} versus={false} avatarsByName={avatarsByName} />
            {thumbVideo && (
              <span className="tkt-thumb-wrap">
                <span
                  className="tkt-thumb is-watch"
                  role="link"
                  aria-label={`Watch ${thumbVideo.channelName || "this video"} on YouTube`}
                  onClick={(e) => openVideo(e, thumbVideo.videoId)}
                >
                  {/* The side picture renders through
                      HeroThumb: the hq720 source is a true
                      16/9 picture with no bars, and HeroThumb
                      falls back to MoverThumb if it is ever
                      missing. The frame stands at the
                      picture's own 16/9 and the picture fills
                      it by cover, edge to edge. */}
                  <HeroThumb
                    videoId={thumbVideo.videoId}
                    name={thumbVideo.channelName}
                  />
                  <WatchMark line />
                </span>
                {/* The channel's badge on the thumbnail's
                    bottom left corner (arrangement B, white
                    glow): a basket's face is its lead video's
                    channel, read by name; a single's is its
                    own channel, read by id. */}
                <ThumbBadge
                  src={
                    m.kind === "basket"
                      ? avatarsByName
                        ? avatarsByName[thumbVideo.channelName]
                        : undefined
                      : avatars
                        ? avatars[m.channelId]
                        : undefined
                  }
                  name={thumbVideo.channelName}
                />
              </span>
            )}
          </span>
        )}
        {cardFamily && (
          <span className="mkt-same-line">
            {cardFamily.chip} · {cardFamily.ids.length} markets
          </span>
        )}
        <CompactProgress m={m} />
        {m.kind === "upload" && (
          <span className="mkt-row-crossed">
            {m.threshold !== null && m.threshold !== undefined
              ? `This call turns on new posts, counted once a day. The target is ${fmt(m.threshold)} new long videos in the window. The first daily count lands at the next daily check.`
              : "This call turns on whether a new episode is posted. We check for new posts once a day."}
          </span>
        )}
        {/* The Reached marker (Rebuild Wave 2, Dec 6, 2026;
            the founder's crossed markets close ruling): a
            crossed market carries this one small state line
            where the old stays open sentence stood, and its
            trade panel on the opened view is shut. */}
        {isCrossed(m) && (
          <span className="mkt-reached">Target reached · Closed for new picks</span>
        )}
        {/* A slim row (the opened view's related markets)
            is a door, whole: it carries no price pair
            inside it, because a pair standing as plain
            text inside a door reads as a dead button
            (free roam addendum, Dec 6, 2026). The pair
            lives on the board's tickets and in the trade
            panel, nowhere else. */}
        {!slim && <CompactPills m={m} />}
      </Link>
      {m.channelId && (
        <span className="mkt-row-star">
          <StarToggle channelId={m.channelId} name={m.channelName} />
        </span>
      )}
    </article>
  );
}

// Related markets for the market's own view: the same family
// first, then markets sharing a channel with this one, then
// the same category. Six at most, as compact one line rows
// (Rebuild Wave 2, Dec 6, 2026: the founder ruled the related
// stack tighter with more of them showing — at least five
// visible without a long scroll).
function relatedMarkets(m, markets) {
  const fam = familyOf(m.id);
  const scored = [];
  for (const x of markets) {
    if (x.id === m.id) continue;
    let s = 0;
    if (fam && fam.ids.includes(x.id)) s += 3;
    const mine = [m.channelId, m.channelIdB].filter(Boolean);
    const theirs = [x.channelId, x.channelIdB].filter(Boolean);
    if (theirs.some((id) => mine.includes(id))) s += 2;
    if (x.category === m.category) s += 1;
    if (s > 0) scored.push({ x, s });
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, 6).map((r) => r.x);
}

// The board's own read of every market's live Yes price,
// out of the same shared price store the cards' pills read
// (marketPrices.js): one batched chain read serves the
// whole page, and this hook simply collects the entries
// into a map the board's ordering can use. It exists for
// the Strongest calls ruling (second free roam addendum,
// item 1): that sort claims the strongest calls stand
// first, and the only strength figure the cards display
// is the Yes price — so the sort must run on the price
// itself, read from the same store the pills print, or
// the order and the figures on the cards disagree on the
// founder's phone (his read: 98, 84, 100, 79, 90).
function useBoardPrices(markets) {
  const { connection } = useConnection();
  const [prices, setPrices] = useState({});
  const pdaList = (markets || [])
    .map((m) => (m.onChain ? m.onChain.marketPda : null))
    .filter(Boolean);
  const pdaKey = pdaList.join(",");
  useEffect(() => {
    if (!connection || !pdaKey) return undefined;
    const unsubs = pdaKey.split(",").map((pda) =>
      subscribeMarketPrice(connection, pda, () => {
        const entry = getMarketPriceEntry(connection, pda);
        if (entry && typeof entry.price === "number") {
          setPrices((prev) =>
            prev[pda] === entry.price
              ? prev
              : { ...prev, [pda]: entry.price }
          );
        }
      })
    );
    return () => unsubs.forEach((u) => u && u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, pdaKey]);
  return prices;
}

// The sort measures (Dec 7, 2026, the founder's correction:
// the three sorts in the filter sheet carried no real
// numbers, so tapping them changed nothing real). Every
// measure below is computed per market from its recorded
// counted figures, never a hand order, and every market
// carries a real figure for every sort.
//
// Closest to the line reads the counted distance to the
// market's own line, normalised by the line: for a line,
// basket or upload market, the counted figure against its
// threshold (an upload market with no threshold is a one
// post market by its own question, so its line is one post,
// and its distance is the posts still needed over that
// line); for a head to head, the counted margin between
// the lanes over their combined count, so the tightest
// race stands closest.
function distanceToLine(m) {
  if (m.kind === "headtohead") {
    const a = m.currentViewsA;
    const b = m.currentViewsB;
    if (typeof a === "number" && typeof b === "number" && a + b > 0) {
      return Math.abs(a - b) / (a + b);
    }
    return 1;
  }
  const line =
    m.threshold !== null && m.threshold !== undefined
      ? m.threshold
      : m.kind === "upload"
        ? 1
        : null;
  if (line && typeof m.currentViews === "number") {
    return Math.abs(line - m.currentViews) / line;
  }
  return 1;
}

// Strongest calls reads two counted things and blends
// them: the counted pace against the line (for a line
// market, whether the counted speed carries it to the
// line by the deadline, a crossed line reading full; for
// a race, how tight the margin stands and how hard the
// trailer is gaining on the leader) and the price
// conviction (how far the live Yes price stands from an
// even call, read from the same store the cards print;
// until a price lands, the counted lean, the share of the
// line already counted, stands in its place).
function sortStrength(m, refSec, yesPrice) {
  const hoursLeft = m.deadlineTs
    ? Math.max((m.deadlineTs - refSec) / 3600, 0)
    : 0;
  let pace;
  let lean;
  if (m.kind === "headtohead") {
    const d = distanceToLine(m);
    const lead = Math.max(m.gainA || 0, m.gainB || 0);
    const trail = Math.min(m.gainA || 0, m.gainB || 0);
    pace = 0.5 * (1 - d) + 0.5 * (lead > 0 ? Math.min(trail / lead, 1) : 0);
    const total = (m.currentViewsA || 0) + (m.currentViewsB || 0);
    lean = total > 0 ? Math.max(m.currentViewsA || 0, m.currentViewsB || 0) / total : 0.5;
  } else {
    const line =
      m.threshold !== null && m.threshold !== undefined
        ? m.threshold
        : m.kind === "upload"
          ? 1
          : null;
    const cur = typeof m.currentViews === "number" ? m.currentViews : 0;
    if (line && cur >= line) {
      pace = 1;
    } else if (line && typeof m.speedPerHour === "number" && m.speedPerHour > 0 && hoursLeft > 0) {
      const needed = (line - cur) / hoursLeft;
      pace = needed > 0 ? Math.min(m.speedPerHour / needed, 1) : 1;
    } else if (line && typeof m.gain24h === "number" && hoursLeft > 0) {
      pace = Math.min((cur + (m.gain24h / 24) * hoursLeft) / line, 1);
    } else if (line) {
      pace = Math.min(cur / line, 1);
    } else {
      pace = 0;
    }
    lean = line ? Math.min(cur / line, 1) : 0.5;
  }
  const conviction =
    typeof yesPrice === "number" ? Math.abs(yesPrice - 0.5) * 2 : lean;
  return (pace + conviction) / 2;
}

export default function PredictBoard({ markets, boardChannelIds, boardAvatars, boardAvatarsByName, children }) {
  const boardIds = useMemo(() => new Set(boardChannelIds || []), [boardChannelIds]);
  const categories = useMemo(() => {
    const present = new Set(markets.map((m) => m.category).filter(Boolean));
    const ordered = CATEGORY_ORDER.filter((c) => present.has(c));
    // Every category a market stands under earns its chip,
    // including the ones the standing order does not name
    // (Sports Stories and Space & Science arrived with the
    // Dec 5 slate): without this, their markets print in the
    // All count but under no chip, and the chip counts fall
    // short of the board's own total.
    for (const c of present) {
      if (!ordered.includes(c)) ordered.push(c);
    }
    return ordered;
  }, [markets]);

  // The board's clock for strength: the latest counted check
  // the data carries. Deadlines and paces are read against
  // that moment, so the order is a fact about the counted
  // data, the same on the server and in the visitor's hands.
  const refSec = useMemo(() => {
    let latest = 0;
    for (const m of markets) {
      const iso = countedIso(m);
      if (iso) latest = Math.max(latest, Date.parse(iso) / 1000);
    }
    return latest || Date.now() / 1000;
  }, [markets]);

  // The country filter (Dec 3 ruling, built Dec 4 in the
  // launch wave): a market is tagged by its channel's
  // country, and the country comes only from evidence —
  // the channel's own published country, read from the
  // YouTube Data API — never guessed from a name. A market
  // whose channel publishes no country, a basket, and a
  // head to head whose two sides publish different
  // countries all carry no country: they stand under All
  // countries and under no single country's chip. The chip
  // row itself is a window, not a wall: it narrows what a
  // visitor sees and never touches where the money sits.
  const COUNTRY_ORDER = [
    "United States",
    "Canada",
    "United Kingdom",
    "South Korea",
  ];
  const countries = useMemo(() => {
    const present = new Set(markets.map((m) => m.country).filter(Boolean));
    const ordered = COUNTRY_ORDER.filter((c) => present.has(c));
    for (const c of present) {
      if (!ordered.includes(c)) ordered.push(c);
    }
    return ordered;
  }, [markets]);

  const [chip, setChip] = useState("All");
  const [country, setCountry] = useState("All");
  const [query, setQuery] = useState("");
  // The board's sort (Dec 5, 2026, visual upgrade round):
  // the founder released the wording to the board, and the
  // board built the visible sort control the decision round
  // had named and stopped at the gate. Three orders, in the
  // home board chips' own words family: the standing
  // strength order, the ending soon order the old toggle
  // carried, and the counted progress order. The old Ending
  // soon toggle is retired into this one control, so the
  // visitor's sort choice stands in the open like every
  // other choice on this board.
  const [sortBy, setSortBy] = useState("strength");
  // The filter sheet (Wave 2D, Dec 6, 2026; the founder's
  // ONE FILTER BUTTON ruling, findings 53–55): the category,
  // country and sort rails no longer stand as rows on the
  // board. They live as draft choices inside one sheet, so
  // opening the sheet copies the standing choices in, taps
  // inside it move only the draft, and nothing reaches the
  // board until the sheet's apply button is pressed — its
  // label carrying the live count of markets it will show
  // (film Lesson 27). Clear all inside the sheet resets the
  // draft in place; the search field is a separate standing
  // control and the sheet never touches it.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dChip, setDChip] = useState("All");
  const [dCountry, setDCountry] = useState("All");
  const [dSort, setDSort] = useState("strength");
  function openSheet() {
    setDChip(chip);
    setDCountry(country);
    setDSort(sortBy);
    setSheetOpen(true);
  }
  // The button reports its state (finding 53): the count of
  // standing choices that differ from the board's defaults —
  // a category, a country, a non default sort.
  const activeFilterCount =
    (chip !== "All" ? 1 : 0) +
    (country !== "All" ? 1 : 0) +
    (sortBy !== "strength" ? 1 : 0);
  // Escape closes the sheet without applying the draft.
  useEffect(() => {
    if (!sheetOpen) return undefined;
    function onKey(e) {
      if (e.key === "Escape") setSheetOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);
  // Live chip counts (Visual Rebuild Wave 2, B2 item 3;
  // unit truth added by the second free roam addendum,
  // item 5): each chip counts what its tap will RENDER,
  // counted by the same unit walk the board itself runs
  // over the same subset — a family standing in the subset
  // counts once, as the one card it renders, never once
  // per member. Before this, the chips counted markets: a
  // filter promising 3 markets rendered one family card
  // and one ticket, and the promise and the page disagreed
  // on the founder's phone. The results line keeps the
  // market count (it names markets and says so); the chips
  // name cards, because a chip is a door to cards. A count
  // of zero means that chip, tapped now, would render no
  // cards, and the chip renders quiet and untappable below.
  const matchesQuery = (m) => {
    const q = query.trim().toLowerCase();
    return !q || searchHaystack(m).includes(q);
  };
  const countUnitsIn = (list) => list.length;
  const defaultStyleCount = (list) => list.length;
  const [focusId, setFocusId] = useState(null);
  const [showAll, setShowAll] = useState(false);

  // The first visit set (Wave 2C; spec 3.2): the three
  // instruction cards stand under the page title, above the
  // featured hero, on a visitor's first read of the board.
  // Once the set has been seen once this session (a session
  // flag in sessionStorage, the coach store's session
  // sibling), the teaching leaves the head completely
  // (Tear Down Pass, Part 1.2): only one slim door line
  // remains, at the foot of the board — "New here? How
  // Predict works" — and a tap on the door reopens the set
  // in place, at the foot. The old .predict-coach rendering
  // retires with this wave: nothing instructional floats,
  // ever (spec 3.1, 5.1).
  const GUIDE_KEY = "viewmint-predict-guide-v1";
  const [guide, setGuide] = useState({
    checked: false,
    open: false,
    place: "top",
  });
  useEffect(() => {
    let seen = false;
    try {
      seen = Boolean(window.sessionStorage.getItem(GUIDE_KEY));
    } catch {
      seen = false;
    }
    if (!seen) {
      try {
        window.sessionStorage.setItem(GUIDE_KEY, new Date().toISOString());
      } catch {
        // Storage refused: the set simply stands for this
        // page view, as an unrecorded coach card did.
      }
    }
    setGuide({ checked: true, open: !seen, place: "top" });
  }, []);

  const guideSet = guide.open ? (
    <details className="vm-instr-fold">
      <summary className="vm-instr-summary">
        How Predict works — pick a side, the real count settles it, test
        money only
      </summary>
      <div className="vm-instr-fold-body">
        {FIRST_VISIT_CARDS.map((c, i) => (
          <p className="vm-small vm-instr-line" key={c.title}>
            <b>{i + 1}. {c.title}.</b> {c.support}
          </p>
        ))}
        <button
          type="button"
          className="vm-instr-hide"
          onClick={() => setGuide((g) => ({ ...g, open: false }))}
        >
          Hide
        </button>
      </div>
    </details>
  ) : null;

  // The board head's clock, read after mount like every
  // other time on this board, so the freshness line in the
  // results line below never disagrees between the server's
  // render and the visitor's.
  const [boardNow, setBoardNow] = useState(null);
  useEffect(() => setBoardNow(Date.now()), []);

  // One door into a market's own view, whatever was tapped:
  // a compact row, a big card, a family member, a related
  // market, the detail view's family chip. The tap sets the
  // state with the board's own hand, because the hash alone
  // cannot be trusted to announce itself (see the ear
  // below); the tapped link still writes the hash, so the
  // address in the bar names the open market.
  function openMarket(id) {
    if (!markets.some((m) => m.id === id)) return;
    setFocusId(id);
    // The visitor's filter choices survive the trip into a
    // market (Dec 5, 2026, design upgrade round, L13): the
    // board he returns to is the board he left, never a
    // reset one. This function used to clear all four
    // filter states on every open, so a filtered visitor
    // who opened one market and came back found every
    // earlier choice gone, the exact failure the lesson
    // names. The cold deep link ear below needs no
    // clearing either: a cold landing holds no choices
    // to lose, and a warm hash move is the same trip.
  }

  // Deep link: /predict#market-M1 opens that market's own
  // view. The ear listens on mount and on every true
  // hashchange: a pasted or copied link landing cold, a
  // link followed from another page, the browser's own back
  // and forward, the copy button's fallback. A tap inside
  // the page cannot rely on it — the router records the
  // tapped hash with pushState, which fires no hashchange —
  // so the taps call openMarket themselves, and this ear
  // keeps the address bar and the open view in step whenever
  // the hash truly moves, including a hash that stops naming
  // a market, which closes the view back to the board.
  useEffect(() => {
    function applyHash() {
      const match = window.location.hash.match(/^#market-([A-Za-z0-9]+)$/);
      const id =
        match && markets.some((m) => m.id === match[1]) ? match[1] : null;
      if (id) {
        setFocusId(id);
          } else {
        setFocusId(null);
      }
    }
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, [markets]);

  // The open view starts at its top, whichever door the
  // visitor came through: the scroll rides the focus state
  // itself, after the view has rendered, never the tap or
  // the hash that announced it. The same ride home runs
  // when the view closes back to the board (Dec 5, 2026,
  // visual upgrade round, the founder's phone walk): the
  // browser's own back landed him at the foot of the page,
  // because the open view had changed the page's height
  // under the recorded scroll place. A return now lands at
  // the board's head, where the filters stand.
  const prevFocusRef = useRef(null);
  useEffect(() => {
    const was = prevFocusRef.current;
    prevFocusRef.current = focusId;
    if (!focusId && !was) return;
    // Wave 2C (the founder's scroll on entry catch): the
    // ride is an instant jump to the very top of the page,
    // never a smooth scroll into view of the board's head —
    // the smooth ride left the visitor part way down the
    // page while it settled (measured 351px on a fresh
    // /predict#market-M1 landing), and a market opened from
    // a deep link must land with its head at the top.
    window.scrollTo(0, 0);
    if (!focusId) return undefined;
    // The deep link race (free roam addendum, Dec 6, 2026):
    // a cold landing on /predict#market-X — the channel
    // page's "See the market" door is the named case — lets
    // the browser's own anchor scroll chase the card's
    // element in the board's first render and land AFTER
    // this jump, setting the view down the page with the
    // heading under the sticky header. The jump therefore
    // repeats on the two beats the anchor scroll can land
    // on, so the last word is the top, every time.
    const t1 = setTimeout(() => window.scrollTo(0, 0), 80);
    const t2 = setTimeout(() => window.scrollTo(0, 0), 400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [focusId]);

  // A new filter or sort starts the list at its first batch again.
  useEffect(() => {
    setShowAll(false);
  }, [chip, country, query, sortBy]);

  // The board's live Yes prices, from the shared store
  // (see useBoardPrices above). Empty until the first
  // batched read lands; while it is empty the cards show
  // no prices either, so the standing strength order and
  // the displayed figures still agree.
  const boardPrices = useBoardPrices(markets);
  const yesPriceOf = (m) =>
    m && m.onChain && m.onChain.marketPda
      ? boardPrices[m.onChain.marketPda]
      : undefined;

  const filtered = useMemo(() => {
    let list = markets;
    if (chip !== "All") list = list.filter((m) => m.category === chip);
    if (country !== "All") list = list.filter((m) => m.country === country);
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((m) => searchHaystack(m).includes(q));
    if (sortBy === "ending") {
      // Ending soon (Dec 7, 2026): the true deadline order,
      // soonest first; every market carries its deadline.
      list = [...list].sort(
        (a, b) =>
          a.deadlineTs - b.deadlineTs ||
          sortStrength(b, refSec, yesPriceOf(b)) -
            sortStrength(a, refSec, yesPriceOf(a))
      );
    } else if (sortBy === "progress") {
      // Closest to the line first (Dec 7, 2026, the
      // founder's correction): every market orders by its
      // true counted distance to its line, distanceToLine
      // above, races by their counted margin and uploads
      // by posts still needed. No market parks at the end
      // for a missing figure; ties fall to strength.
      list = [...list].sort((a, b) => {
        const da = distanceToLine(a);
        const db = distanceToLine(b);
        if (db !== da) return da - db;
        return (
          sortStrength(b, refSec, yesPriceOf(b)) -
          sortStrength(a, refSec, yesPriceOf(a))
        );
      });
    } else {
      // Strongest calls (Dec 7, 2026, the founder's
      // correction): the order is the blended counted
      // measure, sortStrength above, counted pace against
      // the line with price conviction, computed per
      // market from recorded figures. No hand order and
      // no price only order stands behind the name.
      list = [...list].sort(
        (a, b) =>
          sortStrength(b, refSec, yesPriceOf(b)) -
          sortStrength(a, refSec, yesPriceOf(a))
      );
    }
    return list;
  }, [markets, chip, country, query, sortBy, refSec, boardPrices]);

  const defaultView =
    chip === "All" && country === "All" && !query.trim() && sortBy === "strength";

  // The featured rail's contests (Dec 5, 2026, Predict
  // Wave A): the four strongest markets that pass the rail's
  // gate (featuredEligible: big, moving, and not hopeless
  // against its line), ranked by the board's own strength
  // measure. The old rule, two seats by nearest deadline,
  // handed a seat to a dead call on a small film because its
  // date came early; the gate now keeps that seat for a live
  // call, and the ranking moves as the counted numbers move,
  // so the rail keeps choosing well without a hand pick.
  // The sheet's draft counters (Wave 2D): the same unit
  // truth the standing chips carried in Wave 2C — a chip
  // counts the cards its tap will render, families counted
  // once — read against the DRAFT choices, so a visitor
  // balancing category against country inside the sheet
  // sees every connected count move in the same view (film
  // Lessons 20 and 33). The apply count is a market count:
  // its label says markets, so it counts markets.
  function draftCatCount(c) {
    const base = markets.filter(
      (m) => (dCountry === "All" || m.country === dCountry) && matchesQuery(m)
    );
    if (c !== "All") return countUnitsIn(base.filter((m) => m.category === c));
    return dCountry === "All" && !query.trim() && dSort === "strength"
      ? defaultStyleCount(base)
      : countUnitsIn(base);
  }
  function draftCountryCount(c) {
    const base = markets.filter(
      (m) => (dChip === "All" || m.category === dChip) && matchesQuery(m)
    );
    if (c !== "All") return countUnitsIn(base.filter((m) => m.country === c));
    return dChip === "All" && !query.trim() && dSort === "strength"
      ? defaultStyleCount(base)
      : countUnitsIn(base);
  }
  const draftApplyCount = markets.filter(
    (m) =>
      (dChip === "All" || m.category === dChip) &&
      (dCountry === "All" || m.country === dCountry) &&
      matchesQuery(m)
  ).length;
  function applySheet() {
    setChip(dChip);
    setCountry(dCountry);
    setSortBy(dSort);
    setSheetOpen(false);
  }
  function clearSheet() {
    setDChip("All");
    setDCountry("All");
    setDSort("strength");
  }

  // In the default view the featured contests leave the list
  // (they stand in the rail); the moment a visitor filters,
  // searches or sorts, the rail steps aside and the full
  // filtered list, featured markets included, is the board.
  const listSource = filtered;

  // Walk the list once into units: a family with two or more
  // members present stands as one family card at its first
  // member's place; a member standing alone (its sibling
  // filtered out or up in the rail) stands as a compact card.
  const units = useMemo(() => {
    return listSource.map((m) => ({ type: "market", market: m }));
  }, [listSource]);

  const visibleUnits = showAll ? units : units.slice(0, LIST_BATCH);

  // The results line figures (Dec 5, 2026, design upgrade
  // round, L8, L17 and L21): the middle counted progress
  // of the set in front of the visitor, computed with the
  // compact card's own guard (a market joins only when it
  // carries both a counted figure and the line it races
  // to), so this line and the cards can never disagree;
  // and the count of markets the Show more step still
  // holds, families counted by their members, so the
  // button states the true size of what it reveals.
  const visibleMarketCount = visibleUnits.reduce(
    (n, u) => n + (u.type === "family" ? u.members.length : 1),
    0
  );
  const remainingMarkets = listSource.length - visibleMarketCount;

  const focusedMarket = focusId
    ? markets.find((m) => m.id === focusId) || null
    : null;
  function backToBoard() {
    setFocusId(null);
    window.history.replaceState(null, "", "/predict");
    // The standing return: back lands at the board's head,
    // at the very top of the page (Wave 2C: an instant jump,
    // the same top landing every other entry takes).
    window.scrollTo(0, 0);
  }

  return (
    <div id="predict-board-top" className="predict-board">
      {focusedMarket ? (
        <div className="predict-detail">
          <button
            type="button"
            className="back-link back-button"
            onClick={backToBoard}
          >
            ← Back to all markets
          </button>
          {/* The opened view's head: the back door alone.
              The Micro channel name line that stood under
              it dies (Dec 7, 2026, the founder's reorder):
              the media band heads the market now, and its
              badges carry the identity the line repeated. */}
          <MarketCard
            m={focusedMarket}
            boardIds={boardIds}
            avatars={boardAvatars}
            avatarsByName={boardAvatarsByName}
            focused
            detail
            onOpen={openMarket}
          />
          {relatedMarkets(focusedMarket, markets).length > 0 && (
            <section className="predict-related">
              <h2 className="vm-sectionhead">Related markets</h2>
              <div className="mkt-rows">
                {relatedMarkets(focusedMarket, markets).map((m) => (
                  <Link
                    key={m.id}
                    className="mkt-related-row"
                    href={`#market-${m.id}`}
                    onClick={() => openMarket(m.id)}
                  >
                    {/* The related row's identity (Dec 7,
                        2026, item 15): the channel's avatar
                        stands at the row's left in the white
                        glow ring, and the names take the warm
                        yellow of the channel name family. The
                        question stays white and truncated. */}
                    <span className="mkt-related-avatar">
                      <ThumbBadge
                        src={
                          (m.channelId && boardAvatars[m.channelId]) ||
                          boardAvatarsByName[m.channelName] ||
                          undefined
                        }
                        name={m.channelName}
                        size={34}
                      />
                    </span>
                    <span className="vm-micro mkt-related-names">{namesLine(m)}</span>
                    {/* The long name rule (Dec 6, 2026): the
                        question yields at a word edge with an
                        ellipsis, never mid word; the group
                        label beside it never moves. */}
                    <WordTrunc className="vm-cardtitle mkt-related-q" text={compactQuestion(m)} />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <>
          {/* The page title and its one line sub stand with
              the LIST only (density pass, Dec 6, 2026): the
              opened market's first screen belongs to its
              question and its decision, and the list's title
              and explainer were standing over it. They moved
              here from predict/page.js in this wave. */}
          <h1 className="section-title">ViewMint Predict</h1>
          <p className="section-sub">
            Each market asks one question about a channel. People set the
            price; the real view count decides who wins.
          </p>
          {/* The first visit set (Wave 2C; spec 3.2): on a
              first read it stands here, directly under the
              page title and above the featured hero card.
              After its first read it collapses to its door
              line under the filter rows below. */}
          {guide.checked && guide.open && guide.place === "top" && guideSet}
          {/* The free test money slot stands at the head of
              the board (founder's order, Dec 5, 2026): a new
              visitor meets the free test money before the
              first market card, above the featured rail. It
              stood under "The markets" heading until today,
              and at the board's foot before that. */}
          <div id="predict-faucet" className="predict-faucet-slot">
            <PredictFaucet />
          </div>
          {children}
          <div id="markets" className="markets-block section-lg">
            <h2 className="section-title">The markets</h2>
            {/* The slim sticky head (Wave 2D, Dec 6, 2026;
                the founder's ONE FILTER BUTTON ruling,
                findings 53–55): only this head sticks — the
                search field and the one filter button in a
                single row, measured. The category, country
                and sort rails that stood pinned as three rows
                under it are gone from the surface; they live
                in the sheet the button opens. The results
                line stands on the surface under the head,
                unchanged in words, and no longer sticks. */}
            <div className="predict-head">
            <div className="controls predict-head-row">
              {/* The search field, unchanged: one line,
                  52px, on recessed ground, its placeholder
                  naming what can be searched (Lesson 13),
                  typing moving nothing on the board. */}
              <span className="predict-search">
                <svg
                  className="predict-search-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.8-3.8" />
                </svg>
                <input
                  className="search"
                  type="search"
                  placeholder="Search markets or channels"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search markets"
                />
              </span>
              {/* The one filter button: the three line
                  sliders mark, drawn in SVG. It reports its
                  own state — when a category, a country or
                  a non default sort stands, the count of
                  active choices stands on the button
                  (finding 53). */}
              <button
                type="button"
                className={`filter-btn${activeFilterCount > 0 ? " has-active" : ""}`}
                onClick={openSheet}
                aria-haspopup="dialog"
                aria-expanded={sheetOpen}
              >
                <svg
                  className="filter-btn-mark"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M3 6h18M3 12h18M3 18h18" />
                  <circle cx="9" cy="6" r="2.2" />
                  <circle cx="15" cy="12" r="2.2" />
                  <circle cx="7" cy="18" r="2.2" />
                </svg>
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="filter-btn-badge num">{activeFilterCount}</span>
                )}
              </button>
            </div>
            </div>

            {filtered.length > 0 && (
              <p className="results-line vm-small">
                {/* The results line (Tear Down Pass, Part
                    1.2): the market count and the counts'
                    freshness, stated once for the whole board
                    directly under its head. In the default
                    view it names the whole board; filtered,
                    it names the share standing. The middle
                    market figure that stood here retires: the
                    line's ruled job is count and freshness,
                    and a percent belongs at its own bar. */}
                {defaultView
                  ? `${markets.length} markets`
                  : `${filtered.length} of ${markets.length} markets`}
                {` · ${boardFreshLine(markets, boardNow)}`}
              </p>
            )}

            {/* The filter sheet (Wave 2D; film Lessons 20,
                21, 24, 27, 33): one sheet over the results —
                the board stays visible behind its backdrop,
                never a page takeover — holding every
                connected decision in one view: Category,
                Country and Sort, each labelled in Micro,
                each chip carrying its live unit count
                against the draft's other choices. The foot
                carries one apply button naming the live
                count of markets it will show, and the
                clear all door resets the draft in place. */}
            {sheetOpen && (
              <div
                className="filter-sheet-backdrop"
                onClick={() => setSheetOpen(false)}
              >
                <div
                  className="filter-sheet"
                  role="dialog"
                  aria-modal="true"
                  aria-label="Filter and sort markets"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="filter-sheet-head">
                    <span className="vm-sectionhead">Filters</span>
                    <button
                      type="button"
                      className="filter-sheet-close"
                      onClick={() => setSheetOpen(false)}
                      aria-label="Close filters"
                    >
                      ×
                    </button>
                  </div>
                  <div className="filter-sheet-body">
                    <div className="filter-group">
                      <p className="vm-micro filter-group-label">Category</p>
                      <div className="filter-chip-row">
                        {["All", ...categories].map((c) => {
                          const n = draftCatCount(c);
                          const zero = n === 0 && dChip !== c;
                          return (
                            <button
                              key={c}
                              type="button"
                              className={`tab vm-chip${dChip === c ? " active vm-chip-on" : ""}${zero ? " is-zero" : ""}`}
                              onClick={() => setDChip(c)}
                              aria-pressed={dChip === c}
                              disabled={zero}
                            >
                              {c}{" "}
                              <span className="vm-micro chip-count num">{n}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {countries.length > 0 && (
                      <div className="filter-group">
                        <p className="vm-micro filter-group-label">Country</p>
                        <div className="filter-chip-row">
                          {["All", ...countries].map((c) => {
                            const n = draftCountryCount(c);
                            const zero = n === 0 && dCountry !== c;
                            return (
                              <button
                                key={c}
                                type="button"
                                className={`tab vm-chip${dCountry === c ? " active vm-chip-on" : ""}${zero ? " is-zero" : ""}`}
                                onClick={() => setDCountry(c)}
                                aria-pressed={dCountry === c}
                                disabled={zero}
                              >
                                {c === "All" ? "All countries" : c}{" "}
                                <span className="vm-micro chip-count num">{n}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <div className="filter-group">
                      <p className="vm-micro filter-group-label">Sort by</p>
                      <div className="filter-chip-row">
                        {[
                          ["strength", "Strongest calls"],
                          ["ending", "Ending soon"],
                          ["progress", "Closest to the line"],
                        ].map(([v, label]) => (
                          <button
                            key={v}
                            type="button"
                            className={`tab vm-chip${dSort === v ? " active vm-chip-on" : ""}`}
                            onClick={() => setDSort(v)}
                            aria-pressed={dSort === v}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="filter-sheet-foot">
                    <button
                      type="button"
                      className="filter-clear"
                      onClick={clearSheet}
                    >
                      Clear all
                    </button>
                    <button
                      type="button"
                      className="filter-apply"
                      onClick={applySheet}
                    >
                      Show {draftApplyCount} markets
                    </button>
                  </div>
                </div>
              </div>
            )}

            {filtered.length === 0 && (
              <div className="empty-note">
                <p>
                  No market matches that search. Clear the search or pick another
                  category or country to see the full board.
                </p>
                {/* The road out of an empty result is a
                    control, not only advice (filter lessons,
                    Dec 6, 2026): one tap clears the search
                    and both filters and returns the whole
                    board, standing here where the dead end
                    is, never only implied by the chips above. */}
                <button
                  type="button"
                  className="btn-secondary empty-clear"
                  onClick={() => {
                    setQuery("");
                    setChip("All");
                    setCountry("All");
                  }}
                >
                  Clear the search and filters
                </button>
              </div>
            )}

            {visibleUnits.length > 0 && (
              /* The price family's name, stated once for the
                 whole board above its first card (Tear Down
                 Pass, Part 4.1): every ticket's foot pair is
                 read under this one line, and the featured
                 card repeats it on itself. */
              <p className="vm-micro predict-price-now-line">
                Price now · What each side costs
              </p>
            )}

            {visibleUnits.length > 0 && (
              <div className="mkt-rows">
                {visibleUnits.map((u, i) => (
                  <CompactCard
                    key={u.market.id}
                    m={u.market}
                    avatars={boardAvatars}
                    avatarsByName={boardAvatarsByName}
                    onOpen={openMarket}
                    index={i}
                  />
                ))}
              </div>
            )}

            {!showAll && units.length > visibleUnits.length && (
              <div className="predict-more">
                <button
                  type="button"
                  className="predict-more-btn"
                  onClick={() => setShowAll(true)}
                >
                  {/* The polished sentence (Dec 5, 2026,
                      visual upgrade round): the counted form
                      from the decision round, completed by
                      the order the visitor is looking at, so
                      the button states the whole result of
                      pressing it, the film's lesson in the
                      board's own words. Every branch is true
                      in the state it names. */}
                  Show {remainingMarkets} more markets
                  {sortBy === "strength"
                    ? ", strongest first"
                    : sortBy === "ending"
                      ? ", ending soonest first"
                      : ", closest to their lines first"}
                </button>
              </div>
            )}
          </div>
          {/* The teaching's door at the foot of the board
              (Tear Down Pass, Part 1.2): after its first
              read the first visit set leaves the head
              completely, and only this slim door line
              remains, standing where a reader who finished
              the list can find it. A tap reopens the set in
              place, here at the foot. */}
          {guide.checked && !guide.open && (
            <button
              type="button"
              className="vm-instr-door"
              onClick={() =>
                setGuide((g) => ({ ...g, open: true, place: "foot" }))
              }
            >
              New here? How Predict works
            </button>
          )}
          {guide.checked && guide.open && guide.place === "foot" && guideSet}
        </>
      )}
    </div>
  );
}
