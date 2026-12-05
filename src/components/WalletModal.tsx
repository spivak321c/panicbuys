import { useState } from 'react';
import { QrCode, Wallet, X } from 'lucide-react';
import { useConnect, useWallets } from '@solana/kit-plugin-wallet/react';
import { solanaClient } from '../solana/client.ts';

interface WalletModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSolanaPay: () => void;
}

export function WalletModal({ open, onClose, onOpenSolanaPay }: WalletModalProps) {
  const wallets = useWallets(solanaClient);
  const { dispatchAsync: connectWallet, isRunning } = useConnect(solanaClient);
  const [connectError, setConnectError] = useState<string | null>(null);

  if (!open) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.href : 'https://panicbutton.app';
  const encodedUrl = encodeURIComponent(currentUrl);
  const encodedRef = encodeURIComponent(
    typeof window !== 'undefined' ? window.location.origin : 'https://panicbutton.app',
  );

  const handleSelectWallet = async (wallet: (typeof wallets)[number]) => {
    setConnectError(null);
    try {
      await connectWallet(wallet);
      onClose();
    } catch {
      setConnectError('Connection was cancelled. Nothing was spent.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
    >
      <div className="anim-sheet-enter sheet-scroll w-full sm:max-w-[420px] max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#151C24] border-t sm:border border-white/10 px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6 shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 id="wallet-modal-title" className="font-display text-xl font-bold text-white">
            Connect wallet
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet dialog"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#9AA7B0] hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="text-sm text-[#9AA7B0] mb-4">
          Connect a wallet switched to Solana Devnet. You need devUSDC to swap and a little Devnet SOL for network fees.
        </p>

        {connectError && (
          <p className="mb-4 rounded-xl bg-[#FF5A4E]/15 border border-[#FF5A4E]/30 px-3.5 py-2.5 text-sm text-white">
            {connectError}
          </p>
        )}

        {wallets.length > 0 ? (
          <div className="space-y-2.5">
            {wallets.map((w) => (
              <button
                key={w.name}
                type="button"
                disabled={isRunning}
                onClick={() => handleSelectWallet(w)}
                className="w-full min-h-[52px] rounded-2xl bg-[#0D1217] border border-white/10 hover:border-[#4BCC00]/60 px-4 flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00] disabled:opacity-60"
              >
                <span className="flex items-center gap-3 min-w-0">
                  {w.icon ? (
                    <img
                      src={w.icon}
                      alt=""
                      className="h-6 w-6 rounded-md shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <Wallet className="h-5 w-5 text-[#4BCC00] shrink-0" />
                  )}
                  <span className="font-display font-semibold text-base text-white truncate">{w.name}</span>
                </span>
                <span className="text-xs font-medium text-[#4BCC00] shrink-0">Connect</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#0D1217] border border-white/10 p-4">
              <p className="text-sm font-medium text-white">Open this page in your wallet app</p>
              <p className="mt-1 text-xs text-[#9AA7B0]">
                No browser wallet was found here. Open this Devnet preview inside Phantom or Solflare, or use the mobile wallet options below.
              </p>
              <div className="mt-3 grid grid-cols-1 min-[340px]:grid-cols-2 gap-2">
                <a
                  href={`https://phantom.app/ul/browse/${encodedUrl}?ref=${encodedRef}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[48px] rounded-xl bg-[#4BCC00] text-[#0D1217] font-display font-semibold text-sm flex items-center justify-center"
                >
                  Open Phantom
                </a>
                <a
                  href={`https://solflare.com/ul/v1/browse/${encodedUrl}?ref=${encodedRef}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[48px] rounded-xl bg-white/10 text-white font-display font-semibold text-sm flex items-center justify-center hover:bg-white/15"
                >
                  Open Solflare
                </a>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSolanaPay();
          }}
          className="mt-4 w-full min-h-[48px] rounded-2xl bg-white/5 hover:bg-white/10 text-sm font-medium text-white flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
        >
          <QrCode className="h-4 w-4 text-[#4BCC00]" />
          <span>Buy from your phone (QR)</span>
        </button>
      </div>
    </div>
  );
}
