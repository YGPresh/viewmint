// Simulate the fully composed swap transaction (compute budget +
// idempotent ATA creates + swap ix), exactly as it would be sent.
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
  const minOut = lib.swapMinOut(state, amountIn, "yes");
  console.log("price", state.price, "minOut", minOut, "authority", authority.toBase58());

  const ixs = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ataIx(trader.publicKey, trader.publicKey, yesMint),
    ataIx(trader.publicKey, trader.publicKey, noMint),
    ataIx(trader.publicKey, trader.publicKey, lib.MUSDC_MINT),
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
  console.log("err:", JSON.stringify(sim.value.err));
  console.log("logs:", (sim.value.logs || []).join("\n"));
  console.log("SIM2 DONE");
}

main().catch((e) => {
  console.error("SIM2 FAILED:", e);
  process.exit(1);
});
