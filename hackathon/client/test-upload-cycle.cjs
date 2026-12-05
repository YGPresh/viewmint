// The full pm-AMM cycle proof for the oracle's UPLOAD settlement
// branch, on one short fuse test market, mirroring test-cycle3.cjs
// (the views proof): create -> swap YES -> swap NO -> wait for
// expiry -> resolve from the oracle's measured outcome -> claim.
//
// The outcome does not come from this file. Before anything is
// created, the script runs hackathon/oracle.js over
// test-upload-markets.json and reads TU2's settled outcome from
// its printed line (Crime Zone next Crimes Of The Week episode by
// December 4, 2026, a closed window). The chain resolution then
// follows whatever the oracle measured. If the oracle does not
// settle TU2, the cycle aborts before any transaction.

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { PublicKey } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { randomU48 } = require("@pm-amm/sdk");
const lib = require("./lib.cjs");

const NAME = "VM TESTU Crime Zone next episode oracle proof";
const DURATION_SECS = 1200; // the program rejects short durations (InvalidDuration at 300s); 1200s is the proven test-cycle3 length
const DEPOSIT_USDC = 50;
const SWAP_MICRO = 5_000_000;

function oracleOutcomeFor(marketId) {
  const oraclePath = path.join(__dirname, "..", "oracle.js");
  const testFile = path.join(__dirname, "..", "test-upload-markets.json");
  const out = execFileSync("node", [oraclePath, testFile], {
    timeout: 300000,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const lines = out.split("\n");
  const idx = lines.findIndex((l) => l.startsWith(`${marketId} ·`));
  if (idx === -1) throw new Error(`oracle printed no line for ${marketId}`);
  const settled = /SETTLED (YES|NO)/.exec(lines[idx + 1] || "");
  if (!settled) {
    throw new Error(`oracle did not settle ${marketId}: ${lines[idx + 1]}`);
  }
  return { side: settled[1].toLowerCase(), line: lines[idx + 1].trim() };
}

async function tokenBalance(conn, mint, owner) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try {
    const bal = await conn.getTokenAccountBalance(ata);
    return Number(bal.value.uiAmount);
  } catch {
    return 0;
  }
}

async function ensureMusdc(conn, wallet, needed, label) {
  let bal = await lib.musdcBalance(conn, wallet.publicKey);
  console.log(`${label} mUSDC: ${bal} (needs ${needed})`);
  if (bal < needed) {
    try {
      await lib.claimFaucet(conn, wallet.publicKey);
      bal = await lib.musdcBalance(conn, wallet.publicKey);
      console.log(`${label} mUSDC after faucet: ${bal}`);
    } catch (e) {
      console.log(`${label} faucet claim failed (${e.message.split("\n")[0]}); balance stands at ${bal}`);
    }
  }
  if (bal < needed) throw new Error(`${label} holds ${bal} mUSDC, needs ${needed}`);
  return bal;
}

async function main() {
  const out = { name: NAME, steps: {} };
  const conn = lib.connection();
  const authority = lib.WALLETS.authority();
  const trader = lib.WALLETS.trader();
  const authClient = lib.clientFor(conn, authority);
  const traderClient = lib.clientFor(conn, trader);

  // 0. The oracle decides first, from measured data only.
  const oracle = oracleOutcomeFor("TU2");
  out.oracleOutcome = oracle;
  console.log(`oracle TU2: ${oracle.line}`);
  console.log(`oracle outcome for TU2: ${oracle.side.toUpperCase()}`);

  console.log(`authority ${authority.publicKey.toBase58()}`);
  console.log(`trader    ${trader.publicKey.toBase58()}`);
  out.authorityMusdcBefore = await ensureMusdc(conn, authority, DEPOSIT_USDC, "authority");
  out.traderMusdcBefore = await ensureMusdc(conn, trader, 10, "trader");

  // 1. Create, composed: initializeMarket + ATA + depositLiquidity.
  let market;
  const existing = await lib.findMarketByName(conn, NAME, authority.publicKey);
  if (existing) {
    market = existing.publicKey;
    out.steps.create = { marketPda: market.toBase58(), note: "adopted existing market" };
    console.log(`adopted existing market ${market.toBase58()}`);
  } else {
    const marketId = randomU48();
    market = authClient.marketPda(marketId);
    const endTs = Math.floor(Date.now() / 1000) + DURATION_SECS;
    const ixs = [
      await authClient.ix.initializeMarket({
        authority: authority.publicKey,
        marketId,
        endTs,
        name: NAME,
        initialPriceBps: 5000,
      }),
      lib.ataIx(authority.publicKey, authority.publicKey, lib.MUSDC_MINT),
      await authClient.ix.depositLiquidity({
        signer: authority.publicKey,
        market,
        amount: DEPOSIT_USDC * 1_000_000,
      }),
    ];
    const sig = await lib.sendTx(conn, authority, ixs);
    out.steps.create = { marketId: String(marketId), marketPda: market.toBase58(), signature: sig };
    console.log(`created market id ${marketId} · ${market.toBase58()} · sig ${sig}`);
  }

  let m = await traderClient.fetchMarket(market);
  let state = lib.marketPrice(m);
  out.marketId = m.marketId.toString();
  out.priceAtCreate = state.price;
  out.endTs = state.endTs;
  console.log(`price: ${(state.price * 100).toFixed(2)}% YES · ends ${new Date(state.endTs * 1000).toISOString()}`);

  const yesMint = traderClient.yesMint(market);
  const noMint = traderClient.noMint(market);

  // 2 and 3. Swaps, quoted by simulation.
  if ((await tokenBalance(conn, yesMint, trader.publicKey)) === 0) {
    const r = await lib.swap(conn, traderClient, trader, market, "usdcToYes", SWAP_MICRO);
    out.steps.swapYes = r.sig;
    out.swapYesQuoted = r.quoted;
    console.log(`swap usdcToYes 5 mUSDC · quoted ${r.quoted} · sig ${r.sig}`);
  }
  if ((await tokenBalance(conn, noMint, trader.publicKey)) === 0) {
    const r = await lib.swap(conn, traderClient, trader, market, "usdcToNo", SWAP_MICRO);
    out.steps.swapNo = r.sig;
    out.swapNoQuoted = r.quoted;
    console.log(`swap usdcToNo 5 mUSDC · quoted ${r.quoted} · sig ${r.sig}`);
  }

  out.traderYes = await tokenBalance(conn, yesMint, trader.publicKey);
  out.traderNo = await tokenBalance(conn, noMint, trader.publicKey);
  m = await traderClient.fetchMarket(market);
  out.priceAfterSwaps = lib.marketPrice(m).price;
  console.log(`trader holds ${out.traderYes} YES and ${out.traderNo} NO · price now ${(out.priceAfterSwaps * 100).toFixed(2)}% YES`);

  // 4. Wait for expiry.
  const waitMs = Math.max(0, (state.endTs + 5) * 1000 - Date.now());
  console.log(`waiting ${Math.ceil(waitMs / 1000)}s for the market to end…`);
  await lib.sleep(waitMs + 5000);

  // 5. Resolve with the side the oracle measured for TU2.
  const resolveIx = await authClient.ix.resolveMarket({
    signer: authority.publicKey,
    market,
    side: oracle.side,
  });
  out.steps.resolve = await lib.sendTx(conn, authority, [resolveIx]);
  out.resolvedSide = oracle.side;
  console.log(`resolved ${oracle.side.toUpperCase()} · sig ${out.steps.resolve}`);

  // 6. Claim from the trader wallet.
  const before = await lib.musdcBalance(conn, trader.publicKey);
  const claimIx = await traderClient.ix.claimWinnings({
    signer: trader.publicKey,
    market,
  });
  out.steps.claim = await lib.sendTx(conn, trader, [
    lib.ataIx(trader.publicKey, trader.publicKey, lib.MUSDC_MINT),
    claimIx,
  ]);
  const after = await lib.musdcBalance(conn, trader.publicKey);
  out.claim = { musdcBefore: before, musdcAfter: after, paid: after - before };
  console.log(`claimed · sig ${out.steps.claim} · trader mUSDC ${before} -> ${after} (paid ${after - before})`);

  m = await traderClient.fetchMarket(market);
  out.finalMarketState = {
    resolved: m.resolved,
    winningSide: m.winningSide,
    endTs: m.endTs.toNumber(),
  };
  console.log(`final market state: ${JSON.stringify(out.finalMarketState)}`);

  fs.writeFileSync(path.join(__dirname, "test-upload-cycle-result.json"), JSON.stringify(out, null, 2));
  console.log("saved test-upload-cycle-result.json");
  console.log("UPLOAD CYCLE COMPLETE");
}

main().catch((e) => {
  console.error("UPLOAD CYCLE FAILED:", e);
  process.exit(1);
});
