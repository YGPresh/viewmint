// ViewMint engine, Devnet trade test, small in-window scenario.
// The anti sniper rule caps any wallet at 1 percent of supply during the
// first 15 minutes, so this run uses a 0.2 SOL buy (6,685,653 tokens in the
// proven harness). The full 5 SOL scenario runs in big-buy-devnet.js after
// the window passes. Sends and confirmations are HTTP only (no websocket).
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
  const deployer = load("deployer.json");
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

  // Fund creator and buyer from the deployer (devnet airdrops are unreliable).
  const fund = async (to, sol) => {
    const bal = await conn.getBalance(to.publicKey);
    if (bal >= sol * LAMPORTS_PER_SOL) return;
    await send([SystemProgram.transfer({
      fromPubkey: deployer.publicKey, toPubkey: to.publicKey,
      lamports: Math.round(sol * LAMPORTS_PER_SOL) - bal,
    })], [deployer]);
    console.log("funded", to.publicKey.toBase58(), "to", sol, "SOL");
  };
  await fund(creator, 0.3);
  await fund(buyer, 1.0);

  // 1. Create the coin (site test coin: creator + id 1)
  const existing = await conn.getAccountInfo(coinPda);
  if (!existing) {
    await send([new TransactionInstruction({
      programId, keys: [
        { pubkey: creator.publicKey, isSigner: true, isWritable: true },
        { pubkey: house.publicKey, isSigner: false, isWritable: false },
        { pubkey: coinPda, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ], data: ix(0, coinIdBuf),
    })], [creator]);
    console.log("coin created");
  } else {
    console.log("coin already exists, reusing");
  }
  let acct = await conn.getAccountInfo(coinPda);
  console.log("coin state:", JSON.stringify(readCoin(acct.data)));

  const creatorBefore = await conn.getBalance(creator.publicKey);
  const houseBefore = await conn.getBalance(house.publicKey);

  // 2. Buy with 0.2 SOL (inside the sniper window, under the 1 percent cap)
  await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: creator.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ], data: ix(1, u64(0.2 * LAMPORTS_PER_SOL)),
  })], [buyer]);
  acct = await conn.getAccountInfo(coinPda);
  let pos = await conn.getAccountInfo(buyerPos);
  const holding = readPosition(pos.data);
  console.log("after 0.2 SOL buy:", JSON.stringify(readCoin(acct.data)), "buyer holds:", holding.toLocaleString(), "tokens");
  if (holding !== 6685653) throw new Error("holding mismatch, expected 6,685,653 got " + holding);

  const creatorFee = (await conn.getBalance(creator.publicKey) - creatorBefore) / LAMPORTS_PER_SOL;
  const houseFee = (await conn.getBalance(house.publicKey) - houseBefore) / LAMPORTS_PER_SOL;
  console.log("fees from that buy: creator", creatorFee, "SOL, house", houseFee, "SOL");
  if (Math.abs(creatorFee - 0.002) > 1e-9 || Math.abs(houseFee - 0.002) > 1e-9)
    throw new Error("fee split mismatch");

  // 3. Sell half
  const half = Math.floor(holding * 1e6 / 2);
  await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: creator.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
    ], data: ix(2, u64(half)),
  })], [buyer]);
  pos = await conn.getAccountInfo(buyerPos);
  console.log("after selling half, buyer holds:", readPosition(pos.data).toLocaleString(), "tokens");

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
  const finalHolding = readPosition(pos.data);
  console.log("after full exit, buyer holds:", finalHolding, "tokens. Exit was never blocked.");
  if (finalHolding !== 0) throw new Error("full exit did not reach zero");
  acct = await conn.getAccountInfo(coinPda);
  console.log("final coin state:", JSON.stringify(readCoin(acct.data)));
  console.log("DEVNET SMALL TRADE TEST PASSED");
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
