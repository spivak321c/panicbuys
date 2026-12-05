# Panic Button · Solana Devnet Preview

This branch is deliberately locked to **Solana Devnet**. It uses Orca Whirlpool pools for real wallet-signed test swaps. It cannot buy real assets or touch Mainnet.

> **Test-only:** devUSDC, devSAMO, devTMAC and devUSDT have no real-world value. Market mood gate is bypassed. Gas sponsorship is disabled; wallet needs Devnet SOL for fees.

## Try it

1. Switch Phantom, Solflare or another wallet to **Solana Devnet** and connect.
2. Get test SOL from https://faucet.solana.com/. Keep SOL for fees and token-account rent.
3. Open Settings → **Get test devUSDC**. This swaps 0.25 Devnet SOL through Orca; approve the transaction.
4. Select SOL, SAMO, TMAC or USDT and choose 1, 5, 10 or 25 devUSDC.
5. Press **Panic Buy test tokens**, review the quote and approve. Result appears after Devnet confirmation.
6. Use **View on Devnet Explorer** to inspect the transaction.

The devUSDC funding step is a swap, not a faucet. It consumes SOL. The pool quote changes with Devnet liquidity.

## Pools

| Asset | Mint | Pool paired with devUSDC |
|---|---|---|
| devUSDC | `BRjpCHtyQLNCo8gqRUr8jtdAj5AjPYQaoqbvcZiHok1k` | — |
| SOL | `So11111111111111111111111111111111111111112` | `3KBZiL2g8C7tiJ32hTv5v3KM7aK9htpqTw4cTXz1HvPt` |
| SAMO | `Jd4M8bfJG3sAkd82RsGWyEXoaBXQP7njFzBwEaCTuDa` | `EgxU92G34jw6QDG9RuTX9StFg1PmHuDqkRKAE5kVEiZ4` |
| TMAC | `Afn8YB1p4NsoZeS5XJBZ18LTfEy5NFPwN46wapZcBQr6` | `H3xhLrSEyDFm6jjG42QezbvhSxF5YHW75VdGUnqeEg5y` |
| USDT | `H8UekPGwePSmQ3ttuYGPU1szyFfjZR4N53rymSFwpLPm` | `63cMwvN8eoaD39os9bKP8brmA7Xtov9VxahnPufWCSdg` |

Uses Orca `WhirlpoolDeployment.devnet`, an explicit pool allow-list and 100 bps slippage. Reference: https://github.com/orca-so/whirlpools-sdk-tutorial-kit

## Local development

```bash
bun install
cp .env.example .env
bun run lint && bun run test && bun run build
bun run dev
```

Optional environment variables: `SOLANA_DEVNET_RPC_URL`, `VITE_SOLANA_DEVNET_RPC_URL` (Devnet RPC overrides only), optional `COINGECKO_API_KEY` and `COINGECKO_ENV` for the information-only mood panel, and `APP_URL` for Solana Pay metadata. Never set Mainnet RPC/mints on this branch.

## Vercel

Framework Vite; install `bun install`; build `bun run build`; output `dist`. Explicit API routes include `api/devnet/fund.ts`. Public Solana Devnet RPC is the default; no paid key is required for swaps.

Smoke-check: `/api/health` returns `network: "devnet"`, `testOnly: true`; empty POSTs to `/api/devnet/fund` and `/api/buy/prepare` return JSON validation errors, not Vercel 404s.

## Validation

The 11-route/API tests, TypeScript check and Vite build pass. Orca quotes for all four pools and unsigned v0 transaction construction were smoke-tested against Devnet. A connected wallet with test SOL is still required to sign and submit an actual transaction.
