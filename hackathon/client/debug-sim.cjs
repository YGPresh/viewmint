// Simulate a swap on the existing debug market and print the
// program's own logs. No sends, simulation only.
const { PublicKey, Transaction, ComputeBudgetProgram } = require("@solana/web3.js");
const lib = require("./lib.cjs");

const MARKET = new PublicKey("86rtXzSPSP7iP5TU2w2BYWxkWGcp3h4gdoi5mbeXVme8");

async function main() {
  const conn = lib.connection();
  const trader = lib.WALLETS.trader();
  const traderClient = lib.clientFor(conn, trader);

  const m = await traderClient.fetchMarket(MARKET);
  const state = lib.marketPrice(m);
  console.log("state:", JSON.stringify({
    price: state.price, x: state.x, y: state.y, lEff: state.lEff,
    endTs: state.endTs, now: Math.floor(Date.now() / 1000), resolved: m.resolved,
    authority: m.authority.toBase58(),
  }));

  const amountIn = 5_000_000;
  const minOut = lib.swapMinOut(state, amountIn, "yes");
  console.log("minOut (SDK math):", minOut);

  for (const mo of [minOut, 0]) {
    const ix = await traderClient.ix.swap({
      signer: trader.publicKey,
      market: MARKET,
      direction: "usdcToYes",
      amountIn,
      minOutput: mo,
    });
    const { blockhash } = await conn.getLatestBlockhash("confirmed");
    const tx = new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      ix
    );
    tx.recentBlockhash = blockhash;
    tx.feePayer = trader.publicKey;
    const sim = await conn.simulateTransaction(tx, [trader]);
    console.log(`--- minOut ${mo} ---`);
    console.log("err:", JSON.stringify(sim.value.err));
    console.log("logs:", (sim.value.logs || []).join("\n"));
  }
  console.log("SIM DONE");
}

main().catch((e) => {
  console.error("SIM FAILED:", e);
  process.exit(1);
});
