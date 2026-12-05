"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

// Coin births: when a format or a style clears the Spread bar
// and its coin is created on chain, the birth stands here as a
// public event with the evidence that earned it (the engine's
// own count of members, climbers and combined views on the day
// shown). The record lives in the data engine (births.py writes
// data/births.json) and rides into the site data untouched.
//
// Honesty rules on this surface: a birth shows only when the
// coin exists on chain; an expected birth carries no date
// unless the record holds a real scheduled mint date, and only
// then does a countdown appear. Nothing here promises a return;
// views measure the format, buyers and sellers set the price.

const fmtInt = (n) =>
  n === null || n === undefined
    ? null
    : new Intl.NumberFormat("en-US").format(Math.round(n));

const compact = (n) =>
  n === null || n === undefined
    ? "…"
    : new Intl.NumberFormat("en-US", {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(n);

function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

// Milliseconds from now until the start of the scheduled mint
// day, or null when no real scheduled date stands in the
// record. The countdown only ever renders off this value.
function msUntil(isoDate) {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T00:00:00`).getTime();
  if (Number.isNaN(target)) return null;
  return target - Date.now();
}

function countdownText(ms) {
  if (ms === null || ms <= 0) return null;
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

// One ticking clock for the whole surface, one minute rhythm.
// It exists only to serve a scheduled countdown; with no
// scheduled birth in the record nothing re-renders.
function useMinuteTick(active) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => setTick((v) => v + 1), 60000);
    return () => clearInterval(t);
  }, [active]);
}

function EvidenceStats({ evidence }) {
  if (!evidence) return null;
  const cells = [
    ["Channels inside", fmtInt(evidence.members)],
    ["Climbing", fmtInt(evidence.climbers)],
    ["Combined views", fmtInt(evidence.combined_views)],
    ["Views a day", fmtInt(evidence.combined_daily_views)],
  ].filter(([, v]) => v !== null);
  return (
    <div className="format-stats">
      {cells.map(([k, v]) => (
        <span key={k}>
          <b className="num">{v}</b>
          {k}
        </span>
      ))}
    </div>
  );
}

function BirthCard({ birth }) {
  const born = birth.status === "born";
  const cd = born ? null : countdownText(msUntil(birth.scheduled_for));
  return (
    <article className="format-card birth-card">
      <div className="birth-badges">
        {born ? (
          <span className="birth-badge birth-badge-born">
            Born {fmtDate(birth.born_on)}
          </span>
        ) : cd ? (
          <span className="birth-badge birth-badge-soon">
            Coin lands in {cd}
          </span>
        ) : (
          <span className="birth-badge">Next in line</span>
        )}
        <span className="birth-badge birth-badge-kind">
          {birth.kind === "style" ? "Style coin" : "Format coin"}
        </span>
      </div>
      <Link href={`/format/${birth.id}`} className="format-name">
        {birth.name}
      </Link>
      <EvidenceStats evidence={birth.evidence} />
      {birth.evidence?.as_of && (
        <p className="birth-asof">
          Counted by the engine on {fmtDate(birth.evidence.as_of)}.
        </p>
      )}
      {born ? (
        <Link href={`/format/${birth.id}`} className="format-open">
          See the coin →
        </Link>
      ) : (
        <p className="birth-wait">
          {birth.scheduled_for
            ? `Cleared the Spread bar. Its coin is scheduled for ${fmtDate(birth.scheduled_for)}.`
            : "Cleared the Spread bar. Its coin is being prepared."}
        </p>
      )}
    </article>
  );
}

export function CoinBirths({ births }) {
  const list = births || [];
  const born = list
    .filter((b) => b.status === "born")
    .sort((a, b) => (b.born_on || "").localeCompare(a.born_on || ""));
  const expected = list.filter((b) => b.status !== "born");
  const anyScheduled = expected.some(
    (b) => msUntil(b.scheduled_for) !== null && msUntil(b.scheduled_for) > 0
  );
  useMinuteTick(anyScheduled);
  if (list.length === 0) return null;
  return (
    <section className="birth-section" aria-label="Coin births">
      <h2 className="section-title">Coin births</h2>
      <p className="section-sub">
        When a format or a style spreads far enough, its coin is
        born. The birth is recorded here with the numbers that
        earned it, and a birth appears only when the coin exists
        on chain.
      </p>
      <div className="format-grid">
        {[...born, ...expected].map((b) => (
          <BirthCard key={b.id} birth={b} />
        ))}
      </div>
    </section>
  );
}

// The homepage strip: the latest birth, one slim band, with a
// countdown chip when the next mint carries a real scheduled
// date within days. With no births in the record the strip
// renders nothing at all.
export function LatestBirthStrip({ births }) {
  const list = births || [];
  const born = list
    .filter((b) => b.status === "born")
    .sort((a, b) => (b.born_on || "").localeCompare(a.born_on || ""));
  const latest = born[0] || null;
  const next = list.find(
    (b) =>
      b.status !== "born" &&
      msUntil(b.scheduled_for) !== null &&
      msUntil(b.scheduled_for) > 0 &&
      msUntil(b.scheduled_for) < 14 * 24 * 3600 * 1000
  );
  useMinuteTick(Boolean(next));
  if (!latest && !next) return null;
  const cd = next ? countdownText(msUntil(next.scheduled_for)) : null;
  return (
    <section className="birth-strip" aria-label="Latest coin birth">
      {latest && (
        <Link href={`/format/${latest.id}`} className="birth-strip-main">
          <span className="birth-badge birth-badge-born">
            New coin born {fmtDate(latest.born_on)}
          </span>
          <span className="birth-strip-name">{latest.name}</span>
          <span className="birth-strip-evidence">
            {fmtInt(latest.evidence?.members)} channels ·{" "}
            {compact(latest.evidence?.combined_views)} combined views at
            birth
          </span>
          <span className="birth-strip-arrow" aria-hidden="true">
            →
          </span>
        </Link>
      )}
      {next && cd && (
        <Link href="/formats" className="birth-strip-next">
          Next birth: {next.name} · coin lands in {cd}
        </Link>
      )}
    </section>
  );
}
