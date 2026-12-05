// Full trade proof, Dec 3, 2026: one real 5 mUSDC buy on each of the
// 10 live Predict markets (M1..M5, W1, W2, W3, D10, D13), alternating
// YES and NO by index, plus a full round trip on M1 (sell the bought
// YES shares back). Test buyer wallet only. Uses lib.swap: quote by
// simulation, 99 percent minOut, fresh blockhash, sign, raw broadcast,
// HTTP polled confirmation.
const fs = require("fs");
const path = require("path");
const { PublicKey } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const lib = require("./lib.cjs");

const AMOUNT_IN = 5_000_000; // 5 mUSDC
const ORDER = ["M1", "M2", "M3", "M4", "M5", "W1", "W2", "W3", "D10", "D13"];
const OUT = path.join(__dirname, "proof-all-markets-result.json");

const marketsFile = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "markets.json"), "utf8")
);
const byId = {};
for (const m of marketsFile.markets) {
  if (m.onChain && m.onChain.marketPda) byId[m.id] = m;
}

const results = [];
function save() {
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
}

async function rawBal(conn, ata) {
  try {
    return Number((await conn.getTokenAccountBalance(ata)).value.amount);
  } catch {
    return 0;
  }
}

async function attemptSwap(conn, client, buyer, market, direction, amountIn) {
  // One attempt; one retry only when no on chain failure was recorded
  // (transient send or confirmation trouble), never after a chain err.
  let lastErr = null;
  for (let tryNo = 1; tryNo <= 2; tryNo++) {
    try {
      const r = await lib.swap(conn, client, buyer, market, direction, amountIn);
      return { ...r, tries: tryNo };
    } catch (e) {
      lastErr = e;
      if (/failed on chain/.test(e.message)) break;
      if (tryNo === 1) {
        console.log(`  retrying once after transient error: ${e.message.split("\n")[0]}`);
        await lib.sleep(3000);
      }
    }
  }
  throw lastErr;
}

(async () => {
  const conn = lib.connection();
  const buyer = lib.WALLETS.trader();
  const client = lib.clientFor(conn, buyer);
  console.log("buyer:", buyer.publicKey.toBase58());
  console.log("mUSDC before:", await lib.musdcBalance(conn, buyer.publicKey));

  let m1YesBought = 0;

  for (let i = 0; i < ORDER.length; i++) {
    const id = ORDER[i];
    const side = i % 2 === 0 ? "YES" : "NO";
    const direction = side === "YES" ? "usdcToYes" : "usdcToNo";
    const pda = byId[id].onChain.marketPda;
    const market = new PublicKey(pda);
    const outMint = side === "YES" ? client.yesMint(market) : client.noMint(market);
    const outAta = getAssociatedTokenAddressSync(outMint, buyer.publicKey);
    const rec = { id, market: pda, side, amountInMusdc: 5 };
    console.log(`\n=== ${id} (${pda}) buy ${side} 5 mUSDC ===`);
    try {
      const m = await client.fetchMarket(market);
      if (!m) throw new Error("market account not found on chain");
      rec.marketName = lib.decodeName ? undefined : undefined;
      const pre = await rawBal(conn, outAta);
      const r = await attemptSwap(conn, client, buyer, market, direction, AMOUNT_IN);
      const post = await rawBal(conn, outAta);
      rec.status = "confirmed";
      rec.signature = r.sig;
      rec.quotedShares = r.quoted / 1e6;
      rec.sharesOut = (post - pre) / 1e6;
      rec.tries = r.tries;
      if (id === "M1") m1YesBought = post - pre;
      console.log(`  OK sig=${r.sig} shares=${rec.sharesOut}`);
    } catch (e) {
      rec.status = "failed";
      rec.error = e.message;
      if (e.logs) rec.logs = e.logs.slice(-8);
      console.log(`  FAILED: ${e.message.split("\n")[0]}`);
    }
    results.push(rec);
    save();
    await lib.sleep(1500);
  }

  // M1 round trip: sell the full YES position this run bought.
  console.log(`\n=== M1 round trip: sell ${m1YesBought / 1e6} YES back ===`);
  const rt = { id: "M1-roundtrip", side: "SELL YES", sharesIn: m1YesBought / 1e6 };
  try {
    if (m1YesBought <= 0) throw new Error("no YES shares from the M1 buy to sell");
    const market = new PublicKey(byId.M1.onChain.marketPda);
    const musdcAta = getAssociatedTokenAddressSync(lib.MUSDC_MINT, buyer.publicKey);
    const pre = await rawBal(conn, musdcAta);
    const r = await attemptSwap(conn, client, buyer, market, "yesToUsdc", m1YesBought);
    const post = await rawBal(conn, musdcAta);
    rt.status = "confirmed";
    rt.signature = r.sig;
    rt.musdcBack = (post - pre) / 1e6;
    rt.tries = r.tries;
    console.log(`  OK sig=${r.sig} mUSDC back=${rt.musdcBack}`);
  } catch (e) {
    rt.status = "failed";
    rt.error = e.message;
    if (e.logs) rt.logs = e.logs.slice(-8);
    console.log(`  FAILED: ${e.message.split("\n")[0]}`);
  }
  results.push(rt);
  save();
  console.log("\nmUSDC after:", await lib.musdcBalance(conn, buyer.publicKey));
  console.log("results written to", OUT);
})().catch((e) => {
  console.error("RUNNER FAILED:", e.message);
  save();
  process.exit(1);
});
