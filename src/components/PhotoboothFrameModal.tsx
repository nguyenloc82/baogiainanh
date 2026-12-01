import { useEffect, useState } from 'react';
import { Frame, ScanSearch } from 'lucide-react';
import {
  DEFAULT_SLOT_AREA,
  type FrameSlotDetectionMethod,
  analyzeFrameFromSample,
  analyzeFrameImage,
  analyzeFrameInRoi,
  buildGridSlots,
  readFileAsDataUrl,
  toFrameSlotDetectionMethod,
} from '../config/photoboothFrames';
import { extractFilesFromDataTransfer, isSupportedImageFile } from '../core/fileLoader';
import { clampNumber } from '../core/imageUtils';
import type {
  PhotoboothFrame,
  PhotoboothSlotArea,
  PhotoboothSlotPreset,
  PhotoboothSlotRect,
  PhotoboothSlotShape,
} from '../types';
import { FrameGridControls } from './FrameGridControls';
import { FrameSlotOverlayPreview } from './FrameSlotOverlayPreview';
import { RegionDrawOverlay } from './RegionDrawOverlay';
import { BaseModal } from './ui/BaseModal';
import { FileDropzoneButton } from './ui/FileDropzoneButton';

export interface PhotoboothFrameInputPayload {
  name: string;
  slotPreset: PhotoboothSlotPreset;
  widthMm: number;
  heightMm: number;
  pixelWidth?: number;
  pixelHeight?: number;
  customSlots?: PhotoboothSlotRect[];
  slotsLocked?: boolean;
  slotDetectionMethod?: PhotoboothFrame['slotDetectionMethod'];
  gridRows?: number;
  gridCols?: number;
  slotArea?: PhotoboothSlotArea;
  punchSlotsOnOpaqueFrame?: boolean;
  openManualEditor?: boolean;
  overlayImageUrl: string;
}

interface PhotoboothFrameModalProps {
  isOpen: boolean;
  editingFrame: PhotoboothFrame | null;
  onClose: () => void;
  onAddFrames: (inputs: PhotoboothFrameInputPayload[]) => void;
  onUpdateFrame: (
    frameId: string,
    patch: Partial<PhotoboothFrame>,
    options?: { openManualEditor?: boolean }
  ) => void;
  onBatchStatus: (msg: string | null) => void;
  onBatchCompleted?: () => void;
}

const SAMPLE_SHAPES = [
  { id: 'rect', label: 'Vuông' },
  { id: 'rounded', label: 'Bo góc' },
  { id: 'ellipse', label: 'Tròn/Bầu' },
] as const;

/**
 * Popup Thêm / Chỉnh sửa Frame Photobooth kích thước tối đa theo màn hình thiết bị.
 */
export function PhotoboothFrameModal({
  isOpen,
  editingFrame,
  onClose,
  onAddFrames,
  onUpdateFrame,
  onBatchStatus,
  onBatchCompleted,
}: PhotoboothFrameModalProps) {
  const [name, setName] = useState('');
  const [widthMm, setWidthMm] = useState(100);
  const [heightMm, setHeightMm] = useState(150);
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(2);
  const [punchSlots, setPunchSlots] = useState(true);
  const [slotArea, setSlotArea] = useState<PhotoboothSlotArea>(DEFAULT_SLOT_AREA);
  const [pixelSize, setPixelSize] = useState<{ width: number; height: number } | null>(null);
  const [detectedSlots, setDetectedSlots] = useState<PhotoboothSlotRect[]>([]);
  const [detectionMethod, setDetectionMethod] =
    useState<FrameSlotDetectionMethod>('none');
  const [useDetectedSlots, setUseDetectedSlots] = useState(false);
  const [openManualEditor, setOpenManualEditor] = useState(false);
  const [regionMode, setRegionMode] = useState<'off' | 'sample' | 'roi'>('off');
  const [regionHint, setRegionHint] = useState<string | null>(null);
  const [sampleShape, setSampleShape] = useState<PhotoboothSlotShape>('rect');
  const [overlayUrl, setOverlayUrl] = useState('');
  const [fileName, setFileName] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingFrame) {
      const hasCustomSlots = Boolean(
        editingFrame.customSlots && editingFrame.customSlots.length > 0
      );
      setName(editingFrame.name);
      setWidthMm(editingFrame.widthMm);
      setHeightMm(editingFrame.heightMm);
      setRows(editingFrame.gridRows ?? 3);
      setCols(editingFrame.gridCols ?? 2);
      setPunchSlots(Boolean(editingFrame.punchSlotsOnOpaqueFrame));
      setSlotArea(editingFrame.slotArea ?? DEFAULT_SLOT_AREA);
      setPixelSize(
        editingFrame.pixelWidth && editingFrame.pixelHeight
          ? { width: editingFrame.pixelWidth, height: editingFrame.pixelHeight }
          : null
      );
      setDetectedSlots(editingFrame.customSlots ?? []);
      setDetectionMethod(
        editingFrame.slotDetectionMethod === 'alpha' ||
          editingFrame.slotDetectionMethod === 'opaque'
          ? editingFrame.slotDetectionMethod
          : 'none'
      );
      setUseDetectedSlots(hasCustomSlots);
      setOpenManualEditor(!editingFrame.slotsLocked);
      setRegionMode('off');
      setRegionHint(null);
      setSampleShape('rect');
      setOverlayUrl(editingFrame.overlayImageUrl ?? '');
      setFileName(
        editingFrame.overlayImageUrl ? 'Ảnh hiện tại (bấm để thay ảnh mới)' : ''
      );
    } else {
      setName('');
      setWidthMm(100);
      setHeightMm(150);
      setRows(3);
      setCols(2);
      setPunchSlots(true);
      setSlotArea(DEFAULT_SLOT_AREA);
      setPixelSize(null);
      setDetectedSlots([]);
      setDetectionMethod('none');
      setUseDetectedSlots(false);
      setOpenManualEditor(false);
      setRegionMode('off');
      setRegionHint(null);
      setSampleShape('rect');
      setOverlayUrl('');
      setFileName('');
    }
  }, [isOpen, editingFrame]);

  const processFiles = async (rawFiles: File[]) => {
    const files = rawFiles.filter(isSupportedImageFile);
    if (files.length === 0) return;

    if (files.length === 1) {
      const file = files[0];
      const dataUrl = await readFileAsDataUrl(file);
      const analysis = await analyzeFrameImage(dataUrl);
      setOverlayUrl(dataUrl);
      setFileName(file.name);
      if (!name.trim()) {
        setName(file.name.replace(/\.[^.]+$/, ''));
      }
      setPixelSize({ width: analysis.pixelWidth, height: analysis.pixelHeight });
      setWidthMm(analysis.suggestedWidthMm);
      setHeightMm(analysis.suggestedHeightMm);
      setPunchSlots(analysis.punchSlotsOnOpaqueFrame);
      setDetectedSlots(analysis.detectedSlots);
      setDetectionMethod(analysis.detectionMethod);
      setUseDetectedSlots(analysis.detectedSlots.length > 0);
      setOpenManualEditor(analysis.detectedSlots.length === 0);
      setRegionMode(analysis.detectedSlots.length === 0 ? 'sample' : 'off');
      setRegionHint(null);
      setRows(analysis.inferredRows);
      setCols(analysis.inferredCols);
      onBatchStatus(null);
      return;
    }

    const batchInputs: PhotoboothFrameInputPayload[] = [];
    let autoLockedCount = 0;
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      onBatchStatus(`Đang phân tích & khóa ô ${i + 1}/${files.length}...`);
      const dataUrl = await readFileAsDataUrl(file);
      const analysis = await analyzeFrameImage(dataUrl);
      const useDetected = analysis.detectedSlots.length > 0;
      if (useDetected) autoLockedCount += 1;
      batchInputs.push({
        name: file.name.replace(/\.[^.]+$/, '') || `Frame ${i + 1}`,
        slotPreset: 'custom-grid',
        widthMm: analysis.suggestedWidthMm,
        heightMm: analysis.suggestedHeightMm,
        pixelWidth: analysis.pixelWidth,
        pixelHeight: analysis.pixelHeight,
        customSlots: useDetected ? analysis.detectedSlots : undefined,
        slotsLocked: useDetected,
        slotDetectionMethod: useDetected
          ? toFrameSlotDetectionMethod(analysis.detectionMethod)
          : 'grid',
        gridRows: analysis.inferredRows,
        gridCols: analysis.inferredCols,
        slotArea,
        punchSlotsOnOpaqueFrame: analysis.punchSlotsOnOpaqueFrame,
        overlayImageUrl: dataUrl,
      });
    }
    onAddFrames(batchInputs);
    onBatchCompleted?.();
    onBatchStatus(
      autoLockedCount > 0
        ? `✓ Đã nạp ${batchInputs.length} Frame (tự khoanh & khóa ô cho ${autoLockedCount} frame)`
        : `✓ Đã thêm ${batchInputs.length} Frame Photobooth`
    );
    onClose();
  };

  const runRegionDetect = async (
    mode: 'full' | 'sample' | 'roi',
    rect?: PhotoboothSlotRect
  ) => {
    if (!overlayUrl) return;
    const analysis =
      mode === 'sample' && rect
        ? await analyzeFrameFromSample(overlayUrl, rect, { shapeHint: sampleShape })
        : mode === 'roi' && rect
          ? await analyzeFrameInRoi(overlayUrl, rect)
          : await analyzeFrameImage(overlayUrl);
    setDetectedSlots(analysis.detectedSlots);
    setDetectionMethod(analysis.detectionMethod);
    setUseDetectedSlots(analysis.detectedSlots.length > 0);
    setOpenManualEditor(analysis.detectedSlots.length <= 1);
    if (analysis.detectedSlots.length !== 1) {
      setRows(analysis.inferredRows);
      setCols(analysis.inferredCols);
    }
    if (analysis.detectedSlots.length > 0) {
      setRegionMode('off');
      setRegionHint(
        analysis.detectedSlots.length === 1 && mode === 'sample'
          ? 'Đã căn ô mẫu #1 — nếu Frame có nhiều ô, giữ thêm nút Mở chỉnh ô thủ công (hoặc khoanh sát mép ô hơn).'
          : `✓ AI đã khoanh được ${analysis.detectedSlots.length} ô (${analysis.inferredRows}×${analysis.inferredCols})`
      );
    } else {
      setRegionHint(
        'Chưa tách được ô ở vùng này — thử kéo sát 1 ô mẫu hoặc bật chỉnh thủ công.'
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || (!overlayUrl && !editingFrame)) return;

    const useDetected = useDetectedSlots && detectedSlots.length > 0;
    const openManual = openManualEditor || !useDetected;
    const clampedRows = clampNumber(Math.round(rows || 1), 1, 8, 1);
    const clampedCols = clampNumber(Math.round(cols || 1), 1, 8, 1);
    const clampedW = clampNumber(widthMm || 100, 20, 300, 100);
    const clampedH = clampNumber(heightMm || 150, 20, 300, 150);

    if (editingFrame) {
      onUpdateFrame(
        editingFrame.id,
        {
          name: trimmed,
          slotPreset: 'custom-grid',
          widthMm: clampedW,
          heightMm: clampedH,
          ...(pixelSize
            ? { pixelWidth: pixelSize.width, pixelHeight: pixelSize.height }
            : {}),
          customSlots: useDetected ? detectedSlots : undefined,
          slotsLocked: useDetected && !openManual,
          slotDetectionMethod: useDetected
            ? toFrameSlotDetectionMethod(detectionMethod)
            : 'grid',
          gridRows: clampedRows,
          gridCols: clampedCols,
          slotArea,
          punchSlotsOnOpaqueFrame: punchSlots,
          ...(overlayUrl ? { overlayImageUrl: overlayUrl } : {}),
        },
        { openManualEditor: openManual }
      );
      onClose();
      return;
    }

    onAddFrames([
      {
        name: trimmed,
        slotPreset: 'custom-grid',
        widthMm: clampedW,
        heightMm: clampedH,
        pixelWidth: pixelSize?.width,
        pixelHeight: pixelSize?.height,
        customSlots: useDetected ? detectedSlots : undefined,
        slotsLocked: useDetected && !openManual,
        slotDetectionMethod: useDetected
          ? toFrameSlotDetectionMethod(detectionMethod)
          : 'grid',
        gridRows: clampedRows,
        gridCols: clampedCols,
        slotArea,
        punchSlotsOnOpaqueFrame: punchSlots,
        openManualEditor: openManual,
        overlayImageUrl: overlayUrl,
      },
    ]);
    onClose();
  };

  const hasDetected = useDetectedSlots && detectedSlots.length > 0;
  const previewSlots = hasDetected
    ? detectedSlots
    : buildGridSlots(rows, cols, slotArea);
  const frameAspect = Math.max(20, widthMm) / Math.max(20, heightMm);

  return (
    <BaseModal
      isOpen={isOpen}
      as="form"
      onSubmit={handleSubmit}
      onClose={onClose}
      onDrop={async (e) => {
        e.preventDefault();
        const entries = await extractFilesFromDataTransfer(e.dataTransfer);
        if (entries.length > 0) {
          await processFiles(entries.map((entry) => entry.file));
        }
      }}
      onDragOver={(e) => e.preventDefault()}
      icon={<Frame className="w-4 h-4" />}
      iconContainerClassName="p-1.5 rounded-lg bg-pink-100 text-pink-600"
      title={
        editingFrame
          ? 'Chỉnh sửa Frame Photobooth'
          : 'Thêm Frame Photobooth mới'
      }
      subtitle={
        editingFrame
          ? 'Cập nhật tên, kích thước, khoanh vùng AI hoặc mở chỉnh ô thủ công'
          : 'Tự động nhận diện & khóa ô hoặc chuyển ngay sang chỉnh thủ công'
      }
      backdropClassName="bg-slate-900/60 p-1.5 sm:p-3 lg:p-4"
      containerClassName="w-full max-w-[1440px] h-[96dvh] sm:h-[94dvh] rounded-xl sm:rounded-2xl"
      headerClassName="px-4 sm:px-5 py-3 bg-slate-50"
      bodyClassName="p-3 sm:p-5 overflow-y-auto md:overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,1.45fr)_minmax(320px,420px)] gap-4"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={!overlayUrl && !editingFrame}
            className="px-4 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300 text-white text-xs font-bold transition-colors"
          >
            {openManualEditor || !hasDetected
              ? 'Lưu & Mở chỉnh ô thủ công'
              : 'Lưu & Khóa Frame này'}
          </button>
        </>
      }
    >
      {/* Cột trái: Tải ảnh & xem trước vị trí ô phóng to hết cỡ theo màn hình */}
      <div className="flex flex-col gap-3 min-h-0 md:h-full">
        <FileDropzoneButton
          tone="pink"
          onFilesSelected={processFiles}
          title={fileName || 'Chọn hoặc kéo-thả Frame (PNG / JPG)...'}
          subtitle="Có thể chọn nhiều file cùng lúc để nạp hàng loạt"
          className="shrink-0"
        />

        {overlayUrl ? (
          <div className="flex-1 min-h-[380px] md:min-h-0 rounded-xl border border-slate-200 bg-slate-100 p-3 flex flex-col items-center gap-2">
            <div className="w-full shrink-0 flex flex-wrap items-center justify-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setRegionMode((m) => (m === 'sample' ? 'off' : 'sample'))
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                  regionMode === 'sample'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50'
                }`}
                title="Kéo khoanh 1 ô ảnh mẫu để AI tự căn sát viền và tìm tất cả ô tương tự"
              >
                <ScanSearch className="w-3 h-3" />
                Khoanh 1 ô mẫu
              </button>
              <button
                type="button"
                onClick={() =>
                  setRegionMode((m) => (m === 'roi' ? 'off' : 'roi'))
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                  regionMode === 'roi'
                    ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                    : 'bg-white text-sky-700 border-sky-300 hover:bg-sky-50'
                }`}
                title="Kéo khoanh vùng chứa các ô ảnh để AI bỏ qua chữ/tiêu đề bên ngoài"
              >
                <ScanSearch className="w-3 h-3" />
                Khoanh vùng lưới
              </button>
              <button
                type="button"
                onClick={() => void runRegionDetect('full')}
                className="px-2 py-1 rounded-lg text-[10px] font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
              >
                Quét lại toàn ảnh
              </button>
            </div>

            {regionMode === 'sample' && (
              <div className="w-full shrink-0 flex flex-wrap items-center justify-center gap-1">
                <span className="text-[10px] font-medium text-slate-500 mr-0.5">
                  Dáng ô mẫu:
                </span>
                {SAMPLE_SHAPES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSampleShape(opt.id)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                      sampleShape === opt.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {regionMode !== 'off' && (
              <div className="w-full shrink-0 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-1 text-[10px] font-medium text-emerald-800 text-center">
                {regionMode === 'sample'
                  ? 'Chọn dáng ô (Vuông / Bo góc / Tròn) rồi kéo chuột khoanh trực tiếp 1 ô ảnh bên dưới.'
                  : 'Kéo chuột khoanh bao quanh khu vực chứa các ô ảnh (bỏ qua tiêu đề).'}
              </div>
            )}

            {regionHint && (
              <div className="w-full shrink-0 rounded-lg bg-white border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-700 text-center">
                {regionHint}
              </div>
            )}

            <div
              className="flex-1 min-h-[260px] w-full flex items-center justify-center overflow-hidden"
              style={{ containerType: 'size' }}
            >
              <div
                className="relative rounded shadow bg-white overflow-hidden"
                style={{
                  width: `min(100cqw, calc(100cqh * ${frameAspect}))`,
                  height: `min(100cqh, calc(100cqw / ${frameAspect}))`,
                }}
              >
                <img
                  src={overlayUrl}
                  alt="Xem trước Frame"
                  className="w-full h-full object-fill block select-none pointer-events-none"
                />
                <FrameSlotOverlayPreview
                  slots={previewSlots}
                  labelMode="numbered"
                  tone={hasDetected ? 'emerald' : 'pink'}
                  size="sm"
                />
                <RegionDrawOverlay
                  active={regionMode !== 'off'}
                  accent={regionMode === 'roi' ? 'sky' : 'emerald'}
                  label={regionMode === 'roi' ? 'Vùng lưới AI' : 'Ô mẫu AI'}
                  onComplete={(rect) => {
                    const mode = regionMode === 'roi' ? 'roi' : 'sample';
                    void runRegionDetect(mode, rect);
                  }}
                />
              </div>
            </div>

            {pixelSize ? (
              <div className="shrink-0 text-[10px] text-slate-600 text-center">
                Ảnh gốc:{' '}
                <strong>
                  {pixelSize.width} × {pixelSize.height} px
                </strong>{' '}
                · Khung:{' '}
                <strong>
                  {widthMm} × {heightMm} mm
                </strong>
              </div>
            ) : (
              <div className="shrink-0 text-[10px] text-slate-600 text-center">
                Khung:{' '}
                <strong>
                  {widthMm} × {heightMm} mm
                </strong>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 min-h-[260px] rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-400 text-center px-4">
            Ảnh xem trước Frame &amp; các ô nhận diện sẽ hiện tại đây
          </div>
        )}
      </div>

      {/* Cột phải: Thông tin & cấu hình ô */}
      <div className="space-y-3 md:h-full md:overflow-y-auto md:pr-1">
        <label className="block">
          <span className="text-[11px] font-semibold text-slate-700">
            Tên Frame
          </span>
          <input
            type="text"
            required
            placeholder="VD: DALAT 2026"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium focus:border-pink-500 focus:outline-none"
          />
        </label>

        {(pixelSize || overlayUrl) && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-700 space-y-1.5">
            {detectedSlots.length > 0 ? (
              <label className="flex items-center gap-1.5 text-emerald-700 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={useDetectedSlots}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseDetectedSlots(checked);
                    if (!checked) setOpenManualEditor(true);
                  }}
                  className="accent-sky-600"
                />
                <span>
                  ✓ Tự khoanh &amp; khóa {detectedSlots.length} ô ({rows}×{cols} ·{' '}
                  {detectionMethod === 'alpha'
                    ? 'PNG trong suốt'
                    : 'Frame nền đặc'}
                  )
                </span>
              </label>
            ) : (
              <div className="text-amber-700 font-medium">
                Frame có ảnh mẫu / họa tiết bên trong nên chưa tự khoanh chính xác → sẽ tự mở bộ công cụ chỉnh ô thủ công sau khi lưu.
              </div>
            )}
            <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={openManualEditor}
                onChange={(e) => setOpenManualEditor(e.target.checked)}
                className="accent-sky-600"
              />
              <span>Mở bộ công cụ chỉnh ô thủ công ngay sau khi lưu</span>
            </label>
          </div>
        )}

        <div className="rounded-xl border border-pink-200 bg-pink-50/40 p-3">
          <FrameGridControls
            widthMm={widthMm}
            heightMm={heightMm}
            rows={rows}
            cols={cols}
            punchSlotsOnOpaqueFrame={punchSlots}
            slotArea={slotArea}
            hasDetectedCustomSlots={hasDetected}
            onChange={(patch) => {
              if (patch.widthMm !== undefined) setWidthMm(patch.widthMm);
              if (patch.heightMm !== undefined) setHeightMm(patch.heightMm);
              if (patch.punchSlotsOnOpaqueFrame !== undefined) {
                setPunchSlots(patch.punchSlotsOnOpaqueFrame);
              }
              if (
                patch.rows !== undefined ||
                patch.cols !== undefined ||
                patch.slotArea !== undefined
              ) {
                setUseDetectedSlots(false);
              }
              if (patch.rows !== undefined) setRows(patch.rows);
              if (patch.cols !== undefined) setCols(patch.cols);
              if (patch.slotArea !== undefined) setSlotArea(patch.slotArea);
            }}
          />
        </div>
      </div>
    </BaseModal>
  );
}
