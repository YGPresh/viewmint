import data from "../../data/channels.json";
import { allFormats } from "../../lib/formats";
import SiteHead, { SiteFoot } from "../../components/SiteHead";
import ClaimFlow from "../../components/ClaimFlow";
import SurfaceCoach from "../../components/SurfaceCoach";

export const metadata = {
  title: "Claim a coin · ViewMint",
  description:
    "Own a channel on ViewMint, or created a format in a basket? Prove it, accept the Creator Terms, and your claim goes to review.",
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
    <main className="wrap">
      <SiteHead active="claim" />

      <h1 className="section-title">Claim a coin</h1>
      <p className="section-sub">
        Is this your channel? Or is this a format you created?
        Show it is yours, agree to the creator rules, and we will
        check it. Then the creator money can reach you.
      </p>

      <ClaimFlow channels={channels} formats={formats} />

      <SurfaceCoach surface="claim" />

      <p className="note">
        The full rules are in Part B of the terms page, and the
        checkbox on this page accepts them.
      </p>

      <SiteFoot />
    </main>
  );
}
