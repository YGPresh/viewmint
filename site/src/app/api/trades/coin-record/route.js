import { PublicKey } from "@solana/web3.js";
import channelsData from "../../../../data/channels.json";
import {
  appendIntake,
  newRecordId,
  IntakeClosed,
  rateLimited,
  clientKey,
} from "../../../../lib/intakeStore";
import { COIN_CREATOR, COIN_ID, PROGRAM_ID } from "../../../../config/testCoin";

// Records one settled coin trade into the intake queue as a
// coin fill (Dec 7, 2026, item 18), at trade time, from the
// trade panel that settled it, or from the Positions page's
// chain backfill rebuilding a fill the panels missed. This
// is the ledger the Positions page reads coin put-in from.
// The checks mirror the Predict fill route's: the wallet and
// the transaction must be real base58 shapes, the coin must
// be one the site itself publishes (a born format or style
// coin, or the test coin), the side must be buy or sell, and
// the numbers must be honest numbers.

const WALLET_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SIG_RE = /^[1-9A-HJ-NP-Za-km-z]{32,100}$/;

const clean = (v, max) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

function numOrNull(v, min, max) {
  // An absent figure stays absent (Dec 7, 2026, item 18):
  // null is the ledger's word for not stated, and coercing
  // it to zero would write a figure the trade never made.
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function u64le(n) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(n));
  return buf;
}

function knownCoins() {
  const out = new Map();
  const groups = [
    ...(channelsData.formats || []),
    ...(channelsData.baskets || []),
    ...(channelsData.styleBaskets || []),
  ];
  for (const f of groups) {
    if (f && f.coin && f.coin.coin_pda) {
      out.set(f.coin.coin_pda, f.name || f.label || "Format coin");
    }
  }
  try {
    const [testPda] = PublicKey.findProgramAddressSync(
      [
        new TextEncoder().encode("coin"),
        new PublicKey(COIN_CREATOR).toBuffer(),
        u64le(COIN_ID),
      ],
      new PublicKey(PROGRAM_ID)
    );
    out.set(testPda.toBase58(), "ViewMint Test Coin");
  } catch {
    // The test coin simply does not join the universe.
  }
  return out;
}

export async function POST(request) {
  if (rateLimited(`coinfill:${clientKey(request)}`, 30, 60000)) {
    return Response.json(
      { ok: false, error: "Too many records in a minute. Wait a little." },
      { status: 429 }
    );
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Bad request." }, { status: 400 });
  }

  const wallet = clean(body.wallet, 44);
  if (!WALLET_RE.test(wallet)) {
    return Response.json(
      { ok: false, error: "The fill needs the wallet that traded." },
      { status: 400 }
    );
  }
  const coinPda = clean(body.coinPda, 44);
  const coins = knownCoins();
  if (!coins.has(coinPda)) {
    return Response.json(
      { ok: false, error: "That coin is not one this site publishes." },
      { status: 400 }
    );
  }
  const side = body.side === "sell" ? "sell" : body.side === "buy" ? "buy" : null;
  if (!side) {
    return Response.json(
      { ok: false, error: "The fill needs its side, buy or sell." },
      { status: 400 }
    );
  }
  const signature = clean(body.signature, 100);
  if (!SIG_RE.test(signature)) {
    return Response.json(
      { ok: false, error: "The fill needs the trade's transaction." },
      { status: 400 }
    );
  }
  const amountIn = numOrNull(body.amountIn, 0, 1e12);
  if (amountIn === null || amountIn <= 0) {
    return Response.json(
      { ok: false, error: "The fill needs the amount that was traded." },
      { status: 400 }
    );
  }

  const record = {
    id: newRecordId(),
    kind: "coin_fill",
    createdAt: new Date().toISOString(),
    wallet,
    coin: { pda: coinPda, name: coins.get(coinPda) },
    side,
    amountIn,
    amountOut: numOrNull(body.amountOut, 0, 1e15),
    signature,
  };

  try {
    const { mode } = await appendIntake("fills", record);
    return Response.json({ ok: true, id: record.id, store: mode });
  } catch (e) {
    if (e instanceof IntakeClosed) {
      return Response.json(
        {
          ok: false,
          error:
            "Recording is not switched on yet, so this trade was not added to the history.",
        },
        { status: 503 }
      );
    }
    return Response.json(
      { ok: false, error: "The history could not be written just now." },
      { status: 502 }
    );
  }
}
