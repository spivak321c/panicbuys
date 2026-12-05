import { useEffect, useRef, useState } from 'react';
import { Check, Download, Share2, X } from 'lucide-react';
import { SENTIMENT_META, type CoinGeckoSentiment } from '../lib/mood.ts';

export interface BuyResultData {
  isPractice: boolean;
  signature: string;
  ts: number;
  index: number;
  sentiment: CoinGeckoSentiment;
  symbol: string;
  amountUsd: number;
  qty: string;
  price: number;
  gasless: boolean;
}

interface ResultCardModalProps {
  result: BuyResultData | null;
  onClose: () => void;
}

function renderResultCanvas(canvas: HTMLCanvasElement, result: BuyResultData) {
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const meta = SENTIMENT_META[result.sentiment];

  // Moon Night background
  ctx.fillStyle = '#0D1217';
  ctx.fillRect(0, 0, 1200, 630);

  // Ambient glow behind mood ring
  const glow = ctx.createRadialGradient(260, 315, 20, 260, 315, 230);
  glow.addColorStop(0, `${meta.accentHex}38`);
  glow.addColorStop(1, '#0D121700');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 560, 630);

  // Mood ring
  ctx.beginPath();
  ctx.arc(260, 315, 138, 0, Math.PI * 2);
  ctx.strokeStyle = meta.accentHex;
  ctx.lineWidth = 8;
  ctx.stroke();

  // Mood number (white, tabular)
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 120px Fredoka, Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(result.index), 260, 304);

  ctx.fillStyle = '#9AA7B0';
  ctx.font = '500 22px Inter, sans-serif';
  ctx.fillText(meta.label, 260, 388);

  // Right column details
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#4BCC00';
  ctx.font = '700 26px Fredoka, Inter, sans-serif';
  ctx.fillText(
    result.isPractice ? 'PANIC BUTTON · PRACTICE' : 'PANIC BUTTON · DEVNET SWAP',
    520,
    136,
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 72px Fredoka, Inter, sans-serif';
  ctx.fillText(`${result.qty} ${result.symbol}`, 520, 234);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 28px Inter, sans-serif';
  const priceStr = result.price > 0 ? `$${result.price < 0.01 ? result.price.toFixed(6) : result.price.toFixed(2)}` : 'No USD value · test token';
  ctx.fillText(`Swapped ${result.amountUsd} devUSDC · ${priceStr}`, 520, 294);

  ctx.fillStyle = '#9AA7B0';
  ctx.font = '400 22px Inter, sans-serif';
  const dateText = new Date(result.ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  ctx.fillText(
    `${dateText} · ${result.gasless ? 'Network fee paid by Panic Button' : 'Paid in Devnet SOL'}`,
    520,
    352,
  );

  // Divider
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(520, 424);
  ctx.lineTo(1120, 424);
  ctx.stroke();

  // Attribution footer
  ctx.fillStyle = '#9AA7B0';
  ctx.font = '500 22px Inter, sans-serif';
  ctx.fillText('Solana Devnet · Test tokens have no real-world value', 520, 480);

  if (!result.isPractice && result.signature) {
    ctx.fillStyle = '#64748B';
    ctx.font = '400 18px Inter, sans-serif';
    ctx.fillText(`Devnet tx: ${result.signature.slice(0, 18)}…${result.signature.slice(-14)}`, 520, 520);
  }
}

export function ResultCardModal({ result, onClose }: ResultCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (result && canvasRef.current) {
      renderResultCanvas(canvasRef.current, result);
    }
  }, [result]);

  if (!result) return null;

  const meta = SENTIMENT_META[result.sentiment];
  const dateFormatted = new Date(result.ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  const handleDownload = () => {
    if (!canvasRef.current || result.isPractice) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `panic-button-${result.symbol.toLowerCase()}-${result.index}.png`;
    a.click();
    setShareFeedback('Card image saved.');
  };

  const handleShare = async () => {
    if (!canvasRef.current || result.isPractice) return;

    const shareUrl = `${window.location.origin}/r/${result.signature}`;
    const shareText = `I tested Panic Button on Solana Devnet: ${result.amountUsd} devUSDC → ${result.qty} ${result.symbol}. Test tokens only.`;

    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvasRef.current?.toBlob((b) => resolve(b), 'image/png'),
      );

      if (blob && typeof navigator !== 'undefined' && 'share' in navigator) {
        const file = new File([blob], `panic-button-${result.symbol.toLowerCase()}.png`, {
          type: 'image/png',
        });
        const nav = navigator as Navigator & {
          canShare?: (data: ShareData) => boolean;
        };
        if (nav.canShare?.({ files: [file] })) {
          await navigator.share({
            title: 'Panic Button',
            text: shareText,
            url: shareUrl,
            files: [file],
          });
          setShareFeedback('Shared!');
          return;
        }
      }
    } catch {
      // User dismissed native share or browser blocked files; fall back to download + X intent.
    }

    handleDownload();
    const xUrl = new URL('https://twitter.com/intent/tweet');
    xUrl.searchParams.set('text', `${shareText}\n${shareUrl}`);
    window.open(xUrl.toString(), '_blank', 'noopener,noreferrer');
  };

  const formattedPrice =
    result.price > 0
      ? `$${result.price < 0.01 ? result.price.toFixed(6) : result.price.toFixed(2)}`
      : 'No USD value (test token)';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="result-card-title"
    >
      <div className="anim-sheet-enter sheet-scroll w-full sm:max-w-[420px] max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#151C24] border-t sm:border border-white/10 px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6 shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#4BCC00] text-[#0D1217]">
              <Check className="h-4 w-4" strokeWidth={2.75} />
            </span>
            <h2 id="result-card-title" className="font-display text-lg sm:text-xl font-bold text-white leading-tight">
              {result.isPractice ? 'Practice — nothing was bought' : 'Devnet swap confirmed'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close result card"
            className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-full text-[#9AA7B0] hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Visual Receipt Card */}
        <div className="rounded-2xl bg-[#0D1217] border border-white/10 p-4 sm:p-5">
          {result.isPractice && (
            <p className="mb-3 text-xs font-semibold tracking-wide text-[#FFC24B]">
              PRACTICE WALKTHROUGH · NO REAL FUNDS USED
            </p>
          )}

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-[#9AA7B0]">You received</p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-figures whitespace-nowrap mt-0.5">
                {result.qty} {result.symbol}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-xs text-[#9AA7B0]">{result.isPractice ? 'Practice mood' : 'Network'}</p>
              <p className="font-display text-2xl font-bold text-white tabular-figures mt-0.5">
                {result.isPractice ? result.index : 'DEVNET'}
              </p>
              <p className="text-xs text-[#9AA7B0]">{result.isPractice ? meta.label : 'Test-only cluster'}</p>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-white/10 grid grid-cols-2 gap-3 text-sm">
            <div className="min-w-0">
              <p className="text-xs text-[#9AA7B0]">Swapped</p>
              <p className="font-medium text-white tabular-figures">{result.amountUsd} devUSDC</p>
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#9AA7B0]">USD value</p>
              <p className="font-medium text-white tabular-figures">{formattedPrice}</p>
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#9AA7B0]">Time</p>
              <p className="font-medium text-white">{dateFormatted}</p>
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#9AA7B0]">Network fee</p>
              <p className="font-medium text-white">{result.gasless ? '$0 (on us)' : 'Paid in Devnet SOL'}</p>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9AA7B0]">
            <a
              href="https://www.coingecko.com/en/api/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-white underline decoration-white/25 underline-offset-2"
            >
              Solana Devnet · Test tokens only
            </a>
            {!result.isPractice && result.signature && (
              <a
                href={`https://explorer.solana.com/tx/${result.signature}?cluster=devnet`}
                target="_blank"
                rel="noreferrer"
                className="text-[#4BCC00] hover:underline font-medium"
              >
                View on Devnet Explorer
              </a>
            )}
          </div>
        </div>

        {/* Hidden 1200x630 canvas used to export crisp PNG */}
        <canvas ref={canvasRef} className="hidden" data-testid="result-share-canvas" />

        {shareFeedback && (
          <p className="mt-3 text-center text-xs text-[#4BCC00]" role="status">
            {shareFeedback}
          </p>
        )}

        <div className="mt-5 flex flex-col gap-2.5">
          {!result.isPractice ? (
            <div className="flex flex-col min-[380px]:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleShare}
                className="flex-1 min-h-[48px] rounded-2xl bg-[#4BCC00] text-[#0D1217] font-display font-semibold text-base flex items-center justify-center gap-2 hover:brightness-105 active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-white"
              >
                <Share2 className="h-4 w-4" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                aria-label="Download card PNG"
                className="min-h-[48px] px-4 rounded-2xl bg-[#1B242E] text-white border border-white/10 font-medium text-sm flex items-center justify-center gap-2 hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
              >
                <Download className="h-4 w-4" />
                <span>Download card</span>
              </button>
            </div>
          ) : (
            <p className="text-center text-xs text-[#9AA7B0]">
              Practice results stay local and cannot be shared as real buys.
            </p>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] rounded-2xl bg-white/5 hover:bg-white/10 text-white font-display font-semibold text-base transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
