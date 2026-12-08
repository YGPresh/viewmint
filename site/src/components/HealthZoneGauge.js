// The channel page health gauge (Visual Rebuild Wave 4,
// finding 37): the banded scale of the house health component,
// with one honest change at the top. Scores above 10 no longer
// pin to the same right-edge point as every other big score:
// the Flying band's top stretch is a drawn, labelled "10+"
// zone, and the marker travels inside that zone on a log
// scale (10 at its left edge, 1,000 at its right), so 256.93
// and 123.46 stand at visibly different places, each with its
// true figure printed in the pill beside the marker. Below 10
// the marker travels its band's true range exactly as the
// standing gauge computes it: Weak 0 to 0.5 across the first
// quarter, Fair 0.5 to 1, Strong 1 to 3, Flying 3 to 10.

function wordFor(health) {
  if (health < 0.5) return "Weak";
  if (health < 1) return "Fair";
  if (health < 3) return "Strong";
  return "Flying";
}

// Percent along the track. The Flying band spans 75 to 84 for
// scores 3 to 10; the 10+ zone spans 84 to 100, wide enough
// that two different big scores stand visibly apart inside
// it (256.93 lands at 95.3, 123.46 at 92.7).
function gaugePos(health) {
  if (health <= 0) return 0;
  if (health < 0.5) return (health / 0.5) * 25;
  if (health < 1) return 25 + ((health - 0.5) / 0.5) * 25;
  if (health < 3) return 50 + ((health - 1) / 2) * 25;
  if (health < 10) return 75 + ((health - 3) / 7) * 9;
  const frac = Math.min(Math.log10(health / 10) / 2, 1);
  return 84 + frac * 16;
}

function bandIndex(health) {
  if (health < 0.5) return 0;
  if (health < 1) return 1;
  if (health < 3) return 2;
  return 3;
}

const BANDS = ["Weak", "Fair", "Strong", "Flying"];

export default function HealthZoneGauge({ health, known }) {
  const isKnown = known !== undefined ? known : typeof health === "number";
  if (!isKnown) {
    return <p className="w4-gauge-unknown">Health not counted yet</p>;
  }
  const text = health.toFixed(2);
  const label = wordFor(health);
  const pos = gaugePos(health);
  const band = bandIndex(health);
  const inZone = health >= 10;
  return (
    <div
      className="w4-gauge"
      role="img"
      aria-label={`Health ${text}, ${label}. Weak below 0.5, Fair from 0.5 to 1, Strong from 1 to 3, Flying at 3 and above. Scores above 10 stand in the labelled 10+ zone at the top of the scale, placed by their true size.`}
    >
      <div className="w4-gauge-track" aria-hidden="true">
        {BANDS.map((name, i) => (
          <span
            key={name}
            className={`w4-gauge-seg w4-gauge-seg-${i}${i === band ? " on" : ""}`}
            style={{ left: `${i * 25}%`, width: i === 3 ? "9%" : "25%" }}
          />
        ))}
        <span className={`w4-gauge-zone${inZone ? " on" : ""}`}>
          {/* Rebuild Wave 1 (Dec 6, 2026): while the needle
              stands inside the zone it struck through this
              label on the founder's phone ("310+"). The label
              stands only while the needle is elsewhere; the
              pill prints the true figure either way. */}
          {!inZone && <span className="w4-gauge-zone-label">10+</span>}
        </span>
        <span
          className="w4-gauge-marker"
          style={{ left: `calc(${pos}% - 1px)` }}
        >
          <span className={`w4-gauge-pill${pos >= 55 ? " flip" : ""}`}>{text}</span>
          <span className="w4-gauge-needle" />
        </span>
      </div>
      <div className="w4-gauge-names" aria-hidden="true">
        {BANDS.map((name, i) => (
          <span
            key={name}
            className={`w4-gauge-name${i === band ? " on" : ""}`}
            style={{ left: `${i * 25}%`, width: i === 3 ? "9%" : "25%" }}
          >
            {name}
          </span>
        ))}
      </div>
      <div className="w4-gauge-marks" aria-hidden="true">
        <span style={{ left: "0%" }}>0</span>
        <span style={{ left: "25%" }}>0.5</span>
        <span style={{ left: "50%" }}>1</span>
        <span style={{ left: "75%" }}>3</span>
        <span className={`w4-gauge-mark-zone${inZone ? " on" : ""}`} style={{ left: "84%" }}>10+ zone</span>
      </div>
    </div>
  );
}
