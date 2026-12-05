// Reproduction of Bami's 2026-12-05 05:15 WAT Predict failure.
// Mirrors PredictTrade.js exactly: quote by simulation (minOutput 0,
// read the output account's post balance), swap instruction set,
// fresh blockhash at build time, simulate, sign — then the phone
// round trip: the signed transaction is held while the chain's
// block height walks past the blockhash's lastValidBlockHeight,
// and finally broadcast with submitPhantomSignResult's exact call
// (sendRawTransaction, skipPreflight false). Captures the error.
const {
  PublicKey,
  Transaction,
  ComputeBudgetProgram,
} = require("@solana/web3.js");
const {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
} = require("@solana/spl-token");
const { PROTOCOL_DAO } = require("@pm-amm/sdk");
const lib = require("./lib.cjs");

const MARKET = new PublicKey("2qQHZW2psC2rFExdJqRKNFmB2yPwtGNQJo2tfzgNxUWj"); // M1
const MUSDC = lib.MUSDC_MINT || new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const AMOUNT_IN = 5_000_000; // 5 mUSDC
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  if (!authority.equals(traderKey)) {
    ixs.push(ataIx(traderKey, authority, MUSDC, true));
  }
  ixs.push(
    await client.ix.swap({
      signer: traderKey,
      market: MARKET,
      direction,
      amountIn,
      minOutput: minOut,
      creatorAuthority: authority,
    })
  );
  return ixs;
}

async function quoteOutput(conn, client, traderKey, direction, amountIn) {
  const outMint = direction === "usdcToYes" ? client.yesMint(MARKET) : client.noMint(MARKET);
  const outAta = getAssociatedTokenAddressSync(outMint, traderKey);
  const quoteIxs = await swapIxSet(client, traderKey, direction, amountIn, 0);
  let pre = 0;
  try {
    pre = Number((await conn.getTokenAccountBalance(outAta)).value.amount);
  } catch { pre = 0; }
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  const simTx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ...quoteIxs
  );
  simTx.recentBlockhash = blockhash;
  simTx.feePayer = traderKey;
  const sim = await conn.simulateTransaction(simTx, undefined, [outAta]);
  if (sim.value.err) throw new Error("quote sim failed: " + JSON.stringify(sim.value.err));
  const acct = sim.value.accounts && sim.value.accounts[0];
  const post = Number(Buffer.from(acct.data[0], "base64").readBigUInt64LE(64));
  return post - pre;
}

async function main() {
  const conn = lib.connection();
  const trader = lib.WALLETS.trader();
  const client = lib.readOnlyClient(conn);
  const traderKey = trader.publicKey;
  console.log("bench trader:", traderKey.toBase58());

  const quoted = await quoteOutput(conn, client, traderKey, "usdcToYes", AMOUNT_IN);
  console.log("quoted output (raw):", quoted);
  const minOut = Math.floor(quoted * 0.99);

  const ixs = await swapIxSet(client, traderKey, "usdcToYes", AMOUNT_IN, minOut);
  const latest = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ...ixs
  );
  tx.recentBlockhash = latest.blockhash;
  tx.feePayer = traderKey;
  const sim = await conn.simulateTransaction(tx);
  console.log("pre-sign simulation err:", JSON.stringify(sim.value.err));
  if (sim.value.err) throw new Error("simulation failed before signing");

  // Phantom's part: sign in the app. The bench signs here, then
  // the round trip delay begins.
  tx.sign(trader);
  const raw = tx.serialize();
  const sig = tx.signatures[0].signature;
  const bs58 = require("bs58");
  console.log("signed. signature:", bs58.encode(sig));
  console.log("blockhash:", latest.blockhash, "lastValidBlockHeight:", latest.lastValidBlockHeight);

  // The round trip: wait until the chain walks past the window.
  let height = await conn.getBlockHeight("confirmed");
  console.log("block height now:", height, "— waiting for it to pass", latest.lastValidBlockHeight, "…");
  const deadline = Date.now() + 240000;
  while (height <= latest.lastValidBlockHeight) {
    if (Date.now() > deadline) throw new Error("timed out waiting for expiry");
    await sleep(5000);
    height = await conn.getBlockHeight("confirmed");
  }
  console.log("block height now:", height, "— the window has closed. Broadcasting the signed trade exactly as submitPhantomSignResult does…");

  try {
    const signature = await conn.sendRawTransaction(raw, { skipPreflight: false });
    console.log("UNEXPECTED: send accepted, signature", signature);
    const st = await conn.getSignatureStatus(signature);
    console.log("status:", JSON.stringify(st && st.value));
  } catch (e) {
    console.log("SEND FAILED — name:", e.name);
    console.log("SEND FAILED — message:", e.message);
    if (e.logs) console.log("logs:", JSON.stringify(e.logs));
    if (e.code !== undefined) console.log("code:", e.code);
  }
  // And confirm nothing landed for that signature.
  const st = await conn.getSignatureStatus(bs58.encode(sig), { searchTransactionHistory: true });
  console.log("signature status after failed send:", JSON.stringify(st && st.value));
}

main().catch((e) => { console.error("FATAL", e); process.exit(1); });
