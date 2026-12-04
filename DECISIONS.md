# Architectural Decisions Log — Panic Button

Built for the CoinGecko Long Tail Hackathon (Consumer Track), 1–15 Dec 2026.

## 1. Runtime Entry: Vite + Express (`server.ts`)
- **Decision**: Serve the React SPA through an Express server (`server.ts`) on port `3000` with `vite.middlewares` in development and `dist/` static assets in production, rather than standalone Next.js App Router.
- **Rationale**: The AI Studio applet container runtime provides Vite 8 + Express 4 + React 19.3.1 pre-configured on port 3000. All specified API routes (`/api/mood`, `/api/buy/prepare`, `/api/buy/submit`, `/api/tx/status`, `/api/health`, `/api/pay/panic`, and server-rendered OG page `/r/:signature`) are implemented in `server.ts` with zero client-side key exposure.

## 2. CoinGecko Integration (`@coingecko/coingecko-typescript`)
- **Decision**: Use the official `@coingecko/coingecko-typescript` SDK server-side only, supporting both `COINGECKO_ENV=demo` and `COINGECKO_ENV=pro`.
- **Endpoints Used**:
  - `cg.global.get()` (`/global`) for `fear_and_greed_index` (`value`, `sentiment`) and `updated_at`.
  - `cg.simple.price.get({ ids: 'solana', vs_currencies: 'usd' })` (`/simple/price`) for live SOL USD price.
  - `cg.onchain.simple.networks.tokenPrice.getAddresses(...)` (`/onchain/simple/networks/solana/token_price/{addresses}`) for allow-listed Solana tokens (`JUP`, `BONK`, `WIF`) and their USD pool reserves (P1 liquidity check).
  - `cg.global.getFearAndGreedChart({ days: '30' })` (`/global/fear_and_greed_chart`) for the optional P1 30-day mood strip, gracefully hidden if the current API plan returns 403.
- **Safety**: Cached server-side for 60 seconds with in-flight request deduplication. If mood data is missing or older than 5 minutes (`300_000ms`), `/api/buy/prepare` blocks purchases with HTTP 409 and the UI shows `"Waiting for fresh numbers."` Live data is never fabricated.

## 3. Solana Kit 8.x + Typed Kora JSON-RPC Wrapper
- **Decision**: Use `@solana/kit` 8.6.0, `@solana/kit-plugin-wallet` 0.23.0, `@solana/kit-plugin-rpc` 0.23.0, and `@solana/react` 8.6.0 on React 19.3.1, and call Kora's JSON-RPC 2.0 server via a lightweight typed `fetch` wrapper in `src/server/kora.ts` instead of installing `@solana/kora`.
- **Rationale**: `@solana/kora` targets `@solana/kit` ^6.1/^7.x and causes peer/runtime conflicts with Kit 8.x. Direct JSON-RPC calls (`getPayerSigner`, `getBlockhash`, `estimateTransactionFee`, `signTransaction`, `signAndSendTransaction`) remain completely isolated on the server.
- **Kill Switch (`GASLESS=false`)**: When `GASLESS=false`, `KORA_RPC_URL` is unset, or the sponsor SOL balance / daily sponsor cap is exhausted, the app cleanly switches to user-paid fees (`"Fee helper is resting. You'll need a tiny bit of SOL."`).

## 4. Jupiter Swap API v2 (`/swap/v2/build`) & v0 Transactions
- **Decision**: Call `GET https://api.jup.ag/swap/v2/build` server-side with `x-api-key` and `transactionVersion=0`, `slippageBps=100` (1%).
- **Rationale**: `/build` returns raw instructions (`setupInstructions`, `swapInstruction`, `cleanupInstruction`) plus `addressesByLookupTableAddress`, letting the server assemble a `v0` transaction message with Kora's fee payer, an idempotent ATA creation check, and explicit Compute Budget instructions, while validating every top-level program ID against an explicit allow-list.
- **Confirmed Balance Deltas**: Post-buy result cards compute the exact received token quantity from on-chain `preTokenBalances`/`postTokenBalances` (or `preBalances`/`postBalances` for SOL) via `bigint` math, never from estimated quotes.

## 5. Token Allow-List & Hard Caps
- **Input Token**: USDC (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`, 6 decimals).
- **Output Allow-List**: SOL (`So11111111111111111111111111111111111111112`), JUP (`JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`), BONK (`DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`), WIF (`EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm`).
- **Buy Cap & Rate Limits**: Amount chips fixed to `$1`, `$5`, `$10`, `$25` (`$25` hard cap enforced server-side), plus per-wallet (3/day) and per-IP (10/day) sponsored buy limits.

## 6. Design System & Mascot ("Pip")
- **Decision**: Fixed CoinGecko palette (`#0D1217` Moon Night, `#4BCC00` Gecko Green, `#FFFFFF` Moon Light) with semantic mood rings/glows (`#FF5A4E` Fear, `#FFC24B` Greed, `#9AA7B0` Neutral). Self-hosted Fredoka 600/700 + Inter.
- **Mascot**: Original round character "Pip" in off-white (`#F6F7F9`) with thick `#0D1217` strokes and toggleable SVG layers for all 5 CoinGecko sentiments—explicitly avoiding any gecko silhouette, gecko green, or yellow.
