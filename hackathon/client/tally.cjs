// Final tally across the live market set, read from chain:
// for every live market (the 39 in markets.json, excluding the T1
// test market), walk its transaction history, classify swaps by
// the program's Instruction log line, and count unique trader
// wallets, total trades, and test USDC volume (the absolute mUSDC
// balance change of the signing trader in each swap).
// Saves tally-result.json. Read only; signs nothing.

const fs = require("fs");
const path = require("path");
const { PublicKey } = require("@solana/web3.js");
const lib = require("./lib.cjs");

const MUSDC = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";

async function main() {
  const parsed = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "markets.json"), "utf8")
  );
  const live = (parsed.markets || parsed).filter((m) => m.onChain && m.onChain.marketPda && m.id !== "T1");
  const conn = lib.connection();
  const wallets = new Set();
  let trades = 0;
  let volumeRaw = 0n;
  const perMarket = {};

  for (const m of live) {
    const pda = new PublicKey(m.onChain.marketPda);
    const sigs = await conn.getSignaturesForAddress(pda, { limit: 1000 });
    let mTrades = 0;
    for (const s of sigs) {
      if (s.err) continue;
      const tx = await conn.getTransaction(s.signature, {
        maxSupportedTransactionVersion: 0,
      });
      if (!tx || !tx.meta) continue;
      const logs = (tx.meta.logMessages || []).join("\n");
      if (!/Instruction: Swap/.test(logs)) continue;
      const keys = tx.transaction.message.staticAccountKeys.map((k) => k.toBase58());
      const signer = keys[0];
      const pre = (tx.meta.preTokenBalances || []).find(
        (b) => b.mint === MUSDC && b.owner === signer
      );
      const post = (tx.meta.postTokenBalances || []).find(
        (b) => b.mint === MUSDC && b.owner === signer
      );
      if (!pre || !post) continue;
      const delta = BigInt(post.uiTokenAmount.amount) - BigInt(pre.uiTokenAmount.amount);
      volumeRaw += delta < 0n ? -delta : delta;
      wallets.add(signer);
      trades += 1;
      mTrades += 1;
      await lib.sleep(120);
    }
    perMarket[m.id] = { signatures: sigs.length, trades: mTrades };
    console.log(`${m.id}: ${sigs.length} txs, ${mTrades} swaps`);
  }

  const out = {
    ranAt: new Date().toISOString(),
    marketsCounted: live.length,
    uniqueWallets: wallets.size,
    totalTrades: trades,
    volumeTestUsdc: Number(volumeRaw) / 1e6,
    perMarket,
  };
  fs.writeFileSync(path.join(__dirname, "tally-result.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
