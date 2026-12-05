// Server side store for channel submissions, coin claims,
// alert signups and Predict market proposals.
//
// The contract is one structured queue file the data engine can read:
//   { "version": 1, "submissions": [...], "claims": [...],
//     "signups": [...], "fills": [...], "proposals": [...] }
// Proposals are the crowd market door's records: a visitor's
// YouTube link and one line claim, written by /api/propose and
// read by data-engine/proposals.py. A proposal carries a verdict
// the house fills in by hand (unchecked, verified, listed,
// refused); recording one promises nothing and lists nothing.
// Fills are the Predict trade ledger: one record per trade a
// visitor's wallet settles, written at trade time by the trade
// panel through /api/trades/record and read back by that same
// wallet through /api/trades/history, so My Positions can show
// a real history. Nothing is ever backfilled: a wallet's
// history starts at its first recorded trade.
// The engine's copy lives at data-engine/data/submissions-queue.json
// and data-engine/intake.py is its reader.
//
// Two backends can write the queue, chosen by environment:
//   file    INTAKE_QUEUE_FILE points at a queue file on a durable
//           filesystem (how the site runs on the ViewMint machine and
//           in local dry runs; the path is the engine's own file).
//   github  INTAKE_GITHUB_TOKEN is a repo scoped token; the queue is
//           kept at intake/queue.json in YGPresh/viewmint-site and
//           the engine pulls that copy down before grading.
// With neither set, intake is CLOSED: appends refuse, and the pages
// say so plainly. A submission is never reported as recorded unless
// a backend actually wrote it.
//
// Signup records carry a status: "subscribed" while the address
// stands on the alerts list, "unsubscribed" once it leaves through
// the /unsubscribe route. A record with no status reads as
// subscribed. Leaving and rejoining both write through this store.

import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

const GH_OWNER = "YGPresh";
const GH_REPO = "viewmint-site";
const GH_PATH = "intake/queue.json";

export class IntakeClosed extends Error {
  constructor() {
    super("intake_not_configured");
    this.code = "intake_not_configured";
  }
}

export function intakeMode() {
  if (process.env.INTAKE_QUEUE_FILE) return "file";
  if (process.env.INTAKE_GITHUB_TOKEN) return "github";
  return "none";
}

export function emptyQueue() {
  return {
    version: 1,
    submissions: [],
    claims: [],
    signups: [],
    fills: [],
    proposals: [],
  };
}

function normaliseQueue(parsed) {
  const q = parsed && typeof parsed === "object" ? parsed : {};
  return {
    version: 1,
    submissions: Array.isArray(q.submissions) ? q.submissions : [],
    claims: Array.isArray(q.claims) ? q.claims : [],
    signups: Array.isArray(q.signups) ? q.signups : [],
    fills: Array.isArray(q.fills) ? q.fills : [],
    proposals: Array.isArray(q.proposals) ? q.proposals : [],
  };
}

// A signup record's standing. Records written before the status
// field existed carry none, and read as subscribed; only an
// explicit "unsubscribed" takes an address off the list.
export function signupStatus(record) {
  return record && record.status === "unsubscribed"
    ? "unsubscribed"
    : "subscribed";
}

function findSignup(queue, email) {
  const addr = (email || "").toLowerCase();
  return queue.signups.find((s) => (s.email || "").toLowerCase() === addr);
}

// Folds a fresh signup record into the queue. Returns "added" for
// a new address, "duplicate" when the address already stands on
// the list (answered honestly, never stored twice), and
// "resubscribed" when the address had left and is joining again:
// the same record flips back to subscribed with the fresh
// timestamp, surface and consent from the new signup.
function applySignup(queue, record) {
  const existing = findSignup(queue, record.email);
  if (!existing) {
    queue.signups.push(record);
    return "added";
  }
  if (signupStatus(existing) === "unsubscribed") {
    existing.status = "subscribed";
    existing.createdAt = record.createdAt;
    existing.source = record.source;
    existing.consent = record.consent;
    delete existing.unsubscribedAt;
    existing.resubscribedAt = record.createdAt;
    return "resubscribed";
  }
  return "duplicate";
}

// Marks one address as left. Returns "unsubscribed", "already"
// when it had already left, or "not_found" when the address is
// not in the queue at all. Only that one record is touched.
function applyUnsubscribe(queue, email) {
  const existing = findSignup(queue, email);
  if (!existing) return "not_found";
  if (signupStatus(existing) === "unsubscribed") return "already";
  existing.status = "unsubscribed";
  existing.unsubscribedAt = new Date().toISOString();
  delete existing.resubscribedAt;
  return "unsubscribed";
}

// ---- file backend -------------------------------------------------

async function fileRead(path) {
  try {
    const raw = await readFile(path, "utf8");
    return normaliseQueue(JSON.parse(raw));
  } catch {
    return emptyQueue();
  }
}

async function fileWrite(path, queue) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  await writeFile(tmp, JSON.stringify(queue, null, 2) + "\n", "utf8");
  await rename(tmp, path);
}

async function fileAppend(path, kind, record) {
  const queue = await fileRead(path);
  if (kind === "signups") {
    const outcome = applySignup(queue, record);
    if (outcome === "duplicate") {
      return { count: queue.signups.length, duplicate: true };
    }
    await fileWrite(path, queue);
    return {
      count: queue.signups.length,
      duplicate: false,
      resubscribed: outcome === "resubscribed",
    };
  }
  queue[kind].push(record);
  await fileWrite(path, queue);
  return { count: queue[kind].length, duplicate: false };
}

async function fileUnsubscribe(path, email) {
  const queue = await fileRead(path);
  const outcome = applyUnsubscribe(queue, email);
  if (outcome === "unsubscribed") await fileWrite(path, queue);
  return { outcome };
}

// ---- github backend -----------------------------------------------

async function ghFetch(path, options = {}) {
  return fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.INTAKE_GITHUB_TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "viewmint-intake",
      ...(options.headers || {}),
    },
  });
}

async function githubRead() {
  const getRes = await ghFetch(
    `/repos/${GH_OWNER}/${GH_REPO}/contents/${GH_PATH}`
  );
  if (getRes.status === 404) return { queue: emptyQueue(), sha: null };
  if (!getRes.ok) throw new Error(`github_read_failed_${getRes.status}`);
  const payload = await getRes.json();
  const raw = Buffer.from(payload.content || "", "base64").toString("utf8");
  return { queue: normaliseQueue(JSON.parse(raw)), sha: payload.sha };
}

async function githubWrite(queue, sha, message) {
  const body = {
    message,
    content: Buffer.from(JSON.stringify(queue, null, 2) + "\n", "utf8").toString("base64"),
  };
  if (sha) body.sha = sha;
  const putRes = await ghFetch(
    `/repos/${GH_OWNER}/${GH_REPO}/contents/${GH_PATH}`,
    { method: "PUT", body: JSON.stringify(body) }
  );
  if (!putRes.ok) throw new Error(`github_write_failed_${putRes.status}`);
}

async function githubAppend(kind, record) {
  const { queue, sha } = await githubRead();
  if (kind === "signups") {
    const outcome = applySignup(queue, record);
    if (outcome === "duplicate") {
      return { count: queue.signups.length, duplicate: true };
    }
    await githubWrite(queue, sha, `Intake: new signup ${record.id}`);
    return {
      count: queue.signups.length,
      duplicate: false,
      resubscribed: outcome === "resubscribed",
    };
  }
  queue[kind].push(record);
  const noun =
    kind === "claims"
      ? "claim"
      : kind === "fills"
        ? "fill"
        : kind === "proposals"
          ? "proposal"
          : "submission";
  await githubWrite(queue, sha, `Intake: new ${noun} ${record.id}`);
  return { count: queue[kind].length, duplicate: false };
}

async function githubUnsubscribe(email) {
  const { queue, sha } = await githubRead();
  const existing = findSignup(queue, email);
  const outcome = applyUnsubscribe(queue, email);
  if (outcome === "unsubscribed") {
    await githubWrite(
      queue,
      sha,
      `Intake: signup ${existing.id} unsubscribed`
    );
  }
  return { outcome };
}

// ---- public API -----------------------------------------------------

export async function appendIntake(kind, record) {
  const mode = intakeMode();
  if (mode === "none") throw new IntakeClosed();
  const result =
    mode === "file"
      ? await fileAppend(process.env.INTAKE_QUEUE_FILE, kind, record)
      : await githubAppend(kind, record);
  return {
    mode,
    count: result.count,
    duplicate: result.duplicate === true,
    resubscribed: result.resubscribed === true,
  };
}

// Reads the whole queue back through the configured backend,
// for the readers that answer from recorded data (the Predict
// trade history). With recording closed there is nothing
// recorded to read, so the answer is an empty queue, honestly.
export async function readIntakeQueue() {
  const mode = intakeMode();
  if (mode === "none") return emptyQueue();
  if (mode === "file") return fileRead(process.env.INTAKE_QUEUE_FILE);
  const { queue } = await githubRead();
  return queue;
}

// Takes one address off the alerts list through the same store
// and the same recording switch as every other intake write.
export async function unsubscribeIntake(email) {
  const mode = intakeMode();
  if (mode === "none") throw new IntakeClosed();
  const result =
    mode === "file"
      ? await fileUnsubscribe(process.env.INTAKE_QUEUE_FILE, email)
      : await githubUnsubscribe(email);
  return { mode, outcome: result.outcome };
}

export function newRecordId() {
  return randomUUID();
}

// Small best effort rate limit, per function instance. Serverless
// instances are short lived, so this only blunts bursts; the real
// gate is that every record is reviewed by a person or graded by
// the engine before it touches the index.
const hits = new Map();
export function rateLimited(key, limit, windowMs) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length > limit;
}

export function clientKey(request) {
  const fwd = request.headers.get("x-forwarded-for") || "";
  return fwd.split(",")[0].trim() || "local";
}
