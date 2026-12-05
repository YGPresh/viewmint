// Server side check of a wallet signed claim statement.
//
// The creator signs a plain statement with the Solana wallet that
// should receive creator fees. Verification is plain Ed25519 using
// Node's built in crypto: the wallet address is the base58 form of
// the 32 byte public key, wrapped here as an SPKI key. No chain
// call, no transaction, no cost to the creator.

import { createPublicKey, verify } from "node:crypto";

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Decode(text) {
  if (typeof text !== "string" || !text) return null;
  const bytes = [0];
  for (const ch of text) {
    const idx = B58.indexOf(ch);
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
  for (const ch of text) {
    if (ch === "1") bytes.push(0);
    else break;
  }
  return Buffer.from(bytes.reverse());
}

// message and signature are utf8 and base64 respectively. Returns
// true only when the signature is the wallet's own over the exact
// message bytes.
export function verifyWalletSignature(address, message, signatureB64) {
  try {
    const pub = base58Decode(address);
    if (!pub || pub.length !== 32) return false;
    const sig = Buffer.from(signatureB64 || "", "base64");
    if (sig.length !== 64) return false;
    const der = Buffer.concat([
      Buffer.from("302a300506032b6570032100", "hex"),
      pub,
    ]);
    const key = createPublicKey({ key: der, format: "der", type: "spki" });
    return verify(null, Buffer.from(message, "utf8"), key, sig);
  } catch {
    return false;
  }
}

// The signed statement itself is built by lib/claimStatement.js,
// shared with the browser; this module only checks signatures.
