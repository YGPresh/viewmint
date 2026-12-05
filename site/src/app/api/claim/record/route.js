import data from "../../../../data/channels.json";
import { allFormats } from "../../../../lib/formats";
import {
  appendIntake,
  newRecordId,
  IntakeClosed,
  rateLimited,
  clientKey,
} from "../../../../lib/intakeStore";
import { isValidPhrase } from "../../../../lib/claimPhrase";
import { channelPageContainsAny } from "../../../../lib/youtubeChannel";
import { verifyWalletSignature } from "../../../../lib/walletProof";
import { claimStatement } from "../../../../lib/claimStatement";

// Records a coin claim into the intake queue as pending review.
// A claim is only recorded with the Creator Terms ticked. Proof is
// re-checked here, at write time, so the verified flag on a record
// is earned by this request and not merely claimed by the browser:
//   description_code  the phrase must be a valid phrase for the
//                     claimant's channel and be found on the live
//                     channel page in this request.
//   wallet_signature  the signed statement is rebuilt from the
//                     recorded fields and the signature verified.
//   pending           no completed proof yet; the record says so,
//                     and review checks the proof by hand.
// Nothing here grants a claim. Review does.

const ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WALLET_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const clean = (v, max) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

function publishedTargets() {
  const channels = new Map(
    (data.channels || []).map((c) => [c.channelId, c.name])
  );
  const formats = new Map(allFormats(data).map((f) => [f.slug, f.name]));
  return { channels, formats };
}

export async function POST(request) {
  if (rateLimited(`claim:${clientKey(request)}`, 5, 60000)) {
    return Response.json(
      { ok: false, error: "Too many claims in a minute. Wait a little and try again." },
      { status: 429 }
    );
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Bad request." }, { status: 400 });
  }

  if (body.creatorTerms !== true) {
    return Response.json(
      { ok: false, error: "The Creator Terms need a tick before a claim can be recorded." },
      { status: 400 }
    );
  }
  const claimantName = clean(body.claimantName, 80);
  const email = clean(body.email, 120);
  if (!claimantName || !EMAIL_RE.test(email)) {
    return Response.json(
      { ok: false, error: "Add your name and a real email, so we can reply about this claim." },
      { status: 400 }
    );
  }

  const targetType = body.targetType === "format" ? "format" : "channel";
  const targetId = clean(body.targetId, 120);
  const { channels, formats } = publishedTargets();
  const targetName =
    targetType === "channel" ? channels.get(targetId) : formats.get(targetId);
  if (!targetName) {
    return Response.json(
      { ok: false, error: "Pick the channel or format from the list on the claim page." },
      { status: 400 }
    );
  }

  // The channel whose description carries the code, or whose owner
  // signs: the target itself for a channel claim, the creator's own
  // channel for a format claim.
  const claimantChannelId =
    targetType === "channel" ? targetId : clean(body.claimantChannelId, 40);
  if (!ID_RE.test(claimantChannelId)) {
    return Response.json(
      { ok: false, error: "The claim needs the ID of the channel you control (it starts with UC)." },
      { status: 400 }
    );
  }

  const method = ["description_code", "wallet_signature", "pending"].includes(body.proofMethod)
    ? body.proofMethod
    : "pending";
  const proof = { method, verified: false };
  let wallet = null;

  if (method === "description_code") {
    const phrase = clean(body.phrase, 40);
    if (!isValidPhrase(claimantChannelId, phrase)) {
      return Response.json(
        { ok: false, error: "That code does not match this channel. Get a fresh code on the claim page and place that one." },
        { status: 400 }
      );
    }
    proof.phrase = phrase;
    const check = await channelPageContainsAny(claimantChannelId, [phrase]);
    proof.verified = check.reason === "found";
    proof.checkedAt = new Date().toISOString();
    proof.checkResult = check.reason;
  } else if (method === "wallet_signature") {
    const address = clean(body.wallet, 44);
    const issuedAt = clean(body.issuedAt, 40);
    const signature = clean(body.signature, 200);
    const issuedMs = Date.parse(issuedAt);
    if (!WALLET_RE.test(address) || !signature || Number.isNaN(issuedMs)) {
      return Response.json(
        { ok: false, error: "The wallet proof is incomplete. Connect the wallet and sign the statement again." },
        { status: 400 }
      );
    }
    if (Math.abs(Date.now() - issuedMs) > 24 * 3600 * 1000) {
      return Response.json(
        { ok: false, error: "That signed statement is too old. Sign a fresh one." },
        { status: 400 }
      );
    }
    const statement = claimStatement({
      targetName,
      targetId,
      address,
      issuedAt,
    });
    if (clean(body.message, 600) !== statement) {
      return Response.json(
        { ok: false, error: "The signed statement does not match this claim. Sign the statement shown on the claim page." },
        { status: 400 }
      );
    }
    proof.verified = verifyWalletSignature(address, statement, signature);
    if (!proof.verified) {
      return Response.json(
        { ok: false, error: "The wallet signature did not check out. Sign again with the same wallet." },
        { status: 400 }
      );
    }
    proof.statement = statement;
    proof.signature = signature;
    wallet = address;
  }

  if (!wallet && WALLET_RE.test(clean(body.wallet, 44))) {
    wallet = clean(body.wallet, 44);
  }

  const record = {
    id: newRecordId(),
    kind: "claim",
    createdAt: new Date().toISOString(),
    status: "pending_review",
    target: { type: targetType, id: targetId, name: targetName },
    claimant: {
      name: claimantName,
      email,
      channelId: claimantChannelId,
      channelName: clean(body.claimantChannelName, 120) || null,
    },
    wallet,
    proof,
    agreement: { creatorTerms: true, acceptedAt: new Date().toISOString() },
    note: clean(body.note, 500) || null,
  };

  try {
    const { mode } = await appendIntake("claims", record);
    return Response.json({
      ok: true,
      id: record.id,
      store: mode,
      proofVerified: proof.verified,
    });
  } catch (e) {
    if (e instanceof IntakeClosed) {
      return Response.json(
        {
          ok: false,
          error:
            "Recording is not switched on yet, so nothing was saved. The claim was not recorded.",
        },
        { status: 503 }
      );
    }
    return Response.json(
      { ok: false, error: "The queue could not be written just now. Nothing was saved; try again shortly." },
      { status: 502 }
    );
  }
}
