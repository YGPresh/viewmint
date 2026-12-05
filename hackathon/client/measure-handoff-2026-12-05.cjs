// Measurement for the 2026-12-05 silent gap repair: where do
// the seconds go between a Buy tap and Phantom opening, on the
// deep link handoff road? Each segment of the panels' own flow
// is timed as the panels run it, over several runs, against
// the public Devnet endpoint (the floor: the live site rides
// its private Helius endpoint when that variable is set, so
// these numbers are the slow bound, and the proportions are
// the finding).
//
// Predict road (PredictTrade.onTrade -> sendSwap), per tap:
//   purse gate pair, quote (ix build, balance read, blockhash,
//   quote simulation), second ix build, blockhash, pre send
//   simulation, then the local handoff (serialise, encrypt,
//   link build).
// Coin road (TestTrade and FormatTrade sendViaLink), per tap:
//   blockhash, pre send simulation, local handoff.
const {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
  ComputeBudgetProgram,
  SystemProgram,
} = require("@solana/web3.js");
const {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
} = require("@solana/spl-token");
const { PROTOCOL_DAO } = require("@pm-amm/sdk");
const nacl = require("tweetnacl");
const bs58 = require("bs58");
const lib = require("./lib.cjs");

const MARKET = new PublicKey("2qQHZW2psC2rFExdJqRKNFmB2yPwtGNQJo2tfzgNxUWj"); // M1
const MUSDC = lib.MUSDC_MINT;
const AMOUNT_IN = 5_000_000;
const RUNS = 5;

const now = () => Number(process.hrtime.bigint()) / 1e6;
async function timed(bucket, label, fn) {
  const t0 = now();
  const out = await fn();
  bucket[label] = (bucket[label] || 0) + (now() - t0);
  return out;
}
function timedSync(bucket, label, fn) {
  const t0 = now();
  const out = fn();
  bucket[label] = (bucket[label] || 0) + (now() - t0);
  return out;
}
const median = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];

function ataIx(payer, owner, mint, offCurve = false) {
  const ata = getAssociatedTokenAddressSync(mint, owner, offCurve);
  return createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint);
}

async function swapIxSet(client, traderKey, direction, amountIn, minOut) {
  const m = await client.fetchMarket(MARKET);
  const authority = m.authority;
  const ixs = [
    ataIx(traderKey, traderKey, client.yesMint(MARKET)),
    ataIx(traderKey, traderKey, client.noMint(MARKET)),
    ataIx(traderKey, traderKey, MUSDC),
    ataIx(traderKey, PROTOCOL_DAO, MUSDC, true),
  ];
  if (!authority.equals(traderKey)) ixs.push(ataIx(traderKey, authority, MUSDC, true));
  ixs.push(await client.ix.swap({ signer: traderKey, market: MARKET, direction, amountIn, minOutput: minOut, creatorAuthority: authority }));
  return ixs;
}

function u64le(n) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}

(async () => {
  const conn = lib.connection();
  const trader = lib.WALLETS.trader().publicKey;
  const client = lib.readOnlyClient(conn);

  // ---------- Predict road ----------
  const predictRuns = [];
  for (let r = 0; r < RUNS; r++) {
    const b = {};
    // Purse gate: the pair in parallel, as onTrade runs it.
    const musdcAta = getAssociatedTokenAddressSync(MUSDC, trader);
    await timed(b, "purse gate (account + balance, parallel)", async () => {
      await Promise.all([
        conn.getAccountInfo(trader),
        conn.getTokenAccountBalance(musdcAta),
      ]);
    });
    // Quote, the panel's own order: ix build, balance, blockhash, sim.
    const outAta = getAssociatedTokenAddressSync(client.yesMint(MARKET), trader);
    const quoteIxs = await timed(b, "quote: ix build (incl. market fetch)", () =>
      swapIxSet(client, trader, "usdcToYes", AMOUNT_IN, 0)
    );
    await timed(b, "quote: pre balance read", () => conn.getTokenAccountBalance(outAta));
    const qbh = await timed(b, "quote: blockhash", () => conn.getLatestBlockhash("confirmed"));
    const simTx = new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      ...quoteIxs
    );
    simTx.recentBlockhash = qbh.blockhash;
    simTx.feePayer = trader;
    const sim = await timed(b, "quote: simulation", () =>
      conn.simulateTransaction(simTx, undefined, [outAta])
    );
    if (sim.value.err) throw new Error("quote sim failed: " + JSON.stringify(sim.value.err));
    const acct = sim.value.accounts[0];
    const quoted = Number(Buffer.from(acct.data[0], "base64").readBigUInt64LE(64)) -
      Number((await conn.getTokenAccountBalance(outAta)).value.amount);
    // Second build and the pre send simulation of the exact tx.
    const ixs = await timed(b, "build: ix build (real minOut)", () =>
      swapIxSet(client, trader, "usdcToYes", AMOUNT_IN, Math.floor(quoted * 0.99))
    );
    const latest = await timed(b, "build: blockhash", () => conn.getLatestBlockhash("confirmed"));
    const tx = new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      ...ixs
    );
    tx.recentBlockhash = latest.blockhash;
    tx.feePayer = trader;
    const sim2 = await timed(b, "build: pre send simulation", () => conn.simulateTransaction(tx));
    if (sim2.value.err) throw new Error("pre send sim failed: " + JSON.stringify(sim2.value.err));
    // Local handoff: serialise, then the encrypt and link build
    // phantomLink performs (nacl box + bs58 + URL), no navigation.
    timedSync(b, "handoff: serialise + encrypt + link (local)", () => {
      const bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
      const kp = nacl.box.keyPair();
      const nonce = nacl.randomBytes(24);
      const payload = nacl.box(
        Buffer.from(JSON.stringify({ transaction: bs58.encode(bytes), session: "x".repeat(88) })),
        nonce,
        kp.publicKey,
        kp.secretKey
      );
      const url = `https://phantom.app/ul/v1/signAndSendTransaction?dapp_encryption_public_key=${bs58.encode(kp.publicKey)}&nonce=${bs58.encode(nonce)}&payload=${bs58.encode(payload)}&redirect_link=${encodeURIComponent("https://viewmintapp.vercel.app/predict")}`;
      if (url.length < 10) throw new Error("url build failed");
    });
    b.TOTAL = Object.values(b).reduce((a, v) => a + v, 0);
    predictRuns.push(b);
    console.log(`predict run ${r + 1}: total ${b.TOTAL.toFixed(0)}ms`);
  }

  // ---------- Coin road (TestTrade / FormatTrade sendViaLink) ----------
  const COIN_PROGRAM = new PublicKey("3AmeTXcuKD1ZczCUt7tCmkPDndXgwZ85mnEnNpvEACEq");
  const CREATOR = new PublicKey("EXDE3fm4AX82LroHYWD3Byr5LM9vdZDqPdhbAsaaGpXo");
  const HOUSE = new PublicKey("hDJVSBmkc1eJWLxtT41PazsJcrgiVqhNtWBEC24znE9");
  const [coinPda] = PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("coin"), CREATOR.toBuffer(), u64le(1)],
    COIN_PROGRAM
  );
  const [positionPda] = PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("position"), coinPda.toBuffer(), trader.toBuffer()],
    COIN_PROGRAM
  );
  const ixData = (disc, amount) => Buffer.concat([Buffer.from([disc]), u64le(amount)]);
  const coinRuns = [];
  for (let r = 0; r < RUNS; r++) {
    const b = {};
    const ix = new TransactionInstruction({
      programId: COIN_PROGRAM,
      keys: [
        { pubkey: trader, isSigner: true, isWritable: true },
        { pubkey: coinPda, isSigner: false, isWritable: true },
        { pubkey: positionPda, isSigner: false, isWritable: true },
        { pubkey: CREATOR, isSigner: false, isWritable: true },
        { pubkey: HOUSE, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: ixData(1, 500_000_000n),
    });
    const latest = await timed(b, "blockhash", () => conn.getLatestBlockhash("confirmed"));
    const tx = new Transaction();
    tx.add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }),
      ix
    );
    tx.recentBlockhash = latest.blockhash;
    tx.feePayer = trader;
    const sim = await timed(b, "pre send simulation", () => conn.simulateTransaction(tx));
    if (sim.value.err) throw new Error("coin sim failed: " + JSON.stringify(sim.value.err));
    timedSync(b, "handoff local (serialise + encrypt + link)", () => {
      const bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
      const kp = nacl.box.keyPair();
      const nonce = nacl.randomBytes(24);
      const payload = nacl.box(
        Buffer.from(JSON.stringify({ transaction: bs58.encode(bytes), session: "x".repeat(88) })),
        nonce,
        kp.publicKey,
        kp.secretKey
      );
      if (payload.length < 10) throw new Error("encrypt failed");
    });
    b.TOTAL = Object.values(b).reduce((a, v) => a + v, 0);
    coinRuns.push(b);
    console.log(`coin run ${r + 1}: total ${b.TOTAL.toFixed(0)}ms`);
  }

  console.log("\n=== MEDIANS over", RUNS, "runs (public Devnet endpoint) ===");
  for (const label of Object.keys(predictRuns[0])) {
    console.log(`predict ${label}: ${median(predictRuns.map((b) => b[label])).toFixed(0)}ms`);
  }
  for (const label of Object.keys(coinRuns[0])) {
    console.log(`coin ${label}: ${median(coinRuns.map((b) => b[label])).toFixed(0)}ms`);
  }
})().catch((e) => {
  console.error("MEASURE FAILED:", e.message || e);
  process.exit(1);
});
