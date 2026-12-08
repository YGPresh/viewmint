// The ViewMint bonding curve, drawn as price against SOL collected.
// The curve is the standard constant product shape the program runs:
// it starts from a virtual reserve of 30 SOL against 1,030,000,000
// tokens, and the price climbs as real SOL collects in the curve,
// until graduation at 85 SOL. Prices are shown per one million tokens
// so the numbers stay readable. Pure SVG, no chart library, and it
// renders the same on the server and in the browser.
//
// Props:
//   realSol    SOL collected in the curve right now (0 for a preview)
//   price      live price per token in SOL, used for the marker
//   markerText short label that sits beside the marker dot

const V0 = 30; // starting virtual SOL reserve
const T0 = 1030000000; // starting virtual token reserve
const GOAL = 85; // graduation, in SOL collected
const K = V0 * T0;

export function curvePricePerMillion(solCollected) {
  const vSol = V0 + solCollected;
  const pricePerToken = (vSol * vSol) / K;
  return pricePerToken * 1000000;
}

export const GENESIS_PRICE_PER_MILLION = curvePricePerMillion(0);
export const GRADUATION_PRICE_PER_MILLION = curvePricePerMillion(GOAL);

export default function CurveChart({ realSol = 0, price = 0, markerText = "Current price" }) {
  const width = 680;
  const height = 250;
  const padL = 10;
  const padR = 10;
  const padT = 26;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const priceNowPerMillion = price > 0 ? price * 1000000 : curvePricePerMillion(realSol);
  const yMax = curvePricePerMillion(GOAL) * 1.08;

  const x = (sol) => padL + (sol / GOAL) * innerW;
  const y = (perMillion) => padT + innerH - (perMillion / yMax) * innerH;

  const samples = 56;
  const pts = [];
  for (let i = 0; i <= samples; i++) {
    const sol = (i / samples) * GOAL;
    pts.push([x(sol), y(curvePricePerMillion(sol))]);
  }
  const line = pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ");
  const area = `${padL},${(padT + innerH).toFixed(1)} ${line} ${(padL + innerW).toFixed(1)},${(padT + innerH).toFixed(1)}`;

  const mx = x(Math.min(Math.max(realSol, 0), GOAL));
  const my = y(priceNowPerMillion);
  const markerLabelX = mx > width - 190 ? mx - 10 : mx + 12;
  const markerAnchor = mx > width - 190 ? "end" : "start";

  const gridFracs = [0.25, 0.5, 0.75];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      role="img"
      aria-label="Bonding curve: the price climbs as SOL collects in the curve"
    >
      <defs>
        <linearGradient id="curve-fill" x1="0" y1="0" x2="0" y2="1">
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

      <polygon points={area} fill="url(#curve-fill)" />
      <polyline
        points={line}
        fill="none"
        stroke="#34d399"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      <line
        x1={mx}
        x2={mx}
        y1={my}
        y2={padT + innerH}
        stroke="#34d399"
        strokeWidth="1"
        strokeDasharray="3 4"
        opacity="0.6"
      />
      <circle cx={mx} cy={my} r="9" fill="#34d399" opacity="0.22" />
      <circle cx={mx} cy={my} r="4.5" fill="#34d399" stroke="#04150d" strokeWidth="1.5" />
      <text
        x={markerLabelX}
        y={Math.max(my - 12, 14)}
        fill="#f2f6f3"
        fontSize="13"
        fontWeight="700"
        textAnchor={markerAnchor}
      >
        {markerText} · {priceNowPerMillion.toFixed(4)} SOL per 1M tokens
      </text>

      <text x={padL} y={height - 8} fill="#94a89b" fontSize="12">
        0 SOL collected
      </text>
      <text
        x={padL + innerW}
        y={height - 8}
        fill="#94a89b"
        fontSize="12"
        textAnchor="end"
      >
        85 SOL · Grows up
      </text>
      <text x={padL} y={16} fill="#94a89b" fontSize="12">
        Price climbs as SOL collects in the curve
      </text>
    </svg>
  );
}
