import predictData from "../../../../data/predict.json";
import {
  appendIntake,
  newRecordId,
  IntakeClosed,
  rateLimited,
  clientKey,
} from "../../../../lib/intakeStore";

// Records one settled Predict trade into the intake queue as a
// fill, at trade time, from the trade panel that settled it.
// This is the ledger My Positions reads its history from: a
// wallet's history holds only fills recorded here, starting
// from its first one, and nothing is ever backfilled from the
// chain or anywhere else.
//
// The record is checked the way the other intake routes check
// theirs: the wallet and the transaction must be real base58
// shapes, the market must be one the site itself publishes,
// the side must be yes or no, and the numbers must be honest
// numbers. The amounts are what the panel itself settled (the
// amount in, the quoted shares out, the YES price at the
// trade); on the wallet app road the shares out are not known
// on the return landing and record as null rather than a guess.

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

export async function POST(request) {
  if (rateLimited(`fill:${clientKey(request)}`, 12, 60000)) {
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
  const marketId = clean(body.marketId, 40);
  const market = (predictData.markets || []).find((m) => m.id === marketId);
  if (!market) {
    return Response.json(
      { ok: false, error: "That market is not one this site publishes." },
      { status: 400 }
    );
  }
  const side = body.side === "no" ? "no" : body.side === "yes" ? "yes" : null;
  if (!side) {
    return Response.json(
      { ok: false, error: "The fill needs its side, yes or no." },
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
    kind: "predict_fill",
    createdAt: new Date().toISOString(),
    wallet,
    market: { id: market.id, question: market.question || null },
    side,
    amountIn,
    // Shares received: known on the in page road from the
    // trade's own quote, null on the wallet app return road.
    amountOut: numOrNull(body.amountOut, 0, 1e15),
    // The YES price (0 to 1) the panel read at trade time.
    priceYes: numOrNull(body.priceYes, 0, 1),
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
