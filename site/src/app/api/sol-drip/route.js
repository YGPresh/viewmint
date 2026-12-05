import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MUSDC_MINT } from "../../../config/predict";
import { rpcEndpoint } from "../../../lib/rpcEndpoint";
import { rateLimited, clientKey } from "../../../lib/intakeStore";

// The house test SOL drip: the missing leg road. The sponsor
// faucet serves a wallet once per window and brings a little
// test SOL beside its 1,000 test USDC, but it can skip the SOL
// leg (its own reserve decides), and a wallet it already served
// cannot ask again inside the window. That leaves a real state
// the trade panel used to wall off with the wrong words: a
// wallet holding the test USDC and no test SOL, unable to pay
// any trade's chain fee. This route serves exactly that state
// and no other: the wallet must already hold test USDC (the
// sponsor faucet stays the road for the full claim) and must
// hold under 0.05 test SOL, and then the house drip wallet
// sends it the same 0.2 test SOL the faucet's drip carries.
//
// The drip wallet's key lives only in the SOL_DRIP_SECRET_KEY
// environment variable (a JSON array of the secret key bytes),
// set on the host, never in this repo. Until it is set the
// route answers 501 and the claim slot folds to its other
// honest roads; it never pretends a drip it cannot send.

const WALLET_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DRIP_SOL = 0.2;
const DRIP_LAMPORTS = Math.round(DRIP_SOL * LAMPORTS_PER_SOL);
const SOL_CEILING = 0.05 * LAMPORTS_PER_SOL;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pollConfirm(connection, signature, timeoutMs = 60000) {
  const start = Date.now();
  for (;;) {
    const st = await connection.getSignatureStatus(signature, {
      searchTransactionHistory: true,
    });
    const v = st && st.value;
    if (v) {
      if (v.err) {
        throw new Error(`drip transaction failed on chain: ${JSON.stringify(v.err)}`);
      }
      if (v.confirmationStatus === "confirmed" || v.confirmationStatus === "finalized") {
        return;
      }
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error("drip transaction did not confirm in time");
    }
    await sleep(2000);
  }
}

export async function POST(request) {
  if (rateLimited(`soldrip:${clientKey(request)}`, 6, 60000)) {
    return Response.json(
      { ok: false, error: "Too many drip requests in a minute. Wait a little." },
      { status: 429 }
    );
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Bad request." }, { status: 400 });
  }
  const wallet = typeof body.wallet === "string" ? body.wallet.trim() : "";
  if (!WALLET_RE.test(wallet)) {
    return Response.json(
      { ok: false, error: "The drip needs the wallet to send test SOL to." },
      { status: 400 }
    );
  }

  const raw = process.env.SOL_DRIP_SECRET_KEY;
  if (!raw || raw.trim() === "") {
    return Response.json(
      { ok: false, error: "sol_drip_not_configured" },
      { status: 501 }
    );
  }
  let drip;
  try {
    drip = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  } catch {
    return Response.json(
      { ok: false, error: "sol_drip_not_configured" },
      { status: 501 }
    );
  }

  let target;
  try {
    target = new PublicKey(wallet);
  } catch {
    return Response.json(
      { ok: false, error: "That wallet address does not read as a Solana address." },
      { status: 400 }
    );
  }

  try {
    const connection = new Connection(rpcEndpoint(), "confirmed");
    const mint = new PublicKey(MUSDC_MINT);
    const ata = getAssociatedTokenAddressSync(mint, target);
    let musdc = 0;
    try {
      const bal = await connection.getTokenAccountBalance(ata);
      musdc = Number(bal.value.uiAmount) || 0;
    } catch {
      musdc = 0;
    }
    const lamports = await connection.getBalance(target);

    if (musdc <= 0) {
      return Response.json(
        {
          ok: false,
          error:
            "This wallet holds no test USDC yet, so the free test money claim is its road: that claim brings the test SOL with it.",
        },
        { status: 409 }
      );
    }
    if (lamports >= SOL_CEILING) {
      return Response.json(
        {
          ok: false,
          error:
            "This wallet already holds enough test SOL for the chain fee, so no drip is missing.",
        },
        { status: 409 }
      );
    }
    const dripLamports = await connection.getBalance(drip.publicKey);
    if (dripLamports < DRIP_LAMPORTS + 10000) {
      return Response.json(
        { ok: false, error: "The house test SOL drip is empty right now." },
        { status: 503 }
      );
    }

    const { blockhash, lastValidBlockHeight } =
      await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: drip.publicKey,
        toPubkey: target,
        lamports: DRIP_LAMPORTS,
      })
    );
    tx.recentBlockhash = blockhash;
    tx.feePayer = drip.publicKey;
    tx.sign(drip);
    const signature = await connection.sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
      preflightCommitment: "confirmed",
    });
    await pollConfirm(connection, signature);
    return Response.json({ ok: true, sol: DRIP_SOL, signature });
  } catch (e) {
    return Response.json(
      {
        ok: false,
        error: "The house test SOL drip could not send just now. Nothing was sent.",
      },
      { status: 502 }
    );
  }
}
