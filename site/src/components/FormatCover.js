import { Glyph, formatMotif } from "./FormatIcon";
import ChannelAvatar from "./ChannelAvatar";

// The format cover: designed art that belongs to the format itself,
// never a member channel's video. One system across every format:
// a deep panel ground with a fine diagonal grain, an emerald
// colourway with the format's own accent, its bold motif drawn
// large inside a ring on the right, and a faint ghost of the same
// motif bleeding off the bottom left corner. Pure SVG, so it stays
// crisp at card size and at banner size.
//
// Since Wave 5 (Redesign Plan v2, Ruling 6) a cover can also be
// DATA-DRAWN: when the caller passes the format's members, the
// cover carries the top members' real avatars along its bottom
// edge, a disc for the members beyond them, and the format's real
// combined views as a drawn figure at the top — the cover is built
// from the same published data the page reads, so it updates when
// the data does and can never go stale or look like stock. Callers
// that pass no members (the /coins feature page) keep the plain
// motif cover exactly as before.
//
// Every stroke stays inside the viewBox, and the whole artwork is
// clipped to it besides. Phone browsers that size a page by the
// widest geometry on it (Safari's shrink to fit) were counting the
// old diagonal lines, which ran past the right edge of the box,
// and squeezing every page that carries a cover. The grain below
// is drawn as segments that begin and end inside the box, which
// reads identically on screen.

// The diagonal grain: 45 degree lines rising to the right, spaced
// 34 units apart along the bottom edge, each one trimmed to the
// panel edges so no endpoint ever leaves the viewBox.
const DIAGONALS = [];
for (let k = -136; k < 400; k += 34) {
  const x1 = Math.max(k, 0);
  const y1 = 148 - (x1 - k);
  const x2 = k + 148 <= 400 ? k + 148 : 400;
  const y2 = 148 - (x2 - k);
  DIAGONALS.push(`M${x1} ${y1} L${x2} ${y2}`);
}

export default function FormatCover({
  slug,
  name,
  label,
  kind,
  title = false,
  className = "",
  members = null,
  memberTotal = 0,
  figure = null,
  figureLabel = null,
  variant = "",
}) {
  const { key, accent } = formatMotif({ slug, name, label, kind });
  const faces = (members || []).slice(0, 5);
  const extra = Math.max(0, (memberTotal || faces.length) - faces.length);
  const dataDrawn = faces.length > 0;
  // The card variant (the Formats rail card): the cover carries
  // only the combined views figure, the motif medallion steps
  // well back, and the name and the member faces live in the
  // card body below, each on its own line, never on the art.
  const calm = variant === "card";
  return (
    <div className={`format-cover ${className}`} aria-hidden={title ? undefined : "true"}>
      <svg
        viewBox="0 0 400 148"
        preserveAspectRatio="xMidYMid slice"
        style={{ overflow: "hidden" }}
        role={title ? "img" : undefined}
        aria-label={title ? `${name} format cover` : undefined}
      >
        <defs>
          <linearGradient id="covg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#10161e" />
            <stop offset="1" stopColor="#070a0e" />
          </linearGradient>
          <clipPath id="covclip">
            <rect width="400" height="148" />
          </clipPath>
        </defs>
        <rect width="400" height="148" fill="url(#covg)" />
        <g clipPath="url(#covclip)">
          <g stroke="#1e293b" strokeWidth="1" opacity="0.5">
            {DIAGONALS.map((d) => (
              <path key={d} d={d} />
            ))}
          </g>
          <circle
            cx="316"
            cy="74"
            r={calm ? 38 : 66}
            fill={accent}
            opacity={calm ? 0.08 : 0.13}
          />
          <g transform="translate(-30,62) scale(2.7)" opacity="0.055">
            <Glyph k={key} accent="#e8eef4" />
          </g>
          <circle
            cx="316"
            cy="74"
            r={calm ? 30 : 53}
            fill="none"
            stroke={accent}
            strokeWidth="1.5"
            opacity={calm ? 0.28 : 0.4}
          />
          <g
            transform={
              calm ? "translate(293,51) scale(0.72)" : "translate(268,26) scale(1.5)"
            }
          >
            <Glyph k={key} accent={accent} />
          </g>
        </g>
      </svg>
      {title && <span className="format-cover-title">{name}</span>}
      {figure && (
        <span className="format-cover-figure">
          <b className="num">{figure}</b>
          {figureLabel && <small>{figureLabel}</small>}
        </span>
      )}
      {dataDrawn && (
        <span className="format-cover-members" aria-hidden="true">
          {faces.map((m) => (
            <ChannelAvatar
              key={m.channel_id}
              src={m.avatarUrl}
              name={m.name}
              size={30}
            />
          ))}
          {extra > 0 && (
            <span className="format-cover-more num">+{extra}</span>
          )}
        </span>
      )}
    </div>
  );
}
