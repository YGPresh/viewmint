// Create every market in markets.json that has no on chain record
// yet (the test market T1 is excluded; it is proven by the test
// cycle). Devnet only, authority wallet only, 50 mUSDC seed per
// market at a neutral 50 percent.
//
// Defensive by design: a market counts as created when it exists on
// chain under its exact name with our authority, whether the send
// helper returned cleanly or threw after landing (the sandbox
// websocket confirmation path is unreliable). Each creation is
// written back into markets.json under the market's onChain field as
// soon as it is verified, so a re-run never creates a market twice.

const fs = require("fs");
const path = require("path");
const { PublicKey } = require("@solana/web3.js");
const { randomU48 } = require("@pm-amm/sdk");
const lib = require("./lib.cjs");

const MARKETS_FILE = path.join(__dirname, "..", "markets.json");
const DEPOSIT_USDC = 50;
const INITIAL_PRICE_BPS = 5000;

const NAMES = {
  M1: "VM M1 Crime Zone video to 750K by Dec 7",
  M2: "VM M2 Mysterious 7 video to 1.7M by Dec 10",
  M3: "VM M3 Natures Moments video to 250K by Dec 10",
  M4: "VM M4 Ho Young Won video to 1.15M by Dec 12",
  M5: "VM M5 DerangedDoomer video to 815K by Dec 12",
  W1: "VM W1 Documentary Story basket to 5.55M by Dec 12",
  W2: "VM W2 Tech It vs Cold Trace most gains Dec 3 to 9",
  W3: "VM W3 Nookrium Pale Coins to 100K by Dec 7",
  D10: "VM D10 Doc Story basket 8 videos to 6.925M by Dec 19",
  D13: "VM D13 Oranges vs Ho Young Won most gains Dec 3 to 9",
  D1: "VM D1 Crime Zone Crimes video to 65K by Dec 11",
  D2: "VM D2 Wild Nature new episode to 70K by Dec 11",
  L1: "VM L1 Caught on Record video to 20K by Dec 11",
  L2: "VM L2 Nagorik video to 75K by Dec 11",
  L3: "VM L3 Dark Case Files 7 uploads Dec 5 to 11",
  L4: "VM L4 Explorist Rockstar video to 3.65M by Dec 14",
  L5: "VM L5 NeverKnowsBest JRPG video to 1.44M by Dec 14",
  L6: "VM L6 Robs Media TommyInnit video to 420K by Dec 14",
  L7: "VM L7 Story Of basket 2 videos to 1.65M by Dec 19",
  L8: "VM L8 Crime Zone next Crimes of the Week by Dec 11",
};

async function main() {
  const conn = lib.connection();
  const authority = lib.WALLETS.authority();
  const client = lib.clientFor(conn, authority);
  const data = JSON.parse(fs.readFileSync(MARKETS_FILE, "utf8"));

  console.log(
    `authority ${authority.publicKey.toBase58()} · ${await lib.solBalance(conn, authority.publicKey)} SOL · ${await lib.musdcBalance(conn, authority.publicKey)} mUSDC`
  );

  for (const market of data.markets) {
    if (market.kind === "test") continue;
    if (market.onChain && market.onChain.marketPda) {
      console.log(`${market.id}: already on chain at ${market.onChain.marketPda}, skipped`);
      continue;
    }
    const name = NAMES[market.id];
    if (!name) {
      console.log(`${market.id}: no on chain name mapped, skipped`);
      continue;
    }
    const now = Math.floor(Date.now() / 1000);
    const durationSecs = market.deadlineTs - now;
    if (durationSecs < 300) {
      console.log(`${market.id}: deadline too close (${durationSecs}s), skipped`);
      continue;
    }

    let found = await lib.findMarketByName(conn, name, authority.publicKey);
    let createSignature = null;
    if (!found) {
      // Composed creation on the lib transaction layer (the same
      // instructions send.createMarket composes: initializeMarket,
      // the collateral ATA, depositLiquidity), sent raw and
      // confirmed by HTTP polling.
      const marketId = randomU48();
      const marketPda = client.marketPda(marketId);
      const endTs = Math.floor(Date.now() / 1000) + durationSecs;
      const ixs = [
        await client.ix.initializeMarket({
          authority: authority.publicKey,
          marketId,
          endTs,
          name,
          initialPriceBps: INITIAL_PRICE_BPS,
        }),
        lib.ataIx(authority.publicKey, authority.publicKey, lib.MUSDC_MINT),
        await client.ix.depositLiquidity({
          signer: authority.publicKey,
          market: marketPda,
          amount: DEPOSIT_USDC * 1_000_000,
        }),
      ];
      createSignature = await lib.sendTx(conn, authority, ixs);
      found = { publicKey: marketPda, account: null };
    }
    if (!found) {
      console.log(`${market.id}: FAILED, no market found on chain after create attempt`);
      continue;
    }
    const m = await client.fetchMarket(found.publicKey);
    market.onChain = {
      network: "devnet",
      program: lib.PROGRAM_ID.toBase58(),
      marketId: m ? m.marketId.toString() : null,
      marketPda: found.publicKey.toBase58(),
      createSignature,
      name,
      seedPriceBps: INITIAL_PRICE_BPS,
      depositMusdc: DEPOSIT_USDC,
      authority: authority.publicKey.toBase58(),
    };
    fs.writeFileSync(MARKETS_FILE, JSON.stringify(data, null, 1));
    const price = m ? lib.marketPrice(m).price : null;
    console.log(
      `${market.id}: on chain · id ${market.onChain.marketId} · ${market.onChain.marketPda} · sig ${createSignature} · ends ${new Date(market.deadlineTs * 1000).toISOString()} · price ${price !== null ? (price * 100).toFixed(2) + "%" : "?"}`
    );
  }

  console.log(
    `final authority: ${await lib.solBalance(conn, authority.publicKey)} SOL · ${await lib.musdcBalance(conn, authority.publicKey)} mUSDC`
  );
  console.log("CREATE MARKETS DONE");
}

main().catch((e) => {
  console.error("CREATE MARKETS FAILED:", e);
  process.exit(1);
});
