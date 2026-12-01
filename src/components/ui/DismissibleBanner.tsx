import type { ReactNode } from 'react';
import { X } from 'lucide-react';

type BannerTone = 'slate' | 'emerald' | 'amber' | 'rose';

const BANNER_TONES: Record<BannerTone, { box: string; closeBtn: string }> = {
  slate: {
    box: 'bg-slate-100 border-slate-200 text-slate-700',
    closeBtn: 'text-slate-500 hover:text-slate-800',
  },
  emerald: {
    box: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    closeBtn: 'text-emerald-600 hover:text-emerald-800',
  },
  amber: {
    box: 'bg-amber-50 border-amber-200 text-amber-800',
    closeBtn: 'text-amber-600 hover:text-amber-900',
  },
  rose: {
    box: 'bg-rose-50 border-rose-200 text-rose-700',
    closeBtn: 'text-rose-500 hover:text-rose-800',
  },
};

interface DismissibleBannerProps {
  message: ReactNode;
  onDismiss?: () => void;
  tone?: BannerTone;
  className?: string;
}

/**
 * Thanh thông báo trạng thái gọn nhẹ, có nút tắt nhanh.
 */
export function DismissibleBanner({
  message,
  onDismiss,
  tone = 'slate',
  className = '',
}: DismissibleBannerProps) {
  const palette = BANNER_TONES[tone];
  return (
    <div
      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold flex items-center justify-between gap-2 ${palette.box} ${className}`}
    >
      <span className="min-w-0 flex-1">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className={`shrink-0 ${palette.closeBtn}`}
          aria-label="Đóng thông báo"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}
