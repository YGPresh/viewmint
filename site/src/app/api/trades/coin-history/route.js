import { readIntakeQueue } from "../../../../lib/intakeStore";

// One wallet's recorded coin fills, read back from the same
// intake queue the coin trade panels and the Positions
// backfill write to (Dec 7, 2026, item 18). Only that
// wallet's own coin fills answer, newest first.

const WALLET_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_ROWS = 200;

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
    .filter((f) => f && f.kind === "coin_fill" && f.wallet === wallet)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, MAX_ROWS)
    .map((f) => ({
      id: f.id,
      createdAt: f.createdAt,
      coinPda: f.coin ? f.coin.pda : null,
      coinName: f.coin ? f.coin.name : null,
      side: f.side,
      amountIn: f.amountIn,
      amountOut: f.amountOut,
      signature: f.signature,
    }));
  return Response.json({ ok: true, fills });
}
