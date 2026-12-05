// Refill the sponsor drip wallet's SOL from house funds, then prove the
// whole stranger road on fresh wallet F3: nothing -> faucet -> quote -> swap.
const fs = require("fs");
const { Keypair, PublicKey, SystemProgram, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const lib = require("./lib.cjs");

const M1 = new PublicKey("2qQHZW2psC2rFExdJqRKNFmB2yPwtGNQJo2tfzgNxUWj");
const DRIP = new PublicKey(fs.readFileSync("/tmp/drip.txt", "utf8").trim());

async function main() {
  const conn = lib.connection();
  const deployer = lib.WALLETS.deployer();

  console.log("=== Drip wallet refill ===");
  const before = await lib.solBalance(conn, DRIP);
  console.log(`drip SOL before: ${before} · drip mUSDC (ATA): ${await lib.musdcBalance(conn, DRIP)}`);
  const sig = await lib.sendTx(conn, deployer, [
    SystemProgram.transfer({
      fromPubkey: deployer.publicKey,
      toPubkey: DRIP,
      lamports: 3 * LAMPORTS_PER_SOL,
    }),
  ]);
  console.log("refill sig:", sig);
  console.log(`drip SOL after: ${await lib.solBalance(conn, DRIP)} · deployer SOL after: ${await lib.solBalance(conn, deployer.publicKey)}`);

  console.log("=== Fresh wallet F3: the stranger road ===");
  const f3 = Keypair.generate();
  fs.writeFileSync("/tmp/f3.json", JSON.stringify(Array.from(f3.secretKey)));
  console.log("F3:", f3.publicKey.toBase58());
  console.log(`F3 before: account=${(await conn.getAccountInfo(f3.publicKey)) ? "exists" : "MISSING"}`);

  const body = await lib.claimFaucet(conn, f3.publicKey);
  console.log("faucet body:", JSON.stringify(body));
  const info = await conn.getAccountInfo(f3.publicKey);
  console.log(
    `F3 after faucet: account=${info ? "exists" : "MISSING"} · SOL=${await lib.solBalance(conn, f3.publicKey)} · mUSDC=${await lib.musdcBalance(conn, f3.publicKey)}`
  );

  if (info) {
    const client = lib.clientFor(conn, f3);
    const quoted = await lib.quoteSwap(conn, client, f3, M1, "usdcToYes", 5_000_000);
    console.log("F3 quote 5 mUSDC -> YES raw:", quoted);
    if (quoted && quoted > 0) {
      const { sig: swapSig } = await lib.swap(conn, client, f3, M1, "usdcToYes", 5_000_000);
      console.log("F3 SWAP LANDED:", swapSig);
      const yesAta = getAssociatedTokenAddressSync(client.yesMint(M1), f3.publicKey);
      console.log("F3 YES balance:", (await conn.getTokenAccountBalance(yesAta)).value.uiAmountString);
      console.log(`F3 mUSDC after: ${await lib.musdcBalance(conn, f3.publicKey)} · SOL after: ${await lib.solBalance(conn, f3.publicKey)}`);
    }
  } else {
    console.log("F3 still has no account: the faucet SOL leg is still closed.");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
