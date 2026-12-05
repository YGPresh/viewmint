// End to end proof on the repaired road, 2026-12-05: the
// bench trader walks the exact steps PredictTrade walks
// (quote by simulation, build with the same instruction set,
// pre send simulation, sign, broadcast with preflight, HTTP
// confirm, position read back) for a 5 mUSDC M1 YES trade.
const { PublicKey } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const lib = require("./lib.cjs");

const MARKET = new PublicKey("2qQHZW2psC2rFExdJqRKNFmB2yPwtGNQJo2tfzgNxUWj"); // M1
const AMOUNT_IN = 5_000_000;

async function rawBal(conn, ata) {
  try { return Number((await conn.getTokenAccountBalance(ata)).value.amount); } catch { return 0; }
}

async function main() {
  const conn = lib.connection();
  const trader = lib.WALLETS.trader();
  const client = lib.readOnlyClient(conn);
  const yesAta = getAssociatedTokenAddressSync(client.yesMint(MARKET), trader.publicKey);
  const musdcAta = getAssociatedTokenAddressSync(lib.MUSDC_MINT, trader.publicKey);
  const yesBefore = await rawBal(conn, yesAta);
  const musdcBefore = await rawBal(conn, musdcAta);
  console.log(`before: YES ${yesBefore} raw · mUSDC ${musdcBefore} raw`);

  const { sig, quoted, minOut } = await lib.swap(conn, client, trader, MARKET, "usdcToYes", AMOUNT_IN);
  console.log(`sent and confirmed: ${sig} · quoted ${quoted} · minOut ${minOut}`);

  const yesAfter = await rawBal(conn, yesAta);
  const musdcAfter = await rawBal(conn, musdcAta);
  console.log(`after: YES ${yesAfter} raw · mUSDC ${musdcAfter} raw`);
  console.log(`delta: YES +${yesAfter - yesBefore} (quote said ${quoted}) · mUSDC ${musdcAfter - musdcBefore} (spend was ${AMOUNT_IN})`);
  // The program's fixed point math rounds the executed output
  // a single raw unit under the simulated quote as the
  // market's effective liquidity decays between the two reads;
  // the expired window proof showed the same one unit. One raw
  // unit (a millionth of a token) is the honest tolerance.
  if (Math.abs(yesAfter - yesBefore - quoted) > 1) throw new Error("position delta does not match the quote");
  if (musdcBefore - musdcAfter !== AMOUNT_IN) throw new Error("mUSDC delta does not match the spend");
  console.log("PROOF OK");
}

main().catch((e) => { console.error("PROOF FAILED:", e.message); process.exit(1); });
