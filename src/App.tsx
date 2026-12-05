import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Settings, Wallet } from 'lucide-react';
import {
  useConnectedWallet,
  useDisconnect,
} from '@solana/kit-plugin-wallet/react';
import { signBase64Transaction, solanaClient } from './solana/client.ts';
import {
  ALLOWED_AMOUNTS_USD,
  ALLOWED_TOKENS,
  SOL_MINT,
  USDC_MINT,
  formatAtomicAmount,
  type AllowedAmountUsd,
} from './lib/tokens.ts';
import {
  PRACTICE_MOOD_PRESETS,
  SENTIMENT_META,
  evaluatePanicGate,
  formatUpdatedAgo,
  type CoinGeckoSentiment,
  type CourageLevel,
  type PracticeMoodPreset,
} from './lib/mood.ts';
import { formatPlainBuyError } from './lib/txValidation.ts';
import { readApiResponse } from './lib/api.ts';
import {
  loadHistory,
  saveHistoryRecord,
  type PanicBuyRecord,
} from './lib/history.ts';
import { PipMascot } from './components/PipMascot.tsx';
import { CoinBurst } from './components/CoinBurst.tsx';
import { ResultCardModal, type BuyResultData } from './components/ResultCardModal.tsx';
import { SettingsSheet, type MotionPreference } from './components/SettingsSheet.tsx';
import { HistorySheet } from './components/HistorySheet.tsx';
import { WalletModal } from './components/WalletModal.tsx';
import { SolanaPayModal } from './components/SolanaPayModal.tsx';
import { DEVNET_BUILD, DEVNET_FAUCET_URL } from './lib/network.ts';

interface MoodApiResponse {
  available: boolean;
  value: number | null;
  sentiment: CoinGeckoSentiment | null;
  updatedAt: number | null;
  solUsd: number | null;
  tokenPrices: Record<string, number>;
  tokenReserves: Record<string, number>;
  chart: Array<{ ts: number; value: number; sentiment: CoinGeckoSentiment }> | null;
  gaslessAvailable: boolean;
  sourceError?: string;
}

type PendingStage =
  | null
  | 'Getting your quote…'
  | 'Waiting for your OK…'
  | 'Finishing up…';

const SETTINGS_STORAGE_KEY = 'panic_button_devnet_settings_v1';

interface StoredSettings {
  amountUsd: AllowedAmountUsd;
  mint: string;
  courage: CourageLevel;
  motion: MotionPreference;
}

function loadSettings(): StoredSettings {
  const defaults: StoredSettings = {
    amountUsd: 5,
    mint: SOL_MINT,
    courage: 30,
    motion: 'auto',
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredSettings>;
    return {
      amountUsd: (ALLOWED_AMOUNTS_USD as readonly number[]).includes(Number(parsed.amountUsd))
        ? (Number(parsed.amountUsd) as AllowedAmountUsd)
        : defaults.amountUsd,
      mint: ALLOWED_TOKENS.some((t) => t.mint === parsed.mint) ? String(parsed.mint) : defaults.mint,
      courage: parsed.courage === 45 ? 45 : 30,
      motion: parsed.motion === 'reduced' ? 'reduced' : 'auto',
    };
  } catch {
    return defaults;
  }
}

export default function App() {
  const connected = useConnectedWallet(solanaClient);
  const { dispatchAsync: disconnectWallet } = useDisconnect(solanaClient);

  const initialSettings = useMemo(() => loadSettings(), []);
  const [amountUsd, setAmountUsd] = useState<AllowedAmountUsd>(initialSettings.amountUsd);
  const [selectedMint, setSelectedMint] = useState<string>(initialSettings.mint);
  const [courage, setCourage] = useState<CourageLevel>(initialSettings.courage);
  const [motionPref, setMotionPref] = useState<MotionPreference>(initialSettings.motion);

  const [practiceMode, setPracticeMode] = useState(false);
  const [practicePreset, setPracticePreset] = useState<PracticeMoodPreset>('scared');

  const [mood, setMood] = useState<MoodApiResponse | null>(null);
  const [loadingMood, setLoadingMood] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [pendingStage, setPendingStage] = useState<PendingStage>(null);
  const [buyFeedback, setBuyFeedback] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');
  const [buttonAnim, setButtonAnim] = useState<'none' | 'shake' | 'bounce'>('none');
  const [showBurst, setShowBurst] = useState(false);
  const [idlePulseKey, setIdlePulseKey] = useState(0);
  const [idleStopped, setIdleStopped] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [solanaPayOpen, setSolanaPayOpen] = useState(false);
  const [resultData, setResultData] = useState<BuyResultData | null>(null);
  const [history, setHistory] = useState<PanicBuyRecord[]>(() => loadHistory());

  const pollTimeoutRef = useRef<number | null>(null);
  const backoffMsRef = useRef<number>(60_000);

  // Sync motion attribute on <html> and respect prefers-reduced-motion
  const [systemReducedMotion, setSystemReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setSystemReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const reducedMotion = motionPref === 'reduced' || systemReducedMotion;

  useEffect(() => {
    document.documentElement.setAttribute('data-motion', motionPref);
    try {
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ amountUsd, mint: selectedMint, courage, motion: motionPref }),
      );
    } catch {
      // Ignore storage error.
    }
  }, [amountUsd, selectedMint, courage, motionPref]);

  useEffect(() => {
    setBuyFeedback(null);
  }, [practiceMode, practicePreset, courage, amountUsd, selectedMint, mood?.value]);

  // 15-second tick for "Updated X min ago" and 5-minute staleness clock
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Poll /api/mood every 60s only while tab is visible, with exponential backoff on errors
  const fetchMood = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/mood', { cache: 'no-store' });
      const data = await readApiResponse<MoodApiResponse>(res);
      setMood(data);
      setNowMs(Date.now());
      setLoadingMood(false);
      if (res.ok && data.available) {
        backoffMsRef.current = 60_000;
        return true;
      }
      backoffMsRef.current = Math.min(300_000, backoffMsRef.current * 2);
      return false;
    } catch {
      setLoadingMood(false);
      backoffMsRef.current = Math.min(300_000, backoffMsRef.current * 2);
      return false;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const scheduleNext = (delayMs: number) => {
      if (pollTimeoutRef.current !== null) {
        window.clearTimeout(pollTimeoutRef.current);
      }
      pollTimeoutRef.current = window.setTimeout(async () => {
        if (cancelled) return;
        if (document.visibilityState === 'visible') {
          await fetchMood();
        }
        if (!cancelled) {
          scheduleNext(backoffMsRef.current);
        }
      }, delayMs);
    };

    fetchMood().then(() => {
      if (!cancelled) scheduleNext(backoffMsRef.current);
    });

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setIdleStopped(true);
      } else {
        fetchMood();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (pollTimeoutRef.current !== null) {
        window.clearTimeout(pollTimeoutRef.current);
      }
    };
  }, [fetchMood]);

  // Effective displayed mood (Practice preset overrides live CoinGecko mood cleanly with ribbon)
  const effectiveMood = useMemo(() => {
    if (practiceMode) {
      const preset = PRACTICE_MOOD_PRESETS[practicePreset];
      return {
        available: true,
        value: preset.value,
        sentiment: preset.sentiment,
        updatedAt: nowMs,
      };
    }
    return {
      available: Boolean(mood?.available),
      value: mood?.value ?? null,
      sentiment: mood?.sentiment ?? null,
      updatedAt: mood?.updatedAt ?? null,
    };
  }, [practiceMode, practicePreset, mood, nowMs]);

  const displaySentiment: CoinGeckoSentiment = DEVNET_BUILD ? 'extreme_fear' : effectiveMood.sentiment ?? 'neutral';
  const sentimentMeta = SENTIMENT_META[displaySentiment];

  const gate = useMemo(() => {
    const result = evaluatePanicGate({
      // The test branch deliberately bypasses the live-market gate. This is a
      // real Devnet transaction flow, not a claim about Mainnet market timing.
      available: DEVNET_BUILD || effectiveMood.available,
      value: DEVNET_BUILD ? 0 : effectiveMood.value,
      sentiment: DEVNET_BUILD ? 'extreme_fear' : effectiveMood.sentiment,
      updatedAt: DEVNET_BUILD ? nowMs : effectiveMood.updatedAt,
      courage,
      now: nowMs,
      isConnected: Boolean(connected?.account.address),
      gaslessAvailable: false,
      isPractice: practiceMode,
    });
    return DEVNET_BUILD
      ? {
          ...result,
          buttonLabel: result.unlocked ? 'Panic Buy test tokens' : result.buttonLabel,
          helperText: 'Devnet only · requires devUSDC and a little Devnet SOL for fees.',
        }
      : result;
  }, [effectiveMood, courage, nowMs, connected, practiceMode]);

  // Restart 3-cycle idle pulse only when gate transitions to unlocked
  const prevUnlockedRef = useRef(false);
  useEffect(() => {
    if (gate.unlocked && !prevUnlockedRef.current) {
      setIdleStopped(false);
      setIdlePulseKey((k) => k + 1);
    }
    prevUnlockedRef.current = gate.unlocked;
  }, [gate.unlocked]);

  const selectedToken = useMemo(
    () => ALLOWED_TOKENS.find((t) => t.mint === selectedMint) ?? ALLOWED_TOKENS[0],
    [selectedMint],
  );

  const selectedTokenPrice = useMemo(() => {
    if (DEVNET_BUILD || !mood) return 0;
    if (selectedToken.mint === SOL_MINT) {
      return mood.solUsd ?? mood.tokenPrices[SOL_MINT] ?? 0;
    }
    return mood.tokenPrices[selectedToken.mint] ?? 0;
  }, [mood, selectedToken]);

  const triggerShake = (reason: string) => {
    setBuyFeedback(reason);
    setLiveAnnouncement(reason);
    if (!reducedMotion) {
      setButtonAnim('none');
      window.requestAnimationFrame(() => {
        setButtonAnim('shake');
      });
      window.setTimeout(() => setButtonAnim('none'), 320);
    }
  };

  const runPracticeWalkthrough = async () => {
    setPendingStage('Getting your quote…');
    await new Promise((r) => setTimeout(r, 420));
    setPendingStage('Waiting for your OK…');
    await new Promise((r) => setTimeout(r, 480));
    setPendingStage('Finishing up…');
    await new Promise((r) => setTimeout(r, 420));

    const refPrice = selectedTokenPrice > 0 ? selectedTokenPrice : selectedToken.symbol === 'SOL' ? 65 : 1;
    const estQty = (amountUsd / refPrice).toFixed(selectedToken.symbol === 'SAMO' ? 4 : 4);

    setPendingStage(null);
    setShowBurst(true);
    window.setTimeout(() => {
      setResultData({
        isPractice: true,
        signature: '',
        ts: Date.now(),
        index: effectiveMood.value ?? 19,
        sentiment: displaySentiment,
        symbol: selectedToken.symbol,
        amountUsd,
        qty: estQty,
        price: refPrice,
        gasless: Boolean(mood?.gaslessAvailable),
      });
    }, 250);
    window.setTimeout(() => setShowBurst(false), 950);
  };

  const runDevnetFunding = async () => {
    if (!connected?.account || !connected.signer) {
      setSettingsOpen(false);
      setWalletModalOpen(true);
      return;
    }

    setSettingsOpen(false);
    setBuyFeedback(null);
    setPendingStage('Getting your quote…');
    try {
      const prepareRes = await fetch('/api/devnet/fund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wallet: connected.account.address }),
      });
      const prepared = await readApiResponse<{ transactionBase64: string; inputSol: number; estimatedDevUsdc: string }>(prepareRes);

      setPendingStage('Waiting for your OK…');
      const signedTx = await signBase64Transaction(connected.signer, prepared.transactionBase64);

      setPendingStage('Finishing up…');
      const submitRes = await fetch('/api/buy/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signedTx, gasless: false }),
      });
      const submitted = await readApiResponse<{ signature: string }>(submitRes);
      if (!submitted.signature) throw new Error('Funding transaction did not return a signature.');

      const deadline = Date.now() + 45_000;
      let received: string | null = null;
      while (Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        const statusRes = await fetch(
          `/api/tx/status?signature=${encodeURIComponent(submitted.signature)}&wallet=${encodeURIComponent(connected.account.address)}&mint=${encodeURIComponent(USDC_MINT)}`,
        );
        const status = await readApiResponse<{ confirmed: boolean; err: unknown; receivedFormatted: string | null }>(statusRes);
        if (status.err) throw new Error('Devnet SOL → devUSDC swap failed. Check your Devnet SOL balance and try again.');
        if (status.confirmed) {
          received = status.receivedFormatted;
          break;
        }
      }
      if (!received) throw new Error('The funding swap is not confirmed yet. Check your wallet activity before retrying.');

      setPendingStage(null);
      const message = `Added ${received} devUSDC to your wallet. You can now test a swap.`;
      setBuyFeedback(message);
      setLiveAnnouncement(message);
    } catch (err: unknown) {
      setPendingStage(null);
      const message = formatPlainBuyError(err, 5);
      setBuyFeedback(message);
      setLiveAnnouncement(message);
    }
  };

  const runLiveBuy = async () => {
    if (!connected?.account || !connected.signer) {
      setWalletModalOpen(true);
      return;
    }

    setBuyFeedback(null);
    setPendingStage('Getting your quote…');

    try {
      const prepareRes = await fetch('/api/buy/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wallet: connected.account.address,
          mint: selectedToken.mint,
          amountDevUsdc: amountUsd,
          courage,
        }),
      });

      const prepared = await readApiResponse<{ transactionBase64: string; gasless: boolean; network?: string; testOnly?: boolean }>(prepareRes);

      setPendingStage('Waiting for your OK…');
      const signedTx = await signBase64Transaction(
        connected.signer,
        prepared.transactionBase64,
      );

      setPendingStage('Finishing up…');
      const submitRes = await fetch('/api/buy/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signedTx,
          gasless: Boolean(prepared.gasless),
        }),
      });

      const submitted = await readApiResponse<{ signature: string; gasless: boolean; network?: string }>(submitRes);
      if (!submitted.signature) {
        throw new Error('Transaction failed to send. The API did not return a signature.');
      }

      // Poll HTTP confirmation up to 45 seconds using confirmed commitment
      const deadline = Date.now() + 45_000;
      let confirmedReceipt: {
        confirmed: boolean;
        err: unknown;
        receivedFormatted: string | null;
        receivedAtomic: string | null;
      } | null = null;

      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        const statusRes = await fetch(
          `/api/tx/status?signature=${encodeURIComponent(submitted.signature)}&wallet=${encodeURIComponent(connected.account.address)}&mint=${encodeURIComponent(selectedToken.mint)}`,
        );
        const statusJson = await readApiResponse<{
          confirmed: boolean;
          err: unknown;
          receivedFormatted: string | null;
          receivedAtomic: string | null;
        }>(statusRes);
        if (statusJson.err) {
          throw new Error('Price moved a bit. Nothing was spent. Try again.');
        }
        if (statusJson.confirmed) {
          confirmedReceipt = statusJson;
          break;
        }
      }

      if (!confirmedReceipt?.confirmed) {
        throw new Error('Still working. Your money is safe.');
      }

      // Refresh CoinGecko prices at confirmation time
      await fetchMood();

      const confirmedQty =
        confirmedReceipt.receivedFormatted ||
        (confirmedReceipt.receivedAtomic
          ? formatAtomicAmount(confirmedReceipt.receivedAtomic, selectedToken.decimals, 6)
          : '0');

      const record: PanicBuyRecord = {
        signature: submitted.signature,
        ts: Date.now(),
        index: DEVNET_BUILD ? 0 : effectiveMood.value ?? 20,
        sentiment: displaySentiment,
        symbol: selectedToken.symbol,
        amountUsd,
        qty: confirmedQty,
        price: selectedTokenPrice,
      };

      const nextHistory = saveHistoryRecord(record, false);
      setHistory(nextHistory);
      setPendingStage(null);
      setShowBurst(true);

      window.setTimeout(() => {
        setResultData({
          isPractice: false,
          signature: submitted.signature,
          ts: record.ts,
          index: record.index,
          sentiment: record.sentiment,
          symbol: record.symbol,
          amountUsd: record.amountUsd,
          qty: record.qty,
          price: record.price,
          gasless: Boolean(prepared.gasless),
        });
      }, 250);
      window.setTimeout(() => setShowBurst(false), 950);
    } catch (err: unknown) {
      setPendingStage(null);
      const plain = formatPlainBuyError(err, amountUsd);
      setBuyFeedback(plain);
      setLiveAnnouncement(plain);
    }
  };

  const handlePanicClick = async () => {
    setIdleStopped(true);
    if (pendingStage !== null) return;

    // Disconnected when market mood allows buying -> open wallet modal
    if (!practiceMode && gate.moodUnlocked && !connected?.account && !gate.isStale) {
      setLiveAnnouncement('Connect wallet to panic');
      setWalletModalOpen(true);
      return;
    }

    if (!gate.unlocked) {
      triggerShake(gate.lockedReason);
      return;
    }

    if (!reducedMotion) {
      setButtonAnim('bounce');
      window.setTimeout(() => setButtonAnim('none'), 320);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(10);
        } catch {
          // Ignore unsupported vibrate errors.
        }
      }
    }

    setBuyFeedback(null);
    if (practiceMode) {
      await runPracticeWalkthrough();
    } else {
      await runLiveBuy();
    }
  };

  const chartPoints = !practiceMode && mood?.chart && mood.chart.length > 1 ? mood.chart : null;
  const sparklinePath = useMemo(() => {
    if (!chartPoints) return '';
    const w = 180;
    const h = 28;
    return chartPoints
      .map((pt, i) => {
        const x = (i / Math.max(1, chartPoints.length - 1)) * w;
        const y = h - (Math.max(0, Math.min(100, pt.value)) / 100) * (h - 4) - 2;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [chartPoints]);

  const walletDisplay = connected?.account?.address
    ? `${connected.account.address.slice(0, 4)}…${connected.account.address.slice(-4)}`
    : 'Connect';

  return (
    <div
      className="min-h-dvh w-full bg-[#0D1217] text-white flex flex-col justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:py-6 relative overflow-x-hidden"
      data-testid="panic-app-shell"
      data-gate={gate.unlocked ? 'unlocked' : 'locked'}
      data-practice={practiceMode ? 'on' : 'off'}
    >
      {/* Subtle full-viewport atmospheric glow matching current mood */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 mood-transition"
        style={{
          background: `radial-gradient(circle at 50% 34%, ${sentimentMeta.accentHex}16 0%, transparent 56%)`,
        }}
      />

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-[420px] mx-auto flex items-center justify-between gap-4">
        <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          Panic Button
        </span>

        <button
          type="button"
          onClick={() => (connected ? setSettingsOpen(true) : setWalletModalOpen(true))}
          aria-label={connected ? `Wallet ${walletDisplay}` : 'Connect wallet'}
          className="min-h-[44px] px-4 rounded-full bg-[#151C24] border border-white/10 hover:border-white/25 text-sm font-medium text-white flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
        >
          <Wallet className="h-4 w-4 text-[#4BCC00]" />
          <span className="tabular-figures">{walletDisplay}</span>
        </button>
      </header>

      {DEVNET_BUILD && (
        <div className="relative z-10 w-full max-w-[420px] mx-auto mt-2 rounded-xl border border-[#FFC24B]/30 bg-[#FFC24B]/10 px-3 py-2.5 text-left">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold tracking-wide text-[#FFC24B]">DEVNET TEST BUILD</p>
            <span className="text-[10px] uppercase tracking-wider text-[#FFC24B]/80">No real funds</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#CBD5E1]">
            This preview swaps test tokens on Solana Devnet. Use a Devnet wallet with devUSDC and a little Devnet SOL for fees.
          </p>
          <a href={DEVNET_FAUCET_URL} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-[32px] items-center text-xs font-semibold text-[#FFC24B] underline underline-offset-2">
            Get Devnet SOL from the faucet
          </a>
        </div>
      )}

      {/* Practice Mode Ribbon */}
      {practiceMode && (
        <div
          className="relative z-10 w-full max-w-[420px] mx-auto mt-2.5 rounded-2xl bg-[#FFC24B] text-[#0D1217] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
          role="region"
          aria-label="Practice mode active"
        >
          <span className="font-display font-bold text-xs sm:text-sm tracking-wide">
            PRACTICE · {PRACTICE_MOOD_PRESETS[practicePreset].label}
          </span>
          <div className="flex items-center gap-1">
            {(['scared', 'calm', 'greedy'] as PracticeMoodPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setPracticePreset(preset)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold capitalize transition-colors ${
                  practicePreset === preset
                    ? 'bg-[#0D1217] text-white'
                    : 'bg-[#0D1217]/10 text-[#0D1217] hover:bg-[#0D1217]/20'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Centre Focal Stage */}
      <main className="relative z-10 w-full max-w-[420px] mx-auto flex-1 flex flex-col items-center justify-center py-1 sm:py-4 text-center">
        {/* Pip Mascot */}
        <div className="mb-1.5 sm:mb-3">
          <PipMascot sentiment={displaySentiment} reducedMotion={reducedMotion} />
        </div>

        {/* Big Mood Number (always white, tabular numerals) */}
        <div className="flex flex-col items-center">
          <span className="text-sm font-medium text-[#9AA7B0] tracking-tight">
            {DEVNET_BUILD ? 'Network' : 'Fear &amp; Greed'}
          </span>

          <p
            data-testid="mood-value"
            className="font-display font-bold leading-none text-white tabular-figures mt-0.5 sm:mt-1 select-none"
            style={{ fontSize: 'clamp(64px, 20vw, 112px)' }}
          >
            {DEVNET_BUILD ? 'DEVNET' : loadingMood && !practiceMode ? '…' : effectiveMood.value ?? '—'}
          </p>

          <p
            data-testid="mood-label"
            className="mt-1 sm:mt-1.5 text-base font-medium text-white"
          >
            {DEVNET_BUILD
              ? 'Test swaps are always unlocked'
              : effectiveMood.available
                ? sentimentMeta.label
                : loadingMood
                  ? 'Checking market mood…'
                  : 'Waiting for fresh numbers.'}
          </p>

          {/* Optional P1 30-day mood strip (hidden cleanly if plan returns 403 / unavailable) */}
          {!DEVNET_BUILD && chartPoints && (
            <div className="mt-2 sm:mt-3 flex flex-col items-center gap-0.5 sm:gap-1" aria-label="30-day Fear and Greed trend">
              <svg width="180" height="24" viewBox="0 0 180 28" className="overflow-visible sm:h-7">
                <path
                  d={sparklinePath}
                  fill="none"
                  stroke={sentimentMeta.accentHex}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.8"
                />
              </svg>
              <span className="text-xs text-[#9AA7B0]">30-day mood</span>
            </div>
          )}

          {/* Attribution directly below CoinGecko data */}
          <a
            href="https://www.coingecko.com/en/api/"
            target="_blank"
            rel="noreferrer"
            className="mt-1 sm:mt-2 inline-flex items-center min-h-[36px] sm:min-h-[40px] px-2 text-xs text-[#9AA7B0] hover:text-white underline decoration-white/20 underline-offset-2 transition-colors"
          >
            {DEVNET_BUILD ? 'Orca Whirlpool · Devnet pools' : 'Powered by CoinGecko API'}
          </a>
        </div>

        {/* Single Primary Panic Button */}
        <div className="relative w-full mt-3 sm:mt-6">
          <CoinBurst active={showBurst} reducedMotion={reducedMotion} />

          {/* Idle ring pulse (3 cycles then stops; active unlocked state only) */}
          {gate.unlocked && pendingStage === null && !idleStopped && !reducedMotion && (
            <span
              key={idlePulseKey}
              aria-hidden="true"
              className="anim-idle-ring pointer-events-none absolute inset-0 rounded-2xl border-2 border-[#4BCC00]"
            />
          )}

          {pendingStage !== null ? (
            <div
              role="status"
              aria-live="polite"
              className="w-full h-16 rounded-2xl bg-[#151C24] border border-[#4BCC00]/40 flex flex-col items-center justify-center px-5"
            >
              <span className="font-display font-semibold text-base text-white">
                {pendingStage}
              </span>
              <span className="text-xs text-[#9AA7B0]">
                {amountUsd} devUSDC → {selectedToken.symbol}
              </span>
            </div>
          ) : (
            <button
              type="button"
              data-testid="panic-buy-button"
              aria-disabled={!gate.unlocked}
              onClick={handlePanicClick}
              className={`relative w-full min-h-[64px] px-4 sm:px-5 py-3 rounded-2xl font-display font-semibold text-[18px] sm:text-[20px] leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                gate.unlocked
                  ? `bg-[#4BCC00] text-[#0D1217] hover:brightness-105 cursor-pointer ${
                      !idleStopped && !reducedMotion && buttonAnim === 'none'
                        ? 'anim-idle-breathe'
                        : ''
                    }`
                  : 'bg-[#151C24] text-[#9AA7B0] border border-white/10 hover:border-white/20 cursor-not-allowed'
              } ${buttonAnim === 'bounce' ? 'anim-tap-bounce' : ''} ${
                buttonAnim === 'shake' ? 'anim-disabled-shake' : ''
              }`}
            >
              {gate.buttonLabel}
            </button>
          )}

          {/* Selection summary & plain-language helper */}
          <p className="mt-2 sm:mt-3 text-sm text-[#9AA7B0]">
            {buyFeedback ? (
              <span className="text-white font-medium">{buyFeedback}</span>
            ) : (
              <>
                <span className="text-white/90 font-medium tabular-figures">
                  {amountUsd} devUSDC of {selectedToken.symbol}
                </span>
                <span aria-hidden="true"> · </span>
                <span>{gate.helperText}</span>
              </>
            )}
          </p>

          {/* When live CoinGecko key isn't active yet, offer instant Practice walkthrough */}
          {!practiceMode && gate.isStale && !loadingMood && (
            <button
              type="button"
              onClick={() => {
                setPracticeMode(true);
                setPracticePreset('scared');
              }}
              className="mt-1.5 min-h-[44px] px-3 text-xs font-medium text-[#FFC24B] hover:underline focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
            >
              Try Practice mode while waiting for fresh numbers
            </button>
          )}

          {/* Screen-reader live region for disabled-button click reasons & errors */}
          <div className="sr-only" aria-live="polite" role="status">
            {liveAnnouncement}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full max-w-[420px] mx-auto pt-2 sm:pt-3 border-t border-white/10 space-y-0.5 sm:space-y-1">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-[#9AA7B0] tabular-figures">
            {practiceMode
              ? 'Practice mode'
              : DEVNET_BUILD
                ? 'Devnet test network · no real funds'
                : formatUpdatedAgo(mood?.updatedAt ?? null, nowMs)}
          </p>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label="Open dip history"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9AA7B0] hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
            >
              <Clock className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open settings"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9AA7B0] hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </div>

        <p className="text-xs text-[#9AA7B0]/80">
          {DEVNET_BUILD ? 'Devnet test tokens have no real-world value.' : 'Independent project, not affiliated with CoinGecko.'}
        </p>
      </footer>

      {/* Modals & Sheets */}
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        amountUsd={amountUsd}
        onChangeAmount={setAmountUsd}
        selectedMint={selectedMint}
        onChangeMint={setSelectedMint}
        courage={courage}
        onChangeCourage={setCourage}
        motionPreference={motionPref}
        onChangeMotion={setMotionPref}
        practiceMode={practiceMode}
        onTogglePracticeMode={setPracticeMode}
        practicePreset={practicePreset}
        onChangePracticePreset={setPracticePreset}
        walletAddress={connected?.account.address ?? null}
        onOpenConnect={() => {
          setSettingsOpen(false);
          setWalletModalOpen(true);
        }}
        onDisconnect={() => disconnectWallet()}
        onOpenSolanaPay={() => {
          setSettingsOpen(false);
          setSolanaPayOpen(true);
        }}
        onGetDevUsdc={runDevnetFunding}
        tokenPrices={mood?.tokenPrices ?? {}}
        tokenReserves={mood?.tokenReserves ?? {}}
      />

      <HistorySheet
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        records={history}
        onSelectRecord={(rec) => {
          setHistoryOpen(false);
          setResultData(rec);
        }}
      />

      <WalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        onOpenSolanaPay={() => setSolanaPayOpen(true)}
      />

      <SolanaPayModal
        open={solanaPayOpen}
        onClose={() => setSolanaPayOpen(false)}
        amountUsd={amountUsd}
        mint={selectedMint}
        courage={courage}
      />

      <ResultCardModal
        result={resultData}
        onClose={() => setResultData(null)}
      />
    </div>
  );
}
