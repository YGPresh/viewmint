// Faucet test on F1 + drip wallet inspection + full stranger proof swap.
const fs = require("fs");
const { Keypair, PublicKey } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const lib = require("./lib.cjs");

const M1 = new PublicKey("2qQHZW2psC2rFExdJqRKNFmB2yPwtGNQJo2tfzgNxUWj");

async function main() {
  const conn = lib.connection();
  const f1 = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync("/tmp/f1.json", "utf8"))));
  console.log("F1:", f1.publicKey.toBase58());

  console.log("=== Sponsor faucet POST for F1 ===");
  let body = null;
  try {
    body = await lib.claimFaucet(conn, f1.publicKey);
    console.log("faucet body:", JSON.stringify(body));
  } catch (e) {
    console.log(`faucet FAILED: ${e.message} status=${e.status} retryAfter=${e.retryAfter}`);
  }

  if (body && body.signature) {
    const tx = await conn.getTransaction(body.signature, {
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed",
    });
    if (tx) {
      const keys = tx.transaction.message.staticAccountKeys
        ? tx.transaction.message.staticAccountKeys.map((k) => k.toBase58())
        : tx.transaction.message.accountKeys.map((k) => k.toBase58());
      console.log("tx account keys:", keys.join(", "));
      const pre = tx.meta.preBalances, post = tx.meta.postBalances;
      keys.forEach((k, i) => {
        if (pre[i] !== post[i]) console.log(`SOL move ${k}: ${(post[i] - pre[i]) / 1e9}`);
      });
      const preT = tx.meta.preTokenBalances || [], postT = tx.meta.postTokenBalances || [];
      for (const pt of postT) {
        const match = preT.find((x) => x.accountIndex === pt.accountIndex);
        const before = match ? Number(match.uiTokenAmount.amount) : 0;
        const after = Number(pt.uiTokenAmount.amount);
        if (before !== after) {
          console.log(`TOKEN move acct#${pt.accountIndex} owner=${pt.owner} mint=${pt.mint}: ${(after - before) / 1e6}`);
        }
      }
      // The drip wallet is the fee payer (first key) in sponsor txs.
      const drip = new PublicKey(keys[0]);
      console.log("drip wallet (fee payer):", drip.toBase58());
      console.log(`drip SOL=${await lib.solBalance(conn, drip)} · drip mUSDC=${await lib.musdcBalance(conn, drip)}`);
      fs.writeFileSync("/tmp/drip.txt", drip.toBase58());
    }
  }

  console.log("=== F1 state after faucet ===");
  const info = await conn.getAccountInfo(f1.publicKey);
  console.log(
    `account=${info ? "exists" : "MISSING"} · SOL=${await lib.solBalance(conn, f1.publicKey)} · mUSDC=${await lib.musdcBalance(conn, f1.publicKey)}`
  );

  console.log("=== F1 quote + real swap (stranger proof) ===");
  const client = lib.clientFor(conn, f1);
  const quoted = await lib.quoteSwap(conn, client, f1, M1, "usdcToYes", 5_000_000);
  console.log("quote for 5 mUSDC -> YES raw:", quoted);
  if (quoted && quoted > 0) {
    const { sig, minOut } = await lib.swap(conn, client, f1, M1, "usdcToYes", 5_000_000);
    console.log("SWAP LANDED sig:", sig, "minOut:", minOut);
    const yesAta = getAssociatedTokenAddressSync(client.yesMint(M1), f1.publicKey);
    const yesBal = await conn.getTokenAccountBalance(yesAta);
    console.log("F1 YES balance after:", yesBal.value.uiAmountString);
    console.log(`F1 mUSDC after: ${await lib.musdcBalance(conn, f1.publicKey)} · SOL after: ${await lib.solBalance(conn, f1.publicKey)}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
