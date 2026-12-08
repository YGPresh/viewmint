// Resolve the two live markets whose deadlines passed on Dec 7:
// M1 (Crime Zone, oracle SETTLED YES) and W3 (Nookrium, oracle
// SETTLED NO). Uses the market authority keypair via lib.cjs, the
// same send.resolveMarket path proven end to end on the test
// market in test-cycle.cjs. State is verified by re-fetching each
// market after the send, never by trusting the send helper alone.

const fs = require("fs");
const path = require("path");
const { PublicKey } = require("@solana/web3.js");
const lib = require("./lib.cjs");

const TARGETS = [
  { id: "M1", pda: "2qQHZW2psC2rFExdJqRKNFmB2yPwtGNQJo2tfzgNxUWj", side: "yes" },
  { id: "W3", pda: "5nwJ2AVicQwNpwhJR8KwvZUdCTYYporZVSvqn7HCbWdT", side: "no" },
];

async function stateOf(client, pda) {
  const m = await client.fetchMarket(pda);
  if (!m) return null;
  return {
    resolved: m.resolved,
    winningSide: m.winningSide,
    endTs: m.endTs.toNumber(),
  };
}

async function main() {
  const out = { ranAt: new Date().toISOString(), markets: {} };
  const conn = lib.connection();
  const authority = lib.WALLETS.authority();
  console.log(`authority ${authority.publicKey.toBase58()}`);
  out.authority = authority.publicKey.toBase58();
  out.authoritySol = await lib.solBalance(conn, authority.publicKey);
  console.log(`authority SOL: ${out.authoritySol}`);
  const client = lib.clientFor(conn, authority);

  for (const t of TARGETS) {
    const pda = new PublicKey(t.pda);
    const rec = { pda: t.pda, side: t.side };
    const before = await stateOf(client, pda);
    rec.before = before;
    console.log(`${t.id} before: ${JSON.stringify(before)}`);
    if (!before) throw new Error(`${t.id}: market not found on chain`);
    if (before.resolved) {
      console.log(`${t.id}: already resolved on chain, skipping send`);
      rec.action = "already-resolved";
      out.markets[t.id] = rec;
      continue;
    }
    if (before.endTs * 1000 > Date.now()) {
      throw new Error(`${t.id}: endTs ${before.endTs} is still in the future; refusing to resolve early`);
    }
    const sent = await lib.attemptSend(`${t.id} resolve`, () =>
      client.send.resolveMarket(pda, t.side)
    );
    rec.sendOk = sent.ok;
    rec.signature = sent.ok ? sent.result : null;
    if (!sent.ok) rec.sendError = sent.error.message.split("\n")[0];
    console.log(`${t.id} resolve send: ok=${sent.ok} sig=${rec.signature || "(see state check)"}`);

    // Verify by state, polling up to ~3 minutes.
    let after = null;
    for (let i = 0; i < 36; i++) {
      after = await stateOf(client, pda);
      if (after && after.resolved) break;
      await lib.sleep(5000);
    }
    rec.after = after;
    console.log(`${t.id} after: ${JSON.stringify(after)}`);
    if (!after || !after.resolved) {
      throw new Error(`${t.id}: market does not show resolved after send; outcome unknown, do not retry blindly`);
    }
    rec.action = "resolved-this-run";
    out.markets[t.id] = rec;
  }

  const file = path.join(__dirname, "resolve-m1-w3-result.json");
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log(`saved ${file}`);
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
