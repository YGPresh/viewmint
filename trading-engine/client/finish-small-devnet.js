// Finish the Devnet small trade test from live state: the first 0.2 SOL buy
// already landed (6,685,653.729 tokens). This run snapshots fees on a second
// small buy, then sells half and exits fully, asserting zero at the end.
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
const readCoin = (data) => ({
  vSol: Number(data.readBigUInt64LE(65)) / LAMPORTS_PER_SOL,
  realSol: Number(data.readBigUInt64LE(81)) / LAMPORTS_PER_SOL,
  tokensSold: Number(data.readBigUInt64LE(89)) / 1e6,
  graduated: data[97],
});

(async () => {
  const creator = load("creator.json");
  const house = load("house.json");
  const buyer = load("buyer.json");
  const coinIdBuf = u64(1n);
  const [coinPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("coin"), creator.publicKey.toBuffer(), coinIdBuf], programId);
  const [buyerPos] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), coinPda.toBuffer(), buyer.publicKey.toBuffer()], programId);

  let pos = await conn.getAccountInfo(buyerPos);
  const startHolding = readPosition(pos.data);
  console.log("starting holding:", startHolding.toLocaleString(), "tokens");
  if (Math.floor(startHolding) !== 6685653) throw new Error("unexpected starting holding " + startHolding);

  // Second small buy, 0.1 SOL, with fee snapshots around it.
  const creatorBefore = await conn.getBalance(creator.publicKey);
  const houseBefore = await conn.getBalance(house.publicKey);
  await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: creator.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ], data: ix(1, u64(0.1 * LAMPORTS_PER_SOL)),
  })], [buyer]);
  const creatorFee = (await conn.getBalance(creator.publicKey) - creatorBefore) / LAMPORTS_PER_SOL;
  const houseFee = (await conn.getBalance(house.publicKey) - houseBefore) / LAMPORTS_PER_SOL;
  console.log("fees from the 0.1 SOL buy: creator", creatorFee, "SOL, house", houseFee, "SOL");
  if (Math.abs(creatorFee - 0.001) > 1e-9 || Math.abs(houseFee - 0.001) > 1e-9)
    throw new Error("fee split mismatch");
  pos = await conn.getAccountInfo(buyerPos);
  const holding = readPosition(pos.data);
  console.log("holding after second buy:", holding.toLocaleString(), "tokens");

  // Sell half of everything.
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
  console.log("after selling half, buyer holds:", readPosition(pos.data).toLocaleString(), "tokens");

  // Exit fully.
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
  const finalHolding = readPosition(pos.data);
  console.log("after full exit, buyer holds:", finalHolding, "tokens. Exit was never blocked.");
  if (finalHolding !== 0) throw new Error("full exit did not reach zero");
  const acct = await conn.getAccountInfo(coinPda);
  console.log("final coin state:", JSON.stringify(readCoin(acct.data)));
  console.log("DEVNET SMALL TRADE TEST PASSED");
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
