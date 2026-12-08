import { notFound, permanentRedirect } from "next/navigation";
import data from "../../../data/channels.json";

// The shared channel address (Dec 5, 2026, visual upgrade
// round): channel links shared outside the app carry the
// channel's name as a slug, /channels/dr-insanity, while the
// channel's own page stands at /channel/<id>. Every shared
// link 404ed on a direct load, because no route answered to
// the slug form. This route does: it reads the slug the way
// the share links write it (the channel's name, lowered, its
// spaces turned to hyphens, every other mark dropped) and
// sends the visitor on to the channel's own page, for good.
// A slug that names no channel on the board is a true 404.

function slugOf(name) {
  return (name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default function ChannelSlugPage({ params }) {
  const wanted = slugOf(decodeURIComponent(params.slug || ""));
  const channels = (data && data.channels) || [];
  const hit = channels.find((c) => slugOf(c.name) === wanted);
  if (!hit) notFound();
  permanentRedirect(`/channel/${hit.channelId}`);
}
