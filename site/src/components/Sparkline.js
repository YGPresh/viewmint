// A small clean SVG chart of a channel's latest video views.
// Plain SVG only, no chart library. Values run oldest on the left to
// newest on the right.

// The basket index chart: the full counted history of one basket's
// index level as a real line chart, wide enough to read at phone
// width. The level is the basket's views per day in hundreds, and
// the dashed amber line at 1,000 is the graduation line, drawn into
// the scale so a basket's distance from it reads honestly: a giant
// stands above it, a young basket climbs toward it from below.
// Points are marked for every counted day, the first and last days
// are dated, and the latest level is labelled at its point.

const GRADUATION = 1000;

const fmtChartNum = (n) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(n);

const fmtChartDate = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
};

export function IndexChart({ series, name }) {
  const pts = (series || []).filter(
    (p) => p && typeof p.value === "number",
  );
  if (pts.length === 0) return null;
  const W = 720;
  const H = 252;
  const padL = 10;
  const padR = 64;
  const padT = 16;
  const padB = 26;
  const values = pts.map((p) => p.value);
  const hi = Math.max(GRADUATION, ...values) * 1.06;
  const lo = Math.min(0, ...values);
  const range = hi - lo || 1;
  const x = (i) =>
    pts.length > 1
      ? padL + (i * (W - padL - padR)) / (pts.length - 1)
      : padL + (W - padL - padR) / 2;
  const y = (v) => padT + (1 - (v - lo) / range) * (H - padT - padB);
  const coords = pts.map((p, i) => [x(i), y(p.value)]);
  const line = coords
    .map((c) => c.map((n) => n.toFixed(1)).join(","))
    .join(" ");
  const area = `${coords[0][0]},${(H - padB).toFixed(1)} ${line} ${coords[coords.length - 1][0]},${(H - padB).toFixed(1)}`;
  const gradY = y(GRADUATION);
  const last = pts[pts.length - 1];
  const lastXY = coords[coords.length - 1];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      role="img"
      aria-label={`Index chart for ${name}: level ${fmtChartNum(last.value)} on the latest counted day, graduation line at 1,000, the level that means 100,000 views a day`}
      className="index-chart"
    >
      <line
        x1={padL}
        x2={W - padR}
        y1={H - padB}
        y2={H - padB}
        stroke="rgba(16, 90, 70, 0.35)"
        strokeWidth="1"
      />
      {/* The graduation line, dashed, with its plain words label. */}
      <line
        x1={padL}
        x2={W - padR}
        y1={gradY}
        y2={gradY}
        stroke="#fbbf24"
        strokeWidth="1.5"
        strokeDasharray="7 5"
        opacity="0.85"
      />
      <text
        x={W - padR + 8}
        y={gradY + 4}
        fontSize="13"
        fill="#fbbf24"
      >
        1,000
      </text>
      <text
        x={padL + 2}
        y={Math.max(gradY - 8, 12)}
        fontSize="13"
        fill="#fbbf24"
        opacity="0.9"
      >
        Graduation line
      </text>
      {pts.length > 1 && (
        <polygon points={area} fill="#34d399" opacity="0.1" />
      )}
      {pts.length > 1 && (
        <polyline
          points={line}
          fill="none"
          stroke="#34d399"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
      {coords.map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="4" fill="#34d399" />
      ))}
      <text
        x={Math.min(lastXY[0] + 10, W - padR)}
        y={Math.max(lastXY[1] - 10, 13)}
        fontSize="13"
        fontWeight="700"
        fill="#f2f6f3"
      >
        {fmtChartNum(last.value)}
      </text>
      <text x={coords[0][0]} y={H - 6} fontSize="12" fill="#94a89b">
        {fmtChartDate(pts[0].date)}
      </text>
      {pts.length > 1 && (
        <text
          x={coords[coords.length - 1][0]}
          y={H - 6}
          fontSize="12"
          fill="#94a89b"
          textAnchor="end"
        >
          {fmtChartDate(last.date)}
        </text>
      )}
    </svg>
  );
}

// The Index row's speed line (Index wave, Dec 6, 2026; the
// founder's crowned preview seven): a thin pump.fun depth
// style line, soft gradient depth fill under it, no axes, no
// grid, no labels. It draws the channel's SPEED from recorded
// data only — the health series where the engine holds it,
// otherwise the top video's gains between recorded readings,
// lightly smoothed — never cumulative view totals. Every
// stretch wears its own colour: emerald where the stretch
// climbs, red where it falls; the fill and the end dot take
// the final stretch's colour. Where no honest series exists
// it draws nothing.

const SPEED_UP = "#10b981";
const SPEED_DOWN = "#ef4444";

export function speedSeriesFor(c) {
  const hs = c.healthSeries;
  if (hs && hs.length >= 2) return hs.map((v) => Number(v));
  const tvs = c.topVideoSeries;
  if (tvs && tvs.length >= 4) {
    const vals = tvs.slice(-15).map((p) => Number(p.v));
    let gains = vals.slice(1).map((v, i) => v - vals[i]);
    if (gains.length >= 6) {
      gains = gains.map((_, i) => {
        const win = gains.slice(Math.max(0, i - 1), i + 2);
        return win.reduce((a, b) => a + b, 0) / win.length;
      });
    }
    return gains;
  }
  const rv = c.recentViews || [];
  if (rv.length >= 2) return rv.map((v) => Number(v)).reverse();
  return [];
}

export function SpeedLine({ channel }) {
  const vals = speedSeriesFor(channel || {});
  if (!vals || vals.length < 2) return null;
  const W = 226;
  const H = 28;
  const inset = 3;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const pts = vals.map((v, i) => [
    (i * W) / (vals.length - 1),
    H - inset - ((v - lo) / span) * (H - inset * 2),
  ]);
  const segColors = pts
    .slice(1)
    .map((p, i) => (p[1] <= pts[i][1] ? SPEED_UP : SPEED_DOWN));
  const lastColor = segColors[segColors.length - 1];
  const line = pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ");
  const area = `${pts[0][0].toFixed(1)},${H} ${line} ${pts[pts.length - 1][0].toFixed(1)},${H}`;
  const [ex, ey] = pts[pts.length - 1];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      height={H}
      role="img"
      aria-label="Speed line: how fast this channel's numbers have been moving, stretch by stretch"
      preserveAspectRatio="none"
      className="idx-speed"
    >
      <polygon points={area} fill={lastColor} opacity="0.22" />
      {pts.slice(1).map((p, i) => (
        <line
          key={i}
          x1={pts[i][0]}
          y1={pts[i][1]}
          x2={p[0]}
          y2={p[1]}
          stroke={segColors[i]}
          strokeWidth="2"
          strokeLinecap="round"
        />
      ))}
      <circle cx={ex} cy={ey} r="3" fill={lastColor} />
    </svg>
  );
}

export default function Sparkline({
  values,
  width = 320,
  height = 72,
  label = "Views of this channel's latest videos, oldest on the left, newest on the right",
}) {
  if (!values || values.length === 0) {
    return <p className="chart-label">No recent video data yet.</p>;
  }
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const pad = 6;
  const stepX = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const points = values.map((v, i) => {
    const x = pad + i * stepX;
    const y = height - pad - ((v - min) / range) * (height - pad * 2);
    return [x, y];
  });
  const line = points.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ");
  const area = `${pad},${height - 2} ${line} ${width - pad},${height - 2}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      role="img"
      aria-label={label}
      preserveAspectRatio="none"
    >
      <polygon points={area} fill="#3ecf8e" opacity="0.14" />
      <polyline
        points={line}
        fill="none"
        stroke="#3ecf8e"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {points.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3" fill="#3ecf8e" />
      ))}
    </svg>
  );
}
