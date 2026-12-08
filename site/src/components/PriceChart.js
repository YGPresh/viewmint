// A clean price chart built from the test coin's real trade history
// on the Devnet chain. Each point is the price right after one trade,
// worked out by replaying every trade through the same curve maths
// the program runs. Pure SVG in the same hand as CurveChart, no chart
// library. Prices are shown per one million tokens so the numbers
// stay readable.
//
// Props:
//   points   [{ t, price }] oldest first; t is a unix time in seconds
//            and price is SOL per token

function fmtTime(t, withDate) {
  const d = new Date(t * 1000);
  const time = d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (!withDate) return time;
  const day = d.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${day}, ${time}`;
}

export default function PriceChart({ points }) {
  if (!points || points.length === 0) {
    return (
      <p className="status" style={{ margin: "18px 0" }}>
        No trades in this window yet.
      </p>
    );
  }

  const width = 680;
  const height = 250;
  const padL = 10;
  const padR = 10;
  const padT = 26;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const tMin = points[0].t;
  const tMax = points[points.length - 1].t;
  const perMillion = points.map((p) => p.price * 1000000);
  let yMin = Math.min(...perMillion);
  let yMax = Math.max(...perMillion);
  // Generous headroom above and below the line, so the price never
  // touches the top or bottom edge of the chart box. The top gets the
  // larger share because the peak is where the eye lands first.
  if (yMax - yMin <= 0) {
    const padAmt = Math.max(yMax * 0.25, 0.0001);
    yMax += padAmt;
    yMin = Math.max(yMin - padAmt, 0);
  } else {
    const range = yMax - yMin;
    yMax += range * 0.3;
    yMin = Math.max(yMin - range * 0.2, 0);
  }

  const x = (t) =>
    tMax > tMin
      ? padL + ((t - tMin) / (tMax - tMin)) * innerW
      : padL + innerW / 2;
  const y = (v) => padT + innerH - ((v - yMin) / (yMax - yMin)) * innerH;

  const pts = points.map((p, i) => [x(p.t), y(perMillion[i])]);
  const line = pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ");
  const area = `${pts[0][0].toFixed(1)},${(padT + innerH).toFixed(1)} ${line} ${pts[pts.length - 1][0].toFixed(1)},${(padT + innerH).toFixed(1)}`;

  const [lx, ly] = pts[pts.length - 1];
  const lastPerMillion = perMillion[perMillion.length - 1];
  const withDate = tMax - tMin > 86400;
  const gridFracs = [0.25, 0.5, 0.75];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      role="img"
      aria-label="Price chart from the test coin trade history"
    >
      <defs>
        <linearGradient id="price-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#34d399" stopOpacity="0.28" />
          <stop offset="1" stopColor="#34d399" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {gridFracs.map((f) => (
        <line
          key={f}
          x1={padL}
          x2={padL + innerW}
          y1={padT + innerH * f}
          y2={padT + innerH * f}
          stroke="rgba(16, 90, 70, 0.35)"
          strokeWidth="1"
          strokeDasharray="3 5"
        />
      ))}

      <polygon points={area} fill="url(#price-fill)" />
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

      <circle cx={lx} cy={ly} r="9" fill="#34d399" opacity="0.22" />
      <circle cx={lx} cy={ly} r="4.5" fill="#34d399" stroke="#04150d" strokeWidth="1.5" />
      <text
        x={padL + innerW}
        y={Math.max(ly - 12, 14)}
        fill="#f2f6f3"
        fontSize="13"
        fontWeight="700"
        textAnchor="end"
      >
        Last price · {lastPerMillion.toFixed(4)} SOL per 1M tokens
      </text>

      <text x={padL} y={16} fill="#94a89b" fontSize="12">
        {yMax.toFixed(4)} SOL per 1M
      </text>
      <text x={padL} y={height - 8} fill="#94a89b" fontSize="12">
        {fmtTime(tMin, withDate)}
      </text>
      <text
        x={padL + innerW}
        y={height - 8}
        fill="#94a89b"
        fontSize="12"
        textAnchor="end"
      >
        {fmtTime(tMax, withDate)}
      </text>
    </svg>
  );
}
