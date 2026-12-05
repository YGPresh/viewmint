// Peace's own walk, Dec 5: buy the Documentary Story format
// coin with the bench buyer wallet, then sell half of what
// landed. Same instruction set and key order FormatTrade
// builds on the site. Timings recorded for the walk report.
const fs = require("fs");
const path = require("path");
const {
  Connection, Keypair, PublicKey, SystemProgram, Transaction,
  TransactionInstruction, LAMPORTS_PER_SOL,
} = require("@solana/web3.js");

const DIR = path.join(__dirname, "..", "..", "trading-engine", "client");
const load = (name) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(DIR, name), "utf8"))));
const programId = new PublicKey(fs.readFileSync(path.join(DIR, "program-id.txt"), "utf8").trim());
const conn = new Connection("https://api.devnet.solana.com", "confirmed");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const ix = (tag, payload) => Buffer.concat([Buffer.from([tag]), payload]);

async function sendHttp(tx, signers) {
  const t0 = Date.now();
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = signers[0].publicKey;
  tx.sign(...signers);
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  while (Date.now() - t0 < 90000) {
    const st = await conn.getSignatureStatus(sig, { searchTransactionHistory: false });
    const s = st && st.value;
    if (s) {
      if (s.err) throw new Error("tx failed on chain: " + JSON.stringify(s.err));
      if (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized") {
        return { sig, ms: Date.now() - t0 };
      }
    }
    await sleep(2000);
  }
  throw new Error("confirmation timeout for " + sig);
}
const send = (ixs, signers) => sendHttp(new Transaction().add(...ixs), signers);
const readPosition = (data) => Number(data.readBigUInt64LE(65)) / 1e6;
const readCoin = (data) => ({
  realSol: Number(data.readBigUInt64LE(81)) / LAMPORTS_PER_SOL,
  tokensSold: Number(data.readBigUInt64LE(89)) / 1e6,
  graduated: data[97],
});

(async () => {
  const buyer = load("buyer.json");
  const pool = load("format-claim-pool.json");
  const house = load("house.json");
  const deployer = load("deployer.json");
  const coinPda = new PublicKey("5JwPyHe3Fibu3mMDQpgxijQMPgoMoZKepaT1SH39N9xi");
  const [buyerPos] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), coinPda.toBuffer(), buyer.publicKey.toBuffer()], programId);
  console.log("pool (creator):", pool.publicKey.toBase58());
  let bal = (await conn.getBalance(buyer.publicKey)) / LAMPORTS_PER_SOL;
  console.log("buyer SOL before:", bal);
  if (bal < 0.3) {
    await send([SystemProgram.transfer({
      fromPubkey: deployer.publicKey, toPubkey: buyer.publicKey,
      lamports: Math.round((1.0 - bal) * LAMPORTS_PER_SOL),
    })], [deployer]);
    bal = (await conn.getBalance(buyer.publicKey)) / LAMPORTS_PER_SOL;
    console.log("topped up from bench deployer, buyer SOL now:", bal);
  }
  let posInfo = await conn.getAccountInfo(buyerPos);
  const heldBefore = posInfo ? readPosition(posInfo.data) : 0;
  console.log("buyer format coin holding before:", heldBefore);

  const buy = await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: pool.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ], data: ix(1, u64(Math.round(0.05 * LAMPORTS_PER_SOL))),
  })], [buyer]);
  posInfo = await conn.getAccountInfo(buyerPos);
  const heldAfterBuy = readPosition(posInfo.data);
  const gained = heldAfterBuy - heldBefore;
  console.log(`BUY ok in ${buy.ms}ms: ${buy.sig} · gained ${gained.toLocaleString()} tokens · holds ${heldAfterBuy.toLocaleString()}`);
  let acct = await conn.getAccountInfo(coinPda);
  console.log("coin state after buy:", JSON.stringify(readCoin(acct.data)));

  const sellAmount = Math.floor(gained / 2);
  const sell = await send([new TransactionInstruction({
    programId, keys: [
      { pubkey: buyer.publicKey, isSigner: true, isWritable: true },
      { pubkey: coinPda, isSigner: false, isWritable: true },
      { pubkey: buyerPos, isSigner: false, isWritable: true },
      { pubkey: pool.publicKey, isSigner: false, isWritable: true },
      { pubkey: house.publicKey, isSigner: false, isWritable: true },
    ], data: ix(2, u64(Math.round(sellAmount * 1e6))),
  })], [buyer]);
  posInfo = await conn.getAccountInfo(buyerPos);
  const heldAfterSell = readPosition(posInfo.data);
  const solAfter = (await conn.getBalance(buyer.publicKey)) / LAMPORTS_PER_SOL;
  console.log(`SELL ok in ${sell.ms}ms: ${sell.sig} · sold ${sellAmount.toLocaleString()} · holds ${heldAfterSell.toLocaleString()} · buyer SOL now ${solAfter}`);
  acct = await conn.getAccountInfo(coinPda);
  console.log("coin state after sell:", JSON.stringify(readCoin(acct.data)));
  console.log("WALK COIN TRADE OK");
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
