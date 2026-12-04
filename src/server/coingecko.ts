import Coingecko from '@coingecko/coingecko-typescript';
import { ALLOWED_TOKENS, SOL_MINT } from '../lib/tokens.ts';
import { normalizeSentiment, type CoinGeckoSentiment } from '../lib/mood.ts';

export interface MoodChartPoint {
  ts: number;
  value: number;
  sentiment: CoinGeckoSentiment;
}

export interface MoodSnapshot {
  available: boolean;
  value: number | null;
  sentiment: CoinGeckoSentiment | null;
  updatedAt: number | null;
  solUsd: number | null;
  tokenPrices: Record<string, number>;
  tokenReserves: Record<string, number>;
  chart: MoodChartPoint[] | null;
  sourceError?: string;
}

const CACHE_TTL_MS = 60_000;
const CHART_TTL_MS = 10 * 60_000;

let cachedSnapshot: MoodSnapshot | null = null;
let cachedAtMs = 0;
let inFlightMood: Promise<MoodSnapshot> | null = null;

let cachedChart: MoodChartPoint[] | null = null;
let chartFetchedAtMs = 0;
let chartForbidden = false;

function createCoinGeckoClient(): Coingecko | null {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  const env = process.env.COINGECKO_ENV?.trim() === 'pro' ? 'pro' : 'demo';

  if (env === 'pro') {
    if (!apiKey) return null;
    return new Coingecko({
      environment: 'pro',
      proAPIKey: apiKey,
      maxRetries: 1,
      timeout: 10_000,
    });
  }

  return new Coingecko({
    environment: 'demo',
    demoAPIKey: apiKey || null,
    maxRetries: 1,
    timeout: 10_000,
  });
}

async function fetchChartIfSupported(cg: Coingecko): Promise<MoodChartPoint[] | null> {
  const now = Date.now();
  if (chartForbidden) return null;
  if (cachedChart && now - chartFetchedAtMs < CHART_TTL_MS) {
    return cachedChart;
  }

  try {
    const res = await cg.global.getFearAndGreedChart({ days: '30' });
    const points: MoodChartPoint[] = [];
    for (const row of res.fear_and_greed ?? []) {
      const ts = Number(row[0]);
      const val = Number(row[1]);
      const rawSent = typeof row[2] === 'string' ? row[2] : undefined;
      if (Number.isFinite(ts) && Number.isFinite(val)) {
        points.push({
          ts,
          value: val,
          sentiment: normalizeSentiment(rawSent, val),
        });
      }
    }
    cachedChart = points;
    chartFetchedAtMs = now;
    return points;
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    if (status === 401 || status === 403 || status === 404) {
      chartForbidden = true;
    }
    return cachedChart;
  }
}

async function fetchLiveMoodSnapshot(): Promise<MoodSnapshot> {
  const cg = createCoinGeckoClient();
  const now = Date.now();

  if (!cg) {
    return {
      available: false,
      value: null,
      sentiment: null,
      updatedAt: cachedSnapshot?.updatedAt ?? null,
      solUsd: cachedSnapshot?.solUsd ?? null,
      tokenPrices: cachedSnapshot?.tokenPrices ?? {},
      tokenReserves: cachedSnapshot?.tokenReserves ?? {},
      chart: cachedChart,
      sourceError: 'CoinGecko Pro key not configured.',
    };
  }

  let value: number | null = null;
  let sentiment: CoinGeckoSentiment | null = null;
  let updatedAt: number | null = null;
  let solUsd: number | null = cachedSnapshot?.solUsd ?? null;
  const tokenPrices: Record<string, number> = { ...(cachedSnapshot?.tokenPrices ?? {}) };
  const tokenReserves: Record<string, number> = { ...(cachedSnapshot?.tokenReserves ?? {}) };
  let sourceError: string | undefined;

  const nonSolMints = ALLOWED_TOKENS.filter((t) => !t.isNativeSol).map((t) => t.mint);

  const [globalRes, solRes, onchainRes, chart] = await Promise.allSettled([
    cg.global.get(),
    cg.simple.price.get({ ids: 'solana', vs_currencies: 'usd' }),
    cg.onchain.simple.networks.tokenPrice.getAddresses(nonSolMints.join(','), {
      network: 'solana',
      include_total_reserve_in_usd: true,
    }),
    fetchChartIfSupported(cg),
  ]);

  if (solRes.status === 'fulfilled') {
    const usd = Number(solRes.value?.solana?.usd);
    if (Number.isFinite(usd) && usd > 0) {
      solUsd = usd;
      tokenPrices[SOL_MINT] = usd;
    }
  }

  if (onchainRes.status === 'fulfilled') {
    const attrs = onchainRes.value?.data?.attributes;
    const rawPrices = attrs?.token_prices ?? {};
    const rawReserves = attrs?.total_reserve_in_usd ?? {};
    for (const mint of nonSolMints) {
      const p = Number(rawPrices[mint]);
      if (Number.isFinite(p) && p > 0) {
        tokenPrices[mint] = p;
      }
      const r = Number(rawReserves[mint]);
      if (Number.isFinite(r) && r >= 0) {
        tokenReserves[mint] = r;
      }
    }
  }

  if (globalRes.status === 'fulfilled') {
    const fng = globalRes.value?.data?.fear_and_greed_index;
    if (fng && typeof fng.value === 'number' && Number.isFinite(fng.value)) {
      value = Math.max(0, Math.min(100, Math.round(fng.value)));
      sentiment = normalizeSentiment(fng.sentiment, value);
      updatedAt = now;
    } else {
      sourceError = 'Fear & Greed index not included in CoinGecko response.';
    }
  } else {
    sourceError = 'CoinGecko temporarily unavailable.';
  }

  const available = value !== null && sentiment !== null && updatedAt !== null;

  return {
    available,
    value,
    sentiment,
    updatedAt,
    solUsd,
    tokenPrices,
    tokenReserves,
    chart: chart.status === 'fulfilled' ? chart.value : cachedChart,
    sourceError,
  };
}

export async function getMoodSnapshot(forceRefresh = false): Promise<MoodSnapshot> {
  const now = Date.now();
  if (!forceRefresh && cachedSnapshot && cachedSnapshot.available && now - cachedAtMs < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  if (inFlightMood) {
    return inFlightMood;
  }

  inFlightMood = fetchLiveMoodSnapshot()
    .then((snap) => {
      if (snap.available) {
        cachedSnapshot = snap;
        cachedAtMs = Date.now();
      } else if (cachedSnapshot?.available) {
        // Keep last valid snapshot up to the 5-minute stale lock window,
        // refreshing solUsd/tokenPrices if they succeeded.
        cachedSnapshot = {
          ...cachedSnapshot,
          solUsd: snap.solUsd ?? cachedSnapshot.solUsd,
          tokenPrices: Object.keys(snap.tokenPrices).length > 0 ? snap.tokenPrices : cachedSnapshot.tokenPrices,
          tokenReserves: Object.keys(snap.tokenReserves).length > 0 ? snap.tokenReserves : cachedSnapshot.tokenReserves,
          chart: snap.chart ?? cachedSnapshot.chart,
        };
        return cachedSnapshot;
      } else {
        cachedSnapshot = snap;
        cachedAtMs = Date.now();
      }
      return snap;
    })
    .finally(() => {
      inFlightMood = null;
    });

  return inFlightMood;
}
