export const USDC_MINT = 'BRjpCHtyQLNCo8gqRUr8jtdAj5AjPYQaoqbvcZiHok1k' as const;
export const USDC_SYMBOL = 'devUSDC' as const;
export const USDC_DECIMALS = 6;

// Orca Whirlpool's wrapped SOL mint is used for native SOL swaps.
export const SOL_MINT = 'So11111111111111111111111111111111111111112' as const;

export interface AllowedToken {
  symbol: 'SOL' | 'SAMO' | 'TMAC' | 'USDT';
  name: string;
  mint: string;
  decimals: number;
  isNativeSol: boolean;
  /** Official Orca Devnet Whirlpool pool paired with devUSDC. */
  poolAddress: string;
}

export const ALLOWED_TOKENS: readonly AllowedToken[] = [
  {
    symbol: 'SOL',
    name: 'Solana (wrapped)',
    mint: SOL_MINT,
    decimals: 9,
    isNativeSol: true,
    poolAddress: '3KBZiL2g8C7tiJ32hTv5v3KM7aK9htpqTw4cTXz1HvPt',
  },
  {
    symbol: 'SAMO',
    name: 'Samoyedcoin (Devnet)',
    mint: 'Jd4M8bfJG3sAkd82RsGWyEXoaBXQP7njFzBwEaCTuDa',
    decimals: 9,
    isNativeSol: false,
    poolAddress: 'EgxU92G34jw6QDG9RuTX9StFg1PmHuDqkRKAE5kVEiZ4',
  },
  {
    symbol: 'TMAC',
    name: 'The Meerkat (Devnet)',
    mint: 'Afn8YB1p4NsoZeS5XJBZ18LTfEy5NFPwN46wapZcBQr6',
    decimals: 6,
    isNativeSol: false,
    poolAddress: 'H3xhLrSEyDFm6jjG42QezbvhSxF5YHW75VdGUnqeEg5y',
  },
  {
    symbol: 'USDT',
    name: 'Tether test token (Devnet)',
    mint: 'H8UekPGwePSmQ3ttuYGPU1szyFfjZR4N53rymSFwpLPm',
    decimals: 6,
    isNativeSol: false,
    poolAddress: '63cMwvN8eoaD39os9bKP8brmA7Xtov9VxahnPufWCSdg',
  },
] as const;

export const ALLOWED_AMOUNTS_USD = [1, 5, 10, 25] as const;
export type AllowedAmountUsd = (typeof ALLOWED_AMOUNTS_USD)[number];
export const MAX_BUY_USD = 25;
export const ALLOWED_AMOUNTS_DEV_USDC = ALLOWED_AMOUNTS_USD;
export const MAX_BUY_DEV_USDC = MAX_BUY_USD;

export function getAllowedTokenByMint(mint: string): AllowedToken | undefined {
  return ALLOWED_TOKENS.find((t) => t.mint === mint);
}

export function getAllowedTokenBySymbol(symbol: string): AllowedToken | undefined {
  return ALLOWED_TOKENS.find((t) => t.symbol === symbol);
}

export function isAllowedAmountUsd(amount: number): amount is AllowedAmountUsd {
  return (
    Number.isInteger(amount) &&
    (ALLOWED_AMOUNTS_USD as readonly number[]).includes(amount) &&
    amount <= MAX_BUY_USD
  );
}

export function devUsdcToBaseUnits(amount: number): bigint {
  if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0 || amount > MAX_BUY_DEV_USDC) {
    throw new RangeError(`Amount must be a whole devUSDC amount between 1 and ${MAX_BUY_DEV_USDC}.`);
  }
  return BigInt(amount) * 1_000_000n;
}

// Retained for existing UI/test utility imports; on this branch the unit is devUSDC, not USD.
export const usdToUsdcBaseUnits = devUsdcToBaseUnits;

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

/** Computes the actual received amount from confirmed transaction balance deltas. */
export function computeConfirmedReceivedDelta(input: ConfirmedBalanceDeltaInput): bigint {
  const { accountKeys, preBalances, postBalances, preTokenBalances, postTokenBalances, wallet, outputMint } = input;

  const tokenDelta = computeSplTokenDelta(preTokenBalances, postTokenBalances, wallet, outputMint);
  if (outputMint !== SOL_MINT) {
    return tokenDelta;
  }

  // Orca wraps SOL for the swap and closes a temporary WSOL account when appropriate.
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
