import { X } from 'lucide-react';
import { countDipsThisMonth, type PanicBuyRecord } from '../lib/history.ts';
import { SENTIMENT_META } from '../lib/mood.ts';
import type { BuyResultData } from './ResultCardModal.tsx';

interface HistorySheetProps {
  open: boolean;
  onClose: () => void;
  records: PanicBuyRecord[];
  onSelectRecord: (result: BuyResultData) => void;
}

export function HistorySheet({
  open,
  onClose,
  records,
  onSelectRecord,
}: HistorySheetProps) {
  if (!open) return null;

  const monthlyCount = countDipsThisMonth(records);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-title"
    >
      <div className="anim-sheet-enter w-full max-w-[420px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-[#151C24] border border-white/10 p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-4 mb-2">
          <h2 id="history-title" className="font-display text-xl font-bold text-white">
            Your dip history
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#9AA7B0] hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="text-sm text-[#9AA7B0] mb-5 tabular-figures">
          {monthlyCount === 1
            ? '1 dip bought this month'
            : `${monthlyCount} dips bought this month`}
        </p>

        {records.length === 0 ? (
          <div className="rounded-2xl bg-[#0D1217] border border-white/10 p-6 text-center">
            <p className="text-sm font-medium text-white">No real dips bought yet</p>
            <p className="mt-1 text-xs text-[#9AA7B0]">
              When the market gets scared and you press Panic Buy, your confirmed receipts appear here.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-white/10">
            {records.map((rec) => {
              const dateLabel = new Date(rec.ts).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
              });
              const moodLabel = SENTIMENT_META[rec.sentiment]?.label ?? 'Scared';
              return (
                <li key={rec.signature} className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-display font-semibold text-base text-white tabular-figures">
                      {rec.qty} {rec.symbol}
                    </p>
                    <p className="text-xs text-[#9AA7B0] tabular-figures">
                      ${rec.amountUsd} USDC · Mood {rec.index} ({moodLabel}) · {dateLabel}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectRecord({
                          isPractice: false,
                          signature: rec.signature,
                          ts: rec.ts,
                          index: rec.index,
                          sentiment: rec.sentiment,
                          symbol: rec.symbol,
                          amountUsd: rec.amountUsd,
                          qty: rec.qty,
                          price: rec.price,
                          gasless: true,
                        })
                      }
                      className="min-h-[40px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-white transition-colors focus-visible:outline-2 focus-visible:outline-[#4BCC00]"
                    >
                      Card
                    </button>
                    <a
                      href={`https://solscan.io/tx/${rec.signature}`}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[40px] px-2.5 flex items-center text-xs font-medium text-[#4BCC00] hover:underline"
                    >
                      Tx
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
