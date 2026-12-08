// One bold filled mark per format. Every glyph is drawn as solid
// shapes with real weight, never thin outline work, in one emerald
// family colourway with a single accent colour per format. The same
// glyphs power the format cover art, so a format looks like itself
// at 24px, at 64px and across a full banner. Ground coloured cuts
// (#0a0f14) carve the detail out of the filled shapes.

const GROUND = "#0a0f14";
const EMERALD = "#34d399";
const EMERALD_DEEP = "#10b981";
const AMBER = "#fbbf24";
const RED = "#f87171";

const STAGE_DOT = {
  wave: "#34d399",
  spread: "#10b981",
  climb: "#059669",
  spark: "#fbbf24",
  forming: "#3d5069",
};

export function glyphKey({ slug, name, label, kind }) {
  const text = `${label || ""} ${name || ""}`.toLowerCase();
  if (slug === "documentary-story") return "film";
  if (slug === "the-story-of") return "book";
  if (text.includes("full story") || text.includes("timeline")) return "timeline";
  if (text.includes("documentary")) return "tag";
  if (text.includes("story of") || text.includes("life of")) return "bookmark";
  if (text.includes("i tried") || text.includes("experiment")) return "flask";
  if (text.includes("versus")) return "versus";
  if (text.includes("transformation")) return "transform";
  if (text.includes("what happened")) return "rewind";
  if (text.includes("explained")) return "bulb";
  if (text.includes("numbered")) return "numbered";
  if (text.includes("the last") || text.includes("the only")) return "flag";
  if (text.includes("question title")) return "bubble";
  if (text.includes("why")) return kind === "skeleton" ? "whyLines" : "why";
  if (text.includes("how")) return kind === "skeleton" ? "gearLines" : "gear";
  if (text.includes("#") || text.includes("true")) return "hash";
  if (kind === "skeleton") return "lines";
  if (kind === "basket") return "stack";
  return "tiles";
}

const ACCENTS = {
  film: AMBER,
  book: EMERALD,
  bookmark: EMERALD,
  tag: AMBER,
  timeline: EMERALD,
  flask: AMBER,
  versus: RED,
  transform: EMERALD,
  rewind: EMERALD,
  bulb: AMBER,
  numbered: EMERALD,
  flag: AMBER,
  bubble: EMERALD,
  why: AMBER,
  whyLines: AMBER,
  gear: EMERALD,
  gearLines: EMERALD,
  hash: EMERALD,
  lines: EMERALD,
  stack: EMERALD_DEEP,
  tiles: EMERALD,
};

export function formatMotif(format) {
  const key = glyphKey(format);
  return { key, accent: ACCENTS[key] || EMERALD };
}

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export function Glyph({ k, accent }) {
  const a = accent || EMERALD;
  switch (k) {
    case "film":
      return (
        <g>
          <rect x="13" y="11" width="38" height="42" rx="5" fill={a} />
          {[17.5, 25.5, 33.5, 41.5].map((y) => (
            <g key={y} fill={GROUND}>
              <rect x="17.4" y={y} width="3.8" height="5" rx="1.2" />
              <rect x="42.8" y={y} width="3.8" height="5" rx="1.2" />
            </g>
          ))}
          <path d="M28.5 24 L41 32 L28.5 40 Z" fill={GROUND} />
        </g>
      );
    case "book":
      return (
        <g>
          <path
            d="M32 20.5 C27.5 15.8 20.5 14.8 14 16.8 V46.5 C20.5 44.5 27.5 45.4 32 49.7 C36.5 45.4 43.5 44.5 50 46.5 V16.8 C43.5 14.8 36.5 15.8 32 20.5 Z"
            fill={a}
          />
          <path d="M32 20.5 V49.7" stroke={GROUND} strokeWidth="2.6" />
          <path
            d="M19.5 24.5 H26.5 M19.5 30.5 H26.5 M37.5 24.5 H44.5 M37.5 30.5 H44.5"
            stroke={GROUND}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>
      );
    case "bookmark":
      return (
        <g>
          <path d="M19 10.5 H45 V53 L32 45.2 L19 53 Z" fill={a} />
          <path
            d="M25.5 20.5 H38.5 M25.5 27.5 H38.5"
            stroke={GROUND}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </g>
      );
    case "tag":
      return (
        <g>
          <path d="M13.5 13.5 H31 L50.5 33 L33 50.5 L13.5 31 Z" fill={a} />
          <circle cx="22.5" cy="22.5" r="3.4" fill={GROUND} />
          <path d="M29.5 33 L39.5 37.8 L29.5 42.6 Z" fill={GROUND} />
        </g>
      );
    case "timeline":
      return (
        <g>
          <rect x="44.6" y="12.5" width="3.8" height="25" fill={a} />
          <path d="M48.4 13 L59 17.4 L48.4 22.2 Z" fill={AMBER} />
          <rect x="10" y="38.6" width="44" height="5" rx="2.5" fill={a} />
          {[18, 32, 46].map((x) => (
            <g key={x}>
              <circle cx={x} cy="41.1" r="5.6" fill={a} />
              <circle cx={x} cy="41.1" r="2.1" fill={GROUND} />
            </g>
          ))}
        </g>
      );
    case "flask":
      return (
        <g>
          <path
            d="M27.5 10.5 H36.5 V14.2 H33.8 V23.6 L45.2 44.4 A4.6 4.6 0 0 1 41.2 51.5 H22.8 A4.6 4.6 0 0 1 18.8 44.4 L30.2 23.6 V14.2 H27.5 Z"
            fill={a}
          />
          <path d="M23.6 37.5 H40.4" stroke={GROUND} strokeWidth="2.8" />
          <circle cx="28.5" cy="43.8" r="1.9" fill={GROUND} />
          <circle cx="35.2" cy="41.6" r="1.4" fill={GROUND} />
        </g>
      );
    case "why":
      return (
        <text
          x="32"
          y="48"
          textAnchor="middle"
          fontSize="47"
          fontWeight="900"
          fill={a}
          fontFamily={FONT}
        >
          ?
        </text>
      );
    case "whyLines":
      return (
        <g>
          <text
            x="19"
            y="44"
            textAnchor="middle"
            fontSize="36"
            fontWeight="900"
            fill={a}
            fontFamily={FONT}
          >
            ?
          </text>
          <rect x="33" y="17.5" width="18" height="4.8" rx="2.4" fill={a} />
          <rect x="33" y="26.5" width="18" height="4.8" rx="2.4" fill={a} />
          <rect x="33" y="35.5" width="18" height="4.8" rx="2.4" fill={a} />
          <rect x="33" y="44.5" width="11" height="4.8" rx="2.4" fill={a} />
        </g>
      );
    case "gear":
      return (
        <g fill={a}>
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <rect
              key={deg}
              x="29.5"
              y="11"
              width="5"
              height="9.5"
              rx="1.8"
              transform={`rotate(${deg} 32 32)`}
            />
          ))}
          <circle cx="32" cy="32" r="10.6" />
          <circle cx="32" cy="32" r="4.3" fill={GROUND} />
        </g>
      );
    case "gearLines":
      return (
        <g>
          <g fill={a}>
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <rect
                key={deg}
                x="20.9"
                y="16"
                width="4.2"
                height="8"
                rx="1.6"
                transform={`rotate(${deg} 23 32)`}
              />
            ))}
            <circle cx="23" cy="32" r="8.6" />
            <circle cx="23" cy="32" r="3.4" fill={GROUND} />
          </g>
          <rect x="37" y="19.8" width="15" height="4.6" rx="2.3" fill={a} />
          <rect x="37" y="29.7" width="15" height="4.6" rx="2.3" fill={a} />
          <rect x="37" y="39.6" width="9" height="4.6" rx="2.3" fill={a} />
        </g>
      );
    case "bubble":
      return (
        <g>
          <rect x="13" y="12.5" width="38" height="26.5" rx="7" fill={a} />
          <path d="M23 39 L23 49.5 L34 39 Z" fill={a} />
          <text
            x="32"
            y="34.5"
            textAnchor="middle"
            fontSize="25"
            fontWeight="900"
            fill={GROUND}
            fontFamily={FONT}
          >
            ?
          </text>
        </g>
      );
    case "versus":
      return (
        <g>
          <path d="M10 18.5 L24.5 32 L10 45.5 L17.5 45.5 L32 32 L17.5 18.5 Z" fill={a} />
          <path d="M54 18.5 L39.5 32 L54 45.5 L46.5 45.5 L32 32 L46.5 18.5 Z" fill={RED} />
        </g>
      );
    case "transform":
      return (
        <g>
          <circle cx="16.5" cy="45.5" r="5.2" fill={a} />
          <circle cx="47" cy="18" r="7.6" fill={a} />
          <path
            d="M21.5 40.5 C28 35 33.5 30 40 24"
            fill="none"
            stroke={a}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path d="M33.8 22.4 L42.2 21.2 L40.4 29.6 Z" fill={a} />
        </g>
      );
    case "flag":
      return (
        <g>
          <rect x="23.4" y="10.5" width="4.6" height="41" rx="2.2" fill={a} />
          <rect x="13.5" y="49.3" width="24" height="4.6" rx="2.3" fill={a} />
          <path d="M28 12.5 L47 16.9 L28 23.8 Z" fill={AMBER} />
          <circle cx="44.5" cy="43" r="3.5" fill={a} />
        </g>
      );
    case "hash":
      return (
        <g fill={a}>
          <path d="M26.5 11 L23 53 H29.4 L32.9 11 Z" />
          <path d="M39.5 11 L36 53 H42.4 L45.9 11 Z" />
          <rect x="12.5" y="24.3" width="39" height="5.8" rx="2" />
          <rect x="11" y="36.8" width="39" height="5.8" rx="2" />
        </g>
      );
    case "rewind":
      return (
        <g>
          <path
            d="M14.5 17 A16 16 0 0 1 29 11.4"
            fill="none"
            stroke={a}
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path d="M30.2 5.4 L30.4 12.2 L23.8 10.8 Z" fill={a} />
          <circle cx="33" cy="36.5" r="14.6" fill={a} />
          <path
            d="M33 28.5 V36.5 L39.2 40.2"
            fill="none"
            stroke={GROUND}
            strokeWidth="3.6"
            strokeLinecap="round"
          />
        </g>
      );
    case "bulb":
      return (
        <g fill={a}>
          <circle cx="32" cy="27.5" r="11.2" />
          <rect x="25.8" y="41" width="12.4" height="4" rx="2" />
          <rect x="27.5" y="47.2" width="9" height="4" rx="2" />
          <path
            d="M15 14.5 L18.8 18.3 M49 14.5 L45.2 18.3"
            stroke={a}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      );
    case "numbered":
      return (
        <g fill={a}>
          {[19, 32, 45].map((y) => (
            <circle key={y} cx="17" cy={y} r="3.2" />
          ))}
          <rect x="26" y="16.6" width="24" height="4.9" rx="2.45" />
          <rect x="26" y="29.6" width="24" height="4.9" rx="2.45" />
          <rect x="26" y="42.6" width="15" height="4.9" rx="2.45" />
        </g>
      );
    case "lines":
      return (
        <g fill={a}>
          <rect x="13.5" y="18.3" width="37" height="6.6" rx="3.3" />
          <rect x="13.5" y="28.7" width="26" height="6.6" rx="3.3" />
          <rect x="13.5" y="39.1" width="32" height="6.6" rx="3.3" />
        </g>
      );
    case "stack":
      return (
        <g>
          <path d="M32 11.5 L53 20.8 L32 26.5 L11 20.8 Z" fill={a} />
          <path d="M11 30.5 L32 38.8 L53 30.5 V36 L32 44.3 L11 36 Z" fill={a} opacity="0.62" />
          <path d="M11 41.5 L32 49.8 L53 41.5 V47 L32 55.3 L11 47 Z" fill={a} opacity="0.36" />
        </g>
      );
    default:
      return (
        <g fill={a}>
          <rect x="15" y="15" width="14" height="14" rx="3.5" />
          <rect x="35" y="15" width="14" height="14" rx="3.5" opacity="0.65" />
          <rect x="15" y="35" width="14" height="14" rx="3.5" opacity="0.65" />
          <rect x="35" y="35" width="14" height="14" rx="3.5" opacity="0.4" />
        </g>
      );
  }
}

export default function FormatIcon({ slug, name, label, kind, stage, size = 52 }) {
  const { key, accent } = formatMotif({ slug, name, label, kind });
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label={`${name} format icon`}
      style={{ flex: "none", borderRadius: Math.max(10, Math.round(size * 0.22)), display: "block" }}
    >
      <rect x="1" y="1" width="62" height="62" rx="14" fill="#152420" />
      <circle cx="50" cy="10" r="27" fill={accent} opacity="0.15" />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="14"
        fill="none"
        stroke="#1e293b"
        strokeWidth="1.5"
      />
      <Glyph k={key} accent={accent} />
      <circle
        cx="54.5"
        cy="54.5"
        r="3.4"
        fill={STAGE_DOT[stage] || "#3d5069"}
        stroke="#152420"
        strokeWidth="1.6"
      />
    </svg>
  );
}
