// Standing resolve sweep for ViewMint Predict markets.
//
// Why this exists: the oracle (../oracle.js) only DECIDES outcomes,
// it sends no transaction. Before this script, the only resolve
// path lived inside the test market cycle, so live markets whose
// deadlines passed sat unresolved until a human remembered. This
// sweep is the permanent executor:
//
//   1. Reads every market PDA from ../markets.json.
//   2. Fetches each market's on chain state. A market is due when
//      it is not resolved and its on chain end time has passed.
//   3. For each due market, asks the oracle for its decision
//      (the oracle stays the single deciding source; it settles
//      on the recorded count at the deadline).
//   4. Sends resolveMarket with the authority keypair, then
//      verifies the resolved state by re fetching. A send whose
//      state does not come back resolved is reported as unknown,
//      never retried blindly inside the same run.
//   5. Appends every action to resolve-sweep-log.json.
//
// Usage:
//   node resolve-sweep.cjs            dry run, prints what is due
//   node resolve-sweep.cjs --execute  resolves every due market

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { PublicKey } = require("@solana/web3.js");
const lib = require("./lib.cjs");

const EXECUTE = process.argv.includes("--execute");
const HACKATHON = path.join(__dirname, "..");
const LOG_FILE = path.join(__dirname, "resolve-sweep-log.json");

function oracleDecisions() {
  const out = execFileSync("node", [path.join(HACKATHON, "oracle.js")], {
    cwd: HACKATHON,
    encoding: "utf8",
    timeout: 300000,
  });
  const decisions = {};
  let current = null;
  for (const line of out.split("\n")) {
    const head = line.match(/^(\S+) · /);
    if (head) current = head[1];
    const settled = line.match(/SETTLED (YES|NO)/);
    if (settled && current) decisions[current] = settled[1].toLowerCase();
  }
  return decisions;
}

function appendLog(entry) {
  let log = [];
  if (fs.existsSync(LOG_FILE)) {
    try {
      log = JSON.parse(fs.readFileSync(LOG_FILE, "utf8"));
    } catch (e) {
      log = [];
    }
  }
  log.push(entry);
  fs.writeFileSync(LOG_FILE, JSON.stringify(log, null, 2));
}

async function main() {
  const parsed = JSON.parse(
    fs.readFileSync(path.join(HACKATHON, "markets.json"), "utf8")
  );
  const markets = parsed.markets || parsed;
  const conn = lib.connection();
  const authority = lib.WALLETS.authority();
  const client = lib.clientFor(conn, authority);
  console.log(
    `authority ${authority.publicKey.toBase58()} SOL ${await lib.solBalance(conn, authority.publicKey)}`
  );

  const due = [];
  for (const m of markets) {
    if (!m.onChain || !m.onChain.marketPda) continue;
    const pda = new PublicKey(m.onChain.marketPda);
    const st = await client.fetchMarket(pda);
    if (!st) continue;
    if (st.resolved) continue;
    if (st.endTs.toNumber() * 1000 > Date.now()) continue;
    due.push({ id: m.id, pda: m.onChain.marketPda });
  }

  console.log(`due for resolve: ${due.length ? due.map((d) => d.id).join(", ") : "none"}`);
  if (!due.length) return;
  if (!EXECUTE) {
    console.log("dry run only; pass --execute to resolve");
    return;
  }

  const decisions = oracleDecisions();
  for (const d of due) {
    const side = decisions[d.id];
    const entry = {
      at: new Date().toISOString(),
      market: d.id,
      pda: d.pda,
      side: side || null,
    };
    if (!side) {
      entry.result = "no-oracle-decision";
      appendLog(entry);
      console.log(`${d.id}: oracle gave no decision, skipped and logged`);
      continue;
    }
    const pda = new PublicKey(d.pda);
    const sent = await lib.attemptSend(`${d.id} resolve`, () =>
      client.send.resolveMarket(pda, side)
    );
    entry.sendOk = sent.ok;
    entry.signature = sent.ok ? sent.result : null;
    if (!sent.ok) entry.sendError = sent.error.message.split("\n")[0];
    let after = null;
    for (let i = 0; i < 36; i++) {
      after = await client.fetchMarket(pda);
      if (after && after.resolved) break;
      await lib.sleep(5000);
    }
    entry.resolvedOnChain = Boolean(after && after.resolved);
    entry.winningSide = after ? after.winningSide : null;
    entry.result = entry.resolvedOnChain ? "resolved" : "unknown-check-chain";
    appendLog(entry);
    console.log(
      `${d.id}: side=${side} sig=${entry.signature || "-"} resolved=${entry.resolvedOnChain}`
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
