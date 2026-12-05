# ViewMint trading engine

The Solana program that runs every Channel Coin and Format Coin on one
bonding curve engine. Parameters are locked in
`~/workspace/content-coins/trading-engine-spec-v1.md`.

## State of proof (2026-11-30)

The engine logic is PROVEN. `harness/` runs the real program inside
solana-program-test and asserts every number on chain semantics:

- coin creation with the locked virtual reserves
- a 5 SOL buy: buyer received 144,613,180 tokens
- the 2 percent fee inside that buy split exactly: creator 0.0500 SOL,
  house 0.0500 SOL
- sell half, then a full exit down to zero, never blocked
- a vesting claim at launch releases 0 of the 100,000,000 locked creator
  tokens

Run it again any time with the harness recipe below. The deployable
artifact is `viewmint_engine.so` beside this file (sbpfv3, built against
solana-program 2.3; current build 87,576 bytes, md5
cb9b11f9ab95bb9f3c779e44fd6c7dad, includes the anti sniper rule below).
Devnet deployment waits only on test SOL for the
deployer wallet; the faucet routes tried on 2026-11-30 were rate limited
or closed to agents.

## Anti sniper protection (added and proven 2026-11-30)

For the first 900 seconds after a coin launches (SNIPER_WINDOW_SECS),
one wallet may hold at most 10,000,000 tokens of it (EARLY_HOLDING_CAP,
1 percent of total supply). A buy that would cross the cap inside the
window is rejected whole, before any money moves; sells are never
capped, and the creator allocation path is untouched. The harness proves
it on a second coin, so the original scenario above still runs on a
pristine first coin and repeats its numbers exactly:

- a sniper wallet's 5 SOL sweep inside the window failed on chain
  (recorded status: InstructionError InvalidInstructionData)
- the same wallet's 0.2 SOL buy inside the window succeeded, holding
  6,685,653 tokens, under the cap
- a second 0.2 SOL buy that would have crossed the cap failed on chain,
  and the holding did not move
- after chain time moved past the window, the original scenario passed
  unchanged: 144,613,180 tokens for 5 SOL, fees exactly 0.0500 SOL to
  creator and 0.0500 SOL to house, sell half, full exit, vesting locked

One framework lesson from this run: warping slots in solana-program-test
does NOT advance the Clock sysvar, because a warped bank inherits its
parent bank's unix timestamp unchanged. To move chain time in the
harness, warp for a fresh blockhash and then set the Clock sysvar
forward with ProgramTestContext::set_sysvar; the harness does both and
asserts the moved time before trading.

## Two bugs the proof caught (both fixed in the program)

1. Full exit dust block. Curve rounding could promise a few lamports more
   than the vault truly holds, and the original sell code then refused the
   final exit. Sell payouts are now capped at what the vault holds above
   rent and at the tracked real SOL, so the last seller settles against
   the pot itself and a full exit always completes.
2. The creator funds the coin account rent inside creation (1,781,760
   lamports for the 128 byte account). Any fee accounting must snapshot
   balances after creation, not before.

## Harness recipe (this machine fights back, read before rerunning)

- The harness only compiles with Rust 1.81 and the era lockfile in
  `harness/Cargo.lock` (transplanted from the Solana v1.18.25 monorepo
  lock, then pruned by cargo; do not delete or regenerate it, and always
  build with `--locked`).
- The program manifest flip: `program/Cargo.toml` normally reads
  solana-program 2.3 for the deployable build. The harness needs it at
  1.18. Flip it before a harness run, flip it back after, and rebuild the
  .so after flipping back.
- Toolchain and caches live under /opt/vmhome because the home quota
  bites near 115 GB; /opt is wiped on service restarts, so reinstall
  Rust 1.81 there when it vanishes (rustup toolchain install 1.81.0,
  RUSTUP_HOME and CARGO_HOME both under /opt/vmhome).
- Local validators do not work in this sandbox: the 4.4 validator needs
  io_uring (blocked) and the 1.18 validator dies in gossip discovery.
  The program-test harness is the proof route; devnet is the next stage.
- In the harness, never send two transactions with identical contents
  back to back: same blockhash plus same instruction equals the same
  signature, and the bank skips the second as a duplicate. Warp a few
  slots between lookalike sends, and always assert the recorded
  transaction status, because process_transaction alone can report
  success for a transaction that failed and rolled back.

## Devnet deploy, SOLVED 2026-12-01 (the paced write route)
The stock `solana program deploy` NEVER lands this program from this VM on the
public devnet RPC: five rounds each created the buffer account at full size,
then zero data bytes landed ("Data writes to account failed: Max retries
exceeded"). The RPC drops the CLI's rapid burst of ~110 write transactions.
What works: `client/paced-write.js` writes the buffer by hand, one 800 byte
chunk per transaction, confirming each over plain HTTP before sending the next
(the RPC websocket endpoint fails TLS from this VM, so web3.js
sendAndConfirmTransaction hangs; confirmations are polled with
getSignatureStatus). All 110 chunks landed first try, buffer verified byte for
byte, then `solana program deploy --buffer <addr> --program-id
client/program.json -k client/deployer.json` finalized in seconds.
Program live on devnet: 3AmeTXcuKD1ZczCUt7tCmkPDndXgwZ85mnEnNpvEACEq
(deploy signature 4FABxndFu5Q8jMT2idtenqpPZ8CtNy41aCZjz5ZNKnb6MNcvZHgeuYEBuWcDwrjAfoDw6gp4myd3rQ9fsRnV5fAa).
Buffer used: HZjMsRhGCGc8GP2xo4TMtVs9usDxctcX9fhDPatYcZiM (keypair kept at
client/buffer-paced.json). Devnet trade proof: client/trade-test-devnet.js +
finish-small-devnet.js (create, 0.2 and 0.1 SOL buys inside the sniper window,
fees exactly 0.002/0.002 and 0.001/0.001, sell half, full exit to zero, coin
state reset clean). The full 5 SOL scenario runs post window via
client/big-buy-devnet.js. Note the live curve pays fractional dust the harness
reported whole: 0.2 SOL bought 6,685,653.729 tokens live.
