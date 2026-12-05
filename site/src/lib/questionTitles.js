// The market question's video titles, split out of the stored
// question by the market's own data (Dec 5, Bami's ruling).
// A market question is one long sentence, and the titles of
// the videos it asks about stood buried in the same plain
// colour as the grammar around them, so a stranger had to
// read the whole wall to find the two fighters. Wherever the
// question renders whole, each video title now carries its
// own side's colour, so the eye catches the titles first and
// the rest of the sentence becomes grammar it can skim.
//
// The split never guesses at the sentence: a title is marked
// only where the market's own stored title stands verbatim
// inside its stored question. A question carrying no stored
// title inside it (a basket's, an upload count's, the W2
// race whose question names no titles) comes back as one
// plain segment and renders exactly as before.
//
// The pairing: YES backs the first named side on every
// market. On a head to head, YES is the first channel's
// video gaining more; on a line market, YES is this video
// reaching its line. So side A's title wears the YES family
// colour and side B's title the NO family colour, the same
// two families the price pills, the split segments and the
// trade buttons already wear: emerald for YES, red for NO.
export const TITLE_TONE_COLORS = { a: "#34d399", b: "#f87171" };

export function titleSegments(m) {
  const question = m && m.question ? String(m.question) : "";
  if (!question) return [];
  const marks = [];
  if (m.kind === "headtohead") {
    if (m.videoTitleA) marks.push({ title: m.videoTitleA, tone: "a" });
    if (m.videoTitleB) marks.push({ title: m.videoTitleB, tone: "b" });
  } else if (m.videoTitle) {
    marks.push({ title: m.videoTitle, tone: "a" });
  }
  const hits = [];
  for (const mark of marks) {
    const at = question.indexOf(mark.title);
    if (at >= 0) {
      hits.push({ from: at, to: at + mark.title.length, tone: mark.tone });
    }
  }
  hits.sort((x, y) => x.from - y.from);
  const segments = [];
  let cursor = 0;
  for (const hit of hits) {
    if (hit.from < cursor) continue;
    if (hit.from > cursor) {
      segments.push({ text: question.slice(cursor, hit.from), tone: null });
    }
    segments.push({ text: question.slice(hit.from, hit.to), tone: hit.tone });
    cursor = hit.to;
  }
  if (cursor < question.length) {
    segments.push({ text: question.slice(cursor), tone: null });
  }
  return segments.length ? segments : [{ text: question, tone: null }];
}
