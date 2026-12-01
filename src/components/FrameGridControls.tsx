import type { PhotoboothSlotArea } from '../types';
import { NumberField } from './ui/NumberField';

interface FrameGridControlsProps {
  widthMm: number;
  heightMm: number;
  rows: number;
  cols: number;
  punchSlotsOnOpaqueFrame: boolean;
  slotArea: PhotoboothSlotArea;
  hasDetectedCustomSlots: boolean;
  onChange: (patch: {
    widthMm?: number;
    heightMm?: number;
    rows?: number;
    cols?: number;
    punchSlotsOnOpaqueFrame?: boolean;
    slotArea?: PhotoboothSlotArea;
  }) => void;
}

const SLOT_AREA_SLIDERS = [
  ['top', 'Lề trên (tiêu đề)', 0, 0.45],
  ['bottom', 'Lề dưới (chân trang)', 0, 0.45],
  ['left', 'Lề trái', 0, 0.25],
  ['right', 'Lề phải', 0, 0.25],
  ['gapX', 'Khoảng cách ngang', 0, 0.2],
  ['gapY', 'Khoảng cách dọc', 0, 0.2],
] as const;

/**
 * Bộ điều khiển thông số lưới & kích thước của 1 Frame Photobooth.
 */
export function FrameGridControls({
  widthMm,
  heightMm,
  rows,
  cols,
  punchSlotsOnOpaqueFrame,
  slotArea,
  hasDetectedCustomSlots,
  onChange,
}: FrameGridControlsProps) {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="space-y-2 text-[11px]">
      <div className="grid grid-cols-2 gap-1.5">
        <NumberField
          label="Rộng frame (mm)"
          min={20}
          max={300}
          fallback={20}
          value={widthMm}
          onChangeValue={(v) => onChange({ widthMm: v })}
        />
        <NumberField
          label="Cao frame (mm)"
          min={20}
          max={300}
          fallback={20}
          value={heightMm}
          onChangeValue={(v) => onChange({ heightMm: v })}
        />
      </div>

      <div>
        <div className="px-2 py-1.5 rounded-lg bg-pink-50 border border-pink-200 text-[10px] font-semibold text-pink-800">
          Thứ tự lớp: Frame luôn ở lớp trên cùng · Ảnh ở lớp dưới
        </div>
        <label className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={punchSlotsOnOpaqueFrame}
            onChange={(e) =>
              onChange({ punchSlotsOnOpaqueFrame: e.target.checked })
            }
            className="accent-sky-600"
          />
          Tự đục ô trong suốt (khi Frame có nền ô sẵn)
        </label>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <NumberField
          label="Số hàng ô ảnh"
          min={1}
          max={8}
          fallback={1}
          round
          value={rows}
          onChangeValue={(v) => onChange({ rows: v })}
        />
        <NumberField
          label="Số cột ô ảnh"
          min={1}
          max={8}
          fallback={1}
          round
          value={cols}
          onChangeValue={(v) => onChange({ cols: v })}
        />
      </div>

      {hasDetectedCustomSlots && (
        <div className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-1">
          Đang dùng tọa độ các ô đã tự động khoanh &amp; khóa. Kéo thanh bên dưới nếu muốn chia lại lưới {rows}×{cols}.
        </div>
      )}

      <div className="space-y-1 pt-1 border-t border-pink-200/70">
        {SLOT_AREA_SLIDERS.map(([key, label, min, max]) => (
          <label key={key} className="flex items-center gap-2">
            <span className="w-28 shrink-0 text-[10px] text-slate-600">{label}</span>
            <input
              type="range"
              min={min}
              max={max}
              step={0.01}
              value={slotArea[key]}
              onChange={(e) =>
                onChange({
                  slotArea: {
                    ...slotArea,
                    [key]: Number(e.target.value),
                  },
                })
              }
              className="flex-1 accent-sky-600 cursor-pointer"
            />
            <span className="w-8 text-right text-[10px] font-bold text-slate-700">
              {pct(slotArea[key])}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
