"use client";

import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { MUSDC_MINT } from "../config/predict";
import { recordFillAsync } from "./fillLedger";
import { recordCoinFillAsync } from "./coinLedger";

// The Positions backfill (Dec 7, 2026, item 18, the founder's
// Not recorded cure). Put-in used to come only from the fill
// ledger, which holds just the fills the recorder caught as
// they happened: earlier buys and any missed record calls
// left no entry, so most rows read Not recorded while worth
// computed fine from the chain. The chain itself is the
// fuller record: the wallet's own confirmed buy transactions
// carry the amount spent and the tokens received. This scan
// rebuilds the missing ledger entries from those signatures,
// never from estimates, deduped against the ledger by
// signature, and posts them through the same record road
// the panels use. It runs once per Positions visit; after
// it, the ledger stands complete and later visits find
// nothing to rebuild.

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchTxWithRetry(connection, signature) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await connection.getParsedTransaction(signature, {
        maxSupportedTransactionVersion: 0,
      });
    } catch {
      await sleep(500 * (attempt + 1));
    }
  }
  return null;
}

// The wallet's token balance change per mint in one
// transaction, from its own pre and post token balances.
function tokenDeltas(tx, owner) {
  const out = new Map();
  const meta = tx && tx.meta;
  if (!meta) return out;
  const pre = new Map();
  for (const b of meta.preTokenBalances || []) {
    if (b.owner === owner) {
      pre.set(b.mint, (pre.get(b.mint) || 0) + (b.uiTokenAmount.uiAmount || 0));
    }
  }
  for (const b of meta.postTokenBalances || []) {
    if (b.owner === owner) {
      const now = b.uiTokenAmount.uiAmount || 0;
      const was = pre.get(b.mint) || 0;
      out.set(b.mint, now - was);
      pre.delete(b.mint);
    }
  }
  for (const [mint, was] of pre) {
    if (!out.has(mint)) out.set(mint, -was);
  }
  return out;
}

async function walletTransactions(connection, walletPk, limit = 1000) {
  const sigs = await connection.getSignaturesForAddress(walletPk, { limit });
  const good = sigs.filter((s) => !s.err);
  const txs = [];
  const BATCH = 8;
  for (let i = 0; i < good.length; i += BATCH) {
    const slice = good.slice(i, i + BATCH);
    const batch = await Promise.all(
      slice.map((s) => fetchTxWithRetry(connection, s.signature))
    );
    batch.forEach((tx, j) => {
      if (tx) txs.push({ signature: slice[j].signature, tx });
    });
  }
  return txs;
}

// Rebuild the missing Predict fills: a buy is a transaction
// where test USDC left the wallet and one market's outcome
// tokens arrived. The side is the mint that grew; the price
// is the trade's own implied price from its two amounts.
export async function backfillPredictFills({
  connection,
  readClient,
  address,
  markets,
  existingFills,
}) {
  const walletPk = new PublicKey(address);
  const mintMap = new Map();
  for (const m of markets || []) {
    if (!m.onChain || !m.onChain.marketPda) continue;
    try {
      const pk = new PublicKey(m.onChain.marketPda);
      mintMap.set(readClient.yesMint(pk).toBase58(), { marketId: m.id, side: "yes" });
      mintMap.set(readClient.noMint(pk).toBase58(), { marketId: m.id, side: "no" });
    } catch {
      // A market whose mints cannot be derived simply
      // takes no part in this pass.
    }
  }
  if (mintMap.size === 0) return { posted: [] };
  const known = new Set(
    (existingFills || []).map((f) => f.signature).filter(Boolean)
  );
  const txs = await walletTransactions(connection, walletPk);
  const posted = [];
  for (const { signature, tx } of txs) {
    if (known.has(signature)) continue;
    // The record road takes twelve records a minute from
    // one visitor; a long missing history posts at that
    // pace rather than failing against the limit and
    // leaving the rest for another visit.
    if (posted.length > 0) await sleep(5200);
    const deltas = tokenDeltas(tx, address);
    const usdcOut = -(deltas.get(MUSDC_MINT) || 0);
    if (!(usdcOut > 0)) continue;
    for (const [mint, delta] of deltas) {
      if (delta <= 0 || !mintMap.has(mint)) continue;
      const { marketId, side } = mintMap.get(mint);
      const perShare = usdcOut / delta;
      const priceYes = side === "yes" ? perShare : 1 - perShare;
      const fill = {
        wallet: address,
        marketId,
        side,
        amountIn: Math.round(usdcOut * 1e6) / 1e6,
        amountOut: Math.round(delta * 1e6) / 1e6,
        priceYes:
          priceYes > 0 && priceYes < 1
            ? Math.round(priceYes * 1e6) / 1e6
            : null,
        signature,
      };
      if (await recordFillAsync(fill)) posted.push(fill);
      break;
    }
  }
  return { posted };
}

const B58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function b58decode(str) {
  if (!str) return null;
  const bytes = [0];
  for (const ch of str) {
    const idx = B58_ALPHABET.indexOf(ch);
    if (idx < 0) return null;
    let carry = idx;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  return new Uint8Array(bytes.reverse());
}

// Rebuild the missing coin fills: a coin buy is a program
// instruction (tag 1, the SOL amount in its data) in a
// transaction touching the coin's account, where the
// wallet's coin tokens grew by the received amount, read
// from the same transaction's balances. A sell is tag 2
// with the tokens leaving and SOL arriving. The amounts
// are the transaction's own, never estimates.
export async function backfillCoinFills({
  connection,
  address,
  coins,
  existingFills,
}) {
  const walletPk = new PublicKey(address);
  const byPda = new Map();
  for (const c of coins || []) {
    if (c && c.coinPda && c.program) {
      byPda.set(c.coinPda, c);
    }
  }
  if (byPda.size === 0) return { posted: [] };
  const known = new Set(
    (existingFills || []).map((f) => f.signature).filter(Boolean)
  );
  const txs = await walletTransactions(connection, walletPk);
  const posted = [];
  for (const { signature, tx } of txs) {
    if (known.has(signature)) continue;
    // The coin record road takes thirty records a minute;
    // the same pacing respect as the Predict road.
    if (posted.length > 0) await sleep(2100);
    const keys = tx.transaction.message.accountKeys.map((k) =>
      k.pubkey.toBase58()
    );
    const coinPda = keys.find((k) => byPda.has(k));
    if (!coinPda) continue;
    const coin = byPda.get(coinPda);
    let trade = null;
    for (const ix of tx.transaction.message.instructions) {
      if (!ix.programId || ix.programId.toBase58() !== coin.program) continue;
      if (!ix.data || !ix.accounts || ix.accounts.length === 0) continue;
      const raw = b58decode(ix.data);
      if (!raw || raw.length < 9) continue;
      const tag = raw[0];
      if (tag !== 1 && tag !== 2) continue;
      const amount = new DataView(
        raw.buffer,
        raw.byteOffset,
        raw.byteLength
      ).getBigUint64(1, true);
      trade = { tag, amount };
      break;
    }
    if (!trade) continue;
    // The wallet's own coin token movement in this
    // transaction: the coin mint is the token whose supply
    // account is the coin's; its mint is derived from the
    // position the panels read, and the delta is read from
    // the balances by elimination: any non SOL token that
    // moved for this wallet in a coin trade transaction is
    // the coin's token.
    const deltas = tokenDeltas(tx, address);
    let tokenDelta = 0;
    for (const [mint, delta] of deltas) {
      if (mint !== MUSDC_MINT && delta !== 0) tokenDelta = delta;
    }
    // Coin holdings live in position accounts the program
    // owns, not in the wallet's token accounts, so a buy's
    // token delta often does not stand in the wallet's own
    // balances. The put-in needs the buy's SOL, which the
    // instruction itself states exactly; the tokens out
    // record only where the balances truly show them, and
    // stand null rather than a guess where they do not.
    if (trade.tag === 1) {
      const fill = {
        wallet: address,
        coinPda,
        side: "buy",
        amountIn: Number(trade.amount) / LAMPORTS_PER_SOL,
        amountOut: tokenDelta > 0 ? Math.round(tokenDelta * 1e6) / 1e6 : null,
        signature,
      };
      if (await recordCoinFillAsync(fill)) posted.push(fill);
    } else if (trade.tag === 2) {
      // A sell records the tokens that left; the SOL it
      // brought back is the wallet's lamport gain less
      // fees, which no single figure in the transaction
      // states cleanly, so amountOut stays null rather
      // than a guess. Put-in counts buys only.
      const fill = {
        wallet: address,
        coinPda,
        side: "sell",
        amountIn:
          tokenDelta < 0
            ? Math.round(-tokenDelta * 1e6) / 1e6
            : Number(trade.amount) / 1000000,
        amountOut: null,
        signature,
      };
      if (await recordCoinFillAsync(fill)) posted.push(fill);
    }
  }
  return { posted };
}
