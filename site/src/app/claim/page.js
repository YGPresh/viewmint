import data from "../../data/channels.json";
import { allFormats } from "../../lib/formats";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import ClaimFlow from "../../components/ClaimFlow";
import "../leap-w5a.css";

export const metadata = {
  title: "Claim a coin · ViewMint",
  description:
    "Own a channel on ViewMint, or created a format that a group of channels now runs? Prove it, accept the Creator Terms, and your claim goes to review.",
};

// The claim search runs over what the site already publishes: the
// tracked channels and every format, baskets and groups alike. The
// client gets a trimmed list; the record endpoint checks the
// target against the same published data again.
function claimData() {
  const channels = (data.channels || []).map((c) => ({
    channelId: c.channelId,
    name: c.name,
    avatarUrl: c.avatarUrl || null,
    subscribers: c.subscribers ?? null,
    viewsPerDay: c.movement?.gain24h ?? c.avgViews ?? null,
  }));
  const formats = allFormats(data).map((f) => ({
    slug: f.slug,
    name: f.name,
    label: f.label,
    kind: f.kind,
    stage: f.stage,
    channelCount: f.channel_count,
    hasCoin: !!f.coin,
  }));
  return { channels, formats };
}

export default function ClaimPage() {
  const { channels, formats } = claimData();
  return (
    <main className="wrap w5a">
      <SiteHead active="claim" />

      <ClaimFlow channels={channels} formats={formats} />

      <p className="note">
        The full rules are in Part B of the terms page, and the
        checkbox on this page accepts them.
      </p>

      <SiteFoot />
    </main>
  );
}
