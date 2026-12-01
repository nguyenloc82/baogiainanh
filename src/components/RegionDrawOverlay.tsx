import { useRef, useState } from 'react';
import { clampNumber } from '../core/imageUtils';
import type { PhotoboothSlotRect } from '../types';

interface RegionDrawOverlayProps {
  active: boolean;
  label?: string;
  accent?: 'emerald' | 'sky' | 'pink';
  onComplete: (rect: PhotoboothSlotRect) => void;
}

const ACCENT_STYLES = {
  emerald: 'border-emerald-500 bg-emerald-400/25 text-emerald-950',
  sky: 'border-sky-500 bg-sky-400/25 text-sky-950',
  pink: 'border-pink-500 bg-pink-400/25 text-pink-950',
};

/**
 * Lớp phủ cho phép người dùng kéo chuột khoanh trực tiếp 1 vùng chữ nhật chuẩn hóa [0..1]
 * trên ảnh Frame để AI nhận diện đúng các ô ảnh.
 */
export function RegionDrawOverlay({
  active,
  label = 'Vùng AI quét',
  accent = 'emerald',
  onComplete,
}: RegionDrawOverlayProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const [dragRect, setDragRect] = useState<PhotoboothSlotRect | null>(null);

  if (!active) return null;

  const toNormPoint = (clientX: number, clientY: number) => {
    const el = overlayRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = clampNumber((clientX - rect.left) / Math.max(1, rect.width), 0, 1, 0);
    const y = clampNumber((clientY - rect.top) / Math.max(1, rect.height), 0, 1, 0);
    return { x, y };
  };

  const buildRect = (
    a: { x: number; y: number },
    b: { x: number; y: number }
  ): PhotoboothSlotRect => {
    const x0 = Math.min(a.x, b.x);
    const y0 = Math.min(a.y, b.y);
    const x1 = Math.max(a.x, b.x);
    const y1 = Math.max(a.y, b.y);
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  };

  return (
    <div
      ref={overlayRef}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const pt = toNormPoint(e.clientX, e.clientY);
        startRef.current = pt;
        setDragRect({ x: pt.x, y: pt.y, width: 0, height: 0 });
      }}
      onPointerMove={(e) => {
        if (!startRef.current) return;
        const pt = toNormPoint(e.clientX, e.clientY);
        setDragRect(buildRect(startRef.current, pt));
      }}
      onPointerUp={(e) => {
        if (!startRef.current) return;
        const pt = toNormPoint(e.clientX, e.clientY);
        const finalRect = buildRect(startRef.current, pt);
        startRef.current = null;
        setDragRect(null);
        if (finalRect.width >= 0.025 && finalRect.height >= 0.025) {
          onComplete(finalRect);
        }
      }}
      onPointerCancel={() => {
        startRef.current = null;
        setDragRect(null);
      }}
      className="absolute inset-0 z-30 cursor-crosshair select-none touch-none bg-slate-900/10"
      title="Kéo chuột để khoanh vùng cho AI nhận diện"
    >
      {dragRect && dragRect.width > 0.005 && dragRect.height > 0.005 && (
        <div
          style={{
            left: `${dragRect.x * 100}%`,
            top: `${dragRect.y * 100}%`,
            width: `${dragRect.width * 100}%`,
            height: `${dragRect.height * 100}%`,
          }}
          className={`absolute border-2 border-dashed flex items-center justify-center text-[10px] font-bold pointer-events-none ${ACCENT_STYLES[accent]}`}
        >
          <span className="px-1.5 py-0.5 rounded bg-white/90 shadow-sm">
            {label}
          </span>
        </div>
      )}
    </div>
  );
}
