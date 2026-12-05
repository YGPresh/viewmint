// The full pm-AMM cycle proof, third run, on the composed
// transaction layer in lib.cjs (raw sends, HTTP polled confirmation,
// simulation quoted swaps). Earlier runs: the first test market
// expired untraded when a send helper's confirmation failed after
// landing; the second reached the swap step, where the send helper's
// simulation failed on a missing token account and the SDK's
// estimator overstated the program's output by more than its
// slippage band. This run composes every transaction the way the
// sponsor's reference app does and quotes by simulation.
//
// Cycle: create -> swap YES -> swap NO -> wait for expiry -> resolve
// YES from the oracle's measured outcome for T1 -> claim winnings.

const fs = require("fs");
const path = require("path");
const { PublicKey } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { randomU48 } = require("@pm-amm/sdk");
const lib = require("./lib.cjs");

const NAME = "VM TEST3 Crime Zone 500K oracle proof";
const DURATION_SECS = 1200;
const DEPOSIT_USDC = 50;
const SWAP_MICRO = 5_000_000;

async function tokenBalance(conn, mint, owner) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try {
    const bal = await conn.getTokenAccountBalance(ata);
    return Number(bal.value.uiAmount);
  } catch {
    return 0;
  }
}

async function main() {
  const out = { name: NAME, steps: {} };
  const conn = lib.connection();
  const authority = lib.WALLETS.authority();
  const trader = lib.WALLETS.trader();
  const authClient = lib.clientFor(conn, authority);
  const traderClient = lib.clientFor(conn, trader);

  console.log(`authority ${authority.publicKey.toBase58()}`);
  console.log(`trader    ${trader.publicKey.toBase58()}`);
  out.traderMusdcBefore = await lib.musdcBalance(conn, trader.publicKey);
  console.log(`trader mUSDC before: ${out.traderMusdcBefore}`);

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

  // 5. Resolve YES, the oracle's measured outcome for T1.
  const resolveIx = await authClient.ix.resolveMarket({
    signer: authority.publicKey,
    market,
    side: "yes",
  });
  out.steps.resolve = await lib.sendTx(conn, authority, [resolveIx]);
  out.resolvedSide = "yes";
  console.log(`resolved YES · sig ${out.steps.resolve}`);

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

  fs.writeFileSync(path.join(__dirname, "test-cycle-result.json"), JSON.stringify(out, null, 2));
  console.log("saved test-cycle-result.json");
  console.log("CYCLE COMPLETE");
}

main().catch((e) => {
  console.error("CYCLE FAILED:", e);
  process.exit(1);
});
