# ViewMint Predict

Prediction markets on YouTube channel milestones, settled by a data engine that measures the channels itself.

Built for the Solana Perps and Prediction Markets hackathon (Solana Foundation, December 2026). Everything on chain here is Solana Devnet with test tokens. Nothing in this repo is a promise of profit; the markets are a working test product.

## What it does

ViewMint tracks 109 YouTube channels with its own data engine. The engine checks the watched videos every hour and takes a daily snapshot of every channel: views, average views, speed and health, all recorded with timestamps. A discovery layer behind the board holds 425 candidate channels, each waiting to be measured and judged before it can join.

ViewMint Predict turns those measurements into prediction markets. Each market asks one question about a tracked channel: will this video reach a stated view count by a stated date, will a group of videos reach a combined count together, which of two videos will gain more in a set window, or will a channel post a set number of new videos by a date. Thirty nine markets are live, resolving between December 7 and December 14, 2026, beside a dedicated test market the full trade cycle was proven on. The data engine is the oracle. When a deadline passes, the market resolves from the first recorded check at or after the deadline, a value the engine measured itself.

The markets trade on the pm-AMM by PREDICT, an automated market maker built for outcome tokens on Solana. The pm-AMM always quotes a price and needs no market maker standing by, which is what a thin market on a single video needs. A fuller comparison against order books, LMSR and parimutuel pools is in the submission notes.

The markets are protected while they run. The moment a recorded count crosses its line, the market closes to new picks at once, and near a deadline a lock zone, the wider of a quarter percent of the line or twice the video's best recorded hourly gain, freezes picks before the line is reached. Suspicion never voids a market; at most it raises a short hold, shown on the page, while the count's wake is read. A market voids only if the video is deleted, the channel is terminated, or YouTube removes counted views before the deadline, and a void refunds every position in full. The first two live markets were settled on their recorded counts on December 7, 2026 and resolved on chain on December 8: Crime Zone YES (decided at 788,293 counted views against a 750,000 line; resolve 3ducjRV5MKnVanehHtUHamb26FFWd34B9ao66fakis6ZN5w5yqPM3mcG2MLXSGRMgoSKtGQgFGBK6YQyDsXCNos9) and Nookrium NO (decided at 22,231 against a 100,000 line; resolve 5iUuU9VvyPsDbDBapQHm5x4aDEtauN9cqHXiho1Eh5njgSixHwQCmonNegy445kzsFPFALpyWb72qgxznCLvZLDt). A standing sweep (hackathon/client/resolve-sweep.cjs) now resolves every market automatically after its deadline.

Beside the markets, three coins stand on the ViewMint coin engine: Documentary Story (a format coin, born December 2, 2026), The Story Of (a format coin, born December 6, 2026) and Bodycam Led Documentary (a style coin, born December 6, 2026). Each was created on chain under its own creators pool and proven with a buy, an exact two percent fee split and a full sell back.

## Live demo

https://viewmintapp.vercel.app/predict

Every market shows its measured current value, its line, its deadline, its resolution rule and its live price read from the chain, with Buy Yes and Buy No in test mode. The channel index the markets are built on is at https://viewmintapp.vercel.app

Infrastructure: Helius RPC on Devnet carries every read and trade on the site.

## What is in this repo

- `site/` — the public site and the Predict demo page (Next.js). Trade surfaces, market pages, the faucet for test funds, and the wallet connect flow.
- `data-engine/` — the measurement engine (Python). Hourly view checks, daily snapshots, velocity and health scoring, the radar that finds candidate channels, and the recorded history store the oracle settles from.
- `hackathon/` — the Predict layer built during the hackathon: `oracle.js` (the resolver that settles markets from the engine's recorded data, covering single videos, a combined basket, a head to head gain race and posting counts), `markets.md` and `markets.json` (the forty market records, their lines, deadlines and resolution rules), and `client/` (the scripts that created the markets and ran the full test cycle on the pm-AMM).
- `trading-engine/` — the wider ViewMint base that predates the hackathon: the channel and format coin program (Rust), its test harness, and the client scripts used to prove it on Devnet. Included as context; the hackathon entry is the Predict layer above.

Wallet keypair files are not in this repo. The client scripts load keypairs from local files at run time; those files stay with the team. Site secrets are read from environment variables; none are committed.

## On chain record (Solana Devnet)

- pm-AMM program: GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y
- ViewMint coin engine program: 3AmeTXcuKD1ZczCUt7tCmkPDndXgwZ85mnEnNpvEACEq
- The full create, buy, resolve and claim cycle was proven end to end on a test market before the live set was created: the market resolved Yes from the oracle's recorded count (501,698 views against a 500,000 line) and the claim paid exactly one mUSDC per winning token. Market addresses and transaction signatures are listed in `hackathon/markets.md` and the submission notes.
- The three coins: Documentary Story 5JwPyHe3Fibu3mMDQpgxijQMPgoMoZKepaT1SH39N9xi · The Story Of 6weafY3VWVSDB25aHVAoMgtv5SJpmVjc9rUSuMZmWxca · Bodycam Led Documentary 23Nz6NBXw3bATuc5iVAfTeXTWQhP5qW8dobJYdtpCzYu.

## Contact

viewmintapp@gmail.com · X: @viewmintapp (https://x.com/viewmintapp) · Updates channel: t.me/viewmintalerts
