// Diagnosis for the 2026-12-05 Phantom banner: "Failed to
// simulate the results of this request" on Bami's iPhone, his
// main wallet, a Predict M1 trade handed over the deep link
// sign road.
//
// The site builds a Devnet transaction and hands the bytes to
// Phantom. Phantom previews (simulates) the transaction on
// its own side. This script builds the identical transaction
// the site builds (same instruction set, same compute budget,
// fresh Devnet blockhash, bench trader as the signer) and
// then simulates THE SAME BYTES through different doors:
//
//   A. public Devnet RPC (the site's own fallback endpoint;
//      the Helius Devnet relay sealed in Vercel is the same
//      cluster behind a private door, and simulation is a
//      property of the cluster, not the relay)
//   B. public Mainnet RPC (what a wallet set to Mainnet,
//      Testnet Mode off, would simulate against)
//   C. Devnet RPC with an evicted (stale) blockhash, to
//      separate "window expired" from "wrong cluster"
//   D. shape stats + the Devnet fee for the message
//
// And a separate read of Bami's main wallet on Devnet.
const {
  Connection,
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
const MUSDC = lib.MUSDC_MINT;
const AMOUNT_IN = 5_000_000;
const BAMI = new PublicKey("Ezkj1p2ZqMTuEdoigY883N35kggybutHjx7W9UumR3Hw");
const MAINNET_RPC = "https://api.mainnet-beta.solana.com";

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

function summariseSim(label, simOrErr) {
  if (simOrErr && simOrErr.__thrown) {
    console.log(`${label}: RPC THREW: ${simOrErr.message}`);
    return;
  }
  const v = simOrErr.value;
  console.log(`${label}: err=${JSON.stringify(v.err)} units=${v.unitsConsumed ?? "n/a"}`);
  if (v.err && v.logs) console.log(`   logs tail: ${v.logs.slice(-4).join(" | ")}`);
}

async function trySim(conn, tx) {
  try {
    return await conn.simulateTransaction(tx);
  } catch (e) {
    return { __thrown: true, message: e.message };
  }
}

async function main() {
  const devnet = lib.connection();
  const mainnet = new Connection(MAINNET_RPC, { commitment: "confirmed" });
  const trader = lib.WALLETS.trader();
  const key = trader.publicKey;
  const client = lib.readOnlyClient(devnet);

  // Quote exactly as the site does (simulation with minOutput 0).
  const quoted = await lib.quoteSwap(devnet, client, trader, MARKET, "usdcToYes", AMOUNT_IN);
  if (quoted === null) throw new Error("bench quote failed; cannot proceed");
  const minOut = Math.floor(quoted * 0.99);
  console.log(`quote ok: 5 mUSDC -> ${quoted} raw YES, minOut ${minOut}`);

  // Build the trade exactly as PredictTrade builds it.
  const ixs = await swapIxSet(client, key, "usdcToYes", AMOUNT_IN, minOut);
  const latest = await devnet.getLatestBlockhash("confirmed");
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ...ixs
  );
  tx.recentBlockhash = latest.blockhash;
  tx.feePayer = key;
  const bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false });

  // D. Shape stats.
  console.log(`shape: ${tx.instructions.length} instructions, ${tx.compileMessage().accountKeys.length} account keys, ${bytes.length} bytes, legacy (no lookup tables)`);

  // A. Devnet simulation of the exact bytes Phantom would receive.
  summariseSim("A devnet simulate", await trySim(devnet, Transaction.from(bytes)));

  // B. Mainnet simulation of the identical bytes.
  summariseSim("B mainnet simulate", await trySim(mainnet, Transaction.from(bytes)));

  // C. Devnet simulation with an evicted blockhash.
  const slot = await devnet.getSlot("confirmed");
  const oldBlock = await devnet.getBlock(Math.max(slot - 1200, 0), { maxSupportedTransactionVersion: 0, transactionDetails: "none", rewards: false });
  const staleTx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ...(await swapIxSet(client, key, "usdcToYes", AMOUNT_IN, minOut))
  );
  staleTx.recentBlockhash = oldBlock.blockhash;
  staleTx.feePayer = key;
  summariseSim("C devnet simulate, stale blockhash", await trySim(devnet, staleTx));

  // D2. The fee the chain itself charges for this message on Devnet.
  const fee = await devnet.getFeeForMessage(tx.compileMessage(), "confirmed");
  console.log(`devnet fee for message: ${fee.value} lamports (${fee.value / 1e9} SOL)`);

  // Bami's main wallet on Devnet: balances and this morning's signatures.
  console.log("\n--- Bami main wallet (Devnet) ---");
  const sol = await devnet.getBalance(BAMI);
  const musdc = await lib.musdcBalance(devnet, BAMI);
  console.log(`SOL ${sol / 1e9} · mUSDC ${musdc}`);
  const sigs = await devnet.getSignaturesForAddress(BAMI, { limit: 40 });
  const since = Math.floor(new Date("2026-12-04T23:00:00Z").getTime() / 1000); // Dec 5 00:00 WAT
  const recent = sigs.filter((s) => (s.blockTime || 0) >= since);
  console.log(`signatures since Dec 5 00:00 WAT: ${recent.length} (of ${sigs.length} read)`);
  for (const s of recent) {
    console.log(`  ${s.signature} · ${new Date(s.blockTime * 1000).toISOString()} · err=${JSON.stringify(s.err)}`);
  }
  const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
  const accounts = await devnet.getParsedTokenAccountsByOwner(BAMI, { programId: tokenProgram });
  for (const a of accounts.value) {
    const info = a.account.data.parsed.info;
    const amt = info.tokenAmount.uiAmount;
    if (amt && amt > 0) console.log(`  holds ${amt} of mint ${info.mint}`);
  }
}

main().catch((e) => { console.error("DIAG FAILED:", e.message); process.exit(1); });
