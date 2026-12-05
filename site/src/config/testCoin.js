// Test coin settings for the /test page.
//
// Change these in one place after the program is deployed and the test
// coin is created on devnet. The coin address is worked out from the
// program id, the creator address and the coin id, in the same way the
// trade test script does it.

export const CLUSTER = "devnet";

export const PROGRAM_ID = "3AmeTXcuKD1ZczCUt7tCmkPDndXgwZ85mnEnNpvEACEq";

// Creator of the test coin. This is the creator address used by the trade
// test script in trading-engine/client.
export const COIN_CREATOR = "EXDE3fm4AX82LroHYWD3Byr5LM9vdZDqPdhbAsaaGpXo";

// House wallet recorded in the test coin when it is created.
export const COIN_HOUSE = "hDJVSBmkc1eJWLxtT41PazsJcrgiVqhNtWBEC24znE9";

// Coin id used by the trade test script.
export const COIN_ID = 1;

// The coin has 6 decimal places, like in the program.
export const TOKEN_DECIMALS = 6;
