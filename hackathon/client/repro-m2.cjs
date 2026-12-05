// Reproduction for the site Predict "Invalid arguments" failure on M2.
// Step A: the site's exact simulateTransaction call form (legacy
// Transaction + config object) — expected to throw "Invalid arguments"
// locally in web3.js before any RPC.
// Step B: the fixed call form (legacy Transaction, undefined signers,
// includeAccounts array), unsigned — expected to simulate cleanly and
// return a positive quote for 10 mUSDC usdcToYes.
// Step C: the proven lib.swap end to end — expected to land a signature.
const {
  PublicKey,
  Transaction,
  ComputeBudgetProgram,
} = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const lib = require("./lib.cjs");

const MARKET = new PublicKey("pddsBUTjFzkd7TjdjhRGNEhS1YAD9i78ikdJmC4JHWY");
const AMOUNT = 10_000_000; // 10 mUSDC
const DIRECTION = "usdcToYes";

async function main() {
  const conn = lib.connection();
  const trader = lib.WALLETS.trader();
  const client = lib.clientFor(conn, trader);
  console.log("trader:", trader.publicKey.toBase58());

  let bal = await lib.musdcBalance(conn, trader.publicKey);
  console.log("trader mUSDC before:", bal);
  if (bal < 10) {
    console.log("claiming faucet…");
    await lib.claimFaucet(conn, trader.publicKey);
    bal = await lib.musdcBalance(conn, trader.publicKey);
    console.log("trader mUSDC after faucet:", bal);
  }

  const { ixs } = await lib.swapIxSet(client, trader, MARKET, DIRECTION, AMOUNT, 0);
  const outAta = getAssociatedTokenAddressSync(client.yesMint(MARKET), trader.publicKey);
  let pre = 0;
  try {
    pre = Number((await conn.getTokenAccountBalance(outAta)).value.amount);
  } catch {
    pre = 0;
  }
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  const simTx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ...ixs
  );
  simTx.recentBlockhash = blockhash;
  simTx.feePayer = trader.publicKey;

  // Step A: the site's current call form.
  try {
    await conn.simulateTransaction(simTx, {
      sigVerify: false,
      accounts: { encoding: "base64", addresses: [outAta.toBase58()] },
    });
    console.log("STEP A: site form did NOT throw (unexpected)");
  } catch (e) {
    console.log("STEP A: site form threw:", JSON.stringify(e.message));
  }

  // Step B: the fixed call form, unsigned, same transaction.
  try {
    const sim = await conn.simulateTransaction(simTx, undefined, [outAta]);
    if (sim.value.err) {
      console.log("STEP B: fixed form simulated with err:", JSON.stringify(sim.value.err));
    } else {
      const acct = sim.value.accounts && sim.value.accounts[0];
      const post = Number(Buffer.from(acct.data[0], "base64").readBigUInt64LE(64));
      console.log("STEP B: fixed form OK, quoted raw output:", post - pre);
    }
  } catch (e) {
    console.log("STEP B: fixed form threw:", JSON.stringify(e.message));
  }

  // Step C: proven end to end swap.
  const res = await lib.swap(conn, client, trader, MARKET, DIRECTION, AMOUNT);
  console.log("STEP C: proven swap landed:", res.sig, "quoted:", res.quoted, "minOut:", res.minOut);
  console.log("trader mUSDC after:", await lib.musdcBalance(conn, trader.publicKey));
}

main().catch((e) => {
  console.error("REPRO FAILED:", e);
  process.exit(1);
});
