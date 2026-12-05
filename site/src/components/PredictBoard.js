"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import PredictTrade from "./PredictTrade";
import PredictFaucet from "./PredictFaucet";
import PredictCoach from "./PredictCoach";
import MoverThumb from "./MoverThumb";
import ChannelAvatar from "./ChannelAvatar";
import { HeroThumb } from "./HeroMarket";
import GrowFill from "./GrowFill";
import StarToggle from "./StarToggle";
import useMarketPrice from "./useMarketPrice";
import { raisePick } from "../lib/pickSide";
import { titleSegments } from "../lib/questionTitles";
import { relWords, localTime, localDateTime } from "./FreshLine";

// The Predict board, Wave 7 (the Bayse study build). Two
// floors. On top, a featured rail: the few hero contests,
// ending soonest and hottest, in the big card treatment,
// swipeable sideways. Under it, the whole list as compact
// cards in one strict pattern: a small picture, a names line,
// the SHORT question, one honest meta line, and two equal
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
  "Format Basket",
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
    const formatName = (m.channelName || "").split(" basket")[0];
    return `${formatName} basket · ${basketCount(m)} videos`;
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
    label: "One basket, two markets · Documentary Story",
    chip: "Same basket",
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
    label: "One basket, one member's own market · The Story Of",
    chip: "Same basket",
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
      : "This video also stands in the basket market";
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
  return "This basket also has a second market";
}

// The full settlement wording, behind the toggle on the big
// card and open on the market's own view. Complete, and still
// free of internal terms.
function settleFull(m) {
  const decide =
    "At the end, we read the views on YouTube once. That number decides it. If that read fails, we use the first count after the deadline. Winners collect here.";
  if (m.kind === "basket") {
    return `Each of the ${basketCount(m)} watched videos in this basket is counted at the end, and the counts are added together. At or above ${fmt(m.threshold)} combined views the market settles Yes; below it, No. ${decide}`;
  }
  if (m.kind === "headtohead") {
    return `Each video's gain is its count at the end of the window minus its count at the start. The video that gained more views decides the market: the ${m.channelName} video ahead settles Yes, the ${m.channelNameB} video ahead settles No. Winners collect here.`;
  }
  return decide;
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

// The settlement as a three line timeline, standing above the
// full rules wording on the market's own view (Wave 7, the
// Bayse detail furniture in our words). Opened: a race's own
// window start where the market carries one; every other live
// market opened with the set on December 2, 2026, the on chain
// record in hackathon/markets.md. Closes tells the deadline in
// the visitor's own time once mounted. Payout is the standing
// promise the settlement wording already makes.
function SettleTimeline({ m }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const opened = m.startText
    ? m.startText.split(", 00:")[0]
    : "December 2, 2026";
  return (
    <div className="mkt-timeline">
      <div className="mkt-tl-row">
        <span>Opened</span>
        <b>{opened}</b>
      </div>
      <div className="mkt-tl-row">
        <span>Closes</span>
        <b>{mounted && m.deadlineTs ? localDateTime(m.deadlineTs) : m.deadlineText}</b>
      </div>
      <div className="mkt-tl-row">
        <span>Payout</span>
        <b>Winners collect here after the end count is recorded</b>
      </div>
    </div>
  );
}

// The big card treatment, unchanged in its parts: media band,
// the question whole, three key stats in fixed slots, the slim
// progress bar toward the line, the counted line, the
// settlement wording behind its toggle, the quiet links, then
// the trade panel. It stands in the featured rail, in the
// family view, and alone on the market's own view, where the
// detail prop adds the settlement timeline above the rules
// and opens the rules themselves.
function MarketCard({ m, boardIds, avatars, focused, hero, detail, onOpen }) {
  const family = familyOf(m.id);
  const familySibling = family
    ? family.ids.find((id) => id !== m.id) || null
    : null;
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    const url = `${window.location.origin}/predict#market-${m.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.location.hash = `market-${m.id}`;
    }
  }

  const hasLine =
    m.threshold !== null && m.threshold !== undefined &&
    m.currentViews !== null && m.currentViews !== undefined;
  const pct = hasLine ? Math.min((m.currentViews / m.threshold) * 100, 100) : null;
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
      className={`market-card mkt-card${focused ? " predict-focus" : ""}${hero ? " mkt-hero" : ""}${tappable ? " mkt-openable" : ""}`}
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
      {(isBasket || isSingle) && (
        <p className="mkt-card-kind">
          {m.category}
          {isBasket ? ` · ${basketCount(m)} videos` : ""}
        </p>
      )}
      {m.kind === "headtohead" && m.videoIdA && m.videoIdB ? (
        <div className="mkt-media versus">
          <div className="mkt-media-cell">
            <HeroThumb videoId={m.videoIdA} name={m.channelName} />
          </div>
          <div className="mkt-media-cell">
            <HeroThumb videoId={m.videoIdB} name={m.channelNameB} />
          </div>
          <span className="vs-medallion">VS</span>
        </div>
      ) : m.kind === "basket" && m.memberVideos ? (
        <div className="mkt-media basket">
          {m.memberVideos.slice(0, 3).map((v) => (
            <div className="mkt-media-cell" key={v.videoId}>
              <HeroThumb videoId={v.videoId} name={v.channelName} />
            </div>
          ))}
        </div>
      ) : m.videoId ? (
        <div className="mkt-media">
          <HeroThumb videoId={m.videoId} name={m.channelName} />
        </div>
      ) : null}

      {/* The versus names block: each side's channel face
          stands beside its name (Dec 4) — the channel's real
          avatar from the board's published source, through
          the board's avatar component, with its designed
          initials tile where the data holds none. The video
          titles stay under the names, exactly where this
          morning's fix put them. */}
      {m.kind === "headtohead" && (m.videoTitleA || m.videoTitleB) && (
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

      {/* A featured rail card asks the SHORT question, the
          same derivation the list and the hero use (Dec 4):
          the full contract wording in display type ate the
          whole screen on the D10 card. The full wording
          stands untouched on the market's own view and
          behind its How this settles. */}
      <h3 className="mkt-question">
        {hero ? shortQuestion(m) : <QuestionText m={m} />}
      </h3>

      <div
        className={`mkt-stats${m.kind !== "headtohead" && pct !== null ? " two" : ""}`}
      >
        {m.kind === "headtohead" ? (
          <>
            <Stat tone="a" label={`${m.channelName} video`} value={compact(m.currentViewsA)} />
            <Stat tone="b" label={`${m.channelNameB} video`} value={compact(m.currentViewsB)} />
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
            <Stat label="Views counted" value={compact(m.threshold)} />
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

      {/* A speed or gain figure under zero never stands naked
          (Dec 5, 2026): the number stays true, and this line
          names the cause whenever this card shows one. Only the
          figure the card actually displays counts: the speed
          when it stands, otherwise the day gain. */}
      {m.kind !== "headtohead" &&
        (typeof m.speedPerHour === "number"
          ? m.speedPerHour < 0
          : typeof m.gain24h === "number" && m.gain24h < 0) && (
          <p style={{ color: "var(--muted)", fontSize: 13, margin: "8px 0 0" }}>
            YouTube sometimes takes back a few views when it clears
            out plays it does not trust, so a figure here can read a
            little under zero.
          </p>
        )}

      {pct !== null && (
        <div className="mkt-progress">
          <div className="line-progress">
            <GrowFill className="line-progress-fill" pct={Math.max(pct, 1.5)} />
          </div>
          <span className="mkt-progress-label num">
            {fmt(m.currentViews)} of {fmt(m.threshold)} ·{" "}
            {Math.floor(pct)}%
          </span>
        </div>
      )}

      <CountedLine m={m} ends={!detail} />
      {detail && <SettleTimeline m={m} />}
      <details className="mkt-details" open={detail || undefined}>
        <summary>How this settles</summary>
        <div className="guide mkt-settle-guide">
          <p>{settleFull(m)}</p>
        </div>
      </details>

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

      <PredictTrade market={m} hero={hero} />
    </article>
  );
}

// The compact card's one meta line: the counted time in honest
// words and the ends date, nothing else.
function CompactMeta({ m }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const iso = countedIso(m);
  const counted =
    mounted && iso
      ? `Counted ${relWords(iso, Date.now())}`
      : "Counted at our last check";
  const ends =
    mounted && m.deadlineTs
      ? new Date(m.deadlineTs * 1000).toLocaleDateString([], {
          day: "numeric",
          month: "short",
        })
      : (m.deadlineText || "").replace(/, \d{4}$/, "");
  return (
    <span className="mkt-row-meta">
      {counted} · Ends {ends}
    </span>
  );
}

// The compact card's counted line (Dec 4 addition): the
// state of the race in one quiet line under the question,
// carrying the same counted figures the market's own view
// uses — a single video's current count, a race's two
// counts side by side, a basket's combined count. Where the
// market's data carries no current count, the line stays
// off the card rather than estimating one.
function CompactNow({ m }) {
  if (m.kind === "headtohead") {
    if (
      m.currentViewsA === null || m.currentViewsA === undefined ||
      m.currentViewsB === null || m.currentViewsB === undefined
    ) {
      return null;
    }
    return (
      <span className="mkt-row-now num">
        Now at {fmt(m.currentViewsA)} vs {fmt(m.currentViewsB)} views
      </span>
    );
  }
  if (m.currentViews === null || m.currentViews === undefined) return null;
  return (
    <span className="mkt-row-now num">
      Now at {fmt(m.currentViews)}
      {m.kind === "basket" ? " combined views" : " views"}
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
  const yes = price === null ? null : Math.round(price * 100);
  if (yes === null) {
    return (
      <span className="mkt-row-pills" aria-hidden="true">
        <span className="mkt-pill yes is-loading" />
        <span className="mkt-pill no is-loading" />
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

// One lane of a head to head compact card (Dec 4): the
// video's own picture at a true 16/9 in a left rail, its
// title and its own counted views beside it. The two videos
// crushed side by side into the single thumbnail slot were
// unreadable as two pictures; each video now stands on its
// own row, and a single hairline in the sheet separates the
// lanes. Where a title is missing the channel name stands in
// its place, and a lane without a counted figure carries no
// views line rather than an estimate. The runner shows its
// face as well as its video (Bami, 06:44 WAT): the channel's
// real avatar, small and round, stands beside the title and
// the count, from the same published avatar source the
// board's own rows use, through the board's avatar component
// — where the data holds no avatar, its designed initials
// tile is the face, exactly as on the index.
function VersusLane({ videoId, name, title, views, avatarSrc }) {
  return (
    <span className="mkt-lane">
      <span className="mkt-lane-thumb">
        <MoverThumb videoId={videoId} name={name} />
      </span>
      <span className="mkt-lane-text">
        <ChannelAvatar src={avatarSrc} name={name} size={26} />
        <span className="mkt-lane-words">
          <span className="mkt-lane-title">{title || name}</span>
          {views !== null && views !== undefined && (
            <span className="mkt-lane-views num">{fmt(views)} views</span>
          )}
        </span>
      </span>
    </span>
  );
}

// The compact card's text block: the names line, the
// question, the counted line and the one meta line, in that
// order on every compact card. The question is the compact
// form (no date tail; the meta line carries the Ends date)
// on the rail cards, and the dated short question on a
// versus card, whose lanes arrangement stands as built. On
// a versus card the two video titles live in their lanes
// above, so the quiet title lines under the names stand
// down there; they remain only on the fallback path, a
// head to head whose video ids the data does not carry.
function CompactBody({ m, versus }) {
  return (
    <span className="mkt-row-body">
      <span className="mkt-row-names">{namesLine(m)}</span>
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
      <span className="mkt-row-q">{versus ? shortQuestion(m) : compactQuestion(m)}</span>
      <CompactNow m={m} />
      <CompactMeta m={m} />
    </span>
  );
}

// The compact card: the list's one strict pattern. The whole
// card is one tap to the market's own view; the watchlist
// bookmark stands outside that tap, on the market's channel,
// wired to the same localStorage watchlist as every star on
// the site. A basket carries no single channel, so a basket
// card carries no bookmark rather than a borrowed one.
//
// The card stands in two storeys (Dec 4): the picture and
// text block on top, and the pills on their own row under
// them, spanning the card's full width on every kind —
// single video, basket and head to head alike — so no dead
// dark space stands under the thumbnail any more. A head to
// head card's top storey is its two lanes; every other
// card's is the left rail thumbnail beside the text block.
//
// The rail arrangement (Dec 4, Bami's catch): on the rail
// cards the text column is shortened at the source (the
// compact question carries no date tail; the meta line is
// the date's one home) and the rail picture stands in a
// taller 4/3 frame, so picture and text end near each
// other down the card. The lanes cards keep their own
// arrangement from this morning, untouched.
function CompactCard({ m, avatars, onOpen }) {
  const versus = m.kind === "headtohead" && m.videoIdA && m.videoIdB;
  return (
    <article className="mkt-row">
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
        {versus ? (
          <>
            <span className="mkt-row-lanes">
              <VersusLane
                videoId={m.videoIdA}
                name={m.channelName}
                title={m.videoTitleA}
                views={m.currentViewsA}
                avatarSrc={avatars ? avatars[m.channelId] : undefined}
              />
              <VersusLane
                videoId={m.videoIdB}
                name={m.channelNameB}
                title={m.videoTitleB}
                views={m.currentViewsB}
                avatarSrc={avatars ? avatars[m.channelIdB] : undefined}
              />
            </span>
            <CompactBody m={m} versus />
          </>
        ) : (
          <span className="mkt-row-top">
            {/* The rail picture renders through HeroThumb
                (Dec 4): the rail frame now stands at 4/3,
                the hero cells' ratio, and MoverThumb's
                hqdefault file is itself a 4/3 canvas with
                the picture letterboxed inside it — in a
                4/3 frame its baked in bars would stand
                above and below the picture again. The
                hq720 source is a true picture with no
                bars, and HeroThumb falls back to
                MoverThumb if it is ever missing. */}
            <span className="mkt-row-thumb">
              {m.kind === "basket" && m.memberVideos && m.memberVideos[0] ? (
                <HeroThumb
                  videoId={m.memberVideos[0].videoId}
                  name={m.memberVideos[0].channelName}
                />
              ) : m.videoId ? (
                <HeroThumb videoId={m.videoId} name={m.channelName} />
              ) : null}
            </span>
            <CompactBody m={m} />
          </span>
        )}
        <CompactPills m={m} />
      </Link>
      {m.channelId && (
        <span className="mkt-row-star">
          <StarToggle channelId={m.channelId} name={m.channelName} />
        </span>
      )}
    </article>
  );
}

// The family card: one card for a whole overlap family, in
// the family's tone, carrying its chip and the count of its
// markets. One tap opens the family view.
function FamilyCard({ family, members, onOpen }) {
  return (
    <button
      type="button"
      className={`family-card ${family.tone}`}
      onClick={() => onOpen(family)}
    >
      <span className="family-card-top">
        <span className={`chip family-chip ${family.tone}`}>{family.chip}</span>
        <span className="family-card-view">View {members.length} markets →</span>
      </span>
      <span className="family-card-label">{family.label}</span>
    </button>
  );
}

// Related markets for the market's own view: the same family
// first, then markets sharing a channel with this one, then
// the same category. Three at most, as compact cards.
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
  return scored.slice(0, 3).map((r) => r.x);
}

export default function PredictBoard({ markets, boardChannelIds, boardAvatars, children }) {
  const boardIds = useMemo(() => new Set(boardChannelIds || []), [boardChannelIds]);
  const categories = useMemo(() => {
    const present = new Set(markets.map((m) => m.category).filter(Boolean));
    return CATEGORY_ORDER.filter((c) => present.has(c));
  }, [markets]);
  const categoryCounts = useMemo(() => {
    const counts = {};
    for (const m of markets) {
      if (m.category) counts[m.category] = (counts[m.category] || 0) + 1;
    }
    return counts;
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
  const countryCounts = useMemo(() => {
    const counts = {};
    for (const m of markets) {
      if (m.country) counts[m.country] = (counts[m.country] || 0) + 1;
    }
    return counts;
  }, [markets]);

  const [chip, setChip] = useState("All");
  const [country, setCountry] = useState("All");
  const [query, setQuery] = useState("");
  const [endingSoon, setEndingSoon] = useState(false);
  const [focusId, setFocusId] = useState(null);
  const [familyKey, setFamilyKey] = useState(null);
  const [showAll, setShowAll] = useState(false);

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
    setFamilyKey(null);
    setChip("All");
    setCountry("All");
    setQuery("");
    setEndingSoon(false);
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
        setFamilyKey(null);
        setChip("All");
        setCountry("All");
        setQuery("");
        setEndingSoon(false);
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
  // the hash that announced it.
  useEffect(() => {
    if (!focusId) return;
    const el = document.getElementById("predict-board-top");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focusId]);

  // A new filter starts the list at its first batch again.
  useEffect(() => {
    setShowAll(false);
  }, [chip, country, query, endingSoon]);

  const filtered = useMemo(() => {
    let list = markets;
    if (chip !== "All") list = list.filter((m) => m.category === chip);
    if (country !== "All") list = list.filter((m) => m.country === country);
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((m) => searchHaystack(m).includes(q));
    if (endingSoon) {
      list = [...list].sort((a, b) => a.deadlineTs - b.deadlineTs);
    }
    return list;
  }, [markets, chip, country, query, endingSoon]);

  const defaultView =
    chip === "All" && country === "All" && !query.trim() && !endingSoon;

  // The featured rail's contests: the two ending soonest and
  // the two hottest (speed per hour where the engine carries
  // it, else the last day's gain), deduped, four at most.
  const featured = useMemo(() => {
    const heat = (m) =>
      m.speedPerHour !== null && m.speedPerHour !== undefined
        ? m.speedPerHour
        : m.gain24h !== null && m.gain24h !== undefined
          ? m.gain24h
          : -1;
    const bySoon = [...markets].sort(
      (a, b) => (a.deadlineTs ?? Infinity) - (b.deadlineTs ?? Infinity)
    );
    const byHeat = [...markets].sort((a, b) => heat(b) - heat(a));
    const picked = [];
    for (const m of [...bySoon.slice(0, 2), ...byHeat.slice(0, 2)]) {
      if (!picked.some((x) => x.id === m.id)) picked.push(m);
    }
    return picked.slice(0, 4);
  }, [markets]);

  // In the default view the featured contests leave the list
  // (they stand in the rail); the moment a visitor filters,
  // searches or sorts, the rail steps aside and the full
  // filtered list, featured markets included, is the board.
  const listSource =
    defaultView && !focusId
      ? filtered.filter((m) => !featured.some((f) => f.id === m.id))
      : filtered;

  // Walk the list once into units: a family with two or more
  // members present stands as one family card at its first
  // member's place; a member standing alone (its sibling
  // filtered out or up in the rail) stands as a compact card.
  const units = useMemo(() => {
    const out = [];
    const done = new Set();
    for (const m of listSource) {
      if (done.has(m.id)) continue;
      const fam = familyOf(m.id);
      if (fam) {
        const members = fam.ids
          .map((id) => listSource.find((x) => x.id === id))
          .filter(Boolean);
        if (members.length > 1) {
          members.forEach((x) => done.add(x.id));
          out.push({ type: "family", family: fam, members });
          continue;
        }
      }
      done.add(m.id);
      out.push({ type: "market", market: m });
    }
    return out;
  }, [listSource]);

  const visibleUnits = showAll ? units : units.slice(0, LIST_BATCH);

  const cardFor = (m) => (
    <MarketCard
      key={m.id}
      m={m}
      boardIds={boardIds}
      avatars={boardAvatars}
      focused={focusId === m.id}
      onOpen={openMarket}
    />
  );

  const focusedMarket = focusId
    ? markets.find((m) => m.id === focusId) || null
    : null;
  const openFamily = familyKey
    ? FAMILIES.find((f) => f.key === familyKey) || null
    : null;

  function backToBoard() {
    setFocusId(null);
    setFamilyKey(null);
    window.history.replaceState(null, "", "/predict");
    requestAnimationFrame(() => {
      const el = document.getElementById("predict-board-top");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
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
          <MarketCard
            m={focusedMarket}
            boardIds={boardIds}
            avatars={boardAvatars}
            focused
            detail
            onOpen={openMarket}
          />
          {relatedMarkets(focusedMarket, markets).length > 0 && (
            <section className="predict-related">
              <h2 className="section-title" style={{ fontSize: 22 }}>
                Related markets
              </h2>
              <div className="mkt-rows">
                {relatedMarkets(focusedMarket, markets).map((m) => (
                  <CompactCard
                    key={m.id}
                    m={m}
                    avatars={boardAvatars}
                    onOpen={openMarket}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      ) : openFamily ? (
        <div className="predict-family">
          <button
            type="button"
            className="back-link back-button"
            onClick={backToBoard}
          >
            ← Back to all markets
          </button>
          <h2 className="section-title" style={{ fontSize: 22 }}>
            {openFamily.label}
          </h2>
          <div className={`family-group ${openFamily.tone}`}>
            <div className="format-grid">
              {openFamily.ids
                .map((id) => markets.find((m) => m.id === id))
                .filter(Boolean)
                .map(cardFor)}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* The free test money slot stands at the head of
              the board (founder's order, Dec 5, 2026): a new
              visitor meets the free test money before the
              first market card, above the featured rail. It
              stood under "The markets" heading until today,
              and at the board's foot before that. */}
          <div id="predict-faucet" className="predict-faucet-slot">
            <PredictFaucet />
          </div>
          {defaultView && featured.length > 0 && (
            <div className="predict-rail" aria-label="Featured markets">
              {featured.map((m) => (
                <div className="predict-rail-cell" key={m.id}>
                  <MarketCard
                    m={m}
                    boardIds={boardIds}
                    avatars={boardAvatars}
                    hero
                    onOpen={openMarket}
                  />
                </div>
              ))}
            </div>
          )}
          {children}
          <div id="markets" className="markets-block section-lg">
            <h2 className="section-title">The markets</h2>
            <div className="controls">
              <div className="tabs" role="tablist" aria-label="Market categories">
                {["All", ...categories].map((c) => (
                  <button
                    key={c}
                    className={chip === c ? "tab active" : "tab"}
                    onClick={() => setChip(c)}
                    role="tab"
                    aria-selected={chip === c}
                  >
                    {c} · {c === "All" ? markets.length : categoryCounts[c] || 0}
                  </button>
                ))}
                <button
                  className={endingSoon ? "tab active" : "tab"}
                  onClick={() => setEndingSoon((v) => !v)}
                  aria-pressed={endingSoon}
                >
                  Ending soon
                </button>
              </div>
              {countries.length > 0 && (
                <div className="tabs" role="tablist" aria-label="Market countries">
                  {["All", ...countries].map((c) => (
                    <button
                      key={c}
                      className={country === c ? "tab active" : "tab"}
                      onClick={() => setCountry(c)}
                      role="tab"
                      aria-selected={country === c}
                    >
                      {c === "All"
                        ? `All countries · ${markets.length}`
                        : `${c} · ${countryCounts[c] || 0}`}
                    </button>
                  ))}
                </div>
              )}
              <input
                className="search"
                type="search"
                placeholder="Search markets, channels, videos…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search markets"
              />
            </div>

            {filtered.length === 0 && (
              <p className="empty-note">
                No market matches that search. Clear the search or pick another
                category or country to see the full board.
              </p>
            )}

            {visibleUnits.length > 0 && (
              <div className="mkt-rows">
                {visibleUnits.map((u) =>
                  u.type === "family" ? (
                    <FamilyCard
                      key={`fam-${u.family.key}`}
                      family={u.family}
                      members={u.members}
                      onOpen={(fam) => setFamilyKey(fam.key)}
                    />
                  ) : (
                    <CompactCard
                      key={u.market.id}
                      m={u.market}
                      avatars={boardAvatars}
                      onOpen={openMarket}
                    />
                  )
                )}
              </div>
            )}

            {!showAll && units.length > visibleUnits.length && (
              <div className="predict-more">
                <button
                  type="button"
                  className="predict-more-btn"
                  onClick={() => setShowAll(true)}
                >
                  Show more markets
                </button>
              </div>
            )}
          </div>
        </>
      )}
      <PredictCoach />
    </div>
  );
}
