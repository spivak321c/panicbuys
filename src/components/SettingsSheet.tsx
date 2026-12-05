import { QrCode, X } from 'lucide-react';
import {
  ALLOWED_AMOUNTS_USD,
  ALLOWED_TOKENS,
  type AllowedAmountUsd,
} from '../lib/tokens.ts';
import {
  PRACTICE_MOOD_PRESETS,
  type CourageLevel,
  type PracticeMoodPreset,
} from '../lib/mood.ts';

export type MotionPreference = 'auto' | 'reduced';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  amountUsd: AllowedAmountUsd;
  onChangeAmount: (amount: AllowedAmountUsd) => void;
  selectedMint: string;
  onChangeMint: (mint: string) => void;
  courage: CourageLevel;
  onChangeCourage: (courage: CourageLevel) => void;
  motionPreference: MotionPreference;
  onChangeMotion: (motion: MotionPreference) => void;
  practiceMode: boolean;
  onTogglePracticeMode: (enabled: boolean) => void;
  practicePreset: PracticeMoodPreset;
  onChangePracticePreset: (preset: PracticeMoodPreset) => void;
  walletAddress: string | null;
  onOpenConnect: () => void;
  onDisconnect: () => void;
  onOpenSolanaPay: () => void;
  onGetDevUsdc: () => void;
  tokenPrices: Record<string, number>;
  tokenReserves: Record<string, number>;
}

function formatUsdCompact(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
}

export function SettingsSheet({
  open,
  onClose,
  amountUsd,
  onChangeAmount,
  selectedMint,
  onChangeMint,
  courage,
  onChangeCourage,
  motionPreference,
  onChangeMotion,
  practiceMode,
  onTogglePracticeMode,
  practicePreset,
  onChangePracticePreset,
  walletAddress,
  onOpenConnect,
  onDisconnect,
  onOpenSolanaPay,
  onGetDevUsdc,
  tokenPrices,
  tokenReserves,
}: SettingsSheetProps) {
  if (!open) return null;

  const selectedToken = ALLOWED_TOKENS.find((t) => t.mint === selectedMint) ?? ALLOWED_TOKENS[0];
  const selectedReserve = tokenReserves[selectedToken.mint];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="anim-sheet-enter sheet-scroll w-full sm:max-w-[420px] max-h-[92dvh] sm:max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#151C24] border-t sm:border border-white/10 px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6 shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 sm:hidden" aria-hidden="true" />
        <div className="sticky top-0 z-10 -mx-5 px-5 sm:mx-0 sm:px-0 pb-3 mb-2 bg-[#151C24]/95 backdrop-blur-sm flex items-center justify-between gap-4">
          <h2 id="settings-title" className="font-display text-xl font-bold text-white">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#9AA7B0] hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 sm:space-y-6">
          {/* Amount chips */}
          <div>
            <p className="text-sm font-medium text-white mb-2.5">Amount per test swap (devUSDC)</p>
            <div className="grid grid-cols-4 gap-2">
              {ALLOWED_AMOUNTS_USD.map((amt) => {
                const active = amt === amountUsd;
                return (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => onChangeAmount(amt)}
                    aria-pressed={active}
                    className={`min-h-[48px] rounded-xl font-display font-semibold text-sm sm:text-base tabular-figures transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00] ${
                      active
                        ? 'bg-[#4BCC00] text-[#0D1217]'
                        : 'bg-[#0D1217] text-white border border-white/10 hover:border-white/25'
                    }`}
                  >
                    ${amt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Token picker */}
          <div>
            <p className="text-sm font-medium text-white mb-2.5">Token to buy</p>
            <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2">
              {ALLOWED_TOKENS.map((tok) => {
                const active = tok.mint === selectedMint;
                const livePrice = tokenPrices[tok.mint];
                return (
                  <button
                    key={tok.mint}
                    type="button"
                    onClick={() => onChangeMint(tok.mint)}
                    aria-pressed={active}
                    className={`min-h-[52px] rounded-xl px-3.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00] ${
                      active
                        ? 'bg-[#4BCC00] text-[#0D1217]'
                        : 'bg-[#0D1217] text-white border border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-base">{tok.symbol}</span>
                      {livePrice ? (
                        <span
                          className={`text-xs tabular-figures ${
                            active ? 'text-[#0D1217]/80 font-semibold' : 'text-[#9AA7B0]'
                          }`}
                        >
                          ${livePrice < 0.0001 ? livePrice.toFixed(6) : livePrice < 0.01 ? livePrice.toFixed(5) : livePrice.toFixed(2)}
                        </span>
                      ) : null}
                    </div>
                    <span
                      className={`block text-xs ${
                        active ? 'text-[#0D1217]/80' : 'text-[#9AA7B0]'
                      }`}
                    >
                      {tok.name}
                    </span>
                  </button>
                );
              })}
            </div>
            {!selectedToken.isNativeSol && typeof selectedReserve === 'number' && selectedReserve > 0 && (
              <p className="mt-2 text-xs text-[#9AA7B0]">
                Pool liquidity: {formatUsdCompact(selectedReserve)} on Solana ·{' '}
                {selectedReserve >= 250_000 ? 'Healthy depth for small buys' : 'Thin pool — check quote'}
              </p>
            )}
          </div>

          {/* Courage selector */}
          <div>
            <p className="text-sm font-medium text-white mb-2.5">Courage</p>
            <div className="grid gap-2">
              <button
                type="button"
                onClick={() => onChangeCourage(30)}
                aria-pressed={courage === 30}
                className={`min-h-[48px] rounded-xl px-4 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00] ${
                  courage === 30
                    ? 'bg-[#4BCC00] text-[#0D1217]'
                    : 'bg-[#0D1217] text-white border border-white/10 hover:border-white/25'
                }`}
              >
                <span className="block font-semibold text-sm">Only when everyone&apos;s scared</span>
                <span
                  className={`block text-xs ${
                    courage === 30 ? 'text-[#0D1217]/80' : 'text-[#9AA7B0]'
                  }`}
                >
                  Unlocks at Fear &amp; Greed 30 or below
                </span>
              </button>
              <button
                type="button"
                onClick={() => onChangeCourage(45)}
                aria-pressed={courage === 45}
                className={`min-h-[48px] rounded-xl px-4 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00] ${
                  courage === 45
                    ? 'bg-[#4BCC00] text-[#0D1217]'
                    : 'bg-[#0D1217] text-white border border-white/10 hover:border-white/25'
                }`}
              >
                <span className="block font-semibold text-sm">Whenever people are nervous</span>
                <span
                  className={`block text-xs ${
                    courage === 45 ? 'text-[#0D1217]/80' : 'text-[#9AA7B0]'
                  }`}
                >
                  Unlocks at Fear &amp; Greed 45 or below
                </span>
              </button>
            </div>
          </div>

          {/* Practice mode */}
          <div className="rounded-2xl bg-[#0D1217] border border-white/10 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-white">Practice mode</p>
                <p className="text-xs text-[#9AA7B0]">
                  Try the flow safely with simulated moods. Nothing is spent.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={practiceMode}
                aria-label="Toggle Practice mode"
                onClick={() => onTogglePracticeMode(!practiceMode)}
                className={`min-h-[44px] min-w-[56px] px-4 rounded-xl font-semibold text-sm shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00] ${
                  practiceMode
                    ? 'bg-[#FFC24B] text-[#0D1217]'
                    : 'bg-[#1B242E] text-white border border-white/10'
                }`}
              >
                {practiceMode ? 'On' : 'Off'}
              </button>
            </div>

            {practiceMode && (
              <div className="mt-3 pt-3 border-t border-white/10">
                <p className="text-xs text-[#9AA7B0] mb-2">Simulated market mood</p>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(PRACTICE_MOOD_PRESETS) as PracticeMoodPreset[]).map((key) => {
                    const preset = PRACTICE_MOOD_PRESETS[key];
                    const active = practicePreset === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => onChangePracticePreset(key)}
                        aria-pressed={active}
                        className={`min-h-[44px] rounded-xl px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00] ${
                          active
                            ? 'bg-[#FFC24B] text-[#0D1217]'
                            : 'bg-[#151C24] text-white border border-white/10'
                        }`}
                      >
                        {preset.label} ({preset.value})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Motion toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-white">Motion</p>
              <p className="text-xs text-[#9AA7B0]">Honours device Reduced Motion setting</p>
            </div>
            <div className="flex gap-1.5 bg-[#0D1217] p-1 rounded-xl border border-white/10 shrink-0">
              {(['auto', 'reduced'] as const).map((opt) => {
                const active = motionPreference === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => onChangeMotion(opt)}
                    aria-pressed={active}
                    className={`min-h-[44px] px-3.5 rounded-lg text-xs font-semibold capitalize transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00] ${
                      active ? 'bg-[#4BCC00] text-[#0D1217]' : 'text-[#9AA7B0] hover:text-white'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Wallet & Phone QR */}
          <div className="pt-4 border-t border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-[#9AA7B0]">Wallet</p>
                <p className="text-sm font-medium text-white tabular-figures">
                  {walletAddress
                    ? `${walletAddress.slice(0, 6)}…${walletAddress.slice(-6)}`
                    : 'Not connected'}
                </p>
              </div>
              {walletAddress ? (
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="min-h-[44px] px-4 rounded-xl bg-white/5 hover:bg-white/10 text-sm font-medium text-white transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenConnect}
                  className="min-h-[44px] px-4 rounded-xl bg-[#4BCC00] text-[#0D1217] text-sm font-display font-semibold transition-all hover:brightness-105 focus-visible:outline-2 focus-visible:outline-white"
                >
                  Connect
                </button>
              )}
            </div>

            {walletAddress && (
              <div className="rounded-2xl bg-[#0D1217] border border-[#4BCC00]/20 p-3.5 space-y-2">
                <div>
                  <p className="text-sm font-medium text-white">Need devUSDC for a test buy?</p>
                  <p className="mt-1 text-xs text-[#9AA7B0]">
                    Swap 0.25 Devnet SOL through Orca to get test devUSDC. You will approve this separate wallet transaction.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onGetDevUsdc}
                  className="w-full min-h-[44px] rounded-xl bg-[#4BCC00] text-[#0D1217] font-display font-semibold text-sm hover:brightness-105 transition-colors focus-visible:outline-2 focus-visible:outline-white"
                >
                  Get test devUSDC
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenSolanaPay}
              className="w-full min-h-[48px] rounded-xl bg-[#0D1217] border border-white/10 hover:border-white/25 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
            >
              <QrCode className="h-4 w-4 text-[#4BCC00]" />
              <span>Buy from your phone (Solana Pay QR)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
