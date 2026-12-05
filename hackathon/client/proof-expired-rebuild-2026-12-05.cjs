// Proof of the 2026-12-05 cure, running the patched return
// landing's exact steps against the real chain:
//   1. build + sign a 5 mUSDC M1 YES trade (the bench wallet
//      stands in for Phantom's signature),
//   2. hold it past its blockhash window (the slow phone round
//      trip),
//   3. broadcast -> expect the expired class,
//   4. rebuild ONCE: re quote the identical trade, run the
//      material move guard against the original quote, rebuild
//      on a fresh blockhash, simulate, sign once more, send,
//   5. confirm and verify the position on chain.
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
const bs58 = require("bs58");
const lib = require("./lib.cjs");

const MARKET = new PublicKey("2qQHZW2psC2rFExdJqRKNFmB2yPwtGNQJo2tfzgNxUWj"); // M1
const MUSDC = lib.MUSDC_MINT;
const AMOUNT_IN = 5_000_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function classifySendError(e) {
  const parts = [e && e.message ? e.message : String(e || "")];
  if (e && Array.isArray(e.logs)) parts.push(e.logs.join(" "));
  const raw = parts.join(" ").toLowerCase();
  if (/blockhash not found|blockhashnotfound|blockheight exceeded|transactionexpired/.test(raw)) return "expired";
  if ((e && e.code === 429) || /\b429\b|rate limit/.test(raw)) return "ratelimit";
  if (e && e.name === "SendTransactionError") return "simulation";
  return "unknown";
}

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

async function quoteOutput(conn, client, traderKey, direction, amountIn) {
  const outAta = getAssociatedTokenAddressSync(client.yesMint(MARKET), traderKey);
  const quoteIxs = await swapIxSet(client, traderKey, direction, amountIn, 0);
  let pre = 0;
  try { pre = Number((await conn.getTokenAccountBalance(outAta)).value.amount); } catch { pre = 0; }
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  const simTx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), ...quoteIxs);
  simTx.recentBlockhash = blockhash;
  simTx.feePayer = traderKey;
  const sim = await conn.simulateTransaction(simTx, undefined, [outAta]);
  if (sim.value.err) throw new Error("quote sim failed");
  const post = Number(Buffer.from(sim.value.accounts[0].data[0], "base64").readBigUInt64LE(64));
  return post - pre;
}

async function buildAndSign(conn, client, trader, minOut) {
  const ixs = await swapIxSet(client, trader.publicKey, "usdcToYes", AMOUNT_IN, minOut);
  const latest = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), ...ixs);
  tx.recentBlockhash = latest.blockhash;
  tx.feePayer = trader.publicKey;
  const sim = await conn.simulateTransaction(tx);
  if (sim.value.err) throw new Error("pre-sign simulation failed: " + JSON.stringify(sim.value.err));
  tx.sign(trader);
  return { raw: tx.serialize(), latest };
}

async function tokenBal(conn, mint, owner) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try { return Number((await conn.getTokenAccountBalance(ata)).value.uiAmount); } catch { return 0; }
}

async function main() {
  const conn = lib.connection();
  const trader = lib.WALLETS.trader();
  const client = lib.readOnlyClient(conn);
  const key = trader.publicKey;
  const yesMint = client.yesMint(MARKET);
  const yesBefore = await tokenBal(conn, yesMint, key);
  const musdcBefore = await tokenBal(conn, MUSDC, key);
  console.log(`before: YES ${yesBefore} · mUSDC ${musdcBefore}`);

  // 1-2. Build, sign, then the slow round trip.
  const quoted = await quoteOutput(conn, client, key, "usdcToYes", AMOUNT_IN);
  console.log("original quote (raw):", quoted);
  const first = await buildAndSign(conn, client, trader, Math.floor(quoted * 0.99));
  let height = await conn.getBlockHeight("confirmed");
  console.log(`signed; window closes at ${first.latest.lastValidBlockHeight}, height now ${height}. Holding for the slow round trip…`);
  const deadline = Date.now() + 240000;
  while (height <= first.latest.lastValidBlockHeight) {
    if (Date.now() > deadline) throw new Error("expiry wait timed out");
    await sleep(5000);
    height = await conn.getBlockHeight("confirmed");
  }
  console.log("height now", height, "— window closed. Broadcasting the returned signed trade…");

  // 3. The landing's send, exactly as submitPhantomSignResult.
  let sendErr = null;
  try {
    await conn.sendRawTransaction(first.raw, { skipPreflight: false });
  } catch (e) { sendErr = e; }
  if (!sendErr) throw new Error("unexpected: the stale trade was accepted");
  const cls = classifySendError(sendErr);
  console.log("send failed as expected; class:", cls, "·", sendErr.message.split("\n")[1] || sendErr.message);
  if (cls !== "expired") throw new Error("expected the expired class");

  // 4. The one rebuild, with the material move guard.
  const requoted = await quoteOutput(conn, client, key, "usdcToYes", AMOUNT_IN);
  console.log("rebuild quote (raw):", requoted);
  if (requoted < quoted * 0.98) throw new Error("material move guard would stop this rebuild");
  console.log("material move guard: passed (fresh quote within 2% of approved)");
  const rebuilt = await buildAndSign(conn, client, trader, Math.floor(requoted * 0.99));
  const sig = await conn.sendRawTransaction(rebuilt.raw, { skipPreflight: false });
  console.log("rebuilt trade sent. signature:", sig);
  const st = await lib.pollConfirm(conn, sig);
  console.log("confirmed:", st.confirmationStatus, "err:", JSON.stringify(st.err));

  // 5. Verify the position on chain.
  const yesAfter = await tokenBal(conn, yesMint, key);
  const musdcAfter = await tokenBal(conn, MUSDC, key);
  console.log(`after: YES ${yesAfter} (gained ${(yesAfter - yesBefore).toFixed(4)}) · mUSDC ${musdcAfter} (spent ${(musdcBefore - musdcAfter).toFixed(4)})`);
  if (!(yesAfter > yesBefore) || Math.abs(musdcBefore - musdcAfter - 5) > 0.001) {
    throw new Error("position check failed");
  }
  console.log("PROOF OK: the rebuilt trade landed and the position moved exactly 5 mUSDC into YES.");
}

main().catch((e) => { console.error("FATAL", e); process.exit(1); });
