import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { assessPhotoDpi } from '../core/imageEnhancer';
import { drawStandardCellWithFrame } from '../core/photoboothRenderer';
import { drawCroppedImageToCanvas } from '../core/sheetPaginator';
import type {
  GridLayout,
  PhotoFitMode,
  PhotoItem,
  PhotoboothFrame,
} from '../types';

interface ImageAdjustModalProps {
  photo: PhotoItem;
  layout: GridLayout;
  fitMode: PhotoFitMode;
  innerPaddingMm: number;
  frameOverlay?: PhotoboothFrame;
  standardFrames?: PhotoboothFrame[];
  standardFrameEnabled?: boolean;
  onClose: () => void;
  onUpdate: (photoId: string, patch: Partial<PhotoItem>) => void;
  onEnhanceOne: (photoId: string) => Promise<void>;
  onDelete: (photoId: string) => void;
}

export function ImageAdjustModal({
  photo,
  layout,
  fitMode,
  innerPaddingMm,
  frameOverlay,
  standardFrames = [],
  standardFrameEnabled = false,
  onClose,
  onUpdate,
  onEnhanceOne,
  onDelete,
}: ImageAdjustModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  }>({ dragging: false, startX: 0, startY: 0, startPanX: 0, startPanY: 0 });

  const [isDragging, setIsDragging] = useState(false);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [loadedFrameImg, setLoadedFrameImg] = useState<HTMLImageElement | null>(
    null
  );
  const [draftPan, setDraftPan] = useState<{ panX: number; panY: number }>({
    panX: photo.panX,
    panY: photo.panY,
  });

  useEffect(() => {
    if (!dragStateRef.current.dragging) {
      setDraftPan({ panX: photo.panX, panY: photo.panY });
    }
  }, [photo.id, photo.panX, photo.panY]);

  const dpiInfo = assessPhotoDpi(
    photo,
    layout.cellWidthMm,
    layout.cellHeightMm,
    layout.rotated,
    { fitMode, innerPaddingMm }
  );

  // Tải & decode ảnh 1 lần theo activeUrl để kéo/zoom 60fps không bị chớp trắng
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) {
        setLoadedImg(img);
      }
    };
    img.src = photo.activeUrl;

    return () => {
      cancelled = true;
    };
  }, [photo.activeUrl]);

  useEffect(() => {
    const url = frameOverlay?.overlayImageUrl;
    if (!url) {
      setLoadedFrameImg(null);
      return;
    }
    let cancelled = false;
    const fImg = new Image();
    fImg.crossOrigin = 'anonymous';
    fImg.onload = () => {
      if (!cancelled) {
        setLoadedFrameImg(fImg);
      }
    };
    fImg.src = url;
    return () => {
      cancelled = true;
    };
  }, [frameOverlay?.overlayImageUrl]);

  // Vẽ đồng bộ từ ảnh đã decode sẵn trong bộ nhớ, chỉ thay đổi kích thước canvas khi tỷ lệ khung đổi
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedImg) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const aspect = layout.cellWidthMm / Math.max(1, layout.cellHeightMm);
    const maxW = 360;
    const maxH = 380;
    let cw = maxW;
    let ch = Math.round(cw / aspect);
    if (ch > maxH) {
      ch = maxH;
      cw = Math.round(ch * aspect);
    }

    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cw, ch);
    const padPx = innerPaddingMm * (cw / Math.max(1, layout.cellWidthMm));
    const draftPhoto = {
      panX: draftPan.panX,
      panY: draftPan.panY,
      zoom: photo.zoom,
      rotationDeg: photo.rotationDeg,
    };

    if (frameOverlay && loadedFrameImg) {
      drawStandardCellWithFrame(
        ctx,
        { x: 0, y: 0, width: cw, height: ch },
        loadedImg,
        draftPhoto,
        layout.rotated,
        {
          fitMode,
          innerPaddingPx: padPx,
          frame: frameOverlay,
          frameImg: loadedFrameImg,
        }
      );
    } else {
      drawCroppedImageToCanvas(
        ctx,
        loadedImg,
        { x: 0, y: 0, width: cw, height: ch },
        draftPhoto,
        layout.rotated,
        { fitMode, innerPaddingPx: padPx }
      );
    }
    if (padPx > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(padPx, padPx, cw - padPx * 2, ch - padPx * 2);
      ctx.restore();
    }
  }, [
    loadedImg,
    loadedFrameImg,
    frameOverlay,
    draftPan.panX,
    draftPan.panY,
    photo.zoom,
    photo.rotationDeg,
    layout.cellWidthMm,
    layout.cellHeightMm,
    layout.rotated,
    fitMode,
    innerPaddingMm,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: draftPan.panX,
      startPanY: draftPan.panY,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.dragging) return;
    const dx = (e.clientX - dragStateRef.current.startX) / 90;
    const dy = (e.clientY - dragStateRef.current.startY) / 90;
    const nextPanX = Math.max(-1, Math.min(1, dragStateRef.current.startPanX + dx));
    const nextPanY = Math.max(-1, Math.min(1, dragStateRef.current.startPanY + dy));
    setDraftPan({ panX: nextPanX, panY: nextPanY });
  };

  const handlePointerUp = () => {
    if (!dragStateRef.current.dragging) return;
    dragStateRef.current.dragging = false;
    setIsDragging(false);
    onUpdate(photo.id, { panX: draftPan.panX, panY: draftPan.panY });
  };

  const badgeStyles =
    dpiInfo.level === 'ok'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : dpiInfo.level === 'warning'
      ? 'bg-amber-100 text-amber-800 border-amber-200'
      : 'bg-rose-100 text-rose-800 border-rose-200';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50 shrink-0">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900 truncate">
              Căn khung & Làm nét ảnh: {photo.name}
            </h3>
            <p className="text-xs text-slate-500">
              Kích thước gốc: {photo.width} × {photo.height} px · Khung in: {layout.cellWidthMm} × {layout.cellHeightMm} mm
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_260px] gap-6 items-start">
          {/* Vùng kéo căn crop trực tiếp */}
          <div className="flex flex-col items-center gap-3 min-w-0">
            <div className="w-full bg-slate-100 border border-slate-200 rounded-xl p-4 flex items-center justify-center min-h-[280px] overflow-hidden">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`max-w-full h-auto rounded shadow-md border-2 border-sky-500 touch-none ${
                  isDragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
              />
            </div>
            <p className="text-[11px] text-slate-500 text-center">
              Giữ chuột và kéo trực tiếp trên ảnh để căn lại đầu/mặt không bị cắt lệch
            </p>
          </div>

          {/* Bảng điều khiển ảnh */}
          <div className="space-y-4 min-w-0">
            <div className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${badgeStyles}`}>
              <span className="shrink-0">Chất lượng in</span>
              <span className="truncate">{dpiInfo.label}</span>
            </div>

            {photo.isEnhanced && (
              <div className="px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                <span>Đã tăng nét AI ×2 ({photo.width}×{photo.height}px)</span>
              </div>
            )}

            {/* Frame riêng cho tấm ảnh này (chọn bằng ảnh mẫu trực quan) */}
            {standardFrameEnabled && standardFrames.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    Frame cho tấm ảnh này
                  </span>
                  {photo.standardFrameId && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate(photo.id, { standardFrameId: undefined })
                      }
                      className="text-[10px] font-semibold text-sky-600 hover:text-sky-700"
                    >
                      Theo chung
                    </button>
                  )}
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate(photo.id, { standardFrameId: 'none' })
                    }
                    className={`shrink-0 px-2 py-1 rounded-lg border text-[10px] font-bold transition-colors ${
                      photo.standardFrameId === 'none'
                        ? 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Không Frame
                  </button>
                  {standardFrames.map((f) => {
                    const active = photo.standardFrameId === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          onUpdate(photo.id, { standardFrameId: f.id })
                        }
                        title={f.name}
                        className={`shrink-0 w-11 rounded-lg border p-1 flex flex-col items-center gap-0.5 transition-all ${
                          active
                            ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-500/20'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        {f.overlayImageUrl && (
                          <img
                            src={f.overlayImageUrl}
                            alt={f.name}
                            className="w-full h-9 object-contain rounded bg-slate-50"
                          />
                        )}
                        <span className="w-full text-[9px] font-semibold text-slate-700 truncate">
                          {f.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Zoom */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-700">Thu phóng (Zoom)</span>
                <span className="font-bold text-slate-900">{photo.zoom.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={photo.zoom}
                onChange={(e) =>
                  onUpdate(photo.id, { zoom: Number(e.target.value) })
                }
                className="w-full accent-sky-600"
              />
            </div>

            {/* Số bản in */}
            <div className="space-y-1">
              <span className="text-xs font-medium text-slate-700 block">
                Số bản in tấm này
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdate(photo.id, { copies: Math.max(1, photo.copies - 1) })
                  }
                  className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={photo.copies}
                  onChange={(e) =>
                    onUpdate(photo.id, {
                      copies: Math.max(1, Math.min(200, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-16 text-center rounded-lg border border-slate-300 py-1.5 text-sm font-bold"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdate(photo.id, { copies: Math.min(200, photo.copies + 1) })
                  }
                  className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Xoay & Reset */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdate(photo.id, {
                    rotationDeg: ((photo.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270,
                  })
                }
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Xoay 90°
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdate(photo.id, {
                    panX: 0,
                    panY: 0,
                    zoom: 1,
                    rotationDeg: 0,
                  })
                }
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Đặt lại
              </button>
            </div>

            {/* Làm nét AI riêng */}
            <button
              type="button"
              disabled={photo.isEnhancing || photo.isEnhanced}
              onClick={() => void onEnhanceOne(photo.id)}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              {photo.isEnhancing
                ? 'Đang xử lý AI...'
                : photo.isEnhanced
                ? 'Đã làm nét AI ×2'
                : 'Làm nét AI (Upscale ×2)'}
            </button>

            <button
              type="button"
              onClick={() => {
                onDelete(photo.id);
                onClose();
              }}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Xóa ảnh này khỏi danh sách
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
