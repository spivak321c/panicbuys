export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' as const;
export const USDC_DECIMALS = 6;

export const SOL_MINT = 'So11111111111111111111111111111111111111112' as const;

export interface AllowedToken {
  symbol: 'SOL' | 'JUP' | 'BONK' | 'WIF';
  name: string;
  mint: string;
  decimals: number;
  isNativeSol: boolean;
}

export const ALLOWED_TOKENS: readonly AllowedToken[] = [
  {
    symbol: 'SOL',
    name: 'Solana',
    mint: SOL_MINT,
    decimals: 9,
    isNativeSol: true,
  },
  {
    symbol: 'JUP',
    name: 'Jupiter',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    decimals: 6,
    isNativeSol: false,
  },
  {
    symbol: 'BONK',
    name: 'Bonk',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    decimals: 5,
    isNativeSol: false,
  },
  {
    symbol: 'WIF',
    name: 'dogwifhat',
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    decimals: 6,
    isNativeSol: false,
  },
] as const;

export const ALLOWED_AMOUNTS_USD = [1, 5, 10, 25] as const;
export type AllowedAmountUsd = (typeof ALLOWED_AMOUNTS_USD)[number];
export const MAX_BUY_USD = 25;

export function getAllowedTokenByMint(mint: string): AllowedToken | undefined {
  return ALLOWED_TOKENS.find((t) => t.mint === mint);
}

export function getAllowedTokenBySymbol(symbol: string): AllowedToken | undefined {
  return ALLOWED_TOKENS.find((t) => t.symbol === symbol);
}

export function isAllowedAmountUsd(amountUsd: number): amountUsd is AllowedAmountUsd {
  return (
    Number.isInteger(amountUsd) &&
    (ALLOWED_AMOUNTS_USD as readonly number[]).includes(amountUsd) &&
    amountUsd <= MAX_BUY_USD
  );
}

export function usdToUsdcBaseUnits(amountUsd: number): bigint {
  if (!Number.isFinite(amountUsd) || !Number.isInteger(amountUsd) || amountUsd <= 0 || amountUsd > MAX_BUY_USD) {
    throw new RangeError(`Amount must be a whole dollar between $1 and $${MAX_BUY_USD}.`);
  }
  return BigInt(amountUsd) * 1_000_000n;
}

export function formatAtomicAmount(
  atomicInput: bigint | string,
  decimals: number,
  maxFractionDigits = 6,
): string {
  const atomic = typeof atomicInput === 'bigint' ? atomicInput : BigInt(atomicInput);
  if (atomic <= 0n) return '0';
  const divisor = 10n ** BigInt(decimals);
  const whole = atomic / divisor;
  const remainder = atomic % divisor;

  if (remainder === 0n) {
    return whole.toLocaleString('en-US');
  }

  const rawFrac = remainder.toString().padStart(decimals, '0');
  const trimmed = rawFrac.slice(0, maxFractionDigits).replace(/0+$/, '');
  if (!trimmed) {
    return whole.toLocaleString('en-US');
  }
  return `${whole.toLocaleString('en-US')}.${trimmed}`;
}

export interface TokenBalanceEntry {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: {
    amount: string;
    decimals: number;
  };
}

export interface ConfirmedBalanceDeltaInput {
  accountKeys: string[];
  preBalances: (number | bigint)[];
  postBalances: (number | bigint)[];
  preTokenBalances: TokenBalanceEntry[];
  postTokenBalances: TokenBalanceEntry[];
  wallet: string;
  outputMint: string;
}

/**
 * Computes the actual received output token amount from confirmed transaction balance deltas.
 * Never uses quote estimates.
 */
export function computeConfirmedReceivedDelta(input: ConfirmedBalanceDeltaInput): bigint {
  const { accountKeys, preBalances, postBalances, preTokenBalances, postTokenBalances, wallet, outputMint } = input;

  const tokenDelta = computeSplTokenDelta(preTokenBalances, postTokenBalances, wallet, outputMint);
  if (outputMint !== SOL_MINT) {
    return tokenDelta;
  }

  // Jupiter routes SOL either as wrapped SOL (wSOL ATA) or unwraps to native lamports.
  if (tokenDelta > 0n) {
    return tokenDelta;
  }

  const walletIndex = accountKeys.indexOf(wallet);
  if (walletIndex === -1) return 0n;

  const preLamports = BigInt(preBalances[walletIndex] ?? 0);
  const postLamports = BigInt(postBalances[walletIndex] ?? 0);
  return postLamports > preLamports ? postLamports - preLamports : 0n;
}

function computeSplTokenDelta(
  preTokenBalances: TokenBalanceEntry[],
  postTokenBalances: TokenBalanceEntry[],
  wallet: string,
  mint: string,
): bigint {
  const sumForOwner = (entries: TokenBalanceEntry[]): bigint => {
    let total = 0n;
    for (const entry of entries) {
      if (entry.mint === mint && entry.owner === wallet) {
        total += BigInt(entry.uiTokenAmount.amount || '0');
      }
    }
    return total;
  };

  const pre = sumForOwner(preTokenBalances);
  const post = sumForOwner(postTokenBalances);
  return post > pre ? post - pre : 0n;
}
