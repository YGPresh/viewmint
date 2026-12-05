// ViewMint first format coin, Devnet creation.
// Creates the coin for the first named basket that honestly reaches
// Spread (or Wave) in the stage engine output, with a dedicated
// claim pool wallet as the creator, so the creator share of every
// trade fee accrues to the pool for whoever later proves the format
// is theirs. Follows the proven patterns in trade-test-devnet.js:
// HTTP sends and confirmations only, the deployer funds the wallets,
// and a small in window buy proves the fee split lands in the pool
// before the position is sold back to zero.
//
// Refuses to run when no basket is at Spread or Wave. Usage:
//   node create-format-coin.js [basketId]
const fs = require("fs");
const path = require("path");
const {
  Connection, Keypair, PublicKey, SystemProgram, Transaction,
  TransactionInstruction, LAMPORTS_PER_SOL,
} = require("@solana/web3.js");

const DIR = __dirname;
const FORMATS = path.join(DIR, "..", "..", "data-engine", "data", "formats-latest.json");
const load = (name) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(DIR, name), "utf8"))));
const programId = new PublicKey(fs.readFileSync(path.join(DIR, "program-id.txt"), "utf8").trim());
const conn = new Connection("https://api.devnet.solana.com", "confirmed");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const ix = (tag, payload) => Buffer.concat([Buffer.from([tag]), payload]);

async function sendHttp(tx, signers) {
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = signers[0].publicKey;
  tx.sign(...signers);
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  const start = Date.now();
  while (Date.now() - start < 90000) {
    const st = await conn.getSignatureStatus(sig, { searchTransactionHistory: false });
    const s = st && st.value;
    if (s) {
      if (s.err) throw new Error("tx failed on chain: " + JSON.stringify(s.err));
      if (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized") return sig;
    }
    await sleep(2000);
  }
  throw new Error("confirmation timeout for " + sig);
}
const send = (ixs, signers) => sendHttp(new Transaction().add(...ixs), signers);

function readCoin(data) {
  return {
    vSol: Number(data.readBigUInt64LE(65)) / LAMPORTS_PER_SOL,
    realSol: Number(data.readBigUInt64LE(81)) / LAMPORTS_PER_SOL,
    tokensSold: Number(data.readBigUInt64LE(89)) / 1e6,
    graduated: data[97],
    launchTs: Number(data.readBigInt64LE(98)),
  };
}
const readPosition = (data) => Number(data.readBigUInt64LE(65)) / 1e6;

(async () => {
  // 1. The basket must honestly be at Spread or Wave.
  const formats = JSON.parse(fs.readFileSync(FORMATS, "utf8"));
  const wanted = process.argv[2];
  const basket = (formats.baskets || []).find(
    (b) => (wanted ? b.id === wanted : true) && (b.stage === "spread" || b.stage === "wave"));
  if (!basket) {
    console.log("BASKET_NOT_AT_SPREAD: no basket in formats-latest.json is at spread or wave");
    process.exit(2);
  }
  console.log("basket:", basket.id, "|", basket.name, "| stage:", basket.stage,
    "| channels:", basket.channel_count, "| combined views:", basket.combined_views);

  // 2. The claim pool wallet: created once, kept in this folder.
  const poolPath = path.join(DIR, "format-claim-pool.json");
  let pool;
  if (fs.existsSync(poolPath)) {
    pool = load("format-claim-pool.json");
    console.log("claim pool exists:", pool.publicKey.toBase58());
  } else {
    pool = Keypair.generate();
    fs.writeFileSync(poolPath, JSON.stringify(Array.from(pool.secretKey)), { mode: 0o600 });
    console.log("claim pool created:", pool.publicKey.toBase58());
  }

  const deployer = load("deployer.json");
  const house = load("house.json");
  const buyer = load("buyer.json");
  const coinId = 1n;
  const coinIdBuf = u64(coinId);
  const [coinPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("coin"), pool.publicKey.toBuffer(), coinIdBuf], programId);
  const [buyerPos] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), coinPda.toBuffer(), buyer.publicKey.toBuffer()], programId);
  console.log("program:", programId.toBase58());
  console.log("coin PDA:", coinPda.toBase58());

  const fund = async (to, sol) => {
    const bal = await conn.getBalance(to.publicKey);
    if (bal >= sol * LAMPORTS_PER_SOL) return null;
    const sig = await send([SystemProgram.transfer({
      fromPubkey: deployer.publicKey, toPubkey: to.publicKey,
      lamports: Math.round(sol * LAMPORTS_PER_SOL) - bal,
    })], [deployer]);
    console.log("funded", to.publicKey.toBase58(), "to", sol, "SOL, sig", sig);
    return sig;
  };
  await fund(pool, 0.3);
  await fund(buyer, 1.0);

  // 3. Create the coin with the claim pool as creator.
  let createSig = null;
  const existing = await conn.getAccountInfo(coinPda);
  if (!existing) {
    createSig = await send([new TransactionInstruction({
      programId, keys: [
        { pubkey: pool.publicKey, isSigner: true, isWritable: true },
        { pubkey: house.publicKey, isSigner: false, isWritable: false },
        { pubkey: coinPda, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ], data: ix(0, coinIdBuf),
    })], [pool]);
    console.log("coin created, sig:", createSig);
  } else {
    console.log("coin already exists for this creator and id, reusing");
  }
  let acct = await conn.getAccountInfo(coinPda);
  console.log("coin state:", JSON.stringify(readCoin(acct.data)));

  // 4. Proof buy: 0.2 SOL inside the sniper window, then verify the
  // creator fee landed in the claim pool, then exit fully.
  const poolBefore = await conn.getBalance(pool.publicKey);
  const houseBefore = await conn.getBalance(house.publicKey);
  const buySig = await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: pool.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ], data: ix(1, u64(0.2 * LAMPORTS_PER_SOL)),
  })], [buyer]);
  let pos = await conn.getAccountInfo(buyerPos);
  const holding = readPosition(pos.data);
  const poolFee = (await conn.getBalance(pool.publicKey) - poolBefore) / LAMPORTS_PER_SOL;
  const houseFee = (await conn.getBalance(house.publicKey) - houseBefore) / LAMPORTS_PER_SOL;
  console.log("buy sig:", buySig, "| buyer holds:", holding.toLocaleString(), "tokens");
  console.log("fees from that buy: claim pool", poolFee, "SOL, house", houseFee, "SOL");
  if (holding <= 0) throw new Error("proof buy left the buyer with no tokens");
  if (Math.abs(poolFee - 0.002) > 1e-9 || Math.abs(houseFee - 0.002) > 1e-9)
    throw new Error("fee split mismatch, expected 0.002 SOL to the claim pool and 0.002 to the house");

  const sellSig = await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: pool.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
    ], data: ix(2, u64(Math.round(holding * 1e6))),
  })], [buyer]);
  pos = await conn.getAccountInfo(buyerPos);
  const finalHolding = readPosition(pos.data);
  console.log("sell sig:", sellSig, "| after full exit the buyer holds:", finalHolding, "tokens");
  if (finalHolding !== 0) throw new Error("full exit did not reach zero");
  acct = await conn.getAccountInfo(coinPda);
  console.log("final coin state:", JSON.stringify(readCoin(acct.data)));

  console.log(JSON.stringify({
    result: "FORMAT_COIN_CREATED",
    basketId: basket.id,
    basketName: basket.name,
    basketStage: basket.stage,
    programId: programId.toBase58(),
    creatorClaimPool: pool.publicKey.toBase58(),
    coinId: coinId.toString(),
    coinPda: coinPda.toBase58(),
    createSig, buySig, sellSig,
    proofBuyTokens: holding,
    claimPoolFeeFromProofBuy: poolFee,
    houseFeeFromProofBuy: houseFee,
  }, null, 1));
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
