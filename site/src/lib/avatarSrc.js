// Right sizing for channel avatars (performance pass, Dec 4,
// 2026). The published avatar URLs arrive from YouTube's image
// host carrying a 176px rendition, and every avatar slot on the
// site is 64px or smaller, so phones were downloading a 176px
// file (about 13.7KB measured) to paint a picture as small as
// 20px. The host serves the same picture at any size named in
// the URL, so this helper asks for twice the slot's CSS size
// (sharp on retina screens) and never more than the original
// 176. URLs that are not YouTube host URLs, or carry no size
// token, pass through untouched.

export function sizedAvatar(url, size) {
  if (!url || typeof url !== "string") return url;
  const px = Math.min(176, Math.max(48, Math.round((size || 40) * 2)));
  return url.replace(
    /(yt3\.googleusercontent\.com\/[^"?]+?=s)\d+/,
    `$1${px}`
  );
}
