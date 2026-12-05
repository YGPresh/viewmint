// Diagnosis: fresh wallet Predict failure (Dec 4, Bami's Android report).
// Phase 1: house balances + Bami's true wallet mUSDC (the 1,000 source test).
// Phase 2: fresh wallet F1, reproduce the site's quote simulation verbatim.
// Phase 3: fresh wallet F2 with SOL only (isolate fee payer vs ATA).
const fs = require("fs");
const {
  Keypair,
  PublicKey,
  Transaction,
  ComputeBudgetProgram,
  SystemProgram,
  LAMPORTS_PER_SOL,
} = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const lib = require("./lib.cjs");

const M1 = new PublicKey("2qQHZW2psC2rFExdJqRKNFmB2yPwtGNQJo2tfzgNxUWj");
const BAM = new PublicKey("Ezkj1p2ZqMTuEdoigY883N35kggybutHjx7W9UumR3Hw");

async function siteQuote(conn, client, traderKey, amountIn) {
  // Replicates PredictTrade.quoteOutput exactly: swapIxSet with
  // minOutput 0, legacy tx, simulateTransaction(tx, undefined, [outAta]).
  const { ixs } = await lib.swapIxSet(client, { publicKey: traderKey }, M1, "usdcToYes", amountIn, 0);
  const outAta = getAssociatedTokenAddressSync(client.yesMint(M1), traderKey);
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  const simTx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ...ixs
  );
  simTx.recentBlockhash = blockhash;
  simTx.feePayer = traderKey;
  const sim = await conn.simulateTransaction(simTx, undefined, [outAta]);
  return sim.value.err;
}

async function state(conn, label, pk) {
  const info = await conn.getAccountInfo(pk);
  const ata = getAssociatedTokenAddressSync(lib.MUSDC_MINT, pk);
  const ataInfo = await conn.getAccountInfo(ata);
  console.log(
    `${label}: account=${info ? `exists (${info.lamports} lamports)` : "MISSING"} · mUSDC ATA=${ataInfo ? "exists" : "MISSING"} · mUSDC=${await lib.musdcBalance(conn, pk)} · SOL=${await lib.solBalance(conn, pk)}`
  );
  return { info, ataInfo };
}

async function main() {
  const conn = lib.connection();
  console.log("=== Phase 1: house + Bami true wallet ===");
  for (const [name, kp] of [
    ["deployer", lib.WALLETS.deployer()],
    ["authority", lib.WALLETS.authority()],
    ["trader", lib.WALLETS.trader()],
  ]) {
    await state(conn, `${name} ${kp.publicKey.toBase58()}`, kp.publicKey);
  }
  await state(conn, `bami-true ${BAM.toBase58()}`, BAM);

  console.log("=== Phase 2: fresh wallet F1 (nothing on chain) ===");
  const f1 = Keypair.generate();
  fs.writeFileSync("/tmp/f1.json", JSON.stringify(Array.from(f1.secretKey)));
  console.log("F1:", f1.publicKey.toBase58());
  await state(conn, "F1 before", f1.publicKey);
  const client = lib.readOnlyClient(conn);
  const err1 = await siteQuote(conn, client, f1.publicKey, 10_000_000);
  console.log("F1 quote sim err (site method):", JSON.stringify(err1));

  console.log("=== Phase 3: fresh wallet F2, SOL only, no mUSDC ATA ===");
  const f2 = Keypair.generate();
  fs.writeFileSync("/tmp/f2.json", JSON.stringify(Array.from(f2.secretKey)));
  console.log("F2:", f2.publicKey.toBase58());
  const deployer = lib.WALLETS.deployer();
  const sig = await lib.sendTx(conn, deployer, [
    SystemProgram.transfer({
      fromPubkey: deployer.publicKey,
      toPubkey: f2.publicKey,
      lamports: Math.round(0.02 * LAMPORTS_PER_SOL),
    }),
  ]);
  console.log("F2 SOL drip sig:", sig);
  await state(conn, "F2 after SOL", f2.publicKey);
  const err2 = await siteQuote(conn, client, f2.publicKey, 10_000_000);
  console.log("F2 quote sim err (SOL only, no ATA):", JSON.stringify(err2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
