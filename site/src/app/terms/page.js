import SiteHead, { SiteFoot } from "../../components/SiteHead";

// The public terms page: the short summary in plain words. The
// full binding terms are shown and agreed inside the app, when a
// user connects a wallet and trades and when a creator claims;
// the full text also stands in the prepared draft, and the live
// phase opens only after counsel review, as the draft records.

export const metadata = {
  title: "Terms · ViewMint",
  description:
    "The ViewMint terms in plain words: what the market is, the fees stated plainly, and the risk section in full.",
};

function Section({ title, children }) {
  return (
    <section className="terms-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export default function TermsPage() {
  return (
    <main className="wrap">
      <SiteHead active="" />

      <h1 className="section-title">ViewMint terms</h1>
      <p className="section-sub">
        Plain words on purpose. This page is the short public
        summary. The full binding terms are shown and agreed inside
        the app when you connect a wallet and trade, and when a
        creator claims. Part A is the summary for everyone who
        trades. Part B is the summary for creators.
      </p>

      <div className="guide terms-doc">
      <h2 className="section-title" style={{ fontSize: 22 }}>
        Part A: User terms
      </h2>

      <Section title="A1. What ViewMint is">
        <p>
          ViewMint is a market where digital coins bound to YouTube
          channels and to content formats can be bought and sold.
          ViewMint provides the market software, the data on each
          coin's page, and the trading engine. ViewMint is not a bank,
          not an investment adviser, and not a broker. Nothing on
          ViewMint is financial advice.
        </p>
      </Section>

      <Section title="A2. The two phases: test and live">
        <p>
          ViewMint runs in two phases, and the site will always say
          clearly which phase you are in.
        </p>
        <ul>
          <li>
            <b>Test phase.</b> Trading runs on a public test network
            (Solana Devnet) with test tokens that have no monetary
            value. Nothing bought, sold or earned in the test phase can
            be withdrawn as money, and no test balance creates any
            claim in the live phase.
          </li>
          <li>
            <b>Live phase.</b> Trading runs on the Solana main network
            with real SOL. The risk terms in A8 apply in full from the
            moment the live phase opens.
          </li>
        </ul>
      </Section>

      <Section title="A3. Your wallet, your keys">
        <p>
          You trade from your own wallet. ViewMint never takes custody
          of your funds and never holds your private keys or recovery
          phrase. If you lose your keys, ViewMint cannot recover your
          wallet or your coins. Anyone with your keys controls your
          wallet; keep them private.
        </p>
      </Section>

      <Section title="A4. How trading works">
        <p>
          When you buy a coin its price rises; when you sell, its
          price falls. There is no guarantee that another person
          will trade with you, and no guarantee of any price at any
          time.
        </p>
        <p>
          <b>Views never set the price.</b> The view counts and other
          numbers on a coin's page are information. Prices are set
          only by buying and selling.
        </p>
      </Section>

      <Section title="A5. Fees, stated plainly">
        <p>
          ViewMint has two trading roads, and each road carries
          its own fee. The coin fee is stated here on the coin
          road, and the Predict fee on the Predict road, so
          neither description stands in for the other.
        </p>
        <p>
          Every coin trade carries a fee of 2 percent of the trade,
          charged inside the trade:
        </p>
        <ul>
          <li>
            1 percent goes to the creator of the channel or, for a
            format coin, to the locked Format Contributors Pool
            described in B4.
          </li>
          <li>1 percent goes to ViewMint.</li>
        </ul>
        <p>
          Every buy and sell on Predict carries a fee of 2 percent
          on the USDC side of the trade: 1 percent goes to the
          market creator, and 1 percent goes to the sponsor
          protocol DAO. ViewMint takes no part of the Predict fee.
        </p>
        <p>
          Network transaction fees charged by the Solana network are
          separate and are paid by you. Fees are not refundable.
        </p>
      </Section>

      <Section title="A6. Predict markets">
        <p>
          Predict markets ask one question about a channel or a
          video. They run in the test phase with test money, and
          no real money trades on them. ViewMint's own engine
          counts the views, and the count recorded at a market's
          deadline settles it. If that count is missing, the first
          count after the deadline settles it. A price on a market
          is only what people think. It is not a promise.
        </p>
      </Section>

      <Section title="A7. The data on coin pages">
        <p>
          Coin pages show measurements collected by ViewMint's own
          engine from public YouTube data: subscriber counts, view
          counts, averages and changes over time. The engine measures
          on a schedule, so figures can lag the present moment, and
          public source data can contain errors. Data is provided for
          information only and is not a promise about a channel's
          future.
        </p>
      </Section>

      <Section title="A8. Risk: read this before you trade">
        <ul>
          <li>
            <b>You can lose money.</b> Coin prices are set by trading
            and can fall quickly, including to near zero. Never trade
            with money you cannot afford to lose.
          </li>
          <li>
            <b>Nothing here is a promise of profit.</b> No page, post,
            message or person speaking for ViewMint promises that any
            coin will rise, that any channel will grow, or that trading
            will earn you anything.
          </li>
          <li>
            <b>Past numbers are not the future.</b> A channel's measured
            history does not guarantee its future views or its coin's
            future price.
          </li>
          <li>
            <b>Smart contracts carry risk.</b> The trading engine is
            software. Despite testing and review, software can contain
            faults, and networks can fail or be attacked.
          </li>
          <li>
            <b>You are responsible for your own decisions and your own
            taxes.</b> ViewMint does not advise you, and does not report
            or pay taxes on your behalf.
          </li>
        </ul>
      </Section>

      <Section title="A9. Fair use of the market">
        <p>
          You must not manipulate prices, trade with yourself through
          multiple wallets to fake activity, use the platform to
          launder money, or break the law of your country while using
          ViewMint. ViewMint may restrict any wallet that does these
          things, to the extent the software allows, and may remove a
          coin page where a listing was obtained by deception.
        </p>
      </Section>

      <Section title="A10. Availability and changes">
        <p>
          ViewMint may change, pause or close the market or any part
          of it, and may update these terms. Material changes to fee
          rates will be announced on the site before they take effect
          for new trades. Coins you hold remain in your own wallet
          regardless of what happens to the site.
        </p>
      </Section>

      <h2
        className="section-title"
        id="part-b"
        style={{ fontSize: 22, marginTop: 40 }}
      >
        Part B: Creator terms
      </h2>

      <Section title="B1. Who can claim">
        <p>
          A channel's coin page can be claimed by the person or entity
          that owns and controls that YouTube channel. To claim, you
          must prove control of the channel by the verification method
          ViewMint specifies at the time (for example, a code placed
          in the channel's About section, or a message from the
          channel's own public business address). ViewMint may refuse
          a claim where ownership is disputed or the proof is not
          clean.
        </p>
      </Section>

      <Section title="B2. What claiming means">
        <p>
          Claiming links your wallet to your channel coin page and
          names you as its creator. From that moment you receive the creator
          fees in B3. Claiming does not transfer any ownership of your
          channel or your videos to ViewMint, and it does not give
          ViewMint any right over your content. It also does not make
          you an employee, agent or partner of ViewMint in the legal
          sense.
        </p>
      </Section>

      <Section title="B3. Your creator fees">
        <p>
          You receive 1 percent of every trade in your channel's coin,
          paid in SOL at the moment of the trade, to the wallet linked
          to your claim. Fee income depends entirely on how much your
          coin is traded. <b>No amount of fee income is promised,
          estimated or guaranteed.</b> A coin nobody trades pays no
          fees.
        </p>
      </Section>

      <Section title="B4. Format coins and the contributors pool">
        <p>Format coins are different, and the difference is deliberate.</p>
        <ul>
          <li>
            A format coin is bound to a group of channels that all make
            the same kind of video. It is created from public data and does not
            need any single creator's permission, because no single
            channel owns a format.
          </li>
          <li>
            The 1 percent creator fee on a format coin does not go to
            any channel in the group. It builds up in a locked{" "}
            <b>Format Contributors Pool</b> wallet attached to that
            format coin.
          </li>
          <li>
            No single creator can claim a whole format pool alone,
            however strong their proof of having published the format
            first. A format is carried by every channel that runs it,
            so its pool belongs to its contributors together, never
            to one claimant.
          </li>
          <li>
            The pool stays locked until a published contributor split
            rule is in place. That rule arrives after December 8,
            2026, and any distribution from a format pool happens
            only under it. Until then the pool is not house revenue
            and ViewMint will not spend it.
          </li>
          <li>
            Channel coins are not affected by this section: a channel
            coin's creator fee pays the channel's solo owner once
            their claim is granted.
          </li>
        </ul>
      </Section>

      <Section title="B5. Creator duties">
        <p>By claiming, you agree:</p>
        <ul>
          <li>
            Not to trade your own coin through other wallets to fake
            volume or move the price, and not to ask others to do so
            for you.
          </li>
          <li>
            Not to promote your coin with claims of profit, safety or
            guaranteed growth, and not to present ViewMint data as a
            promise.
          </li>
          <li>
            That ViewMint may show your channel's public data on the
            coin page whether or not you claim, since the data is
            public measurement, and that claiming is how you attach
            your wallet and fees to it.
          </li>
        </ul>
      </Section>

      <Section title="B6. Ending a claim">
        <p>
          You may end your claim by written notice. Fees already paid
          are final. ViewMint may end a claim where the duties in B5
          were broken, with the reasons recorded.
        </p>
      </Section>

      <p className="note">
        Test phase terms, December 2026. The live phase opens only
        after our lawyers have finished reviewing these terms.
      </p>
      </div>

      <SiteFoot />
    </main>
  );
}
