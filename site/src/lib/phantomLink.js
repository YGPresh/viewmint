"use client";

import nacl from "tweetnacl";
import bs58 from "bs58";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import {
  forgetPhantomLinkCredentials,
  readRememberedSession,
  rememberWalletSession,
} from "./walletSession";

// The Phantom deep link connect: how a wallet session is
// established INSIDE a normal phone browser (Safari above all).
//
// Why this exists (the fault hunt of 2026-12-04). The wallet
// session repair (lib/walletSession) remembers a connected
// wallet's address in localStorage, and every read surface
// restores from it. But the only phone connect route the site
// had was Phantom's BROWSE deep link, which opens the page
// inside Phantom's own in app browser. The connection, and
// with it the session keeper's localStorage write, therefore
// happened inside Phantom's browser, whose storage iOS keeps
// entirely separate from Safari's. A visitor who "connected
// from Safari" was in fact connected inside Phantom; on
// reopening the site in Safari the remembered address was
// honestly absent, because nothing had ever been written in
// Safari. The write path and the read path were both correct;
// they were running in two different browsers.
//
// The cure is Phantom's CONNECT deep link, the protocol made
// for exactly this: the page asks Phantom to connect and to
// redirect back to the same page in the same browser,
// carrying an encrypted payload that holds the wallet's
// public key. This module runs both ends of that round trip:
//
//   startPhantomConnect: mint an ephemeral encryption keypair
//     of OUR OWN (the dapp keypair of the Phantom protocol;
//     it guards only this handshake, it is not the visitor's
//     key and signs nothing), keep its secret half in this
//     browser's storage until the return lands, and hand the
//     visitor to Phantom with our public half, the app origin
//     and the page to return to.
//   consumePhantomConnectReturn: on the return landing,
//     decrypt the payload with Phantom's public half (a URL
//     parameter), the nonce (a URL parameter) and our stored
//     secret half, take the wallet's public key out of it,
//     and write the remembered session through the session
//     store the live keeper uses, so Safari itself now holds
//     the memory. The protocol's session token is kept beside
//     the address (the ruling of 2026-12-04, reversing the
//     first version's discard): it is a revocable permission
//     slip held only in this browser's local storage, never
//     a key, and it exists so the signAndSendTransaction
//     deep link below has a session to present. Signing
//     still never happens here; Phantom signs and sends,
//     after the visitor's own approval tap inside Phantom.
//
// The cluster is named in the connect request because the
// site runs on Devnet end to end (lib/rpcEndpoint resolves
// the Devnet endpoints); Phantom connects the wallet it has
// on that cluster.
//
// Round two (the return leg hunt, later on 2026-12-04). Bami
// retested: Phantom opened, asked, approved, and the return
// to Safari changed nothing, every time. Exercising this
// module's real start, store, load and consume chain end to
// end convicted the load: tweetnacl box keypairs carry a
// THIRTY TWO byte secret, but loadLinkSecret demanded sixty
// four (the length of a signing secret), so the stored secret
// read back as null on every return and the decrypt never
// ran. The first hunt's node proof passed the secret straight
// to openConnectPayload and never walked the store, so the
// guard was never exercised. Three more cures ride with the
// fix: the return parameters are now read out of the URL
// fragment as well as the query (a page whose address ends in
// a market anchor, /predict#market-D13 say, can receive the
// parameters appended after its hash, where a query only
// reader sees nothing); the secret is kept in sessionStorage
// as well as localStorage (the same tab's own session store
// survives the trip out and back even where the shared store
// is refused); and a return that cannot be settled is no
// longer silent: it leaves a one shot notice the providers
// show, in plain words, in whichever tab the return landed.
//
// Round three (the iOS hunt, 2026-12-05). On Bami's iPhone
// the connect return read as "incomplete" and a sign request
// came home as Phantom's internal error, while Android
// traded clean the same morning: one connection code, two
// different return shapes. The connect fault is convicted in
// collectHandshakeParams below (the anchorless fragment lost
// its first pair). Riding with it: the pending connect is
// now a record with a start time, the pending sign record
// expires instead of standing forever in front of later
// returns, and Phantom's internal error class (-32603) keeps
// the trade as a retry intent on a fresh session rather than
// ending at a refusal notice. What no code here can change:
// Phantom's iOS app builds its return its own way and errors
// internally on some sign requests for reasons inside the
// app; the roads above make both survivable, not impossible.

const LINK_KEY = "viewmint-phantom-link-v1";
const LINK_KEY_PREV = "viewmint-phantom-link-prev-v1";
const NOTICE_KEY = "viewmint-phantom-link-notice-v1";
const SIGN_ERROR_KEY = "viewmint-phantom-sign-error-v1";
const CONNECT_ERROR_KEY = "viewmint-phantom-connect-error-v1";
export const PHANTOM_LINK_NOTICE_EVENT = "viewmint:phantom-link-notice";
const CLUSTER = "devnet";
const HANDSHAKE_KEYS = [
  "phantom_encryption_public_key",
  "nonce",
  "data",
  "errorCode",
  "errorMessage",
];

function saveLinkSecret(secretKey) {
  // The previous secret is kept beside the new one. A connect
  // started twice (a double tap, or a trade tap that starts a
  // connect and a Connect tap moments later) overwrites the
  // stored secret, and the return that belongs to the FIRST
  // start then cannot be opened by the second start's key:
  // the return of 2026-12-04 15:03 died exactly there, a good
  // approval read as a failed connection. Keeping the last
  // two secrets lets either return open.
  const encoded = bs58.encode(secretKey);
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      if (!store) continue;
      const prior = store.getItem(LINK_KEY);
      if (prior && prior !== encoded) store.setItem(LINK_KEY_PREV, prior);
      store.setItem(LINK_KEY, encoded);
    } catch {
      // A refused store is skipped; the other store and the
      // second key still carry copies.
    }
  }
}

function loadLinkSecrets() {
  // A tweetnacl box secret is 32 bytes. (The first version of
  // this guard demanded 64, the length of a signing secret,
  // and so read every honestly stored box secret as no secret
  // at all: the return leg died on that one number.)
  const secrets = [];
  const seen = new Set();
  for (const store of [window.localStorage, window.sessionStorage]) {
    for (const key of [LINK_KEY, LINK_KEY_PREV]) {
      try {
        const raw = store && store.getItem(key);
        if (!raw || seen.has(raw)) continue;
        seen.add(raw);
        const secret = bs58.decode(raw);
        if (secret.length === 32) secrets.push(secret);
      } catch {
        // An unreadable store is skipped, never fatal.
      }
    }
  }
  return secrets;
}

function clearLinkSecret() {
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      store && store.removeItem(LINK_KEY);
      store && store.removeItem(LINK_KEY_PREV);
    } catch {
      // Nothing to clear if storage itself is refused.
    }
  }
}

// The pending connect record (round three, 2026-12-05).
// Until now the connect handshake kept only its secret: any
// landing carrying any handshake key was treated as the
// connect's answer and settled against whatever secrets the
// stores happened to hold, with nothing recording that a
// connect was outstanding, when it started, or which dapp
// key it minted. The sign consumer below had the same shape
// of gap from the other side: a pending sign record never
// expired, so a stale record from an abandoned trip could
// step in front of a later connect return, fail to open it,
// and burn the landing. Both records now carry their start
// time and a freshness bound, and the consumers read each
// other's records before touching a landing: the newest
// outstanding request owns its return.
const CONNECT_PENDING_KEY = "viewmint-phantom-connect-v1";
const PENDING_MAX_AGE_MS = 15 * 60 * 1000;

function savePendingConnect(dappPublicKey) {
  const raw = JSON.stringify({ dappPublicKey, at: Date.now() });
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      store && store.setItem(CONNECT_PENDING_KEY, raw);
    } catch {
      // One refused store still leaves the other copy.
    }
  }
}

function loadPendingConnect() {
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const raw = store && store.getItem(CONNECT_PENDING_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.at !== "number") continue;
      if (Date.now() - parsed.at > PENDING_MAX_AGE_MS) {
        try {
          store.removeItem(CONNECT_PENDING_KEY);
        } catch {
          // Already gone.
        }
        continue;
      }
      return {
        dappPublicKey:
          typeof parsed.dappPublicKey === "string"
            ? parsed.dappPublicKey
            : null,
        at: parsed.at,
      };
    } catch {
      // An unreadable store is skipped, never fatal.
    }
  }
  return null;
}

function clearPendingConnect() {
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      store && store.removeItem(CONNECT_PENDING_KEY);
    } catch {
      // Nothing to clear if storage itself is refused.
    }
  }
}

// The connect return's own kept words: Phantom's error text
// on a refusal, or the exact point the settle failed on our
// side (no key held, an incomplete reply, a key that would
// not open the reply). Shown in the notice bar, so the next
// failed connect names its reason instead of repeating the
// same plain sentence.
function savePhantomConnectError(detail) {
  try {
    window.sessionStorage.setItem(CONNECT_ERROR_KEY, detail);
  } catch {
    // No store: the plain notice still stands.
  }
}

export function readPhantomConnectError() {
  try {
    return window.sessionStorage.getItem(CONNECT_ERROR_KEY);
  } catch {
    return null;
  }
}

export function clearPhantomConnectError() {
  try {
    window.sessionStorage.removeItem(CONNECT_ERROR_KEY);
  } catch {
    // Already gone.
  }
}

// The one shot failure notice. A return that cannot settle
// must not fail silently: the reason is kept in this tab's
// session store and announced on the window, and the wallet
// providers render it until the visitor dismisses it.
function setLinkNotice(status) {
  try {
    window.sessionStorage.setItem(NOTICE_KEY, status);
  } catch {
    // The event below still carries it for this page.
  }
  try {
    window.dispatchEvent(new Event(PHANTOM_LINK_NOTICE_EVENT));
  } catch {
    // No window listeners: the stored copy still stands.
  }
}

export function readPhantomLinkNotice() {
  try {
    return window.sessionStorage.getItem(NOTICE_KEY);
  } catch {
    return null;
  }
}

export function clearPhantomLinkNotice() {
  try {
    window.sessionStorage.removeItem(NOTICE_KEY);
  } catch {
    // Already gone.
  }
}

// Phantom's own words on a refused sign return. The return
// carries an error code and message from the wallet app, and
// the first version of the sign consumer threw both away, so
// every refusal read the same and the true reason never
// reached a human. The words are kept beside the notice so
// the bar can show them and the next diagnosis starts from
// what Phantom actually said.
function savePhantomSignError(detail) {
  try {
    window.sessionStorage.setItem(SIGN_ERROR_KEY, detail);
  } catch {
    // No store: the plain notice still stands.
  }
}

export function readPhantomSignError() {
  try {
    return window.sessionStorage.getItem(SIGN_ERROR_KEY);
  } catch {
    return null;
  }
}

export function clearPhantomSignError() {
  try {
    window.sessionStorage.removeItem(SIGN_ERROR_KEY);
  } catch {
    // Already gone.
  }
}

// The pure handshake maths, kept separate from the browser
// plumbing so it can be exercised on its own: build the
// connect URL, and open a connect payload the way the return
// handler does.
export function buildConnectUrl({ dappPublicKey, appUrl, redirectLink }) {
  const params = new URLSearchParams({
    app_url: appUrl,
    dapp_encryption_public_key: bs58.encode(dappPublicKey),
    redirect_link: redirectLink,
    cluster: CLUSTER,
  });
  return `https://phantom.app/ul/v1/connect?${params.toString()}`;
}

export function openConnectPayload({ data, nonce, phantomPublicKey, dappSecretKey }) {
  const opened = nacl.box.open(
    bs58.decode(data),
    bs58.decode(nonce),
    bs58.decode(phantomPublicKey),
    dappSecretKey
  );
  if (!opened) return null;
  const parsed = JSON.parse(new TextDecoder().decode(opened));
  const addr =
    parsed && typeof parsed.public_key === "string" ? parsed.public_key : null;
  if (!addr) return null;
  // A payload that does not carry a real address is no session.
  new PublicKey(addr);
  return {
    address: addr,
    session:
      parsed && typeof parsed.session === "string" ? parsed.session : null,
  };
}

// The return parameters can arrive in the query string (the
// textbook landing) or appended inside the URL fragment, when
// the page Phantom was told to return to ends in an anchor
// (the Predict market links do: /predict#market-D13). Gather
// the handshake keys from every place they can honestly sit:
// the query first, then a query shaped tail inside the
// fragment, then every key=value segment of the fragment,
// wherever it sits.
//
// Round three (the iOS connect hunt, 2026-12-05). Bami's
// iPhone connect return read as "the reply from Phantom was
// incomplete" while the same road worked on Android. The
// bench convicts this reader: when Phantom's iOS app builds
// the return it can drop the page's own anchor and hand back
// a fragment that is ONLY the answer pairs
// (#phantom_encryption_public_key=..&nonce=..&data=..), and
// the old fragment pass treated everything before the first
// & as the anchor's name, discarding the first pair unread.
// Phantom's answer order puts phantom_encryption_public_key
// first, so exactly that key went missing and the consumer's
// incomplete branch fired on a complete reply. Android's
// return carries the pairs in the query, which is why one
// phone worked and the other did not. Reading every segment
// on its own closes the gap without touching the shapes
// that already worked.
function collectHandshakeParams(url) {
  const found = new Map();
  const take = (params) => {
    for (const k of HANDSHAKE_KEYS) {
      if (!found.has(k) && params.has(k)) found.set(k, params.get(k));
    }
  };
  take(url.searchParams);
  const hash = url.hash.replace(/^#/, "");
  if (hash) {
    const q = hash.indexOf("?");
    if (q >= 0) take(new URLSearchParams(hash.slice(q + 1)));
    for (const segment of hash.split("&")) {
      const eq = segment.indexOf("=");
      if (eq > 0) take(new URLSearchParams(segment));
    }
  }
  return found;
}

// Remove the handshake keys from a URL, in the query and in
// the fragment alike, leaving the page's own anchor intact,
// so a reload never replays a stale handshake. The fragment
// pass works segment by segment, the mirror of the collector
// above: a segment that IS a handshake pair is dropped
// wherever it sits (including the first segment, the
// anchorless iOS shape), and a segment with no = in it is
// the page's own anchor and stays.
function stripHandshakeParams(url) {
  for (const k of HANDSHAKE_KEYS) url.searchParams.delete(k);
  let hash = url.hash.replace(/^#/, "");
  if (hash) {
    const q = hash.indexOf("?");
    let head = hash;
    let rest = "";
    if (q >= 0) {
      head = hash.slice(0, q);
      const tail = new URLSearchParams(hash.slice(q + 1));
      for (const k of HANDSHAKE_KEYS) tail.delete(k);
      rest = tail.toString();
    }
    const kept = head.split("&").filter((segment) => {
      const eq = segment.indexOf("=");
      if (eq <= 0) return true;
      return !HANDSHAKE_KEYS.includes(segment.slice(0, eq));
    });
    hash = kept.join("&");
    if (rest) hash = hash ? `${hash}?${rest}` : `?${rest}`;
  }
  url.hash = hash ? `#${hash}` : "";
  return url;
}

// Begin the round trip: hand this browser's visitor to
// Phantom and have Phantom return them to this very page,
// in this very browser, with the session payload attached.
export function startPhantomConnect(returnUrl) {
  // A fresh connect supersedes any outstanding sign request:
  // its pending secret is dropped, so the connect return that
  // follows can never be misread as a sign return.
  clearPendingSign();
  const keypair = nacl.box.keyPair();
  saveLinkSecret(keypair.secretKey);
  savePendingConnect(bs58.encode(keypair.publicKey));
  let target = returnUrl;
  try {
    // A retry starts from a clean page address: no stale
    // handshake parameters ride along into the new request.
    target = stripHandshakeParams(new URL(returnUrl)).toString();
  } catch {
    // An unparsable return address is Phantom's to refuse;
    // the visitor can still trade through Phantom's browser.
  }
  window.location.href = buildConnectUrl({
    dappPublicKey: keypair.publicKey,
    appUrl: window.location.origin,
    redirectLink: target,
  });
}

// Run once on page load, inside the wallet providers. If this
// landing is a Phantom connect return, settle it: a success
// writes the remembered session and answers "connected"; a
// refusal answers "refused"; a return whose payload cannot be
// opened (or whose secret this browser no longer holds)
// answers "failed". Refusals and failures also leave the one
// shot notice, so the visitor is told, in whichever tab the
// return landed, instead of meeting silence. Either way the
// handshake parameters come off the URL and the ephemeral
// secret is cleared. Returns null when this landing is no
// return at all.
export function consumePhantomConnectReturn() {
  try {
    const url = new URL(window.location.href);
    const found = collectHandshakeParams(url);
    const hasReturn = HANDSHAKE_KEYS.some((k) => found.has(k));
    if (!hasReturn) return null;

    let status;
    let incomplete = false;
    if (found.has("errorCode")) {
      status = "refused";
      const code = String(found.get("errorCode"));
      const message = found.get("errorMessage");
      savePhantomConnectError(message ? `${code}: ${message}` : code);
    } else {
      status = "failed";
      const secrets = loadLinkSecrets();
      const phantomPublicKey = found.get("phantom_encryption_public_key");
      const nonce = found.get("nonce");
      const data = found.get("data");
      if (!secrets.length) {
        savePhantomConnectError(
          "the key saved at Connect was wiped before the return, and Private browsing does exactly this"
        );
      } else if (!phantomPublicKey || !nonce || !data) {
        incomplete = true;
        savePhantomConnectError("the reply from Phantom was incomplete");
      } else {
        for (const secret of secrets) {
          try {
            const opened = openConnectPayload({
              data,
              nonce,
              phantomPublicKey,
              dappSecretKey: secret,
            });
            if (opened) {
              rememberWalletSession({
                address: opened.address,
                session: opened.session,
                phantomPublicKey,
                // The public half of the key that opened this
                // return: Phantom binds the session to it, and
                // every later sign request must speak with this
                // same keypair (see startPhantomSignAndSend).
                dappPublicKey: bs58.encode(
                  nacl.box.keyPair.fromSecretKey(secret).publicKey
                ),
              });
              status = "connected";
              break;
            }
          } catch {
            // This key did not open the reply; the next
            // kept key gets its turn.
          }
        }
        if (status !== "connected") {
          savePhantomConnectError("the saved key did not open Phantom's reply");
        }
      }
    }

    // On success the link secret STAYS: it is the session's
    // signing key, and Phantom binds the session to the
    // keypair the connect minted. Clearing it here was the
    // old build's habit, and it forced the sign road to mint
    // a fresh keypair per request, which Phantom refuses
    // before the approval screen opens. A refused connect
    // still clears it: that handshake is dead. A FAILED one
    // whose reply merely arrived incomplete, while the
    // connect it answers is still fresh, keeps it too: the
    // key demotes to the previous slot when the next connect
    // starts and stays triable for a re delivered return,
    // instead of one partial landing burning the handshake
    // outright (round three, 2026-12-05).
    if (status === "refused") {
      clearLinkSecret();
    } else if (status === "failed" && !(incomplete && loadPendingConnect())) {
      clearLinkSecret();
    }
    // The outstanding connect is answered, one way or the
    // other: its pending record is spent.
    clearPendingConnect();
    stripHandshakeParams(url);
    window.history.replaceState(null, "", url.toString());
    if (status === "refused" || status === "failed") {
      setLinkNotice(status);
    }
    return status;
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------
// The signing road for a plain browser: signTransaction, with
// the site itself sending what Phantom signed.
//
// Why this exists (the Safari trading fault of 2026-12-04).
// The connect cure above gave Safari a session: the header
// shows the wallet, balances and positions read from the
// remembered address. But every trade panel and faucet still
// gated on the wallet ADAPTER's connected state, which in a
// plain browser is never true (no provider is injected
// there), so the panels contradicted the header in front of
// the visitor: balances standing, "connect first" written
// under them, buy and sell boxes that never opened, a faucet
// button that did nothing. Reads never needed the adapter;
// only a signature does, and a signature is what Phantom's
// deep link is for.
//
// The first build of this road asked Phantom to sign AND
// send (signAndSendTransaction). Phantom's own answer, read
// off Bami's phone on 2026-12-04 once the error words were
// kept, was "-32601: This method is not supported": that
// method is not on offer over the deep link here. So the
// road now splits the work at the honest seam:
//
//   startPhantomSign: the panel builds the whole transaction
//     itself (fresh blockhash, fee payer the remembered
//     address), simulates it, serialises it unsigned, and
//     this module encrypts it with the session token from
//     the connect return and Phantom's encryption public
//     key, under the SAME dapp keypair the connect minted:
//     Phantom binds the session to that key, and a fresh
//     keypair per request is refused before the approval
//     screen ever opens. The
//     visitor lands in Phantom, sees the real transaction,
//     approves with their own tap, and Phantom SIGNS it and
//     returns the visitor to the same page carrying the
//     signed transaction, encrypted the same way the connect
//     payload was.
//   consumePhantomSignReturn: settles that return. A success
//     stores the signed transaction as a one shot sign
//     result, tagged with the context that asked for it (a
//     market id, the test coin, a format coin), and the
//     panel that owns the context takes it on mount, SENDS
//     it through the site's own chain connection
//     (submitPhantomSignResult below), then shows the
//     receipt and refreshes its reads, so the balance the
//     visitor sees move is the one on that very panel. A
//     refusal or a failure leaves the plain words notice,
//     never silence, and a session error from Phantom (4100,
//     4900) drops the stored permission slip, so the next
//     trade tap asks for a fresh connect instead of failing
//     the same way forever.
//
// Where an injected provider exists (Phantom's own browser,
// a desktop extension) none of this runs: the adapter path
// signs in the page exactly as before. This road is only for
// the browser that holds a session and no provider.

const SIGN_KEY = "viewmint-phantom-sign-v1";
const SIGN_RESULT_KEY = "viewmint-phantom-sign-result-v1";
export const PHANTOM_SIGN_EVENT = "viewmint:phantom-sign";
const SIGN_RESULT_MAX_AGE_MS = 15 * 60 * 1000;
// Phantom's own error codes for a dead or unauthorised
// session, as opposed to 4001, a plain user rejection, which
// leaves the slip standing.
const SESSION_ERROR_CODES = ["4100", "4900"];
// Phantom's internal error class (-32603, the JSON RPC
// internal error): the wallet app itself failed the request
// before any approval sheet, on a session that may have gone
// stale inside the app. It is not a user rejection (the
// visitor approved nothing and refused nothing) and it is
// not provably a dead session either, so it gets its own
// road: the trade's facts are kept as a retry intent, the
// stored slip is dropped, and the panel offers the identical
// trade once more on the fresh session the reconnect mints.
const INTERNAL_ERROR_CODES = ["-32603", "32603"];

function savePendingSign(record) {
  const raw = JSON.stringify(record);
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      store && store.setItem(SIGN_KEY, raw);
    } catch {
      // One refused store still leaves the other copy, the
      // same dual store pattern the connect secret keeps.
    }
  }
}

function loadPendingSign() {
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const raw = store && store.getItem(SIGN_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.secret !== "string") continue;
      // Freshness (round three, 2026-12-05): a pending sign
      // older than the bound is a leftover from an abandoned
      // trip, not a request this landing can be answering.
      // It is dropped WITHOUT consuming the landing, so a
      // connect return that arrives behind it can still
      // settle as a connect. Before this bound existed the
      // stale record stepped in front of any later return,
      // failed to open it with the wrong key, and burned it.
      const at = typeof parsed.at === "number" ? parsed.at : null;
      if (at === null || Date.now() - at > PENDING_MAX_AGE_MS) {
        try {
          store.removeItem(SIGN_KEY);
        } catch {
          // Already gone.
        }
        continue;
      }
      const secret = bs58.decode(parsed.secret);
      // A tweetnacl box secret is 32 bytes, the round two
      // lesson: any other length is no secret at all.
      if (secret.length !== 32) continue;
      return {
        secret,
        at,
        context: typeof parsed.context === "string" ? parsed.context : null,
        verb: typeof parsed.verb === "string" ? parsed.verb : "Trade",
        phantomPublicKey:
          typeof parsed.phantomPublicKey === "string"
            ? parsed.phantomPublicKey
            : null,
        // The trade's own facts (side, amount, price), carried
        // so the panel that settles the return can record the
        // fill in the history ledger. Null for claims and for
        // handoffs made before the ledger existed.
        fill:
          parsed.fill && typeof parsed.fill === "object" ? parsed.fill : null,
      };
    } catch {
      // An unreadable store is skipped, never fatal.
    }
  }
  return null;
}

function clearPendingSign() {
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      store && store.removeItem(SIGN_KEY);
    } catch {
      // Nothing to clear if storage itself is refused.
    }
  }
}

// The retry intent: what a -32603 return leaves behind. The
// failed sign's context, verb and fill are kept for a short
// while so the panel that owned the trade can offer the
// identical trade once more on the fresh session, instead of
// the refusal's old dead end ("open the trade again", with
// every fact retyped and no memory that anything happened).
// Read is a peek: the intent survives being looked at, so a
// panel can show the offer before the fresh session stands.
// Take is the one shot claim: whichever panel fires the
// retry removes it, so two panels showing the same market
// can never fire it twice.
const SIGN_RETRY_KEY = "viewmint-phantom-sign-retry-v1";
const SIGN_RETRY_MAX_AGE_MS = 15 * 60 * 1000;

export function saveSignRetryIntent({ context, verb, fill }) {
  const raw = JSON.stringify({
    context: context || null,
    verb: verb || "Trade",
    fill: fill || null,
    at: Date.now(),
  });
  for (const store of [window.sessionStorage, window.localStorage]) {
    try {
      store && store.setItem(SIGN_RETRY_KEY, raw);
    } catch {
      // One refused store still leaves the other copy.
    }
  }
}

export function readSignRetryIntent(context) {
  try {
    let raw = null;
    try {
      raw = window.sessionStorage.getItem(SIGN_RETRY_KEY);
    } catch {
      // Fall through to the shared store.
    }
    if (!raw) {
      try {
        raw = window.localStorage.getItem(SIGN_RETRY_KEY);
      } catch {
        // No store at all: no intent.
      }
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed.at !== "number" ||
      Date.now() - parsed.at > SIGN_RETRY_MAX_AGE_MS
    ) {
      clearSignRetryIntent();
      return null;
    }
    if (
      context &&
      typeof parsed.context === "string" &&
      parsed.context !== context
    ) {
      return null;
    }
    return {
      context: typeof parsed.context === "string" ? parsed.context : null,
      verb: typeof parsed.verb === "string" ? parsed.verb : "Trade",
      fill:
        parsed.fill && typeof parsed.fill === "object" ? parsed.fill : null,
      at: parsed.at,
    };
  } catch {
    return null;
  }
}

export function takeSignRetryIntent(context) {
  const intent = readSignRetryIntent(context);
  if (!intent) return null;
  clearSignRetryIntent();
  return intent;
}

export function clearSignRetryIntent() {
  for (const store of [window.sessionStorage, window.localStorage]) {
    try {
      store && store.removeItem(SIGN_RETRY_KEY);
    } catch {
      // Already gone.
    }
  }
}

// The pure sign handshake maths, kept separate from the
// browser plumbing like the connect pair above: seal a
// payload for Phantom, build the signAndSend URL, and open
// a sign return payload.
export function encryptSignPayload(payloadObj, phantomPublicKey, dappSecretKey) {
  const nonce = nacl.randomBytes(24);
  const sealed = nacl.box(
    new TextEncoder().encode(JSON.stringify(payloadObj)),
    nonce,
    bs58.decode(phantomPublicKey),
    dappSecretKey
  );
  return { nonce: bs58.encode(nonce), payload: bs58.encode(sealed) };
}

export function buildSignTransactionUrl({ dappPublicKey, nonce, payload, redirectLink }) {
  const params = new URLSearchParams({
    dapp_encryption_public_key: bs58.encode(dappPublicKey),
    nonce,
    redirect_link: redirectLink,
    payload,
  });
  return `https://phantom.app/ul/v1/signTransaction?${params.toString()}`;
}

// The old name, kept for any outside caller: the road it
// names no longer exists (see the section header above).
export const buildSignAndSendUrl = buildSignTransactionUrl;

export function openSignPayload({ data, nonce, phantomPublicKey, dappSecretKey }) {
  const opened = nacl.box.open(
    bs58.decode(data),
    bs58.decode(nonce),
    bs58.decode(phantomPublicKey),
    dappSecretKey
  );
  if (!opened) return null;
  const parsed = JSON.parse(new TextDecoder().decode(opened));
  const sig =
    parsed && typeof parsed.signature === "string" ? parsed.signature : null;
  if (sig && bs58.decode(sig).length === 64) {
    // A signature alone means Phantom already sent the trade
    // (the old road's shape); it settles as before.
    return { signature: sig };
  }
  const tx =
    parsed && typeof parsed.transaction === "string"
      ? parsed.transaction
      : null;
  if (tx) {
    // The sign only road's answer: the signed transaction
    // itself. It must parse as a real transaction before it
    // settles anything; the site sends it on the panel.
    const raw = bs58.decode(tx);
    if (raw[0] & 0x80) {
      VersionedTransaction.deserialize(raw);
    } else {
      Transaction.from(raw);
    }
    return { transaction: tx };
  }
  return null;
}

// Name a send failure by what the chain connection actually
// said, so the panel that settles a return can answer in the
// true class's words instead of guessing. The first return
// road read every failure as "expired" (the 2026-12-05 popup
// on Bami's phone), which hid the one class that is curable
// by rebuilding and blurred the classes that are not. The
// classes: "expired" (the blockhash window closed before the
// broadcast; nothing was or could be sent), "ratelimit" (the
// endpoint refused the request itself), "simulation" (the
// chain's final check refused the transaction before
// broadcast), "declined" (the wallet's own refusal words),
// "transport" (the answer was lost on the wire, so whether
// the transaction landed is NOT known from the error), and
// "unknown" (anything else, treated like transport wherever
// certainty matters).
export function classifySendError(e) {
  const parts = [e && e.message ? e.message : String(e || "")];
  if (e && Array.isArray(e.logs)) parts.push(e.logs.join(" "));
  const raw = parts.join(" ").toLowerCase();
  if (
    /blockhash not found|blockhashnotfound|blockheight exceeded|transactionexpired/.test(
      raw
    )
  ) {
    return "expired";
  }
  if ((e && e.code === 429) || /\b429\b|rate limit/.test(raw)) {
    return "ratelimit";
  }
  if (/reject|declined|cancelled|canceled|user denied/.test(raw)) {
    return "declined";
  }
  if (
    (e && e.name === "SendTransactionError") ||
    /simulation failed/.test(raw)
  ) {
    return "simulation";
  }
  if (
    /failed to fetch|fetch failed|load failed|network|timeout|timed out|socket|econn|bad gateway|gateway timeout|service unavailable|\b502\b|\b503\b|\b504\b/.test(
      raw
    )
  ) {
    // "load failed" is WebKit's fetch failure wording
    // (Safari, Phantom's iOS in app browser); without it a
    // dropped broadcast answer on iPhone fell to "unknown"
    // instead of its true transport class (2026-12-05).
    return "transport";
  }
  return "unknown";
}

// The signature a signed transaction already carries, read off
// its own bytes: when a broadcast's answer is lost, this is
// the handle the chain can be asked about.
function signatureOfRawTransaction(raw) {
  try {
    const parsed =
      raw[0] & 0x80
        ? VersionedTransaction.deserialize(raw)
        : Transaction.from(raw);
    const first = parsed.signatures && parsed.signatures[0];
    const bytes = first && (first.signature || first);
    return bytes ? bs58.encode(bytes) : null;
  } catch {
    return null;
  }
}

// Send a sign result's signed transaction through the site's
// own chain connection and wait for it to confirm. Returns
// the transaction signature. A result that carries only a
// signature was already sent by Phantom and is returned
// as it stands. A send that throws reaches the caller as a
// throw carrying its class (sendClass, from classifySendError)
// and, when the signed bytes carry one, the transaction's own
// signature, so the panel can answer in the true class's
// words and, for the expired class, rebuild the trade once
// with a fresh blockhash instead of stranding the trader.
export async function submitPhantomSignResult(connection, result) {
  if (!result) return null;
  if (!result.transaction) return result.signature || null;
  const raw = bs58.decode(result.transaction);
  const derivedSignature = signatureOfRawTransaction(raw);
  let signature;
  try {
    signature = await connection.sendRawTransaction(raw, {
      skipPreflight: false,
    });
  } catch (e) {
    e.sendClass = classifySendError(e);
    if (derivedSignature) e.signature = derivedSignature;
    throw e;
  }
  try {
    await connection.confirmTransaction(signature, "confirmed");
  } catch {
    // The send itself is the settlement; the panel's reads
    // refresh either way and show the chain's own truth.
  }
  return signature;
}

function saveSignResult(result) {
  const raw = JSON.stringify(result);
  for (const store of [window.sessionStorage, window.localStorage]) {
    try {
      store && store.setItem(SIGN_RESULT_KEY, raw);
    } catch {
      // One refused store still leaves the other copy.
    }
  }
  try {
    window.dispatchEvent(new Event(PHANTOM_SIGN_EVENT));
  } catch {
    // No listeners: the stored copy still stands for the
    // panel's mount read.
  }
}

function clearSignResult() {
  for (const store of [window.sessionStorage, window.localStorage]) {
    try {
      store && store.removeItem(SIGN_RESULT_KEY);
    } catch {
      // Already gone.
    }
  }
}

// Take the stored sign result, once, for the context that
// asked for it. A result tagged for another context is left
// standing for its own panel; a stale result is dropped.
// Returns { signature, transaction, verb, fill } or null.
export function takePhantomSignResult(context) {
  try {
    let raw = null;
    try {
      raw = window.sessionStorage.getItem(SIGN_RESULT_KEY);
    } catch {
      // Fall through to the shared store.
    }
    if (!raw) {
      try {
        raw = window.localStorage.getItem(SIGN_RESULT_KEY);
      } catch {
        // No store at all: no result.
      }
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      (typeof parsed.signature !== "string" &&
        typeof parsed.transaction !== "string")
    ) {
      clearSignResult();
      return null;
    }
    if (
      context &&
      typeof parsed.context === "string" &&
      parsed.context !== context
    ) {
      return null;
    }
    if (
      typeof parsed.at !== "number" ||
      Date.now() - parsed.at > SIGN_RESULT_MAX_AGE_MS
    ) {
      clearSignResult();
      return null;
    }
    clearSignResult();
    return {
      signature:
        typeof parsed.signature === "string" ? parsed.signature : null,
      transaction:
        typeof parsed.transaction === "string" ? parsed.transaction : null,
      verb: typeof parsed.verb === "string" ? parsed.verb : "Trade",
      // The trade's facts, returned whole: until 2026-12-05
      // this reader dropped them, so the settling panel could
      // neither record the fill nor rebuild an expired trade
      // (the rebuild needs the side and the amount the trader
      // approved, and the fill carries a "rebuilt" mark once
      // it has been rebuilt, so no trade is ever rebuilt
      // twice).
      fill:
        parsed.fill && typeof parsed.fill === "object" ? parsed.fill : null,
    };
  } catch {
    return null;
  }
}

// Begin the sign round trip for a transaction the caller has
// already built and simulated. transactionBytes is the
// serialised, unsigned transaction. Returns "sign" when the
// visitor is on their way to Phantom with the trade, or
// "connect" when no usable permission slip stands in this
// browser (none was stored, or the remembered record carries
// none): then a fresh connect starts instead, which mints a
// fresh slip, and the trade can be tapped again on return.
// Either way the page navigates; the caller sets its status
// line before calling and does not wait on a result here.
export function startPhantomSignAndSend({ transactionBytes, context, verb, returnUrl, fill }) {
  const record = readRememberedSession();
  let target = returnUrl;
  try {
    target = stripHandshakeParams(new URL(returnUrl)).toString();
  } catch {
    // An unparsable return address is Phantom's to refuse.
  }
  if (!record || !record.phantomSession || !record.phantomPublicKey) {
    startPhantomConnect(target);
    return "connect";
  }
  // The sign request must speak with the SAME dapp keypair
  // the connect minted: Phantom binds the session to that
  // key, and a fresh keypair per request is refused before
  // the approval screen ever opens (the instant bounce back
  // to Safari and the 32603 of 2026-12-04, on the test coin
  // and on Predict alike). The connect road keeps that
  // secret; pick the stored secret whose public key matches
  // the one recorded with this session, or, for a session
  // recorded before the pairing was kept, the newest stored
  // secret. No stored key at all (a session remembered by
  // the old build, which cleared the key at connect) means
  // this browser cannot sign for the session it remembers:
  // a fresh connect mints and keeps a new pair, and the
  // trade can be tapped again on return.
  let keypair = null;
  for (const secret of loadLinkSecrets()) {
    const candidate = nacl.box.keyPair.fromSecretKey(secret);
    if (
      !record.dappPublicKey ||
      bs58.encode(candidate.publicKey) === record.dappPublicKey
    ) {
      keypair = candidate;
      break;
    }
  }
  if (!keypair) {
    startPhantomConnect(target);
    return "connect";
  }
  // The sign supersedes any outstanding connect, the mirror
  // of startPhantomConnect clearing the pending sign.
  clearPendingConnect();
  savePendingSign({
    secret: bs58.encode(keypair.secretKey),
    context: context || null,
    verb: verb || "Trade",
    phantomPublicKey: record.phantomPublicKey,
    fill: fill || null,
    at: Date.now(),
  });
  const { nonce, payload } = encryptSignPayload(
    {
      transaction: bs58.encode(transactionBytes),
      session: record.phantomSession,
    },
    record.phantomPublicKey,
    keypair.secretKey
  );
  window.location.href = buildSignTransactionUrl({
    dappPublicKey: keypair.publicKey,
    nonce,
    payload,
    redirectLink: target,
  });
  return "sign";
}

// The panel facing helper: serialise a built transaction and
// hand it to the sign road above. Returns startPhantomSignAndSend's
// answer ("sign" or "connect").
export function handTransactionToPhantom({ transaction, context, verb, returnUrl, fill }) {
  const bytes = transaction.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });
  return startPhantomSignAndSend({
    transactionBytes: bytes,
    context,
    verb,
    returnUrl,
    fill,
  });
}

// Run once on page load, inside the wallet providers, BEFORE
// the connect consumer: a landing that answers an outstanding
// sign request belongs to this consumer, and only a landing
// with no sign outstanding falls through to the connect one.
// Returns "sent", "refused", "failed" or "internal" when this
// landing was a sign return, and null when it was not one at
// all. Refusals and failures leave the one shot notice in its
// sign wording; a success stores the sign result for the
// owning panel; an internal error (-32603) keeps the trade
// as a retry intent and drops the slip, so the identical
// trade is offered once more on a fresh session.
export function consumePhantomSignReturn() {
  try {
    const pending = loadPendingSign();
    if (!pending) return null;
    // A connect started AFTER this sign owns the landing:
    // stand down and let the connect consumer settle it.
    const pendingConnect = loadPendingConnect();
    if (pendingConnect && pendingConnect.at > pending.at) return null;
    const url = new URL(window.location.href);
    const found = collectHandshakeParams(url);
    const hasReturn = HANDSHAKE_KEYS.some((k) => found.has(k));
    if (!hasReturn) return null;

    let status;
    if (found.has("errorCode")) {
      status = "refused";
      const code = String(found.get("errorCode"));
      const message = found.get("errorMessage");
      savePhantomSignError(message ? `${code}: ${message}` : code);
      if (SESSION_ERROR_CODES.includes(code)) {
        // The slip itself is dead: drop it and its signing
        // key, keep the address, and the next trade tap asks
        // for a fresh connect.
        forgetPhantomLinkCredentials();
        clearLinkSecret();
      } else if (INTERNAL_ERROR_CODES.includes(code)) {
        // Phantom's own internal error: the request died
        // inside the wallet app, before any approval sheet.
        // Keep the trade's facts as a retry intent, drop the
        // slip and its key so the retry runs on the fresh
        // session the reconnect mints, and answer in this
        // class's own words, never the refusal's.
        status = "internal";
        saveSignRetryIntent({
          context: pending.context,
          verb: pending.verb,
          fill: pending.fill,
        });
        forgetPhantomLinkCredentials();
        clearLinkSecret();
      }
    } else {
      status = "failed";
      const nonce = found.get("nonce");
      const data = found.get("data");
      const phantomPublicKey =
        found.get("phantom_encryption_public_key") || pending.phantomPublicKey;
      if (nonce && data && phantomPublicKey) {
        try {
          const opened = openSignPayload({
            data,
            nonce,
            phantomPublicKey,
            dappSecretKey: pending.secret,
          });
          if (opened) {
            saveSignResult({
              signature: opened.signature || null,
              transaction: opened.transaction || null,
              context: pending.context,
              verb: pending.verb,
              fill: pending.fill || null,
              at: Date.now(),
            });
            status = "sent";
          }
        } catch {
          // An undecryptable payload settles nothing; the
          // status stays "failed" and the notice says so.
        }
      }
    }

    clearPendingSign();
    stripHandshakeParams(url);
    window.history.replaceState(null, "", url.toString());
    if (status === "refused") setLinkNotice("sign-refused");
    if (status === "failed") setLinkNotice("sign-failed");
    if (status === "internal") setLinkNotice("sign-internal");
    return status;
  } catch {
    return null;
  }
}
