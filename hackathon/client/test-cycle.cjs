// The full pm-AMM cycle proof on ONE short fuse test market:
// create -> swap YES -> swap NO -> wait for expiry -> resolve from
// the oracle's measured outcome -> claim. Every signature is printed
// and saved to test-cycle-result.json.
//
// The market mirrors test market T1 in markets.json (Crime Zone video
// gPQamtkft9k, 500,000 line). The oracle already settled T1 as YES
// from recorded data (501,698 views at the deciding check), so the
// authority resolves YES here, from that same measured outcome.

const fs = require("fs");
const { PublicKey } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const lib = require("./lib.cjs");

const NAME = "VM TEST Crime Zone 500K oracle proof";
const DURATION_SECS = 360;
const DEPOSIT_USDC = 50;
const SWAP_MICRO = 5_000_000; // 5 mUSDC per side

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

  // 1. Create.
  const created = await authClient.send.createMarket({
    name: NAME,
    durationSecs: DURATION_SECS,
    initialPriceBps: 5000,
    depositUsdc: DEPOSIT_USDC,
  });
  out.steps.create = created;
  const market = new PublicKey(created.marketPda);
  console.log(`created market id ${created.marketId} · ${created.marketPda} · sig ${created.signature}`);

  let m = await traderClient.fetchMarket(market);
  let state = lib.marketPrice(m);
  out.priceAtCreate = state.price;
  out.endTs = state.endTs;
  console.log(`price at create: ${(state.price * 100).toFixed(2)}% YES · ends ${new Date(state.endTs * 1000).toISOString()}`);

  // 2 and 3. Swap YES and NO from the trader wallet.
  const yesMin = lib.swapMinOut(state, SWAP_MICRO, "yes");
  const sigYes = await traderClient.send.swap(market, "usdcToYes", SWAP_MICRO, yesMin);
  out.steps.swapYes = sigYes;
  console.log(`swap usdcToYes 5 mUSDC · sig ${sigYes}`);

  m = await traderClient.fetchMarket(market);
  state = lib.marketPrice(m);
  const noMin = lib.swapMinOut(state, SWAP_MICRO, "no");
  const sigNo = await traderClient.send.swap(market, "usdcToNo", SWAP_MICRO, noMin);
  out.steps.swapNo = sigNo;
  console.log(`swap usdcToNo 5 mUSDC · sig ${sigNo}`);

  const yesMint = traderClient.yesMint(market);
  const noMint = traderClient.noMint(market);
  out.traderYes = await tokenBalance(conn, yesMint, trader.publicKey);
  out.traderNo = await tokenBalance(conn, noMint, trader.publicKey);
  m = await traderClient.fetchMarket(market);
  out.priceAfterSwaps = lib.marketPrice(m).price;
  console.log(`trader holds ${out.traderYes} YES and ${out.traderNo} NO · price now ${(out.priceAfterSwaps * 100).toFixed(2)}% YES`);

  // 4. Wait for expiry.
  const waitMs = Math.max(0, (state.endTs + 5) * 1000 - Date.now());
  console.log(`waiting ${Math.ceil(waitMs / 1000)}s for the market to end…`);
  await lib.sleep(waitMs + 5000);

  // 5. Resolve from the oracle outcome for T1: YES (oracle.js settled
  // T1 from recorded data in this repo; see the build log appendix).
  const sigResolve = await authClient.send.resolveMarket(market, "yes");
  out.steps.resolve = sigResolve;
  out.resolvedSide = "yes";
  console.log(`resolved YES · sig ${sigResolve}`);

  // 6. Claim from the trader wallet.
  const before = await lib.musdcBalance(conn, trader.publicKey);
  const sigClaim = await traderClient.send.claimWinnings(market);
  out.steps.claim = sigClaim;
  const after = await lib.musdcBalance(conn, trader.publicKey);
  out.claim = { musdcBefore: before, musdcAfter: after, paid: after - before };
  console.log(`claimed · sig ${sigClaim} · trader mUSDC ${before} -> ${after} (paid ${after - before})`);

  m = await traderClient.fetchMarket(market);
  out.finalMarketState = {
    resolved: m.resolved,
    winningSide: m.winningSide,
    endTs: m.endTs.toNumber(),
  };
  console.log(`final market state: ${JSON.stringify(out.finalMarketState)}`);

  fs.writeFileSync(
    require("path").join(__dirname, "test-cycle-result.json"),
    JSON.stringify(out, null, 2)
  );
  console.log("saved test-cycle-result.json");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
