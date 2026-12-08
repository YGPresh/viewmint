import { readIntakeQueue } from "../../../../lib/intakeStore";

// One wallet's recorded Predict trade history, read back from
// the same intake queue the trade panels write their fills to
// at trade time. Only that wallet's own fills answer, newest
// first. A wallet with no recorded fills gets an empty list:
// its history starts at its first recorded trade, and nothing
// is reconstructed from the chain to fill the time before the
// ledger existed.

const WALLET_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_ROWS = 100;

export async function GET(request) {
  const wallet = (new URL(request.url).searchParams.get("wallet") || "").trim();
  if (!WALLET_RE.test(wallet)) {
    return Response.json(
      { ok: false, error: "That wallet address does not read right." },
      { status: 400 }
    );
  }
  let queue;
  try {
    queue = await readIntakeQueue();
  } catch {
    return Response.json(
      { ok: false, error: "The history could not be read just now." },
      { status: 502 }
    );
  }
  const fills = (queue.fills || [])
    .filter((f) => f && f.wallet === wallet && f.market)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, MAX_ROWS)
    .map((f) => ({
      id: f.id,
      createdAt: f.createdAt,
      marketId: f.market ? f.market.id : null,
      question: f.market ? f.market.question : null,
      side: f.side,
      amountIn: f.amountIn,
      amountOut: f.amountOut ?? null,
      priceYes: f.priceYes ?? null,
      signature: f.signature,
    }));
  return Response.json({ ok: true, fills });
}
