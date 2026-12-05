"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ChannelAvatar from "./ChannelAvatar";
import Sparkline from "./Sparkline";
import FormatCover from "./FormatCover";
import FormatIcon from "./FormatIcon";
import { formatDisplayName, rankMembers, stageCounts, stageName, STAGE_ORDER } from "../lib/formats";

// The Format Index body: a search across format names, example
// titles and member channel names, the stage ladder as one
// segmented track (five equal segments in ladder order, the count
// inside each, a zero segment dimmed but present, and each stage's
// one line plain meaning under its segment), then the page in the
// Bayse discipline Bami called for on his Dec 4 walk: a sideways
// sliding rail of the biggest formats up top, a filter strip
// under it, and every format as one compact row in a single list.
// The long wall of full cards is gone: the rail carries the big
// covers, the rows carry the scanning, and the channels inside a
// format live on the format page, never on this one. Filters are
// windows, not walls: kind and stage chips narrow the list, the
// rail always shows the biggest names whole.

const STAGE_LINES = {
  spark: "A first video breaking out",
  climb: "Rising fast",
  spread: "Many channels running the same idea",
  wave: "A million views a day across the basket",
  forming: "New, and still taking shape",
};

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

// The kind a filter chip sees: a basket, a style family, or a
// title led family (pattern and skeleton kinds both read titles).
const fmtIndex = (v) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(v);

// The basket index on the card face: one number for the whole
// basket, with today's move beside it. The number is a level, the
// basket's views per day in hundreds, and 1,000 is the graduation
// line a basket climbs to. A basket whose measured history is
// still too thin carries no index, and the card shows nothing:
// never a guessed figure.
function IndexLine({ index }) {
  if (!index) return null;
  const pct = index.changePct;
  return (
    <p className="format-index-line">
      <span className="format-index-k">Index</span>{" "}
      <b className="num">{fmtIndex(index.value)}</b>{" "}
      {pct === null || pct === undefined ? (
        <span className="measuring-quiet">· first day counted</span>
      ) : (
        <span
          className={`price-change ${pct > 0 ? "up" : pct < 0 ? "down" : ""}`}
        >
          · {pct > 0 ? "+" : ""}
          {pct.toFixed(1)}% today
        </span>
      )}
    </p>
  );
}

const kindOf = (f) =>
  f.kind === "basket"
    ? "basket"
    : f.kind === "style" || f.family === "style"
      ? "style"
      : "title";

const kindName = (f) =>
  f.kind === "basket"
    ? "Named basket"
    : f.kind === "style" || f.family === "style"
      ? "Style format"
      : f.kind === "pattern"
        ? "Pattern format"
        : "Title pattern";

function FormatCard({ f }) {
  const ranked = rankMembers(f.channels);
  // A negative views-per-day figure is impossible; it is a window
  // artefact, and reads as the measuring state, never as a number.
  const measuring =
    typeof f.combined_daily_views !== "number" || f.combined_daily_views < 0;
  return (
    <article className="format-card">
      <Link
        href={`/format/${f.slug}`}
        className="format-card-cover"
        aria-label={`${f.name} format page`}
      >
        <FormatCover
          slug={f.slug}
          name={f.name}
          label={f.label}
          kind={f.kind}
          variant="card"
          figure={compact(f.combined_views)}
          figureLabel="combined views"
        />
      </Link>
      <h3 className="format-card-name">{f.name}</h3>
      {ranked.length > 0 && (
        <div className="format-card-faces" aria-hidden="true">
          {ranked.slice(0, 4).map((m) => (
            <ChannelAvatar
              key={m.channel_id}
              src={m.avatarUrl}
              name={m.name}
              size={24}
            />
          ))}
          {f.channels.length > 4 && (
            <span className="format-card-more num">
              +{f.channels.length - 4}
            </span>
          )}
        </div>
      )}
      <div className="format-card-badges">
        {f.stage && (
          <span className={`badge ${f.stage}`}>{stageName(f.stage)}</span>
        )}
        {f.coin && <span className="badge climb">On the test chain</span>}
        <span className="cat-chip">{kindName(f)}</span>
        {(f.styles || []).map((s) => (
          <span className="cat-chip" key={s}>
            Also a style: {formatDisplayName(s)}
          </span>
        ))}
      </div>
      <p className="format-statline">
        <b className="num">{compact(f.channel_count)}</b> channels ·{" "}
        <b className="num">{compact(f.combined_views)}</b> combined views ·{" "}
        {measuring ? (
          <span className="measuring-quiet">
            Views per day still measuring
          </span>
        ) : (
          <>
            <b className="num">{compact(f.combined_daily_views)}</b> views
            per day
          </>
        )}
      </p>
      <IndexLine index={f.index} />
      {f.index && f.index.series && f.index.series.length >= 2 && (
        <div className="format-card-spark" aria-hidden="true">
          <Sparkline
            values={f.index.series.map((p) => p.value)}
            height={36}
            label=""
          />
        </div>
      )}
      <Link className="format-open" href={`/format/${f.slug}`}>
        See the {f.channels.length} channels inside
      </Link>
    </article>
  );
}

function FormatRow({ f }) {
  return (
    <Link className="format-row" href={`/format/${f.slug}`}>
      <FormatIcon
        slug={f.slug}
        name={f.name}
        label={f.label}
        kind={f.kind}
        stage={f.stage}
        size={44}
      />
      <span className="format-row-main">
        <span className="format-row-name">{f.name}</span>
        <span className="format-row-sub">
          {compact(f.channel_count)} channels · {compact(f.combined_views)}{" "}
          combined views
        </span>
      </span>
      {f.stage && (
        <span className={`badge ${f.stage}`}>{stageName(f.stage)}</span>
      )}
    </Link>
  );
}

// A style basket card: no cover and no page of its own yet.
// The card carries the basket's name, its stage, its real
// combined numbers, the verdict against the style graduation
// bar, and its first member names. Style coins are their own
// instrument, so these cards stand in their own section and
// never enter the format counts above.
function StyleBasketCard({ b }) {
  const measuring =
    typeof b.combined_daily_views !== "number" || b.combined_daily_views < 0;
  const top = (b.channels || []).slice(0, 5);
  return (
    <article className="format-card">
      <div className="format-card-badges">
        {b.stage && (
          <span className={`badge ${b.stage}`}>{stageName(b.stage)}</span>
        )}
        <span className="cat-chip">Style basket</span>
        {b.graduated ? (
          <span className="badge spread">Graduated</span>
        ) : (
          <span className="cat-chip">Still gathering</span>
        )}
      </div>
      <h3 style={{ margin: "2px 0 8px", fontSize: 19 }}>{b.name}</h3>
      <p className="format-statline">
        <b className="num">{compact(b.channel_count)}</b> channels ·{" "}
        <b className="num">{compact(b.combined_views)}</b> combined views ·{" "}
        {measuring ? (
          <span className="measuring-quiet">
            Views per day still measuring
          </span>
        ) : (
          <>
            <b className="num">{compact(b.combined_daily_views)}</b> views
            per day
          </>
        )}
      </p>
      <IndexLine index={b.index} />
      {b.index && b.index.series && b.index.series.length >= 2 && (
        <div className="format-card-spark" aria-hidden="true">
          <Sparkline
            values={b.index.series.map((p) => p.value)}
            height={36}
            label=""
          />
        </div>
      )}
      {!b.graduated && b.needs.length > 0 && (
        <p className="measuring-quiet" style={{ margin: "0 0 8px" }}>
          Needs {b.needs.join(" · ")}
        </p>
      )}
      {top.length > 0 && (
        <p className="measuring-quiet" style={{ margin: 0 }}>
          {top.map((m) => m.name).join(" · ")}
          {b.channels.length > top.length
            ? ` · +${b.channels.length - top.length} more`
            : ""}
        </p>
      )}
    </article>
  );
}

export default function FormatsExplorer({ formats, styleBaskets = [] }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [stage, setStage] = useState("all");

  const counts = useMemo(() => stageCounts(formats), [formats]);

  const byViews = useMemo(
    () =>
      [...formats].sort(
        (a, b) => (b.combined_views || 0) - (a.combined_views || 0),
      ),
    [formats],
  );
  const featured = byViews.slice(0, 6);
  const hasStyle = useMemo(
    () => formats.some((f) => kindOf(f) === "style"),
    [formats],
  );
  const stagesPresent = useMemo(
    () => STAGE_ORDER.filter((s) => counts[s] > 0),
    [counts],
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return byViews.filter((f) => {
      if (kind !== "all" && kindOf(f) !== kind) return false;
      if (stage !== "all" && f.stage !== stage) return false;
      if (!q) return true;
      if (f.name.toLowerCase().includes(q)) return true;
      if ((f.examples || []).some((e) => e.toLowerCase().includes(q)))
        return true;
      if ((f.channels || []).some((m) => m.name.toLowerCase().includes(q)))
        return true;
      return false;
    });
  }, [byViews, query, kind, stage]);

  return (
    <div>
      <div className="stage-track">
        {STAGE_ORDER.map((s) => (
          <div
            className={`stage-seg${counts[s] === 0 ? " is-zero" : ""}`}
            key={s}
          >
            <span className="stage-seg-name">{stageName(s)}</span>
            <span className="stage-seg-count num">{counts[s]}</span>
            {STAGE_LINES[s] && (
              <span className="stage-seg-line">{STAGE_LINES[s]}</span>
            )}
          </div>
        ))}
      </div>

      <div className="controls">
        <input
          className="search"
          type="search"
          placeholder="Search formats or channels"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search formats"
          style={{ flex: "1 1 320px" }}
        />
      </div>

      <section className="section">
        <h2 className="section-title" style={{ fontSize: 22 }}>
          Biggest right now
        </h2>
        <div className="format-rail">
          {featured.map((f) => (
            <div className="format-rail-item" key={f.slug}>
              <FormatCard f={f} />
            </div>
          ))}
        </div>
      </section>

      <div className="filter-rail" role="group" aria-label="Filter formats">
        <button
          type="button"
          className={`fchip${kind === "all" ? " on" : ""}`}
          onClick={() => setKind("all")}
        >
          All kinds
        </button>
        <button
          type="button"
          className={`fchip${kind === "basket" ? " on" : ""}`}
          onClick={() => setKind("basket")}
        >
          Baskets
        </button>
        <button
          type="button"
          className={`fchip${kind === "title" ? " on" : ""}`}
          onClick={() => setKind("title")}
        >
          Title formats
        </button>
        {hasStyle && (
          <button
            type="button"
            className={`fchip${kind === "style" ? " on" : ""}`}
            onClick={() => setKind("style")}
          >
            Style formats
          </button>
        )}
        <span className="fchip-sep" aria-hidden="true" />
        <button
          type="button"
          className={`fchip${stage === "all" ? " on" : ""}`}
          onClick={() => setStage("all")}
        >
          All stages
        </button>
        {stagesPresent.map((s) => (
          <button
            type="button"
            key={s}
            className={`fchip${stage === s ? " on" : ""}`}
            onClick={() => setStage(s)}
          >
            {stageName(s)}
          </button>
        ))}
      </div>

      <section className="section">
        <h2 className="section-title" style={{ fontSize: 22 }}>
          All formats · {shown.length}
        </h2>
        {shown.length === 0 ? (
          <p className="empty-note">No format matches that filter.</p>
        ) : (
          <div className="format-list">
            {shown.map((f) => (
              <FormatRow key={f.slug} f={f} />
            ))}
          </div>
        )}
      </section>

      {styleBaskets.length > 0 && (kind === "all" || kind === "style") && (
        <section className="section">
          <h2 className="section-title" style={{ fontSize: 22 }}>
            Style baskets
          </h2>
          <p className="section-sub">
            Style coins: every measured channel whose main dress is
            one style, across all niches. A style basket graduates
            at 10 channels in the dress, 2 of them climbing, with
            real daily views behind it.
          </p>
          <div className="format-list">
            {styleBaskets.map((b) => (
              <StyleBasketCard key={b.slug} b={b} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
