// ViewMint engine, live trade test against a local Solana validator.
// Creates a coin, buys, sells, exits fully, and reads every state back.
// Run after the program is deployed. Keys and the program id come from
// the files the deploy step writes beside this script's workspace copy.
const fs = require("fs");
const path = require("path");
const {
  Connection, Keypair, PublicKey, SystemProgram, Transaction,
  TransactionInstruction, LAMPORTS_PER_SOL, sendAndConfirmTransaction,
} = require("@solana/web3.js");

const DIR = __dirname;
const load = (name) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(DIR, name), "utf8"))));
const programId = new PublicKey(fs.readFileSync(path.join(DIR, "program-id.txt"), "utf8").trim());
const conn = new Connection("http://127.0.0.1:8899", "confirmed");

const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const ix = (tag, payload) => Buffer.concat([Buffer.from([tag]), payload]);

async function send(ixs, signers) {
  const tx = new Transaction().add(...ixs);
  return sendAndConfirmTransaction(conn, tx, signers, { commitment: "confirmed" });
}

function readCoin(data) {
  return {
    vSol: Number(data.readBigUInt64LE(65)) / LAMPORTS_PER_SOL,
    realSol: Number(data.readBigUInt64LE(81)) / LAMPORTS_PER_SOL,
    tokensSold: Number(data.readBigUInt64LE(89)) / 1e6,
    graduated: data[97],
  };
}
function readPosition(data) {
  return Number(data.readBigUInt64LE(65)) / 1e6;
}

(async () => {
  const creator = load("creator.json");
  const house = load("house.json");
  const buyer = load("buyer.json");
  const coinId = 1n;
  const coinIdBuf = u64(coinId);
  const [coinPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("coin"), creator.publicKey.toBuffer(), coinIdBuf], programId);
  const [buyerPos] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), coinPda.toBuffer(), buyer.publicKey.toBuffer()], programId);

  console.log("program:", programId.toBase58());
  console.log("coin PDA:", coinPda.toBase58());

  // 1. Create the coin
  await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: creator.publicKey, isSigner: true, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: false },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ], data: ix(0, coinIdBuf),
  })], [creator]);
  let acct = await conn.getAccountInfo(coinPda);
  console.log("coin created:", JSON.stringify(readCoin(acct.data)));

  const creatorBefore = await conn.getBalance(creator.publicKey);
  const houseBefore = await conn.getBalance(house.publicKey);

  // 2. Buy with 5 SOL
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
  acct = await conn.getAccountInfo(coinPda);
  let pos = await conn.getAccountInfo(buyerPos);
  const holding = readPosition(pos.data);
  console.log("after 5 SOL buy:", JSON.stringify(readCoin(acct.data)), "buyer holds:", holding.toLocaleString(), "tokens");

  const creatorFee = (await conn.getBalance(creator.publicKey) - creatorBefore) / LAMPORTS_PER_SOL;
  const houseFee = (await conn.getBalance(house.publicKey) - houseBefore) / LAMPORTS_PER_SOL;
  console.log("fees from that buy: creator", creatorFee, "SOL, house", houseFee, "SOL");

  // 3. Sell half
  const half = Math.floor(holding * 1e6 / 2);
  const buyerBefore = await conn.getBalance(buyer.publicKey);
  await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: creator.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
    ], data: ix(2, u64(half)),
  })], [buyer]);
  const gotBack = (await conn.getBalance(buyer.publicKey) - buyerBefore) / LAMPORTS_PER_SOL;
  console.log("sold half, buyer received about", gotBack.toFixed(4), "SOL (minus network fee)");

  // 4. Exit fully: the exit must never be blocked
  pos = await conn.getAccountInfo(buyerPos);
  const rest = readPosition(pos.data);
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
  console.log("after full exit, buyer holds:", readPosition(pos.data), "tokens. Exit was never blocked.");
  console.log("LIVE TRADE TEST COMPLETE");
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
