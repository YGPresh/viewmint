"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";
import { i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk/math";
import { MUSDC_MINT, PM_AMM_PROGRAM_ID } from "../config/predict";
import MoverThumb from "./MoverThumb";
import ChannelAvatar from "./ChannelAvatar";
import { raisePick } from "../lib/pickSide";
import { localDateTime, localTime, relWords } from "./FreshLine";

// Beat 2 of the redesigned homepage (Redesign Plan v2,
// Movement 4; Ruling 1): the living proof. ONE live Predict
// market at card-plus size — the market ending soonest, D13
// while it runs — with real chain data as the picture. The
// card leads with the videos' thumbnails and the channels'
// names at equal weight with the question, so a stranger's
// first read is "two channels, a contest"; the race itself
// is the second read, and the split with its real prices is
// the trade surface the whole card deep links to.
//
// The price read is the strip's own read, unchanged: the
// market account itself, priced out of its own reserves,
// refreshed on the panels' 30 second rhythm. Until the first
// live read lands the card shows no split numbers at all, and
// if the read fails outright the split stays empty rather
// than showing dead numbers. The only motion is the flash a
// price earns when it actually moves on a refresh (the
// motion law: motion only when data changes). The counted
// line mirrors PredictBoard's wording exactly — one number,
// one age, one voice everywhere a count appears (R2).

const PROGRAM_ID = new PublicKey(PM_AMM_PROGRAM_ID);
const MUSDC = new PublicKey(MUSDC_MINT);

// The same price maths the trade panels use: the live YES
// price out of the market account's own reserves.
function marketPrice(m) {
  const now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  return priceFromReserves(x, y, lEff);
}

const fmt = (n) =>
  n === null || n === undefined ? null : new Intl.NumberFormat("en-US").format(n);

const MONTHS = {
  January: 0, February: 1, March: 2, April: 3, May: 4, June: 5,
  July: 6, August: 7, September: 8, October: 9, November: 10, December: 11,
};

// The counted at stamp arrives as words stamped on the
// engine's own clock (UTC+1); parse it back to a moment so
// the line can tell it in the visitor's own time. This is
// PredictBoard's parser, kept identical on purpose (R2).
function countedIso(m) {
  const match = (m.currentAsOf || "").match(/(\w+) (\d+), (\d+), (\d+):(\d+)/);
  if (!match || MONTHS[match[1]] === undefined) return null;
  const utc = Date.UTC(+match[3], MONTHS[match[1]], +match[2], +match[4] - 1, +match[5]);
  return new Date(utc).toISOString();
}

// The hero's counted line, carrying the deadline as plain
// text at its tail (Dec 4, Bami's final shape ruling): the
// Ends pill has left the card furniture, and its words join
// this line in the compact cards' own pattern, counted
// first, ends after, one meta line. The ends words are the
// pill's own, word for word: Ends plus the live local
// deadline once mounted, the stamped deadline text before.
function CountedLine({ m }) {
  const [now, setNow] = useState(null);
  useEffect(() => setNow(Date.now()), []);
  const iso = countedIso(m);
  const tail = ` · Ends ${now && m.deadlineTs ? localDateTime(m.deadlineTs) : m.deadlineText}`;
  if (!iso || !now) return <p className="hm-counted">Counted at our last check{tail}</p>;
  return (
    <p className="hm-counted">
      Counted {relWords(iso, now)} · {localTime(iso)} your time{tail}
    </p>
  );
}

// The card's question is the SHORT display form (Fix Wave
// 6): the names above it already carry the channels, so the
// question asks only the contest and the date, and reads in
// one glance instead of truncating with an ellipsis. The
// full contract wording stays untouched on the market's own
// page and in its settlement toggle.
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
  // short form, exactly as on the Predict board's list.
  return m.question;
}

// One side of the names row: avatar, the channel's name at
// title size, the racing video's own title as a small quiet
// line under the name (Dec 4: the pictures alone never told
// a stranger which videos these are; the title is the
// market's own stored one, never a guess, and a side whose
// market carries no title simply stands untitled), and —
// where the market carries a current count for that side —
// the count under the title, so the state of the race reads
// before the question does.
function Side({ name, avatarUrl, views, title, tone }) {
  return (
    <span className="hm-side">
      <ChannelAvatar src={avatarUrl} name={name} size={40} />
      <span className="hm-side-text">
        <span className="hm-side-name">{name}</span>
        {title && (
          <span className={`hm-side-title${tone ? ` qt-${tone}` : ""}`}>
            {title}
          </span>
        )}
        {views !== null && views !== undefined && (
          <span className="hm-side-views num">{fmt(views)} views so far</span>
        )}
      </span>
    </span>
  );
}

// The hero's versus pictures (Fix Wave 6d). MoverThumb's
// hqdefault file is a 480x360 canvas carrying the 16:9
// picture letterboxed in its middle 270 rows — the top and
// bottom rows of the file itself are pure black (verified
// pixel by pixel on both D13 videos), and the Wave 6 cell
// stands at 4/3, exactly the file's own ratio, so no crop
// ever touched the bars: they rendered as a black band
// above and below each picture. The hq720 file is a true
// 1280x720 picture with no bars; cover fit into the 4/3
// cell fills the frame edge to edge. If hq720 is ever
// missing for a video, the chain falls back to MoverThumb
// (hqdefault, then the initials art), never a broken image.
// Wave 7 (Dec 3): the basket and single video states render
// through this same component — they were the two states
// still loading the letterboxed hqdefault file (6d leftover).
// Fix Wave 6f (Dec 4): exported, so the Predict featured and
// detail cards render their big pictures through the same
// bar free source; the compact row thumbs keep MoverThumb.
export function HeroThumb({ videoId, name }) {
  const [stage, setStage] = useState(0);
  // The row thumbnail's source (Dec 7, 2026, item 20, the
  // founder's placeholder catch): these rows led with
  // hq720, a canvas YouTube only serves for videos with a
  // 720p rendition. For every other live video it answers
  // 404 with YouTube's own 120 by 90 placeholder picture,
  // and where the error rescue did not fire, that grey box
  // stood as the row's resting state (the Schulze Sports
  // Stories rows: the 389,158 view top video and the third
  // row grey, the middle row, which owns a 720p rendition,
  // real). Every video ID in the built record is a true
  // 11 character ID; the pattern was the fault, not the
  // data. The rows now lead with mqdefault, the bar free
  // canvas YouTube serves for every live video, fall to
  // hqdefault on an error, and only a video YouTube itself
  // has deleted reaches the designed initials art.
  if (videoId && stage === 0) {
    return (
      <img
        className="mover-thumb"
        src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
        alt=""
        width="320"
        height="180"
        loading="lazy"
        onError={() => setStage(1)}
      />
    );
  }
  if (videoId && stage === 1) {
    return (
      <img
        className="mover-thumb"
        src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
        alt=""
        width="480"
        height="360"
        loading="lazy"
        onError={() => setStage(2)}
      />
    );
  }
  return <MoverThumb videoId={videoId} name={name} src={null} />;
}

// The initials art's letters, the same two letters
// MoverThumb's fallback draws (kept in step by hand: the
// fallback below is that art standing in a frame).
function frameInitials(name) {
  const words = (name || "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

// The big picture as a PAINTED FRAME (Dec 5, 2026, the
// black void's second pass). The void survived both img
// sizings on the founder's phone — the picture taken out
// of flow and stretched into an aspect-ratio frame (Fix
// Wave 6f), then the picture in flow carrying its own
// aspect-ratio box (the visual round's retirement of 6f)
// — while no bench engine (Chromium, WebKit 18 and 26)
// ever painted it short: box geometry measured equal to
// the tenth of a pixel everywhere, and the hq720 files
// are verified true 1280x720 pictures. The phone's engine
// paints this img pattern short of its own box and the
// card's dark ground stands in the unpainted rest as the
// band. So on the two surfaces the void lives on — this
// card and the Predict big cards — the img leaves the
// paint path entirely. The picture is the background of
// a frame whose height is padding-top as a share of its
// own width (56.25% standing alone, 75% in this card's
// versus and basket cells — the ratios the cards have
// always rendered), and background-size cover paints the
// frame's whole box by definition: there is no picture
// box apart from the area, so no area can stand unpainted
// and no flex row can stand taller than the picture. The
// fallback chain is the img chain's own, walked by an
// offscreen probe: hq720 first (the bar free true
// picture), then mqdefault (the bar free canvas), then
// the designed initials art. The compact rail thumbs keep
// HeroThumb and its img; they have never shown the void.
// The thumbnail click ruling (Dec 6, 2026, 06:28): a tap
// on a specific video's picture opens that video on YouTube
// in a new tab; the rest of the card still opens the market.
// The small play mark tells the story before the tap. The
// handler stops the card's own link, so the trade stays one
// tap back.
export function openVideo(e, videoId) {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  if (videoId) {
    window.open(
      `https://youtube.com/watch?v=${videoId}`,
      "_blank",
      "noopener,noreferrer",
    );
  }
}

export function WatchMark({ line = true }) {
  if (line) {
    // The white line mark (Predict wave, Dec 7, 2026; crowned
    // by the founder from preview v8): no fill at all, a thin
    // white outline circle with a white outline triangle, the
    // picture showing through. The founder retired the solid
    // emerald mark the same day (item 19, 04:29 WAT: the play
    // button is not old green anywhere), so the line mark is
    // now the default on every thumbnail surface; a caller
    // must ask for the solid mark by name to get it.
    return (
      <span className="watch-mark line" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          width="100%"
          height="100%"
          fill="none"
          stroke="#fff"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M9.4 6.9v10.2c0 .7.8 1.1 1.4.8l7.8-5.1c.6-.4.6-1.2 0-1.6l-7.8-5.1c-.6-.4-1.4.1-1.4.8Z" />
        </svg>
      </span>
    );
  }
  return (
    <span className="watch-mark" aria-hidden="true">
      <span className="watch-tri" />
    </span>
  );
}

export function HeroFrame({ videoId, name, watch = false, mark }) {
  const [stage, setStage] = useState(0);
  const url =
    videoId && stage === 0
      ? `https://i.ytimg.com/vi/${videoId}/hq720.jpg`
      : videoId && stage === 1
        ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`
        : null;
  useEffect(() => {
    if (!url) return undefined;
    let live = true;
    const probe = new Image();
    probe.onerror = () => {
      if (live) setStage((s) => s + 1);
    };
    probe.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  const watchProps =
    watch && videoId
      ? {
          role: "link",
          "aria-label": `Watch ${name || "this video"} on YouTube`,
          onClick: (e) => openVideo(e, videoId),
        }
      : { "aria-hidden": true };
  if (!url) {
    return (
      <span className="mover-frame" {...watchProps}>
        <span className="mover-frame-art">{frameInitials(name)}</span>
        {watch && videoId ? <WatchMark line={mark !== "solid"} /> : null}
      </span>
    );
  }
  return (
    <span
      className="mover-frame"
      style={{ backgroundImage: `url("${url}")` }}
      {...watchProps}
    >
      {watch && videoId ? <WatchMark line={mark !== "solid"} /> : null}
    </span>
  );
}

export default function HeroMarket({ market: m, sides = [], href }) {
  const { connection } = useConnection();
  const readClient = useMemo(
    () => PmAmmClient.readOnly(connection, PROGRAM_ID, MUSDC),
    [connection]
  );
  const [yes, setYes] = useState(null); // null: no live read yet
  const [flash, setFlash] = useState(false);
  const prevRef = useRef(null);
  const flashTimerRef = useRef(null);

  useEffect(() => {
    if (!m?.onChain?.marketPda) return undefined;
    let live = true;
    async function read() {
      try {
        const acct = await readClient.fetchMarket(
          new PublicKey(m.onChain.marketPda)
        );
        if (!live || !acct) return;
        const price = marketPrice(acct);
        if (typeof prevRef.current === "number" &&
            Math.abs(price - prevRef.current) > 0.00005) {
          setFlash(true);
          clearTimeout(flashTimerRef.current);
          flashTimerRef.current = setTimeout(() => setFlash(false), 1150);
        }
        prevRef.current = price;
        setYes(price);
      } catch {
        // A failed read never sinks the card: the names, the
        // question and the counted line stand on stored data,
        // and the split simply stays empty until a read lands.
      }
    }
    read();
    const t = setInterval(read, 30000);
    return () => {
      live = false;
      clearInterval(t);
      clearTimeout(flashTimerRef.current);
    };
  }, [m, readClient]);

  if (!m) return null;

  const versus = m.kind === "headtohead" && m.videoIdA && m.videoIdB;
  const basket = m.kind === "basket" && m.memberVideos;

  // The card carries ONE click handler, its own (Dec 5,
  // 2026, Bami's dead tap catch): the price segments used to
  // carry their own onClick handlers nested inside the
  // card's link — the one construction on the homepage where
  // a tap could die inside a child handler instead of
  // travelling the card, where the mover cards, which carry
  // no inner handlers at all, never failed him. The side
  // pick still rises from a tap on a side, read off the
  // tap's own target here at the card; every other tap
  // simply follows the card's link, and nothing inside the
  // card can swallow one again.
  function onCardClick(e) {
    const seg =
      e.target && e.target.closest ? e.target.closest(".ps-seg") : null;
    if (seg) raisePick(m.id, seg.classList.contains("no") ? "no" : "yes");
  }

  return (
    <section className="section-lg hero-market-beat">
      <Link
        href={href || `/predict#market-${m.id}`}
        className={flash ? "hm-card hm-flash" : "hm-card"}
        aria-label={`Predict market: ${m.question}`}
        onClick={onCardClick}
      >
        {/* The Spotlight tag stands on the card's top edge
            itself now (Dec 5, 2026, Bami's design ruling):
            a pill stuck onto the border, half above it and
            half over it, the way a tag sits on a folder's
            edge — never inside the card again. It is the
            card's first child and absolutely placed against
            the card (the stylesheet carries the perch), so
            the row beneath it holds only the kind words
            where they stand, and in the versus state stands
            empty as the clearance that keeps the tag's
            lower half off the thumbnails. The tag's dot and
            wording are unchanged. The row's own history, in
            order: the kind label first stood here as one
            small quiet line of plain text at the top left
            for the basket and single states, the versus
            state carrying none because its two pictures and
            the VS badge already say head to head; later on
            Dec 4 Bami asked why the hero market itself
            carries no mark of what it is, and the Spotlight
            tag joined the row inside the card, where his
            next day's ruling moved it out onto the edge. */}
        <span className="hm-card-spot">Spotlight</span>
        <span className="hm-card-toprow">
          {!versus && (basket || m.videoId) && (
            <span className="hm-card-kind">{m.category}</span>
          )}
        </span>
        {versus ? (
          <span className="ps-media versus">
            <span className="ps-media-cell">
              <HeroFrame videoId={m.videoIdA} name={m.channelName} watch />
            </span>
            <span className="ps-media-cell">
              <HeroFrame videoId={m.videoIdB} name={m.channelNameB} watch />
            </span>
            {/* The VS stands on the seam between the two
                pictures now (Fix Wave 6d), in the same solid
                badge box the names row carried: the two
                thumbnails read as two contestants, and the
                badge is the contest's own mark between
                them. It is decoration over a card whose
                whole body is the link, so it stays out of
                the accessibility tree. */}
            <span className="hm-vs-badge" aria-hidden="true">vs</span>
          </span>
        ) : basket ? (
          <span className="ps-media basket">
            {m.memberVideos.slice(0, 3).map((v) => (
              <span className="ps-media-cell" key={v.videoId}>
                <HeroFrame videoId={v.videoId} name={v.channelName} watch />
              </span>
            ))}
          </span>
        ) : m.videoId ? (
          <span className="ps-media">
            <HeroFrame videoId={m.videoId} name={m.channelName} watch />
          </span>
        ) : null}

        <span className="hm-body">
          {versus && sides.length === 2 ? (
            <span className="hm-names">
              <Side
                name={m.channelName}
                avatarUrl={sides[0]?.avatarUrl}
                views={m.currentViewsA}
                title={m.videoTitleA}
                tone="a"
              />
              <Side
                name={m.channelNameB}
                avatarUrl={sides[1]?.avatarUrl}
                views={m.currentViewsB}
                title={m.videoTitleB}
                tone="b"
              />
            </span>
          ) : (
            <span className="hm-names">
              <Side
                name={m.channelName}
                avatarUrl={sides[0]?.avatarUrl}
                views={m.currentViews}
                title={m.videoTitle}
                tone="a"
              />
            </span>
          )}

          {versus && (
            <span className="hm-gains-note">
              Gains settle this race, totals do not.
            </span>
          )}

          <span className="hm-question">{shortQuestion(m)}</span>

          {typeof yes === "number" && (
            <>
              <span className="hm-live">
                <span className="live-dot" /> Prices live
              </span>
              <span className="ps-split">
                {/* A tap on a side carries that side to the
                    market's own view (Dec 4): the pick is
                    raised by the card's own click handler as
                    the card's link navigates (Dec 5: the
                    segments carry no handlers of their own
                    any more), and the detail's trade panel
                    opens with the side preselected. A tap
                    anywhere else on the card carries no pick. */}
                <span
                  className="ps-seg yes"
                  style={{ width: `${yes * 100}%` }}
                >
                  <span className="ps-seg-label">Yes</span>
                  <span className="ps-seg-v num">{Math.round(yes * 100)}%</span>
                </span>
                <span
                  className="ps-seg no"
                  style={{ width: `${(1 - yes) * 100}%` }}
                >
                  <span className="ps-seg-label">No</span>
                  <span className="ps-seg-v num">{Math.round((1 - yes) * 100)}%</span>
                </span>
              </span>
            </>
          )}

          <CountedLine m={m} />
        </span>
      </Link>
    </section>
  );
}
