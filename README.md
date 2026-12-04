# Panic Button

**One button that unlocks only when crypto is scared—so you can buy the dip in plain language with zero SOL needed for gas.**

> Built between 1–15 Dec 2026 for the CoinGecko Long Tail Hackathon (Consumer Track).
>
> [Powered by CoinGecko API](https://www.coingecko.com/en/api/) · Independent project, not affiliated with CoinGecko.

---

## How CoinGecko API Is Used

All market data is fetched exclusively on the server using the official `@coingecko/coingecko-typescript` SDK and cached for 60 seconds:

1. **Live Market Mood (`/global`)**: Reads `data.fear_and_greed_index` (`value` and `sentiment` across CoinGecko's 5 bands: `0–30 extreme_fear`, `31–45 fear`, `46–55 neutral`, `56–70 greed`, `71–100 extreme_greed`). The Panic Button unlocks only when the live index is at or below the user's Courage setting (`≤30` default, or `≤45` in Settings) and data is less than 5 minutes old.
2. **SOL Reference Price (`/simple/price`)**: Fetches live `solana` USD pricing for the footer ticker, result card valuation, and buy receipts.
3. **Solana Token Prices & Liquidity (`/onchain/simple/networks/solana/token_price/{addresses}`)**: Fetches real-time USD prices and pool reserve depth (`include_total_reserve_in_usd=true`) for allow-listed Solana tokens (`JUP`, `BONK`, `WIF`).
4. **30-Day Mood History (`/global/fear_and_greed_chart?days=30`)**: Optional P1 trend strip shown when the configured CoinGecko API plan supports historical Fear & Greed data (gracefully hidden on plans returning `403`).

## How Solana Is Used

1. **Solana Kit 8.x Wallet & RPC (`@solana/kit`, `@solana/kit-plugin-wallet`, `@solana/kit-plugin-rpc`)**: Discovers Wallet Standard browser wallets (Phantom, Solflare, etc.) on `solana:mainnet` and prompts the user to sign without sending. Mobile browsers without a wallet extension get direct Phantom/Solflare browse links and a Solana Pay QR option.
2. **Jupiter Swap API v2 (`/swap/v2/build`)**: Server fetches raw Metis swap instructions (`USDC` → `SOL` / `JUP` / `BONK` / `WIF`) with a `1%` (`100 bps`) slippage cap and builds a Version 0 (`v0`) transaction with Address Lookup Tables, Compute Budget instructions, and idempotent ATA creation.
3. **Gasless Fee Sponsorship via Kora (`kora/kora.toml`)**: Kora's fee payer sponsors network fees (and ATA rent when needed) so a wallet with `0 SOL` and `USDC` can complete a dip buy. Includes per-wallet (`3/day`), per-IP (`10/day`), `$25` amount caps, program allow-listing, and a `GASLESS=false` kill-switch fallback.
4. **Confirmed Balance Deltas & Verified Receipts**: Result cards and `/r/:signature` OpenGraph pages verify the confirmed on-chain transaction and read actual `postTokenBalances - preTokenBalances` (or lamport deltas for SOL) rather than quote estimates.
5. **Solana Pay Transaction Request (`/api/pay/panic`)**: Generates a scannable `"Buy from your phone"` QR code following the Solana Pay specification.

## Practice Mode

Settings includes an explicit **Practice Mode** toggle (showing a persistent `"PRACTICE"` ribbon) where judges and newcomers can simulate `Scared`, `Calm`, or `Greedy` states and walk through the full tap, progress, coin burst, and `"Practice — nothing was bought"` result card flow. Practice mode never hits `/api/buy/prepare` or `/api/buy/submit`, cannot be shared as a real result, and is never added to real purchase history.

## Setup & Running Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` and populate your server-side keys:
   ```bash
   cp .env.example .env
   ```
   Required / optional keys:
   - `COINGECKO_API_KEY` and `COINGECKO_ENV` (`demo` or `pro`)
   - `JUPITER_API_KEY` (Jupiter Swap API v2 key)
   - `SOLANA_RPC_URL` (Mainnet RPC endpoint)
   - `KORA_RPC_URL`, `KORA_AUTH`, `GASLESS=true|false`, `DAILY_SPONSOR_CAP=50`
3. **Run unit tests**:
   ```bash
   npm test
   ```
4. **Start development server** (runs Express + Vite on port `3000`):
   ```bash
   npm run dev
   ```
5. **Build & start production**:
   ```bash
   npm run build
   npm start
   ```

## Deploying to Vercel

This project uses Vite for its static frontend and Express for its server-side routes. The local `npm run dev` command starts both in one process; Vercel does not run that local Express listener when it detects the Vite frontend.

The Vercel deployment keeps the frontend on the CDN and builds an explicit Node.js Function for each API URL: `api/mood.ts`, `api/health.ts`, `api/buy/prepare.ts`, `api/buy/submit.ts`, `api/tx/status.ts`, `api/pay/panic.ts`, and `api/receipt.ts`. Each entrypoint exports the shared Express application from `src/server/vercelHandler.ts`. Explicit nested function files cover multi-segment paths such as `/api/buy/prepare` and `/api/tx/status`. The public `/r/:signature` URL rewrites to `/api/receipt?signature=...`.

Use these project settings in Vercel:
- Framework preset: **Vite**
- Install command: leave package-manager detection enabled so Vercel uses the committed `bun.lock` (Bun)
- Build command: `bun run build`
- Output directory: `dist`

Add server-only environment variables in **Vercel → Project → Settings → Environment Variables** for Production and Preview as needed: `COINGECKO_API_KEY`, `COINGECKO_ENV`, `JUPITER_API_KEY`, `SOLANA_RPC_URL`, `KORA_RPC_URL`, `KORA_AUTH`, `GASLESS`, `DAILY_SPONSOR_CAP`, and `APP_URL`. Do not prefix server credentials with `VITE_`.

After deploying, verify the function directly:

```bash
curl -i https://<your-deployment-host>/api/mood
curl -i https://<your-deployment-host>/api/health
curl -i -X POST https://<your-deployment-host>/api/buy/prepare -H 'content-type: application/json' -d '{}'
curl -i https://<your-deployment-host>/api/tx/status?signature=invalid
curl -i 'https://<your-deployment-host>/api/pay/panic?amount=5'
```

A successful `/api/mood` response is JSON with HTTP 200. If CoinGecko is not configured or temporarily unavailable, the API still returns its explicit unavailable-state JSON rather than a Vercel 404.

## Secret Scan

Run the pre-commit secret check before pushing:
```bash
bash scripts/check-secrets.sh
```
