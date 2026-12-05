// Bench proof for the Dec 5, 08:03 WAT Predict failure on the
// founder's iPhone ("Details: Load failed"). Two parts:
//  1. Endpoint health: time the exact reads the Predict panel's
//     trade preparation makes (blockhash, market account, token
//     balance) against the live Helius endpoint baked into the
//     site's bundle and against the public Devnet endpoint.
//  2. A real bench Predict trade on M1 through the panel's exact
//     instruction road: quote by simulation (minOutput 0,
//     includeAccounts form), rebuild with the 1 percent slippage
//     bound, pre send simulation, sign, broadcast, confirm, and
//     read the position back. If this lands, the chain side and
//     the instruction road are sound and the phone failure sits
//     in the browser side load step.

const fs = require("fs");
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
const { PmAmmClient, PROTOCOL_DAO } = require("@pm-amm/sdk");
const lib = require("./lib.cjs");

const M1 = new PublicKey("2qQHZW2psC2rFExdJqRKNFmB2yPwtGNQJo2tfzgNxUWj");
const AMOUNT_IN = 2_000_000; // 2 test USDC

// The Helius URL is read out of the live bundle chunk on disk in
// /tmp (downloaded from the production site); it is never printed.
function heliusUrl() {
  const files = fs
    .readdirSync("/tmp")
    .filter((f) => f.startsWith("c-") && f.endsWith(".js"));
  for (const f of files) {
    const text = fs.readFileSync(`/tmp/${f}`, "utf8");
    const m = text.match(/https:\/\/devnet\.helius-rpc\.com\/\?api-key=[A-Za-z0-9-]+/);
    if (m) return m[0];
  }
  return null;
}

async function timed(label, fn) {
  const t0 = Date.now();
  try {
    const v = await fn();
    console.log(`${label}: ok in ${Date.now() - t0}ms`);
    return v;
  } catch (e) {
    console.log(`${label}: FAILED in ${Date.now() - t0}ms :: ${e.message}`);
    return null;
  }
}

function ataIx(payer, owner, mint, offCurve = false) {
  const ata = getAssociatedTokenAddressSync(mint, owner, offCurve);
  return createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint);
}

async function main() {
  const hUrl = heliusUrl();
  console.log(`helius endpoint found in live bundle: ${hUrl ? "yes" : "NO"}`);
  const trader = lib.WALLETS.trader();
  const key = trader.publicKey;
  console.log(`bench trader: ${key.toBase58()}`);

  const endpoints = [
    ["public devnet", "https://api.devnet.solana.com"],
    ...(hUrl ? [["helius (live site)", hUrl]] : []),
  ];
  for (const [name, url] of endpoints) {
    const conn = new Connection(url, { commitment: "confirmed" });
    const client = PmAmmClient.readOnly(conn, lib.PROGRAM_ID || new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"), lib.MUSDC_MINT || new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"));
    console.log(`--- ${name} ---`);
    await timed("getLatestBlockhash", () => conn.getLatestBlockhash("confirmed"));
    await timed("fetchMarket M1", () => client.fetchMarket(M1));
    await timed("getAccountInfo trader", () => conn.getAccountInfo(key));
    await timed("getTokenAccountBalance mUSDC", () =>
      conn.getTokenAccountBalance(getAssociatedTokenAddressSync(new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"), key))
    );
  }

  // Part 2: the trade itself, on the endpoint the phone used.
  const url = hUrl || "https://api.devnet.solana.com";
  const conn = new Connection(url, {
    commitment: "confirmed",
    confirmTransactionInitialTimeout: 180000,
  });
  const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
  const MUSDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
  const client = PmAmmClient.readOnly(conn, PROGRAM_ID, MUSDC);

  async function swapIxSet(direction, amountIn, minOut) {
    const m = await client.fetchMarket(M1);
    if (!m) throw new Error("Market not found");
    const authority = m.authority;
    const ixs = [
      ataIx(key, key, client.yesMint(M1)),
      ataIx(key, key, client.noMint(M1)),
      ataIx(key, key, MUSDC),
      ataIx(key, PROTOCOL_DAO, MUSDC, true),
    ];
    if (!authority.equals(key)) ixs.push(ataIx(key, authority, MUSDC, true));
    ixs.push(
      await client.ix.swap({
        signer: key,
        market: M1,
        direction,
        amountIn,
        minOutput: minOut,
        creatorAuthority: authority,
      })
    );
    return ixs;
  }

  async function quoteOutput(direction, amountIn) {
    const outMint = direction === "usdcToYes" ? client.yesMint(M1) : client.noMint(M1);
    const outAta = getAssociatedTokenAddressSync(outMint, key);
    const [quoteIxs, pre, { blockhash }] = await Promise.all([
      swapIxSet(direction, amountIn, 0),
      (async () => {
        try {
          return Number((await conn.getTokenAccountBalance(outAta)).value.amount);
        } catch {
          return 0;
        }
      })(),
      conn.getLatestBlockhash("confirmed"),
    ]);
    const simTx = new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      ...quoteIxs
    );
    simTx.recentBlockhash = blockhash;
    simTx.feePayer = key;
    const sim = await conn.simulateTransaction(simTx, undefined, [outAta]);
    if (sim.value.err) throw new Error(`quote sim err ${JSON.stringify(sim.value.err)}`);
    const acct = sim.value.accounts && sim.value.accounts[0];
    const post = Number(Buffer.from(acct.data[0], "base64").readBigUInt64LE(64));
    return post - pre;
  }

  console.log("--- bench trade: M1 buy YES, 2 test USDC, panel road ---");
  const yesAta = getAssociatedTokenAddressSync(client.yesMint(M1), key);
  let yesBefore = 0;
  try {
    yesBefore = Number((await conn.getTokenAccountBalance(yesAta)).value.amount);
  } catch {}
  const quoted = await quoteOutput("usdcToYes", AMOUNT_IN);
  console.log(`quoted output: ${quoted} raw YES`);
  if (!quoted || quoted <= 0) throw new Error("quote came back empty on the bench");
  const minOut = Math.floor(quoted * 0.99);
  const ixs = await swapIxSet("usdcToYes", AMOUNT_IN, minOut);
  const latest = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ...ixs
  );
  tx.recentBlockhash = latest.blockhash;
  tx.feePayer = key;
  const sim = await conn.simulateTransaction(tx);
  console.log(`pre-send simulation err: ${JSON.stringify(sim.value.err)}`);
  if (sim.value.err) throw new Error("pre-send simulation failed on the bench");
  tx.sign(trader);
  const sig = await conn.sendRawTransaction(tx.serialize(), {
    skipPreflight: false,
    preflightCommitment: "confirmed",
  });
  console.log(`sent: ${sig}`);
  await lib.pollConfirm(conn, sig);
  const yesAfter = Number((await conn.getTokenAccountBalance(yesAta)).value.amount);
  console.log(`YES balance: ${yesBefore} -> ${yesAfter} (delta ${yesAfter - yesBefore}, quoted ${quoted})`);
  console.log(yesAfter - yesBefore === quoted ? "BENCH TRADE PROVEN: landed exactly as quoted" : "BENCH TRADE LANDED with a different delta (see numbers above)");
}

main().catch((e) => {
  console.error("BENCH FAILED:", e.message);
  process.exit(1);
});
