// The exact statement a creator signs with their wallet to prove a
// claim. Dependency free on purpose: the browser builds it to sign,
// and the server rebuilds it from the recorded fields and compares,
// so a signature over any other text does not pass.

export function claimStatement({ targetName, targetId, address, issuedAt }) {
  return [
    "ViewMint claim",
    `I control ${targetName} (${targetId}) and I claim its ViewMint coin page with this wallet.`,
    `Wallet: ${address}`,
    `Issued: ${issuedAt}`,
  ].join("\n");
}
