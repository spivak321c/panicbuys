import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import QRCode from 'qrcode';
import { ALLOWED_TOKENS, type AllowedAmountUsd } from '../lib/tokens.ts';
import type { CourageLevel } from '../lib/mood.ts';

interface SolanaPayModalProps {
  open: boolean;
  onClose: () => void;
  amountUsd: AllowedAmountUsd;
  mint: string;
  courage: CourageLevel;
}

export function SolanaPayModal({
  open,
  onClose,
  amountUsd,
  mint,
  courage,
}: SolanaPayModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const token = ALLOWED_TOKENS.find((t) => t.mint === mint) ?? ALLOWED_TOKENS[0];

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const requestUrl = `${origin}/api/pay/panic?amount=${amountUsd}&mint=${encodeURIComponent(mint)}&courage=${courage}`;
  const solanaPayUri = `solana:${encodeURIComponent(requestUrl)}`;

  useEffect(() => {
    if (!open || !origin) return;
    QRCode.toDataURL(solanaPayUri, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0D1217',
        light: '#FFFFFF',
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [open, origin, solanaPayUri]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="solana-pay-title"
    >
      <div className="anim-sheet-enter w-full max-w-[400px] rounded-3xl bg-[#151C24] border border-white/10 p-6 shadow-2xl text-center">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h2 id="solana-pay-title" className="font-display text-xl font-bold text-white">
            Buy from your phone
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR dialog"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#9AA7B0] hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="text-sm text-[#9AA7B0] mb-5">
          Scan with Phantom or Solflare on your phone to buy ${amountUsd} of {token.symbol}.
        </p>

        <div className="mx-auto inline-flex items-center justify-center rounded-2xl bg-white p-3">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`Solana Pay QR to buy $${amountUsd} of ${token.symbol}`}
              className="h-56 w-56"
            />
          ) : (
            <div className="h-56 w-56 flex items-center justify-center text-sm text-[#0D1217]">
              Generating QR…
            </div>
          )}
        </div>

        <div className="mt-5">
          <a
            href={solanaPayUri}
            className="w-full min-h-[48px] rounded-2xl bg-[#4BCC00] text-[#0D1217] font-display font-semibold text-base flex items-center justify-center"
          >
            Open in mobile wallet
          </a>
        </div>
      </div>
    </div>
  );
}
