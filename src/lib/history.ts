import type { CoinGeckoSentiment } from './mood.ts';

export interface PanicBuyRecord {
  signature: string;
  ts: number;
  index: number;
  sentiment: CoinGeckoSentiment;
  symbol: string;
  amountUsd: number;
  qty: string;
  price: number;
}

const HISTORY_STORAGE_KEY = 'panic_button_devnet_history_v1';

export function loadHistory(): PanicBuyRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidHistoryRecord);
  } catch {
    return [];
  }
}

export function saveHistoryRecord(record: PanicBuyRecord, isPractice = false): PanicBuyRecord[] {
  if (isPractice) {
    return loadHistory();
  }
  const existing = loadHistory();
  const deduped = [record, ...existing.filter((item) => item.signature !== record.signature)].slice(0, 100);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(deduped));
    } catch {
      // Ignore storage quota issues.
    }
  }
  return deduped;
}

export function countDipsThisMonth(records: readonly PanicBuyRecord[], nowMs = Date.now()): number {
  const now = new Date(nowMs);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  let count = 0;
  for (const record of records) {
    const d = new Date(record.ts);
    if (d.getUTCFullYear() === year && d.getUTCMonth() === month) {
      count += 1;
    }
  }
  return count;
}

function isValidHistoryRecord(item: unknown): item is PanicBuyRecord {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.signature === 'string' &&
    typeof r.ts === 'number' &&
    typeof r.index === 'number' &&
    typeof r.sentiment === 'string' &&
    typeof r.symbol === 'string' &&
    typeof r.amountUsd === 'number' &&
    typeof r.qty === 'string' &&
    typeof r.price === 'number'
  );
}
