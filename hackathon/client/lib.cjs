// ViewMint Predict · shared client library.
// Devnet only. Test wallets only (trading-engine/client keypairs).
// The pm-AMM is the PREDICT sponsor program; ViewMint is the market
// authority and the oracle supplies the resolution decision.

const fs = require("fs");
const path = require("path");
const {
  Connection,
  Keypair,
  PublicKey,
  LAMPORTS_PER_SOL,
  Transaction,
  ComputeBudgetProgram,
} = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
} = require("@solana/spl-token");
const { PmAmmClient, PROTOCOL_DAO } = require("@pm-amm/sdk");
const {
  i80f48ToNumber,
  priceFromReserves,
  estimateSwapOutput,
} = require("@pm-amm/sdk/math");

const RPC = "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const MUSDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";
const WALLETS_DIR = path.join(__dirname, "..", "..", "trading-engine", "client");

function loadKeypair(file) {
  const raw = JSON.parse(fs.readFileSync(path.join(WALLETS_DIR, file), "utf8"));
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

const WALLETS = {
  deployer: () => loadKeypair("deployer.json"), // SOL funder
  authority: () => loadKeypair("creator.json"), // creates and resolves markets
  trader: () => loadKeypair("buyer.json"), // swaps and claims
};

function connection() {
  // The sandbox websocket path to the devnet RPC is unreliable, so
  // confirmations are polled over HTTP (pollConfirm below) and the
  // built in confirmation timeout is stretched for the SDK helpers.
  return new Connection(RPC, {
    commitment: "confirmed",
    confirmTransactionInitialTimeout: 180000,
  });
}

/** Poll a signature over HTTP until it confirms or the deadline hits. */
async function pollConfirm(conn, sig, timeoutMs = 120000) {
  const start = Date.now();
  for (;;) {
    const st = await conn.getSignatureStatus(sig, {
      searchTransactionHistory: true,
    });
    const v = st && st.value;
    if (v) {
      if (v.err) {
        throw new Error(`tx ${sig} failed on chain: ${JSON.stringify(v.err)}`);
      }
      if (
        v.confirmationStatus === "confirmed" ||
        v.confirmationStatus === "finalized"
      ) {
        return v;
      }
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error(`tx ${sig} not confirmed within ${timeoutMs}ms`);
    }
    await sleep(2000);
  }
}

function clientFor(conn, keypair) {
  const provider = new AnchorProvider(conn, new Wallet(keypair), {
    commitment: "confirmed",
  });
  return PmAmmClient.fromProvider(provider, PROGRAM_ID, MUSDC_MINT);
}

function readOnlyClient(conn) {
  return PmAmmClient.readOnly(conn, PROGRAM_ID, MUSDC_MINT);
}

async function solBalance(conn, pubkey) {
  return (await conn.getBalance(pubkey)) / LAMPORTS_PER_SOL;
}

async function musdcBalance(conn, owner) {
  const ata = getAssociatedTokenAddressSync(MUSDC_MINT, owner);
  try {
    const bal = await conn.getTokenAccountBalance(ata);
    return Number(bal.value.uiAmount);
  } catch {
    return 0;
  }
}

async function claimFaucet(conn, pubkey) {
  const res = await fetch(FAUCET, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: pubkey.toBase58() }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`faucet ${res.status}: ${body.error || "unknown"}`);
    err.status = res.status;
    err.retryAfter = res.headers.get("retry-after");
    throw err;
  }
  if (body.signature) {
    await pollConfirm(conn, body.signature);
  }
  return body;
}

/** Current YES price of a market account, the reference app's formula. */
function marketPrice(m) {
  const now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  return { price: priceFromReserves(x, y, lEff), x, y, lEff, endTs };
}

/** minOut for a swap: quote on 98% of input (the 2% fee), 1% slippage. */
function swapMinOut(state, amountInMicro, side) {
  const { output } = estimateSwapOutput(
    state.x,
    state.y,
    state.lEff,
    amountInMicro * 0.98,
    side
  );
  return Math.floor(output * 0.99);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function decodeName(raw) {
  if (raw == null) return "";
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  return buf.toString("utf8").replace(/\0/g, "").trim();
}

/** Find a market by its exact on chain name (and authority, if given). */
async function findMarketByName(conn, name, authorityPubkey) {
  const client = readOnlyClient(conn);
  const all = await client.fetchAllMarkets(443);
  for (const { publicKey, account } of all) {
    if (decodeName(account.name) !== name) continue;
    if (
      authorityPubkey &&
      account.authority &&
      account.authority.toBase58() !== authorityPubkey.toBase58()
    ) {
      continue;
    }
    return { publicKey, account };
  }
  return null;
}

/**
 * Run a send helper whose transaction may land even when its built in
 * confirmation step throws in this sandbox (the websocket path is
 * unreliable here). Errors are reported, never hidden: the caller
 * verifies the resulting chain state itself.
 */
async function attemptSend(label, fn) {
  try {
    const result = await fn();
    return { ok: true, result };
  } catch (e) {
    console.log(`${label}: send helper threw (${e.message.split("\n")[0]}); verifying chain state directly`);
    return { ok: false, error: e };
  }
}

// ---------------------------------------------------------------------------
// Transaction layer. The SDK send helpers confirm over the websocket,
// which is unreliable in this sandbox, and their swap simulation does
// not survive it either. Everything below composes the same
// instructions the send helpers compose, but sends raw and confirms
// by HTTP polling, and quotes swaps by simulation exactly the way
// the sponsor's reference app does (simulate with minOutput 0, read
// the output token account's post balance).
// ---------------------------------------------------------------------------

function ataIx(payer, owner, mint, offCurve = false) {
  const ata = getAssociatedTokenAddressSync(mint, owner, offCurve);
  return createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint);
}

async function sendTx(conn, signer, ixs, cuLimit = 1_400_000) {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: cuLimit }),
    ...ixs
  );
  tx.recentBlockhash = blockhash;
  tx.feePayer = signer.publicKey;
  tx.sign(signer);
  const sig = await conn.sendRawTransaction(tx.serialize(), {
    skipPreflight: false,
    preflightCommitment: "confirmed",
  });
  await pollConfirm(conn, sig);
  return sig;
}

/** The full instruction set for a swap, mirroring send.swap. */
async function swapIxSet(client, signer, market, direction, amountIn, minOut) {
  const m = await client.fetchMarket(market);
  if (!m) throw new Error("swap: market not found");
  const authority = m.authority;
  const yesMint = client.yesMint(market);
  const noMint = client.noMint(market);
  const ixs = [
    ataIx(signer.publicKey, signer.publicKey, yesMint),
    ataIx(signer.publicKey, signer.publicKey, noMint),
    ataIx(signer.publicKey, signer.publicKey, MUSDC_MINT),
    ataIx(signer.publicKey, PROTOCOL_DAO, MUSDC_MINT, true),
  ];
  if (!authority.equals(signer.publicKey)) {
    ixs.push(ataIx(signer.publicKey, authority, MUSDC_MINT, true));
  }
  ixs.push(
    await client.ix.swap({
      signer: signer.publicKey,
      market,
      direction,
      amountIn,
      minOutput: minOut,
      creatorAuthority: authority,
    })
  );
  return { ixs, authority, yesMint, noMint };
}

function outputAtaFor(client, signer, market, direction) {
  if (direction === "usdcToYes") return getAssociatedTokenAddressSync(client.yesMint(market), signer.publicKey);
  if (direction === "usdcToNo") return getAssociatedTokenAddressSync(client.noMint(market), signer.publicKey);
  return getAssociatedTokenAddressSync(MUSDC_MINT, signer.publicKey);
}

async function tokenRawBalance(conn, ata) {
  try {
    const bal = await conn.getTokenAccountBalance(ata);
    return Number(bal.value.amount);
  } catch {
    return 0;
  }
}

/**
 * Quote a swap by simulation: build the real swap transaction with
 * minOutput 0, simulate it, and read the output account's balance
 * change. Returns raw output units, or null when simulation fails.
 */
async function quoteSwap(conn, client, signer, market, direction, amountIn) {
  const { ixs } = await swapIxSet(client, signer, market, direction, amountIn, 0);
  const outAta = outputAtaFor(client, signer, market, direction);
  const pre = await tokenRawBalance(conn, outAta);
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ...ixs
  );
  tx.recentBlockhash = blockhash;
  tx.feePayer = signer.publicKey;
  const sim = await conn.simulateTransaction(tx, [signer], [outAta]);
  if (sim.value.err) return null;
  const acct = sim.value.accounts && sim.value.accounts[0];
  if (!acct || !acct.data) return null;
  const buf = Buffer.from(acct.data[0], "base64");
  const post = Number(buf.readBigUInt64LE(64));
  return post - pre;
}

/** Quote, then send a swap with a 1 percent slippage bound under the quote. */
async function swap(conn, client, signer, market, direction, amountIn) {
  const quoted = await quoteSwap(conn, client, signer, market, direction, amountIn);
  if (quoted === null || quoted <= 0) {
    throw new Error(`swap ${direction}: simulation quote failed or zero output`);
  }
  const minOut = Math.floor(quoted * 0.99);
  const { ixs } = await swapIxSet(client, signer, market, direction, amountIn, minOut);
  const sig = await sendTx(conn, signer, ixs);
  return { sig, quoted, minOut };
}

module.exports = {
  RPC,
  PROGRAM_ID,
  MUSDC_MINT,
  PROTOCOL_DAO,
  WALLETS,
  connection,
  pollConfirm,
  ataIx,
  sendTx,
  swapIxSet,
  quoteSwap,
  swap,
  clientFor,
  readOnlyClient,
  solBalance,
  musdcBalance,
  claimFaucet,
  marketPrice,
  swapMinOut,
  sleep,
  decodeName,
  findMarketByName,
  attemptSend,
};
