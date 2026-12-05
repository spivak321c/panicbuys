import {
  getAllowedTokenByMint,
  isAllowedAmountUsd,
  MAX_BUY_USD,
} from './tokens.ts';
import type { CourageLevel } from './mood.ts';

export const ALLOWED_PROGRAM_IDS = new Set<string>([
  '11111111111111111111111111111111', // System Program
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', // SPL Token
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', // Token-2022
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', // Associated Token Account
  'ComputeBudget111111111111111111111111111111', // Compute Budget
  'AddressLookupTab1e1111111111111111111111111', // Address Lookup Table
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', // Jupiter Aggregator v6 / Swap v2
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', // SPL Memo
  'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo', // Memo v1
]);

const BASE58_PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidSolanaPubkey(value: unknown): value is string {
  return typeof value === 'string' && BASE58_PUBKEY_RE.test(value);
}

export interface BuyRequestPayload {
  wallet: string;
  mint: string;
  amountDevUsdc: number;
  courage: CourageLevel;
}

export function validateBuyRequest(
  body: unknown,
): { ok: true; data: BuyRequestPayload } | { ok: false; status: number; message: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, message: 'Missing buy request details. Nothing was spent.' };
  }

  const record = body as Record<string, unknown>;
  const wallet = record.wallet;
  const mint = record.mint;
  const amountDevUsdc = Number(record.amountDevUsdc);
  const courage = Number(record.courage ?? 30);

  if (!isValidSolanaPubkey(wallet)) {
    return { ok: false, status: 400, message: 'Wallet address looks invalid. Nothing was spent.' };
  }

  if (typeof mint !== 'string' || !getAllowedTokenByMint(mint)) {
    return { ok: false, status: 400, message: 'That token is not on the safe list. Nothing was spent.' };
  }

  if (!isAllowedAmountUsd(amountDevUsdc)) {
    return {
      ok: false,
      status: 400,
      message: `Choose 1, 5, 10, or 25 devUSDC (max ${MAX_BUY_USD}). Nothing was spent.`,
    };
  }

  if (courage !== 30 && courage !== 45) {
    return { ok: false, status: 400, message: 'Invalid courage setting. Nothing was spent.' };
  }

  return {
    ok: true,
    data: { wallet, mint, amountDevUsdc, courage },
  };
}

export function validateInstructionPrograms(
  programIds: readonly string[],
  extraAllowedPrograms: ReadonlySet<string> = ALLOWED_PROGRAM_IDS,
): { ok: true } | { ok: false; rejectedProgram: string } {
  for (const pid of programIds) {
    if (!ALLOWED_PROGRAM_IDS.has(pid) && !extraAllowedPrograms.has(pid)) {
      return { ok: false, rejectedProgram: pid };
    }
  }
  return { ok: true };
}

export function formatPlainBuyError(rawError: unknown, amountUsd = 5): string {
  const text =
    rawError instanceof Error
      ? rawError.message
      : typeof rawError === 'string'
        ? rawError
        : 'Unexpected issue';
  const lower = text.toLowerCase();

  if (lower.includes('rejected') || lower.includes('user declined') || lower.includes('cancel') || lower.includes('aborted')) {
    return 'No problem. Nothing was spent.';
  }
  if (lower.includes('insufficient') || lower.includes('0x1') || lower.includes('not enough usdc') || lower.includes('not enough devusdc') || lower.includes('balance')) {
    return `You need ${amountUsd} devUSDC to do this.`;
  }
  if (lower.includes('slippage') || lower.includes('0x1771') || lower.includes('price moved') || lower.includes('6001')) {
    return 'Price moved a bit. Nothing was spent. Try again.';
  }
  if (lower.includes('sponsor') || lower.includes('fee helper') || lower.includes('gasless')) {
    return "Fee helper is resting. You'll need a tiny bit of SOL.";
  }
  if (lower.includes('stale') || lower.includes('fresh numbers')) {
    return 'Waiting for fresh numbers.';
  }
  if (lower.includes('timeout') || lower.includes('blockhash') || lower.includes('expired') || lower.includes('slow')) {
    return 'Still working. Your money is safe.';
  }
  if (text.endsWith('.')) {
    return `${text} Nothing was spent.`;
  }
  return 'Something got in the way. Nothing was spent.';
}
