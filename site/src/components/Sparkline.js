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
      aria-label={`Index chart for ${name}: level ${fmtChartNum(last.value)} on the latest counted day, graduation line at 1,000`}
      className="index-chart"
    >
      <line
        x1={padL}
        x2={W - padR}
        y1={H - padB}
        y2={H - padB}
        stroke="#1e293b"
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
        fontSize="12.5"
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
        fontSize="14"
        fontWeight="700"
        fill="#e8eef4"
      >
        {fmtChartNum(last.value)}
      </text>
      <text x={coords[0][0]} y={H - 6} fontSize="12" fill="#8b98a9">
        {fmtChartDate(pts[0].date)}
      </text>
      {pts.length > 1 && (
        <text
          x={coords[coords.length - 1][0]}
          y={H - 6}
          fontSize="12"
          fill="#8b98a9"
          textAnchor="end"
        >
          {fmtChartDate(last.date)}
        </text>
      )}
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
