// The one place the site decides which Solana RPC endpoint to
// talk to. Every connection on the site flows out of the wallet
// provider, and the provider asks this resolver for its
// endpoint, so this single answer steers every read and trade.
//
// When NEXT_PUBLIC_HELIUS_RPC_URL is set in the Vercel
// environment, the site rides on that private Helius Devnet
// endpoint and the public endpoint's rate limits stop biting
// testers. When the variable is unset or empty, the site falls
// back to the public Devnet endpoint, exactly as it behaved
// before this resolver existed.

import { clusterApiUrl } from "@solana/web3.js";

export function rpcEndpoint() {
  const url = process.env.NEXT_PUBLIC_HELIUS_RPC_URL;
  if (url && url.trim() !== "") {
    return url.trim();
  }
  return clusterApiUrl("devnet");
}
