// Debug probe: create a long fuse market, then simulate a swap
// instruction directly to read the program's own logs and error.
const { PublicKey, Transaction, ComputeBudgetProgram } = require("@solana/web3.js");
const lib = require("./lib.cjs");

const NAME = "VM DEBUG swap probe";

async function main() {
  const conn = lib.connection();
  const authority = lib.WALLETS.authority();
  const trader = lib.WALLETS.trader();
  const authClient = lib.clientFor(conn, authority);
  const traderClient = lib.clientFor(conn, trader);

  let found = await lib.findMarketByName(conn, NAME, authority.publicKey);
  if (!found) {
    const attempt = await lib.attemptSend("createMarket", () =>
      authClient.send.createMarket({ name: NAME, durationSecs: 3600, initialPriceBps: 5000, depositUsdc: 50 })
    );
    console.log("create attempt ok:", attempt.ok, attempt.ok ? attempt.result : "");
    for (let i = 0; i < 30 && !found; i++) {
      await lib.sleep(3000);
      found = await lib.findMarketByName(conn, NAME, authority.publicKey);
    }
  }
  if (!found) throw new Error("debug market not found");
  const market = found.publicKey;
  console.log("market:", market.toBase58());

  const m = await traderClient.fetchMarket(market);
  const state = lib.marketPrice(m);
  console.log("state:", JSON.stringify({ price: state.price, x: state.x, y: state.y, lEff: state.lEff, endTs: state.endTs, now: Math.floor(Date.now() / 1000), resolved: m.resolved }));

  const amountIn = 5_000_000;
  const minOut = lib.swapMinOut(state, amountIn, "yes");
  console.log("minOut for 5 mUSDC usdcToYes:", minOut);

  // Build the swap ix and simulate with the trader as signer.
  const ix = await traderClient.ix.swap({
    signer: trader.publicKey,
    market,
    direction: "usdcToYes",
    amountIn,
    minOutput: minOut,
  });
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ix
  );
  tx.recentBlockhash = blockhash;
  tx.feePayer = trader.publicKey;
  const sim = await conn.simulateTransaction(tx, [trader]);
  console.log("sim err:", JSON.stringify(sim.value.err));
  console.log("sim logs:", (sim.value.logs || []).join("\n"));

  // Also try minOut 0 to separate slippage from structural failure.
  const ix0 = await traderClient.ix.swap({
    signer: trader.publicKey,
    market,
    direction: "usdcToYes",
    amountIn,
    minOutput: 0,
  });
  const tx0 = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ix0
  );
  tx0.recentBlockhash = blockhash;
  tx0.feePayer = trader.publicKey;
  const sim0 = await conn.simulateTransaction(tx0, [trader]);
  console.log("sim0 (minOut 0) err:", JSON.stringify(sim0.value.err));
  console.log("sim0 logs tail:", (sim0.value.logs || []).slice(-6).join("\n"));
}

main().catch((e) => {
  console.error("DEBUG FAILED:", e);
  process.exit(1);
});
