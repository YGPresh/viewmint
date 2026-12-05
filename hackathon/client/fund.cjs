// Fund the Predict test wallets: top up the authority's devnet SOL
// from the deployer wallet, then claim mUSDC from the verified faucet
// for the authority and the trader. Idempotent and safe to re-run.

const {
  SystemProgram,
  Transaction,
  LAMPORTS_PER_SOL,
} = require("@solana/web3.js");
const lib = require("./lib.cjs");

async function main() {
  const conn = lib.connection();
  const deployer = lib.WALLETS.deployer();
  const authority = lib.WALLETS.authority();
  const trader = lib.WALLETS.trader();

  for (const [name, kp] of [
    ["deployer", deployer],
    ["authority", authority],
    ["trader", trader],
  ]) {
    console.log(
      `${name} ${kp.publicKey.toBase58()} · ${await lib.solBalance(conn, kp.publicKey)} SOL · ${await lib.musdcBalance(conn, kp.publicKey)} mUSDC`
    );
  }

  // The authority creates every market (~0.05 SOL of rent and fees
  // each, nine markets planned). Top it up from the deployer.
  const authSol = await lib.solBalance(conn, authority.publicKey);
  if (authSol < 1.5) {
    const amount = Math.round((2 - authSol) * LAMPORTS_PER_SOL);
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: deployer.publicKey,
        toPubkey: authority.publicKey,
        lamports: amount,
      })
    );
    const sig = await conn.sendTransaction(tx, [deployer]);
    await lib.pollConfirm(conn, sig);
    console.log(`SOL top up deployer -> authority: ${amount / LAMPORTS_PER_SOL} SOL · ${sig}`);
  }

  for (const [name, kp] of [
    ["authority", authority],
    ["trader", trader],
  ]) {
    const bal = await lib.musdcBalance(conn, kp.publicKey);
    if (bal >= 100) {
      console.log(`${name} already holds ${bal} mUSDC, no claim needed`);
      continue;
    }
    try {
      const body = await lib.claimFaucet(conn, kp.publicKey);
      console.log(
        `${name} faucet claim: ${body.amount} mUSDC · sig ${body.signature}${body.sol ? ` · plus ${body.sol} SOL drip` : ""}`
      );
    } catch (e) {
      console.log(`${name} faucet claim FAILED: ${e.message}${e.retryAfter ? ` (retry after ${e.retryAfter}s)` : ""}`);
    }
  }

  for (const [name, kp] of [
    ["authority", authority],
    ["trader", trader],
  ]) {
    console.log(
      `final ${name}: ${await lib.solBalance(conn, kp.publicKey)} SOL · ${await lib.musdcBalance(conn, kp.publicKey)} mUSDC`
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
