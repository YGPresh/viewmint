"use client";

import InteractiveChart from "./InteractiveChart";

// The channel page gains block (channel page wave, Dec 6,
// 2026): the full screen panel of window switches, gain
// cells and counting prose collapses into one compact
// block. Three stat tiles in the standing tile anatomy
// (the label on top, a hairline under the label, the value
// under the line) carry the top video's latest count, its
// gain in 24 hours, and the fastest it grew in a day. A
// tile whose window holds no honest count yet is simply
// absent — no tile reads "not counted yet", no cell counts
// the checks, and no paragraph explains the counting. The
// chart stands under the tiles with its own range chips,
// and it obeys the speed colour law: its stretches are
// green where the video's speed climbs and red where its
// speed falls, because a view count itself only climbs
// and would paint the whole line one flat green.

const fmt = (n) =>
  n === null || n === undefined ? "…" : new Intl.NumberFormat("en-US").format(n);

const fmtMove = (n) =>
  `${n >= 0 ? "+" : "−"}${new Intl.NumberFormat("en-US").format(Math.abs(n))}`;

const fmtPerHour = (n) =>
  `${fmt(n)} view${n === 1 ? "" : "s"} an hour`;

function windowLine(series) {
  if (!series || series.length < 2) return null;
  const secs = series[series.length - 1].t - series[0].t;
  if (secs >= 6.5 * 86400) return "Last 7 days";
  if (secs >= 86400) {
    const d = Math.round(secs / 86400);
    return `Last ${d} day${d === 1 ? "" : "s"}`;
  }
  const h = Math.max(1, Math.round(secs / 3600));
  return `Last ${h} hour${h === 1 ? "" : "s"}`;
}

export default function ChannelGains({ movement, series, topVideoViews }) {
  const mv = movement || {};
  const pts = series || [];
  const last = pts[pts.length - 1];
  const latestCount =
    last && typeof last.v === "number"
      ? last.v
      : typeof topVideoViews === "number"
        ? topVideoViews
        : null;

  const tiles = [];
  if (latestCount !== null) {
    tiles.push({ label: "Latest count", value: fmt(latestCount) });
  }
  if (mv.gain24h !== null && mv.gain24h !== undefined) {
    tiles.push({ label: "Gained in 24 hours", value: fmtMove(mv.gain24h) });
  }
  if (mv.peakSpeed24h !== null && mv.peakSpeed24h !== undefined) {
    tiles.push({
      label: "Fastest it grew in a day",
      value: fmtPerHour(mv.peakSpeed24h),
    });
  }

  if (tiles.length === 0 && pts.length < 3) return null;
  const span = windowLine(pts);

  return (
    <div className="w4-gains">
      <h2 className="vm-sectionhead w4-gains-title">Top video gains</h2>
      {tiles.length > 0 && (
        <div className="w4-gtiles">
          {tiles.map((t) => (
            <div className="w4-gtile" key={t.label}>
              <span className="gt-k">{t.label}</span>
              <span className="gt-v num">{t.value}</span>
            </div>
          ))}
        </div>
      )}
      {pts.length >= 3 && (
        <div className="w4-chart">
          {span && <p className="vm-micro w4-chart-line">{span}</p>}
          <InteractiveChart
            points={pts}
            format="views"
            colorBy="speed"
            height={180}
          />
        </div>
      )}
    </div>
  );
}
