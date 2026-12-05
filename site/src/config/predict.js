// ViewMint Predict settings for the /predict page.
//
// The prediction markets run on the PREDICT pm-AMM program on Solana
// Devnet, with the devnet mock USDC (mUSDC) as collateral. The same
// program id also exists on mainnet; this page is wired to Devnet
// only, and every value here is the Devnet one.

export const PREDICT_CLUSTER = "devnet";

export const PM_AMM_PROGRAM_ID = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";

// Devnet mock USDC, 6 decimals. Test money with no real value.
export const MUSDC_MINT = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";

// The sponsor's reference app on Devnet: where visitors can claim
// free test mUSDC from the faucet and see the same markets.
export const PM_AMM_APP = "https://pm-amm-devnet.vercel.app";
