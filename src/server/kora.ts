export interface KoraPayerSignerResult {
  payment_address: string;
  signer_address: string;
}

export interface KoraSignResult {
  signed_transaction: string;
  signer_pubkey: string;
}

export interface KoraSignAndSendResult {
  signature: string;
  signed_transaction: string;
  signer_pubkey: string;
}

export interface KoraBlockhashResult {
  blockhash: string;
}

interface JsonRpcResponse<T> {
  jsonrpc: string;
  id: number | string;
  result?: T;
  error?: { code: number; message: string; data?: unknown };
}

const MAX_WALLET_SPONSORED_PER_DAY = 3;
const MAX_IP_SPONSORED_PER_DAY = 10;
const MIN_SPONSOR_LAMPORTS = 15_000_000n; // 0.015 SOL reserve floor

let currentUtcDay = new Date().toISOString().slice(0, 10);
const walletDailyCounts = new Map<string, number>();
const ipDailyCounts = new Map<string, number>();
let dailySponsorUsdUsed = 0;

function resetDailyCountersIfNeeded(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== currentUtcDay) {
    currentUtcDay = today;
    walletDailyCounts.clear();
    ipDailyCounts.clear();
    dailySponsorUsdUsed = 0;
  }
}

export function isGaslessFlagEnabled(): boolean {
  const flag = (process.env.GASLESS ?? 'true').trim().toLowerCase();
  return flag !== 'false' && flag !== '0' && flag !== 'off';
}

export function isKoraConfigured(): boolean {
  return Boolean(process.env.KORA_RPC_URL?.trim()) && isGaslessFlagEnabled();
}

function getDailySponsorCapUsd(): number {
  const raw = Number(process.env.DAILY_SPONSOR_CAP ?? 50);
  return Number.isFinite(raw) && raw > 0 ? raw : 50;
}

export function checkAndReserveSponsorQuota(
  wallet: string,
  ip: string,
  amountUsd: number,
): { allowed: true } | { allowed: false; reason: string } {
  resetDailyCountersIfNeeded();

  const walletCount = walletDailyCounts.get(wallet) ?? 0;
  if (walletCount >= MAX_WALLET_SPONSORED_PER_DAY) {
    return { allowed: false, reason: 'Daily sponsored buy limit reached for this wallet.' };
  }

  const ipCount = ipDailyCounts.get(ip) ?? 0;
  if (ipCount >= MAX_IP_SPONSORED_PER_DAY) {
    return { allowed: false, reason: 'Daily sponsored buy limit reached for this connection.' };
  }

  if (dailySponsorUsdUsed + amountUsd > getDailySponsorCapUsd()) {
    return { allowed: false, reason: 'Daily fee helper budget reached.' };
  }

  return { allowed: true };
}

export function recordSponsorUsage(wallet: string, ip: string, amountUsd: number): void {
  resetDailyCountersIfNeeded();
  walletDailyCounts.set(wallet, (walletDailyCounts.get(wallet) ?? 0) + 1);
  ipDailyCounts.set(ip, (ipDailyCounts.get(ip) ?? 0) + 1);
  dailySponsorUsdUsed += amountUsd;
}

async function callKoraRpc<T>(method: string, params: unknown): Promise<T> {
  const url = process.env.KORA_RPC_URL?.trim();
  if (!url) {
    throw new Error('Kora RPC URL is not configured.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const auth = process.env.KORA_AUTH?.trim();
  if (auth) {
    if (auth.toLowerCase().startsWith('bearer ')) {
      headers['Authorization'] = auth;
    } else {
      headers['Authorization'] = `Bearer ${auth}`;
      headers['x-api-key'] = auth;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method,
        params,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Fee helper returned HTTP ${res.status}.`);
    }

    const payload = (await res.json()) as JsonRpcResponse<T>;
    if (payload.error) {
      throw new Error(payload.error.message || 'Fee helper rejected transaction.');
    }
    if (payload.result === undefined) {
      throw new Error('Fee helper returned an empty response.');
    }
    return payload.result;
  } finally {
    clearTimeout(timer);
  }
}

export const koraClient = {
  getPayerSigner(): Promise<KoraPayerSignerResult> {
    return callKoraRpc<KoraPayerSignerResult>('getPayerSigner', []);
  },
  getBlockhash(): Promise<KoraBlockhashResult> {
    return callKoraRpc<KoraBlockhashResult>('getBlockhash', []);
  },
  estimateTransactionFee(transactionBase64: string, feeToken?: string): Promise<unknown> {
    return callKoraRpc('estimateTransactionFee', feeToken ? { transaction: transactionBase64, fee_token: feeToken } : { transaction: transactionBase64 });
  },
  signTransaction(transactionBase64: string): Promise<KoraSignResult> {
    return callKoraRpc<KoraSignResult>('signTransaction', {
      transaction: transactionBase64,
      sig_verify: true,
    });
  },
  signAndSendTransaction(transactionBase64: string): Promise<KoraSignAndSendResult> {
    return callKoraRpc<KoraSignAndSendResult>('signAndSendTransaction', {
      transaction: transactionBase64,
      sig_verify: true,
    });
  },
};

export interface SponsorHealth {
  gaslessConfigured: boolean;
  gaslessAvailable: boolean;
  payerAddress: string | null;
  sponsorBalanceSol: number | null;
  dailyBudgetRemainingUsd: number;
}

export async function getSponsorHealth(rpcUrl: string): Promise<SponsorHealth> {
  resetDailyCountersIfNeeded();
  const budgetRemaining = Math.max(0, getDailySponsorCapUsd() - dailySponsorUsdUsed);

  if (!isKoraConfigured()) {
    return {
      gaslessConfigured: false,
      gaslessAvailable: false,
      payerAddress: null,
      sponsorBalanceSol: null,
      dailyBudgetRemainingUsd: budgetRemaining,
    };
  }

  try {
    const payer = await koraClient.getPayerSigner();
    const balRes = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getBalance',
        params: [payer.signer_address, { commitment: 'confirmed' }],
      }),
    });
    const balJson = (await balRes.json()) as { result?: { value?: number } };
    const lamports = BigInt(balJson.result?.value ?? 0);
    const sponsorBalanceSol = Number(lamports) / 1_000_000_000;
    const hasBalance = lamports >= MIN_SPONSOR_LAMPORTS;

    return {
      gaslessConfigured: true,
      gaslessAvailable: hasBalance && budgetRemaining >= 1,
      payerAddress: payer.signer_address,
      sponsorBalanceSol,
      dailyBudgetRemainingUsd: budgetRemaining,
    };
  } catch {
    return {
      gaslessConfigured: true,
      gaslessAvailable: false,
      payerAddress: null,
      sponsorBalanceSol: null,
      dailyBudgetRemainingUsd: budgetRemaining,
    };
  }
}
