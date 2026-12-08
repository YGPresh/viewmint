# ViewMint site

The ViewMint website: a public channel health index, one coin preview page
per tracked channel, and a test trading page that runs the ViewMint
program on Solana Devnet with test money.

## How it is built

Next.js. The channel data lives in src/data/channels.json and is refreshed
from the ViewMint data engine. On Vercel the build runs by itself on every
push to this repo.

## Deploy

This repo is connected to Vercel. Every push to the main branch deploys to
production automatically. The framework preset is Next.js and the root
directory is the repo root; no environment variables are needed.
