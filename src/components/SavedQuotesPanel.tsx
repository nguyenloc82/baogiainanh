import { useState } from 'react';
import { Check, Copy, Database, Trash2 } from 'lucide-react';
import { formatVnd } from '../core/pricingEngine';
import type { SavedQuoteRecord } from '../types';

interface SavedQuotesPanelProps {
  quotes: SavedQuoteRecord[];
  onDeleteQuote: (id: string) => Promise<void>;
}

export function SavedQuotesPanel({
  quotes,
  onDeleteQuote,
}: SavedQuotesPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (quotes.length === 0) {
    return null;
  }

  const handleCopy = async (record: SavedQuoteRecord) => {
    try {
      await navigator.clipboard.writeText(record.quoteMessage);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = record.quoteMessage;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedId(record.id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <section className="max-w-4xl mx-auto w-full bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
          <Database className="w-3.5 h-3.5 text-sky-600" />
          Lịch sử báo giá đã lưu ({quotes.length})
        </h3>
        <span className="text-[11px] text-slate-400">
          Đồng bộ realtime Firebase
        </span>
      </div>

      <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
        {quotes.map((item) => {
          const timeStr = new Date(item.createdAt).toLocaleString('vi-VN', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          });
          return (
            <div
              key={item.id}
              className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-900 truncate">
                  {item.customerName || 'Khách lẻ'}{' '}
                  <span className="font-normal text-slate-400">· {timeStr}</span>
                </div>
                <div className="text-[11px] text-slate-600">
                  {item.materialName} · {item.sizeLabel} · {item.totalPhotos} ảnh ·{' '}
                  <strong className="text-sky-700">
                    {formatVnd(item.retailPriceVnd)}
                  </strong>{' '}
                  <span className="text-orange-700">
                    (Shopee {formatVnd(item.shopeePriceVnd)})
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopy(item)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700"
                >
                  {copiedId === item.id ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      Đã copy
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteQuote(item.id)}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                  title="Xóa báo giá này"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
