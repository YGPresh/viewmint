// The full pm-AMM cycle proof, second run. The first test market
// (3FZ4oWmh24SdFisHVq4Rdmb5i7XhUoMJQM7P1fvfWJiY) was created on chain
// but its 360 second fuse burned while the client side confirmation
// step failed in this sandbox, so it expired untraded. This run uses
// a 1,200 second fuse and verifies every step from chain state, so a
// confirmation error in a send helper cannot strand the cycle again.
//
// Cycle: create -> swap YES -> swap NO -> wait for expiry -> resolve
// YES from the oracle's measured outcome for T1 -> claim winnings.
// Output is tee'd to test-cycle2.log by the runner; the machine
// readable result lands in test-cycle-result.json.

const fs = require("fs");
const path = require("path");
const { PublicKey } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const lib = require("./lib.cjs");

const NAME = "VM TEST2 Crime Zone 500K oracle proof";
const DURATION_SECS = 1200;
const DEPOSIT_USDC = 50;
const SWAP_MICRO = 5_000_000;

async function tokenBalance(conn, mint, owner) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try {
    const bal = await conn.getTokenAccountBalance(ata);
    return Number(bal.value.uiAmount);
  } catch {
    return 0;
  }
}

async function waitFor(label, fn, timeoutMs = 90000) {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeoutMs) {
      throw new Error(`${label}: chain state did not arrive within ${timeoutMs}ms`);
    }
    await lib.sleep(3000);
  }
}

async function main() {
  const out = { name: NAME, steps: {}, recoveredFromFirstRun: "3FZ4oWmh24SdFisHVq4Rdmb5i7XhUoMJQM7P1fvfWJiY" };
  const conn = lib.connection();
  const authority = lib.WALLETS.authority();
  const trader = lib.WALLETS.trader();
  const authClient = lib.clientFor(conn, authority);
  const traderClient = lib.clientFor(conn, trader);

  console.log(`authority ${authority.publicKey.toBase58()}`);
  console.log(`trader    ${trader.publicKey.toBase58()}`);
  out.traderMusdcBefore = await lib.musdcBalance(conn, trader.publicKey);
  console.log(`trader mUSDC before: ${out.traderMusdcBefore}`);

  // 1. Create (adopting the market if the send helper throws after
  // the transaction has landed).
  let marketPk = null;
  const existing = await lib.findMarketByName(conn, NAME, authority.publicKey);
  if (existing) {
    marketPk = existing.publicKey;
    console.log(`market already exists: ${marketPk.toBase58()}`);
  } else {
    const attempt = await lib.attemptSend("createMarket", () =>
      authClient.send.createMarket({
        name: NAME,
        durationSecs: DURATION_SECS,
        initialPriceBps: 5000,
        depositUsdc: DEPOSIT_USDC,
      })
    );
    if (attempt.ok) {
      out.steps.create = attempt.result;
      marketPk = new PublicKey(attempt.result.marketPda);
      console.log(`created market id ${attempt.result.marketId} · ${attempt.result.marketPda} · sig ${attempt.result.signature}`);
    } else {
      const found = await waitFor("created market", () =>
        lib.findMarketByName(conn, NAME, authority.publicKey)
      );
      marketPk = found.publicKey;
      const sigs = await conn.getSignaturesForAddress(marketPk, { limit: 5 });
      out.steps.create = {
        marketPda: marketPk.toBase58(),
        marketId: found.account.marketId.toString(),
        signature: sigs.length ? sigs[sigs.length - 1].signature : null,
        note: "send helper threw after landing; market recovered from chain state",
      };
      console.log(`created market recovered: ${marketPk.toBase58()} · sig ${out.steps.create.signature}`);
    }
  }
  const market = marketPk;

  let m = await traderClient.fetchMarket(market);
  let state = lib.marketPrice(m);
  out.marketId = m.marketId.toString();
  out.priceAtCreate = state.price;
  out.endTs = state.endTs;
  console.log(`price: ${(state.price * 100).toFixed(2)}% YES · ends ${new Date(state.endTs * 1000).toISOString()}`);

  const yesMint = traderClient.yesMint(market);
  const noMint = traderClient.noMint(market);

  // 2. Swap YES.
  if ((await tokenBalance(conn, yesMint, trader.publicKey)) === 0) {
    const yesMin = lib.swapMinOut(state, SWAP_MICRO, "yes");
    const attempt = await lib.attemptSend("swap usdcToYes", () =>
      traderClient.send.swap(market, "usdcToYes", SWAP_MICRO, yesMin)
    );
    if (attempt.ok) out.steps.swapYes = attempt.result;
    await waitFor("YES balance", async () =>
      (await tokenBalance(conn, yesMint, trader.publicKey)) > 0 ? true : null
    );
    if (!out.steps.swapYes) {
      const sigs = await conn.getSignaturesForAddress(market, { limit: 10 });
      out.steps.swapYes = sigs.length ? sigs[0].signature : null;
      out.steps.swapYesNote = "recovered from market signatures after send helper threw";
    }
    console.log(`swap usdcToYes 5 mUSDC · sig ${out.steps.swapYes}`);
  }

  // 3. Swap NO.
  m = await traderClient.fetchMarket(market);
  state = lib.marketPrice(m);
  if ((await tokenBalance(conn, noMint, trader.publicKey)) === 0) {
    const noMin = lib.swapMinOut(state, SWAP_MICRO, "no");
    const attempt = await lib.attemptSend("swap usdcToNo", () =>
      traderClient.send.swap(market, "usdcToNo", SWAP_MICRO, noMin)
    );
    if (attempt.ok) out.steps.swapNo = attempt.result;
    await waitFor("NO balance", async () =>
      (await tokenBalance(conn, noMint, trader.publicKey)) > 0 ? true : null
    );
    if (!out.steps.swapNo) {
      const sigs = await conn.getSignaturesForAddress(market, { limit: 10 });
      out.steps.swapNo = sigs.length ? sigs[0].signature : null;
      out.steps.swapNoNote = "recovered from market signatures after send helper threw";
    }
    console.log(`swap usdcToNo 5 mUSDC · sig ${out.steps.swapNo}`);
  }

  out.traderYes = await tokenBalance(conn, yesMint, trader.publicKey);
  out.traderNo = await tokenBalance(conn, noMint, trader.publicKey);
  m = await traderClient.fetchMarket(market);
  out.priceAfterSwaps = lib.marketPrice(m).price;
  console.log(`trader holds ${out.traderYes} YES and ${out.traderNo} NO · price now ${(out.priceAfterSwaps * 100).toFixed(2)}% YES`);

  // 4. Wait for expiry.
  const waitMs = Math.max(0, (state.endTs + 5) * 1000 - Date.now());
  console.log(`waiting ${Math.ceil(waitMs / 1000)}s for the market to end…`);
  await lib.sleep(waitMs + 5000);

  // 5. Resolve YES, the oracle's measured outcome for T1.
  const attemptResolve = await lib.attemptSend("resolveMarket", () =>
    authClient.send.resolveMarket(market, "yes")
  );
  if (attemptResolve.ok) out.steps.resolve = attemptResolve.result;
  await waitFor("resolution", async () => {
    const mm = await traderClient.fetchMarket(market);
    return mm && mm.resolved ? mm : null;
  });
  if (!out.steps.resolve) {
    const sigs = await conn.getSignaturesForAddress(market, { limit: 10 });
    out.steps.resolve = sigs.length ? sigs[0].signature : null;
    out.steps.resolveNote = "recovered from market signatures after send helper threw";
  }
  out.resolvedSide = "yes";
  console.log(`resolved YES · sig ${out.steps.resolve}`);

  // 6. Claim.
  const before = await lib.musdcBalance(conn, trader.publicKey);
  const attemptClaim = await lib.attemptSend("claimWinnings", () =>
    traderClient.send.claimWinnings(market)
  );
  if (attemptClaim.ok) out.steps.claim = attemptClaim.result;
  const after = await waitFor("claim payout", async () => {
    const bal = await lib.musdcBalance(conn, trader.publicKey);
    return bal > before ? bal : null;
  });
  if (!out.steps.claim) {
    const sigs = await conn.getSignaturesForAddress(market, { limit: 10 });
    out.steps.claim = sigs.length ? sigs[0].signature : null;
    out.steps.claimNote = "recovered from market signatures after send helper threw";
  }
  out.claim = { musdcBefore: before, musdcAfter: after, paid: after - before };
  console.log(`claimed · sig ${out.steps.claim} · trader mUSDC ${before} -> ${after} (paid ${after - before})`);

  m = await traderClient.fetchMarket(market);
  out.finalMarketState = {
    resolved: m.resolved,
    winningSide: m.winningSide,
    endTs: m.endTs.toNumber(),
  };
  console.log(`final market state: ${JSON.stringify(out.finalMarketState)}`);

  fs.writeFileSync(path.join(__dirname, "test-cycle-result.json"), JSON.stringify(out, null, 2));
  console.log("saved test-cycle-result.json");
  console.log("CYCLE COMPLETE");
}

main().catch((e) => {
  console.error("CYCLE FAILED:", e);
  process.exit(1);
});
