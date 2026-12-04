export type CoinGeckoSentiment =
  | 'extreme_fear'
  | 'fear'
  | 'neutral'
  | 'greed'
  | 'extreme_greed';

export type CourageLevel = 30 | 45;

export const STALE_THRESHOLD_MS = 5 * 60 * 1000;

export const SENTIMENT_META: Record<
  CoinGeckoSentiment,
  {
    label: string;
    accentHex: string;
    ringClass: string;
    description: string;
  }
> = {
  extreme_fear: {
    label: "Everyone's scared",
    accentHex: '#FF5A4E',
    ringClass: 'ring-[#FF5A4E]/40',
    description: 'Deep fear across the market',
  },
  fear: {
    label: 'Nervous',
    accentHex: '#FF5A4E',
    ringClass: 'ring-[#FF5A4E]/35',
    description: 'Traders are cautious and uneasy',
  },
  neutral: {
    label: 'Calm',
    accentHex: '#9AA7B0',
    ringClass: 'ring-[#9AA7B0]/30',
    description: 'Balanced market mood',
  },
  greed: {
    label: 'Excited',
    accentHex: '#FFC24B',
    ringClass: 'ring-[#FFC24B]/35',
    description: 'Confidence is running warm',
  },
  extreme_greed: {
    label: 'Way too excited',
    accentHex: '#FFC24B',
    ringClass: 'ring-[#FFC24B]/45',
    description: 'Prices are chasing highs',
  },
};

export function sentimentFromValue(value: number): CoinGeckoSentiment {
  if (value <= 30) return 'extreme_fear';
  if (value <= 45) return 'fear';
  if (value <= 55) return 'neutral';
  if (value <= 70) return 'greed';
  return 'extreme_greed';
}

export function normalizeSentiment(
  apiSentiment: string | undefined,
  value: number,
): CoinGeckoSentiment {
  if (
    apiSentiment === 'extreme_fear' ||
    apiSentiment === 'fear' ||
    apiSentiment === 'neutral' ||
    apiSentiment === 'greed' ||
    apiSentiment === 'extreme_greed'
  ) {
    return apiSentiment;
  }
  return sentimentFromValue(value);
}

export interface GateInput {
  available: boolean;
  value: number | null;
  sentiment: CoinGeckoSentiment | null;
  updatedAt: number | null;
  courage: CourageLevel;
  now?: number;
  isConnected: boolean;
  gaslessAvailable: boolean;
  isPractice?: boolean;
}

export interface GateEvaluation {
  unlocked: boolean;
  isStale: boolean;
  moodUnlocked: boolean;
  buttonLabel: string;
  helperText: string;
  lockedReason: string;
}

export function evaluatePanicGate(input: GateInput): GateEvaluation {
  const now = input.now ?? Date.now();
  const isStale =
    !input.isPractice &&
    (!input.available ||
      input.value === null ||
      input.updatedAt === null ||
      now - input.updatedAt > STALE_THRESHOLD_MS);

  if (isStale) {
    return {
      unlocked: false,
      isStale: true,
      moodUnlocked: false,
      buttonLabel: 'Waiting for fresh numbers',
      helperText: 'Waiting for fresh numbers.',
      lockedReason: 'Waiting for fresh numbers.',
    };
  }

  const value = input.value ?? 50;
  const sentiment = input.sentiment ?? sentimentFromValue(value);
  const moodUnlocked = value <= input.courage;

  if (!moodUnlocked) {
    const lockedReason =
      sentiment === 'fear'
        ? 'People are nervous, not panicking yet'
        : sentiment === 'neutral'
          ? 'Market is calm, nothing to panic about'
          : "Everyone's greedy. Maybe don't.";

    return {
      unlocked: false,
      isStale: false,
      moodUnlocked: false,
      buttonLabel: lockedReason,
      helperText:
        sentiment === 'fear'
          ? 'Raise Courage in Settings to unlock when people are nervous.'
          : 'Panic Button unlocks when the market gets scared.',
      lockedReason,
    };
  }

  if (!input.isConnected && !input.isPractice) {
    return {
      unlocked: false,
      isStale: false,
      moodUnlocked: true,
      buttonLabel: 'Connect wallet to panic',
      helperText: "Everyone's scared, so prices are low. Connect a wallet to buy.",
      lockedReason: 'Connect wallet to panic',
    };
  }

  const feeCopy = input.gaslessAvailable
    ? 'Fees are on us.'
    : 'Needs a little SOL for fees.';

  return {
    unlocked: true,
    isStale: false,
    moodUnlocked: true,
    buttonLabel: '🩸 Panic Buy the Dip',
    helperText: `Everyone's scared, so prices are low. Buy a little. ${feeCopy}`,
    lockedReason: '',
  };
}

export type PracticeMoodPreset = 'scared' | 'calm' | 'greedy';

export const PRACTICE_MOOD_PRESETS: Record<
  PracticeMoodPreset,
  { value: number; sentiment: CoinGeckoSentiment; label: string }
> = {
  scared: {
    value: 19,
    sentiment: 'extreme_fear',
    label: 'Scared',
  },
  calm: {
    value: 50,
    sentiment: 'neutral',
    label: 'Calm',
  },
  greedy: {
    value: 79,
    sentiment: 'extreme_greed',
    label: 'Greedy',
  },
};

export function formatUpdatedAgo(updatedAt: number | null, now = Date.now()): string {
  if (!updatedAt) return 'Waiting for fresh numbers.';
  const diffSec = Math.max(0, Math.floor((now - updatedAt) / 1000));
  if (diffSec < 60) return 'Updated just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin === 1) return 'Updated 1 min ago';
  if (diffMin < 60) return `Updated ${diffMin} min ago`;
  const diffHours = Math.floor(diffMin / 60);
  return `Updated ${diffHours}h ago`;
}
