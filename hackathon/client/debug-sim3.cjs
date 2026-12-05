// Bisect the program's true swap output: simulate the composed
// swap at descending minOut fractions of the SDK estimate.
const { PublicKey, Transaction, ComputeBudgetProgram } = require("@solana/web3.js");
const {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
} = require("@solana/spl-token");
const { PROTOCOL_DAO } = require("@pm-amm/sdk");
const lib = require("./lib.cjs");

const MARKET = new PublicKey("86rtXzSPSP7iP5TU2w2BYWxkWGcp3h4gdoi5mbeXVme8");

function ataIx(payer, owner, mint, offCurve = false) {
  const ata = getAssociatedTokenAddressSync(mint, owner, offCurve);
  return createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint);
}

async function main() {
  const conn = lib.connection();
  const trader = lib.WALLETS.trader();
  const traderClient = lib.clientFor(conn, trader);
  const m = await traderClient.fetchMarket(MARKET);
  const state = lib.marketPrice(m);
  const authority = m.authority;
  const yesMint = traderClient.yesMint(MARKET);
  const noMint = traderClient.noMint(MARKET);
  const amountIn = 5_000_000;
  const { estimateSwapOutput } = require("@pm-amm/sdk/math");
  const est = estimateSwapOutput(state.x, state.y, state.lEff, amountIn * 0.98, "yes").output;
  console.log("estimate:", est);

  for (const frac of [0.99, 0.97, 0.95, 0.92, 0.9, 0.85, 0.8]) {
    const minOut = Math.floor(est * frac);
    const ixs = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      ataIx(trader.publicKey, trader.publicKey, yesMint),
      ataIx(trader.publicKey, trader.publicKey, noMint),
      ataIx(trader.publicKey, PROTOCOL_DAO, lib.MUSDC_MINT, true),
      ataIx(trader.publicKey, authority, lib.MUSDC_MINT, true),
      await traderClient.ix.swap({
        signer: trader.publicKey,
        market: MARKET,
        direction: "usdcToYes",
        amountIn,
        minOutput: minOut,
        creatorAuthority: authority,
      }),
    ];
    const { blockhash } = await conn.getLatestBlockhash("confirmed");
    const tx = new Transaction().add(...ixs);
    tx.recentBlockhash = blockhash;
    tx.feePayer = trader.publicKey;
    const sim = await conn.simulateTransaction(tx, [trader]);
    console.log(`frac ${frac} minOut ${minOut}: err ${JSON.stringify(sim.value.err)}`);
    if (!sim.value.err) break;
  }
  console.log("SIM3 DONE");
}

main().catch((e) => {
  console.error("SIM3 FAILED:", e);
  process.exit(1);
});
