// The ONE health component (Redesign Plan v2, Movement 2,
// Ruling 4; landed in Wave 1, Dec 3, 2026). Every surface that
// shows a channel's health shows THIS component: the board rows,
// the watchlist rows and the channel page health card. One
// number, printed exactly once, leading. One plain word beside
// it. One gauge under them, in the same language everywhere:
//
//   - The gauge is banded: four equal segments in the house
//     colours, slate climbing to emerald — Weak (0 to 0.5),
//     Fair (0.5 to 1), Strong (1 to 3), Flying (3 and above) —
//     with the channel's own band lit and the rest dimmed, and
//     the join marks (0, 0.5, 1, 3, 10+) printed under the
//     track. The 1.0 join is where a channel's videos pull
//     more views than it has subscribers; the joins carry it,
//     so no separate 1.0 tick is drawn.
//   - The channel's score stands as a needle marker travelling
//     its own band's true range, exactly as the hero gauge
//     computes it (gaugePos below). A score past 10 pins the
//     needle at the end of the track while the printed number
//     keeps telling the truth, so a 25.59 and a 10.00 no longer
//     draw the same picture.
//   - The row variant drew a plain linear fill until the
//     evening of Dec 4, 2026, when Bami's screenshot caught it:
//     at 10 and above the fill saturated the whole track, so
//     every Flying channel wore the same solid green line and
//     the bar carried no score position at all. The row now
//     draws the same banded gauge as the hero, sized to the
//     row: no pill (the number already leads the row) and no
//     band names (the word beside the number names the lit
//     band), the track, needle and join marks only.
//   - The top word at 3 and above is Flying (Readability
//     Wave B, item 17, Dec 4, 2026, Bami's ruling): it was
//     Surging, a coined word no stranger owns, and the cure
//     is a familiar word, not an explanation — use words
//     people already know instead of explaining words they
//     do not. Weak, Fair and Strong stood familiar already
//     and are unchanged, as is every number.
//   - Green is earned: below 1.0 the number is slate; at 1.0
//     and above it turns emerald.
//   - No "out of 10" anywhere — not in the visible scale, not
//     in the accessible label.
//
// The gloss is the component's one explanation, so it prints
// on a page's first appearance of the component only: callers
// pass gloss={false} on later rows, and on /formats member
// rows, where the gloss lives once at the section head instead
// of repeating under every row (Fix Wave 6).
//
// The two variants are sizes of the same component, never
// different displays: variant="row" for lists, variant="hero"
// for the channel page card, where the number stands at hero
// size. The old ring gauge is retired: the number it repeated
// in its centre was the duplicate print the scans kept
// catching.
//
// An unknown health (a channel whose subscriber read failed,
// so nothing was counted) renders the plain words "Not counted
// yet" — never a zero, never an empty bar.
//
// The hero variant grew past the bar on Dec 4, 2026, under
// Bami's catch that the bar read cheap and generic and the
// words under it heavy. The hero now draws the banded gauge
// below: the four bands as four equal segments of the track,
// the channel's marker travelling its own band's true range,
// the band names and the join marks printed under the track,
// so the gauge itself teaches the scale. Under it, one human
// line turns the score into people terms, and one quiet link
// points to the recipe's one home on How It Works; the recipe
// no longer prints on the channel page. The row variant took
// the same banded gauge the same evening, after Bami's board
// screenshot showed its old linear fill saturated solid on
// every Flying channel (see the head note).

import Link from "next/link";

function wordFor(health) {
  if (health < 0.5) return "Weak";
  if (health < 1) return "Fair";
  if (health < 3) return "Strong";
  return "Flying";
}

const BANDS = ["Weak", "Fair", "Strong", "Flying"];

// The gauge scale (both variants): each band owns one equal
// quarter of the track, and inside its band the marker
// travels that band's true range, linearly — Weak runs 0 to
// 0.5 across the first quarter, Fair 0.5 to 1 across the
// second, Strong 1 to 3 across the third, Flying 3 to 10
// across the last. A score past 10 pins the marker at the
// end of the track while the printed number keeps telling
// the truth. The marks under the track (0, 0.5, 1, 3, 10+)
// print the joins, so the scale reads honestly at a glance.
function gaugePos(health) {
  if (health <= 0) return 0;
  if (health < 0.5) return (health / 0.5) * 25;
  if (health < 1) return 25 + ((health - 0.5) / 0.5) * 25;
  if (health < 3) return 50 + ((health - 1) / 2) * 25;
  if (health < 10) return 75 + ((health - 3) / 7) * 25;
  return 100;
}

function bandIndex(health) {
  if (health < 0.5) return 0;
  if (health < 1) return 1;
  if (health < 3) return 2;
  return 3;
}

export default function HealthMark({
  health,
  known,
  variant = "row",
  word = null,
  gloss = true,
}) {
  const isKnown =
    known !== undefined ? known : typeof health === "number";
  if (!isKnown) {
    return <span className="healthmark-unknown">Not counted yet</span>;
  }
  const text = health.toFixed(2);
  const label = word || wordFor(health);
  const above = health >= 1;
  if (variant === "hero") {
    const pos = gaugePos(health);
    const band = bandIndex(health);
    const per100 = Math.round(health * 100).toLocaleString("en-US");
    return (
      <span
        className={`healthmark healthmark-hero ${
          above ? "is-above" : "is-below"
        }`}
      >
        <span className="healthmark-top">
          <span className="healthmark-num num healthmark-hero-num">
            {text}
          </span>
          <span className="healthmark-word">{label}</span>
        </span>
        <span
          className="healthgauge"
          role="img"
          aria-label={`Health ${text}, ${label}. Weak below 0.5, Fair from 0.5 to 1, Strong from 1 to 3, Flying at 3 and above.`}
        >
          <span
            className="healthgauge-marker"
            style={{ left: `calc(${pos}% - 1px)` }}
            aria-hidden="true"
          >
            <span
              className={`healthgauge-pill${pos >= 50 ? " flip" : ""}`}
            >
              {text}
            </span>
            <span className="healthgauge-caret" />
            <span className="healthgauge-needle" />
          </span>
          <span className="healthgauge-track" aria-hidden="true">
            {BANDS.map((name, i) => (
              <span
                key={name}
                className={`healthgauge-seg healthgauge-seg-${i}${
                  i === band ? " on" : ""
                }`}
              />
            ))}
          </span>
          <span className="healthgauge-names" aria-hidden="true">
            {BANDS.map((name, i) => (
              <span
                key={name}
                className={`healthgauge-name${i === band ? " on" : ""}`}
              >
                {name}
              </span>
            ))}
          </span>
          <span className="healthgauge-marks" aria-hidden="true">
            <span className="healthgauge-mark m0">0</span>
            <span className="healthgauge-mark m25">0.5</span>
            <span className="healthgauge-mark m50">1</span>
            <span className="healthgauge-mark m75">3</span>
            <span className="healthgauge-mark m100">10+</span>
          </span>
        </span>
        <span className="healthmark-human">
          For every 100 subscribers, the latest videos pull about{" "}
          {per100} views.
        </span>
        <span>
          <Link href="/how-it-works#health" className="healthmark-howlink">
            How we count health
          </Link>
        </span>
      </span>
    );
  }
  // The row gauge: the hero's banded track at row size. The
  // needle travels the same gaugePos scale the hero uses; at
  // the two ends it sits flush inside the track instead of
  // centring on the edge, so it never paints outside its row.
  const pos = gaugePos(health);
  const band = bandIndex(health);
  const needleLeft =
    pos >= 100
      ? "calc(100% - 2px)"
      : pos <= 0
        ? "0px"
        : `calc(${pos}% - 1px)`;

  return (
    <span
      className={`healthmark healthmark-${variant} ${
        above ? "is-above" : "is-below"
      }`}
    >
      <span className="healthmark-top">
        <span className="healthmark-num num">{text}</span>
        <span className="healthmark-word">{label}</span>
      </span>
      <span
        className="healthrowgauge"
        role="img"
        aria-label={`Health ${text}, ${label}. Weak below 0.5, Fair from 0.5 to 1, Strong from 1 to 3, Flying at 3 and above.`}
      >
        <span className="healthrowgauge-track" aria-hidden="true">
          {BANDS.map((name, i) => (
            <span
              key={name}
              className={`healthgauge-seg healthgauge-seg-${i}${
                i === band ? " on" : ""
              }`}
            />
          ))}
        </span>
        <span
          className="healthrowgauge-needle"
          style={{ left: needleLeft }}
          aria-hidden="true"
        />
        <span className="healthrowgauge-marks" aria-hidden="true">
          <span className="healthgauge-mark m0">0</span>
          <span className="healthgauge-mark m25">0.5</span>
          <span className="healthgauge-mark m50">1</span>
          <span className="healthgauge-mark m75">3</span>
          <span className="healthgauge-mark m100">10+</span>
        </span>
      </span>
      {gloss && (
        <span className="healthmark-glossline">
          1.0 is where videos outpull subscribers
        </span>
      )}
    </span>
  );
}
