// ViewMint engine, Devnet big buy scenario. Waits until the 15 minute anti
// sniper window has passed (chain time), then runs the proven 5 SOL scenario:
// buy, exact fee split, sell half, full exit to zero.
const fs = require("fs");
const path = require("path");
const {
  Connection, Keypair, PublicKey, SystemProgram, Transaction,
  TransactionInstruction, LAMPORTS_PER_SOL,
} = require("@solana/web3.js");

const DIR = __dirname;
const load = (name) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(DIR, name), "utf8"))));
const programId = new PublicKey(fs.readFileSync(path.join(DIR, "program-id.txt"), "utf8").trim());
const conn = new Connection("https://api.devnet.solana.com", "confirmed");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);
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
const readPosition = (data) => Number(data.readBigUInt64LE(65)) / 1e6;

(async () => {
  const deployer = load("deployer.json");
  const creator = load("creator.json");
  const house = load("house.json");
  const buyer = load("buyer.json");
  const coinIdBuf = u64(1n);
  const [coinPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("coin"), creator.publicKey.toBuffer(), coinIdBuf], programId);
  const [buyerPos] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), coinPda.toBuffer(), buyer.publicKey.toBuffer()], programId);

  // Wait for the sniper window to pass, judged by chain time.
  const acct0 = await conn.getAccountInfo(coinPda);
  const launchTs = Number(acct0.data.readBigInt64LE(98));
  log("coin launch chain time:", launchTs, "window ends:", launchTs + 900);
  for (;;) {
    const slot = await conn.getSlot("confirmed");
    const now = await conn.getBlockTime(slot);
    if (now && now >= launchTs + 905) { log("window passed at chain time", now); break; }
    log("waiting, chain time", now, "of", launchTs + 905);
    await sleep(30000);
  }

  // Fund the buyer to at least 5.6 SOL.
  const bal = await conn.getBalance(buyer.publicKey);
  if (bal < 5.6 * LAMPORTS_PER_SOL) {
    await send([SystemProgram.transfer({
      fromPubkey: deployer.publicKey, toPubkey: buyer.publicKey,
      lamports: Math.round(5.6 * LAMPORTS_PER_SOL) - bal,
    })], [deployer]);
    log("buyer funded to 5.6 SOL");
  }

  const creatorBefore = await conn.getBalance(creator.publicKey);
  const houseBefore = await conn.getBalance(house.publicKey);

  // Buy with 5 SOL.
  await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: creator.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ], data: ix(1, u64(5 * LAMPORTS_PER_SOL)),
  })], [buyer]);
  let pos = await conn.getAccountInfo(buyerPos);
  const holding = readPosition(pos.data);
  log("after 5 SOL buy, buyer holds:", holding.toLocaleString(), "tokens");
  if (Math.abs(holding - 144613180) > 2) throw new Error("holding far from the proven 144,613,180: " + holding);

  const creatorFee = (await conn.getBalance(creator.publicKey) - creatorBefore) / LAMPORTS_PER_SOL;
  const houseFee = (await conn.getBalance(house.publicKey) - houseBefore) / LAMPORTS_PER_SOL;
  log("fees from that buy: creator", creatorFee, "SOL, house", houseFee, "SOL");
  if (Math.abs(creatorFee - 0.05) > 1e-9 || Math.abs(houseFee - 0.05) > 1e-9)
    throw new Error("fee split mismatch");

  // Sell half, then exit fully.
  await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: creator.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
    ], data: ix(2, u64(Math.floor(holding * 1e6 / 2))),
  })], [buyer]);
  pos = await conn.getAccountInfo(buyerPos);
  const rest = readPosition(pos.data);
  log("after selling half, buyer holds:", rest.toLocaleString(), "tokens");
  await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: creator.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
    ], data: ix(2, u64(Math.round(rest * 1e6))),
  })], [buyer]);
  pos = await conn.getAccountInfo(buyerPos);
  const finalHolding = readPosition(pos.data);
  log("after full exit, buyer holds:", finalHolding, "tokens");
  if (finalHolding !== 0) throw new Error("full exit did not reach zero");
  log("DEVNET BIG BUY TEST PASSED");
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
