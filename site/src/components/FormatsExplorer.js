"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import FormatIcon from "./FormatIcon";
import { formatDisplayName, indexStartText, stageCounts, stageName, STAGE_ORDER } from "../lib/formats";

// The Format Index body, rebuilt in Visual Rebuild Wave 4
// (spec 2.6, findings 38, 42, 53, and the founder's one
// button pattern):
//
//   - The control stack is ONE home: the search line stands
//     visible at the head, and Kind, Stage and Sort collapse
//     behind the same filter button Predict carries (sliders
//     mark, state badge), opening one sheet over the list —
//     groups labelled in Micro, every option carrying its
//     live count, the apply button carrying the count it
//     will show. The list stands directly under the head;
//     nothing stands between the controls and what they
//     control (the old stack put a rail and three detached
//     filter rows between them).
//   - The list itself stands as stage shelves: the leading
//     stage (Spread) open, the others as folds whose headers
//     report their count and their top level, so the whole
//     pool's shape reads from the headers alone. Rows inside
//     a shelf share one panel at slim height — the ~180px
//     one-number rows die. A stage with no formats stands
//     slim and quiet, never a full height dimmed block.
//   - No text truncates mid word anywhere on the page: row
//     names wrap whole, figures and their units never part.
//   - The two teaching paragraphs die to one line; teaching
//     belongs to How It Works and the format page's fold.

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

const fmtIndex = (v) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(v);

function IndexLine({ index, countedDate }) {
  if (!index) return null;
  const pct = index.changePct;
  const started = indexStartText(index, countedDate);
  return (
    <p className="format-index-line">
      <span className="format-index-k">Index</span>{" "}
      <b className="num">{fmtIndex(index.value)}</b>{" "}
      {pct === null || pct === undefined ? (
        <span className="measuring-quiet">
          {started ? `· ${started.charAt(0).toLowerCase()}${started.slice(1)}` : ""}
        </span>
      ) : (
        <span className={`price-change ${pct > 0 ? "up" : pct < 0 ? "down" : ""}`}>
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
    ? "Named group"
    : f.kind === "style" || f.family === "style"
      ? "Style format"
      : f.kind === "pattern"
        ? "Pattern format"
        : "Title pattern";

// One shelf row: icon, name (wrapping whole, never cut),
// the counted line with its pieces unbreakable, and the
// level named in Micro above its figure.
function FormatRow({ f }) {
  return (
    <Link className="w4-shelf-row" href={`/format/${f.slug}`}>
      <span className="w4-shelf-line1">
        <FormatIcon slug={f.slug} name={f.name} label={f.label} kind={f.kind} stage={f.stage} size={40} />
        <span className="w4-shelf-name">{f.name}</span>
        <span className="w4-shelf-level">
          {f.index ? (
            <>
              <span className="vm-micro w4-fig-label">Level</span>
              <b className="num w4-shelf-level-v">{fmtIndex(f.index.value)}</b>
            </>
          ) : (
            <span className="vm-micro w4-shelf-nolevel">No level yet</span>
          )}
        </span>
      </span>
      <span className="vm-small w4-shelf-sub">
        <span className="w4-nowrap">{compact(f.channel_count)} channels</span>
        {" · "}
        <span className="w4-nowrap">{compact(f.combined_views)} combined views</span>
        {" · "}
        <span className="w4-nowrap">{kindName(f)}</span>
      </span>
    </Link>
  );
}

const plainNeeds = (text) =>
  text
    .replace("unrelated channels", "channels with no link to each other")
    .replace("in the dress", "in this style");

function StyleBasketCard({ b, countedDate }) {
  const measuring =
    typeof b.combined_daily_views !== "number" || b.combined_daily_views < 0;
  const top = (b.channels || []).slice(0, 5);
  return (
    <article className="format-card w4-style-card">
      {/* Density pass: the chips ride the name row, the count
          is one figures line, and the member names clamp to
          one line with the "+N more" tail. The filler line
          ("The count as it stands today") and the standing
          spark box die — the level line carries the day. */}
      <div className="w4-style-head">
        <h3 className="w4-style-name">{b.name}</h3>
        {b.stage && <span className={`badge ${b.stage}`}>{stageName(b.stage)}</span>}
        <span className="cat-chip">Style group</span>
        {b.graduated ? (
          <span className="badge spread">Graduated</span>
        ) : (
          <span className="cat-chip">Still gathering</span>
        )}
      </div>
      <p className="w4-style-figs">
        <b className="num">{compact(b.channel_count)}</b> channels ·{" "}
        <b className="num">{compact(b.combined_views)}</b> combined views ·{" "}
        {measuring ? (
          <span>views per day still being counted</span>
        ) : (
          <>
            <b className="num">{compact(b.combined_daily_views)}</b> views per day
          </>
        )}
      </p>
      <div className="w4-style-index">
        <IndexLine index={b.index} countedDate={countedDate} />
      </div>
      {!b.graduated && b.needs.length > 0 && (
        <p className="vm-small w4-style-needs">
          Needs {b.needs.map(plainNeeds).join(" · ")}
        </p>
      )}
      {top.length > 0 && (
        <p className="vm-small w4-style-members">
          {top.map((m) => m.name).join(" · ")}
          {b.channels.length > top.length ? ` · +${b.channels.length - top.length} more` : ""}
        </p>
      )}
    </article>
  );
}

// Shelf order: the leading stage first, then the ladder by
// standing — Spread, Wave, Climb, Spark, Forming.
const SHELF_ORDER = ["spread", "wave", "climb", "spark", "forming"];

export default function FormatsExplorer({ formats, styleBaskets = [], formatsMeta = null, countedDate = null }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [stage, setStage] = useState("all");
  const [sort, setSort] = useState("views");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState(null);
  const [openShelves, setOpenShelves] = useState({ spread: true });

  const counts = useMemo(() => stageCounts(formats), [formats]);
  const hasStyle = useMemo(() => formats.some((f) => kindOf(f) === "style"), [formats]);
  const stagesPresent = useMemo(() => STAGE_ORDER.filter((s) => counts[s] > 0), [counts]);

  const matches = (f, k, s, q) => {
    if (k !== "all" && kindOf(f) !== k) return false;
    if (s !== "all" && f.stage !== s) return false;
    if (!q) return true;
    if (f.name.toLowerCase().includes(q)) return true;
    if ((f.examples || []).some((e) => e.toLowerCase().includes(q))) return true;
    if ((f.channels || []).some((m) => m.name.toLowerCase().includes(q))) return true;
    return false;
  };

  const sortList = (list, by) => {
    if (by === "level") return [...list].sort((a, b) => (b.index?.value || 0) - (a.index?.value || 0));
    if (by === "channels") return [...list].sort((a, b) => (b.channel_count || 0) - (a.channel_count || 0));
    return [...list].sort((a, b) => (b.combined_views || 0) - (a.combined_views || 0));
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = sortList(formats.filter((f) => matches(f, kind, stage, q)), sort);
    if (!q) return filtered;
    // A name typed into the search leads: formats whose own
    // name matches stand above formats that only match
    // through a member channel or an example, so the search
    // reads as working (head phone roam, Dec 6, 2026: the
    // broad member match made a name search look dead).
    const named = filtered.filter((f) => f.name.toLowerCase().includes(q));
    const rest = filtered.filter((f) => !f.name.toLowerCase().includes(q));
    return [...named, ...rest];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formats, query, kind, stage, sort]);

  const shelves = useMemo(() => {
    return SHELF_ORDER.map((s) => {
      const rows = shown.filter((f) => f.stage === s);
      const topLevel = rows.reduce(
        (best, f) => (f.index && (best === null || f.index.value > best) ? f.index.value : best),
        null
      );
      return { stage: s, rows, topLevel, total: counts[s] || 0 };
    });
  }, [shown, counts]);

  const activeFilterCount =
    (kind !== "all" ? 1 : 0) + (stage !== "all" ? 1 : 0) + (sort !== "views" ? 1 : 0);

  const d = draft || { kind, stage, sort };
  const draftCount = (k, s, by) => {
    const q = query.trim().toLowerCase();
    return formats.filter((f) => matches(f, k, s, q)).length;
  };
  const draftKindCount = (k) => draftCount(k, d.stage, d.sort);
  const draftStageCount = (s) => draftCount(d.kind, s, d.sort);
  const draftApplyCount = draftCount(d.kind, d.stage, d.sort);

  const openSheet = () => {
    setDraft({ kind, stage, sort });
    setSheetOpen(true);
  };
  const applySheet = () => {
    setKind(d.kind);
    setStage(d.stage);
    setSort(d.sort);
    if (d.stage !== "all") {
      setOpenShelves({ [d.stage]: true });
    }
    setSheetOpen(false);
  };
  const clearSheet = () => setDraft({ kind: "all", stage: "all", sort: "views" });
  const clearAll = () => {
    setQuery("");
    setKind("all");
    setStage("all");
    setSort("views");
  };

  const filtering = query.trim() !== "" || activeFilterCount > 0;

  return (
    <div className="w4-explorer">
      {/* Rebuild Wave 1 (Dec 6, 2026): the format definition
          stands once, at the top of the page, and the stage
          ladder's telling lives on How It Works — neither
          paragraph stands here any more. */}

      {/* The control stack: search visible at the head, one
          filter button, the list directly under. */}
      <div className="w4-explorer-head">
        <span className="w4-search">
          <svg
            className="w4-search-icon"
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
            className="w4-search-input"
            type="search"
            placeholder="Search formats or channels"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search formats"
          />
        </span>
        <button
          type="button"
          className={`w4-filter-btn${activeFilterCount > 0 ? " has-active" : ""}`}
          onClick={openSheet}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
        >
          <svg
            className="w4-filter-mark"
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
            <span className="w4-filter-badge num">{activeFilterCount}</span>
          )}
        </button>
      </div>

      <p className="vm-small w4-results-line">
        {filtering
          ? `${shown.length} of ${formats.length} formats`
          : `${formats.length} formats`}
      </p>

      {sheetOpen && (
        <div className="w4-sheet-backdrop" onClick={() => setSheetOpen(false)}>
          <div
            className="w4-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Filter and sort formats"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w4-sheet-head">
              <span className="vm-sectionhead">Filters</span>
              <button
                type="button"
                className="w4-sheet-close"
                onClick={() => setSheetOpen(false)}
                aria-label="Close filters"
              >
                ×
              </button>
            </div>
            <div className="w4-sheet-body">
              <div className="w4-filter-group">
                <p className="vm-micro w4-filter-group-label">Kind</p>
                <div className="w4-chip-row">
                  {[
                    ["all", "All kinds"],
                    ["basket", "Groups"],
                    ["title", "Title formats"],
                    ...(hasStyle ? [["style", "Style formats"]] : []),
                  ].map(([v, label]) => {
                    const n = draftKindCount(v);
                    const zero = n === 0 && d.kind !== v;
                    return (
                      <button
                        key={v}
                        type="button"
                        className={`w4-chip${d.kind === v ? " on" : ""}${zero ? " is-zero" : ""}`}
                        onClick={() => setDraft({ ...d, kind: v })}
                        aria-pressed={d.kind === v}
                        disabled={zero}
                      >
                        {label}{" "}
                        <span className="vm-micro w4-chip-count num">{n}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="w4-filter-group">
                <p className="vm-micro w4-filter-group-label">Stage</p>
                <div className="w4-chip-row">
                  <button
                    type="button"
                    className={`w4-chip${d.stage === "all" ? " on" : ""}`}
                    onClick={() => setDraft({ ...d, stage: "all" })}
                    aria-pressed={d.stage === "all"}
                  >
                    All stages{" "}
                    <span className="vm-micro w4-chip-count num">{draftStageCount("all")}</span>
                  </button>
                  {stagesPresent.map((s) => {
                    const n = draftStageCount(s);
                    const zero = n === 0 && d.stage !== s;
                    return (
                      <button
                        key={s}
                        type="button"
                        className={`w4-chip${d.stage === s ? " on" : ""}${zero ? " is-zero" : ""}`}
                        onClick={() => setDraft({ ...d, stage: s })}
                        aria-pressed={d.stage === s}
                        disabled={zero}
                      >
                        {stageName(s)}{" "}
                        <span className="vm-micro w4-chip-count num">{n}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="w4-filter-group">
                <p className="vm-micro w4-filter-group-label">Sort by</p>
                <div className="w4-chip-row">
                  {[
                    ["views", "Most views"],
                    ["level", "Highest level"],
                    ["channels", "Most channels"],
                  ].map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      className={`w4-chip${d.sort === v ? " on" : ""}`}
                      onClick={() => setDraft({ ...d, sort: v })}
                      aria-pressed={d.sort === v}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="w4-sheet-foot">
              <button type="button" className="w4-filter-clear" onClick={clearSheet}>
                Clear all
              </button>
              <button type="button" className="w4-filter-apply" onClick={applySheet}>
                Show {draftApplyCount} formats
              </button>
            </div>
          </div>
        </div>
      )}

      {/* The stage shelves. */}
      {shown.length === 0 ? (
        <div className="vm-quiet w4-empty w4-empty-wide">
          <span className="w4-empty-art" aria-hidden="true">Vm</span>
          <div className="w4-empty-main">
            <p className="vm-small w4-empty-line">No format matches that search and those filters</p>
            <button type="button" className="w4-empty-btn" onClick={clearAll}>
              Clear search and filters
            </button>
          </div>
        </div>
      ) : (
        <div className="w4-shelves">
          {shelves.map(({ stage: s, rows, topLevel, total }) => {
            if (total === 0) {
              // A stage with nothing in it: slim and quiet.
              return (
                <div className="w4-shelf w4-shelf-zero" key={s}>
                  <span className="vm-cardtitle">{stageName(s)}</span>
                  <span className="vm-small w4-shelf-zero-line">0 formats · nothing here yet</span>
                </div>
              );
            }
            if (rows.length === 0) return null;
            const open = Boolean(openShelves[s]);
            return (
              <div className="w4-shelf" key={s}>
                <button
                  type="button"
                  className="w4-shelf-head"
                  aria-expanded={open}
                  onClick={() => setOpenShelves((o) => ({ ...o, [s]: !o[s] }))}
                >
                  <span className="w4-shelf-head-text">
                    <span className="vm-cardtitle">{stageName(s)}</span>
                    <span className="vm-small w4-shelf-summary">
                      {rows.length} {rows.length === 1 ? "format" : "formats"} · top level{" "}
                      {topLevel === null ? "not counted yet" : fmtIndex(topLevel)}
                    </span>
                  </span>
                  <span className={`w4-fold-chevron${open ? " open" : ""}`} aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </span>
                </button>
                {open && (
                  <div className="w4-shared w4-shelf-panel">
                    {rows.map((f) => (
                      <FormatRow key={f.slug} f={f} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {styleBaskets.length > 0 && (kind === "all" || kind === "style") && (
        <section className="w4-style-section">
          <h2 className="vm-sectionhead">Style groups</h2>
          <p className="vm-small w4-explorer-line">
            Style coins: one coin for each look and sound.
          </p>
          <div className="format-list">
            {styleBaskets.map((b) => (
              <StyleBasketCard key={b.slug} b={b} countedDate={countedDate} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
