import { getSlotCssShapeStyle } from '../core/photoboothRenderer';
import type { PhotoboothSlotRect } from '../types';

interface FrameSlotOverlayPreviewProps {
  slots: PhotoboothSlotRect[];
  labelMode?: 'numbered' | 'photo' | 'short';
  tone?: 'emerald' | 'pink' | 'amber';
  size?: 'xs' | 'sm' | 'md';
}

const OVERLAY_TONE_CLASSES = {
  emerald: 'border-emerald-500 bg-emerald-400/20 text-emerald-950',
  pink: 'border-pink-500 bg-pink-400/20 text-pink-900',
  amber: 'border-amber-500 bg-amber-300/20 text-amber-950',
} as const;

const SIZE_CLASSES = {
  xs: { border: 'border', text: 'text-[9px]', tag: 'px-1 rounded bg-white/80' },
  sm: {
    border: 'border-2',
    text: 'text-[10px]',
    tag: 'px-1 py-0.5 rounded bg-white/85 shadow-sm',
  },
  md: {
    border: 'border-2',
    text: 'text-xs',
    tag: 'px-1.5 py-0.5 rounded bg-white/90 shadow-sm',
  },
} as const;

/**
 * Lớp hiển thị các ô ảnh đè lên hình Frame xem trước, giữ đúng bo góc / hình tròn.
 */
export function FrameSlotOverlayPreview({
  slots,
  labelMode = 'numbered',
  tone = 'emerald',
  size = 'sm',
}: FrameSlotOverlayPreviewProps) {
  const toneCls = OVERLAY_TONE_CLASSES[tone];
  const sizeCls = SIZE_CLASSES[size];

  return (
    <>
      {slots.map((slot, idx) => {
        const label =
          labelMode === 'numbered'
            ? `Ô ${idx + 1}`
            : labelMode === 'photo'
            ? 'Ô ảnh'
            : 'Ảnh';
        return (
          <div
            key={idx}
            style={{
              left: `${slot.x * 100}%`,
              top: `${slot.y * 100}%`,
              width: `${slot.width * 100}%`,
              height: `${slot.height * 100}%`,
              ...getSlotCssShapeStyle(slot.shape, slot.borderRadius),
            }}
            className={`absolute ${sizeCls.border} border-dashed flex items-center justify-center ${sizeCls.text} font-bold pointer-events-none ${toneCls}`}
          >
            <span className={sizeCls.tag}>{label}</span>
          </div>
        );
      })}
    </>
  );
}
