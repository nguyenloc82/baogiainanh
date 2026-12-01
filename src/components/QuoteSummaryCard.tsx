import { useState } from 'react';
import {
  BookmarkPlus,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
} from 'lucide-react';
import { parseClampedNumber } from '../core/imageUtils';
import { formatVnd } from '../core/pricingEngine';
import type { MaterialConfig, PricingSettings, QuoteResult } from '../types';

interface QuoteSummaryCardProps {
  material: MaterialConfig;
  quote: QuoteResult;
  settings: PricingSettings;
  onSettingsChange: (next: PricingSettings) => void;
  onSaveQuote?: (customerName: string) => Promise<void>;
}

export function QuoteSummaryCard({
  material,
  quote,
  settings,
  onSettingsChange,
  onSaveQuote,
}: QuoteSummaryCardProps) {
  const [copied, setCopied] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedDone, setSavedDone] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(quote.quoteMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback nếu trình duyệt chặn clipboard API
      const textarea = document.createElement('textarea');
      textarea.value = quote.quoteMessage;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const sheetSummary =
    quote.totalPhotos === 0
      ? 'Chưa có ảnh'
      : quote.remainderPhotos > 0
      ? `${quote.fullSheets} tờ nguyên + ${quote.remainderPhotos}/${quote.perSheet} tờ lẻ (${Math.round(
          quote.partialSheetRatio * 100
        )}%)`
      : `${quote.fullSheets} tờ nguyên (đủ 100%)`;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
            <Calculator className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Báo giá tự động ({material.shortName})
            </h3>
            <p className="text-xs text-slate-500">
              {quote.totalPhotos} ảnh · {sheetSummary}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Cấu hình giá vốn
            {showConfig ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            disabled={quote.totalPhotos === 0}
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Đã copy báo giá
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy báo giá gửi khách
              </>
            )}
          </button>
        </div>
      </div>

      {onSaveQuote && quote.totalPhotos > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            type="text"
            placeholder="Tên khách / ghi chú đơn (tùy chọn)..."
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            className="flex-1 min-w-[180px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs focus:bg-white focus:border-sky-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSaveQuote(customerName.trim());
                setCustomerName('');
                setSavedDone(true);
                window.setTimeout(() => setSavedDone(false), 2000);
              } finally {
                setSaving(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-sky-300 text-white text-xs font-bold transition-colors"
          >
            {savedDone ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Đã lưu lên Firebase
              </>
            ) : (
              <>
                <BookmarkPlus className="w-3.5 h-3.5" />
                {saving ? 'Đang lưu...' : 'Lưu báo giá'}
              </>
            )}
          </button>
        </div>
      )}

      {/* 3 chỉ số chính */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
          <div className="text-[11px] text-slate-500 font-medium">
            Giá vốn thực tế (giấy + mực)
          </div>
          <div className="text-base font-bold text-slate-900 mt-0.5">
            {formatVnd(quote.totalCostVnd)}
          </div>
          <div className="text-[11px] text-slate-500">
            {formatVnd(quote.sheetCostVnd)}/tờ × {quote.billedSheets} tờ
          </div>
        </div>

        <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2.5">
          <div className="text-[11px] text-sky-700 font-medium">
            Giá bán lẻ / Zalo (×{settings.retailMultiplier})
          </div>
          <div className="text-base font-bold text-sky-950 mt-0.5">
            {formatVnd(quote.retailPriceVnd)}
          </div>
          <div className="text-[11px] text-sky-700">
            Lãi gộp: +{formatVnd(quote.retailProfitVnd)}
          </div>
        </div>

        <div className="rounded-xl bg-orange-50 border border-orange-200 px-3 py-2.5">
          <div className="text-[11px] text-orange-700 font-medium">
            Giá đề xuất Shopee (+{settings.shopeeFeePct}% phí)
          </div>
          <div className="text-base font-bold text-orange-950 mt-0.5">
            {formatVnd(quote.shopeePriceVnd)}
          </div>
          <div className="text-[11px] text-orange-700">
            Thực nhận lãi: +{formatVnd(quote.shopeeNetProfitVnd)}
          </div>
        </div>
      </div>

      {showConfig && (
        <div className="pt-2 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          <label className="block">
            <span className="text-[11px] text-slate-500">Số tờ / xấp</span>
            <input
              type="number"
              min={1}
              max={500}
              value={settings.sheetsPerPack}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  sheetsPerPack: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1 font-medium"
            />
          </label>
          <label className="block">
            <span className="text-[11px] text-slate-500">Tiền mực/tờ (đ)</span>
            <input
              type="number"
              min={0}
              step={100}
              value={settings.inkCostPerSheetVnd}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  inkCostPerSheetVnd: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1 font-medium"
            />
          </label>
          <label className="block">
            <span className="text-[11px] text-slate-500">Hệ số bán lẻ</span>
            <input
              type="number"
              min={1}
              max={20}
              step={0.1}
              value={settings.retailMultiplier}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  retailMultiplier: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1 font-medium"
            />
          </label>
          <label className="block">
            <span className="text-[11px] text-slate-500">Phí Shopee (%)</span>
            <input
              type="number"
              min={0}
              max={45}
              step={1}
              value={settings.shopeeFeePct}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  shopeeFeePct: parseClampedNumber(e.target.value, 0, 45, 0),
                })
              }
              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1 font-medium"
            />
          </label>
          <label className="flex flex-col justify-between">
            <span className="text-[11px] text-slate-500">Tính tờ lẻ cuối</span>
            <select
              value={settings.chargePartialSheetExact ? 'exact' : 'ceil'}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  chargePartialSheetExact: e.target.value === 'exact',
                })
              }
              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1 font-medium bg-white"
            >
              <option value="exact">Theo % tờ lẻ</option>
              <option value="ceil">Làm tròn 1 tờ</option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
