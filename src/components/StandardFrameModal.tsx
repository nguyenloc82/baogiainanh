import { useEffect, useState } from 'react';
import { Frame, ScanSearch } from 'lucide-react';
import {
  type FrameSlotDetectionMethod,
  analyzeFrameFromSample,
  analyzeFrameImage,
  readFileAsDataUrl,
  toFrameSlotDetectionMethod,
} from '../config/photoboothFrames';
import { isSupportedImageFile } from '../core/fileLoader';
import type {
  PhotoboothFrame,
  PhotoboothSlotArea,
  PhotoboothSlotRect,
} from '../types';
import { FrameSlotOverlayPreview } from './FrameSlotOverlayPreview';
import { RegionDrawOverlay } from './RegionDrawOverlay';
import { BaseModal } from './ui/BaseModal';
import { FileDropzoneButton } from './ui/FileDropzoneButton';

export interface StandardFrameInputPayload {
  name: string;
  widthMm: number;
  heightMm: number;
  pixelWidth?: number;
  pixelHeight?: number;
  customSlots?: PhotoboothSlotRect[];
  slotsLocked?: boolean;
  slotDetectionMethod?: PhotoboothFrame['slotDetectionMethod'];
  slotArea?: PhotoboothSlotArea;
  punchSlotsOnOpaqueFrame?: boolean;
  overlayImageUrl: string;
}

interface StandardFrameModalProps {
  isOpen: boolean;
  defaultWidthMm: number;
  defaultHeightMm: number;
  onClose: () => void;
  onAddFrames: (inputs: StandardFrameInputPayload[]) => void;
  onBatchStatus: (msg: string | null) => void;
  onBatchCompleted?: () => void;
}

/**
 * Popup Thêm Khung Frame dùng cho chế độ In ảnh thường.
 */
export function StandardFrameModal({
  isOpen,
  defaultWidthMm,
  defaultHeightMm,
  onClose,
  onAddFrames,
  onBatchStatus,
  onBatchCompleted,
}: StandardFrameModalProps) {
  const [name, setName] = useState('');
  const [overlayUrl, setOverlayUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [pixelSize, setPixelSize] = useState<{ width: number; height: number } | null>(null);
  const [detectedSlots, setDetectedSlots] = useState<PhotoboothSlotRect[]>([]);
  const [detectionMethod, setDetectionMethod] =
    useState<FrameSlotDetectionMethod>('none');
  const [punchSlots, setPunchSlots] = useState(true);
  const [regionActive, setRegionActive] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setOverlayUrl('');
    setFileName('');
    setPixelSize(null);
    setDetectedSlots([]);
    setDetectionMethod('none');
    setPunchSlots(true);
    setRegionActive(false);
  }, [isOpen]);

  const processFiles = async (rawFiles: File[]) => {
    const files = rawFiles.filter(isSupportedImageFile);
    if (files.length === 0) return;

    if (files.length === 1) {
      const file = files[0];
      const dataUrl = await readFileAsDataUrl(file);
      const analysis = await analyzeFrameImage(dataUrl, { maxSlots: 1 });
      setOverlayUrl(dataUrl);
      setFileName(file.name);
      if (!name.trim()) {
        setName(file.name.replace(/\.[^.]+$/, ''));
      }
      setPixelSize({ width: analysis.pixelWidth, height: analysis.pixelHeight });
      setDetectedSlots(analysis.detectedSlots);
      setDetectionMethod(analysis.detectionMethod);
      setPunchSlots(analysis.punchSlotsOnOpaqueFrame);
      onBatchStatus(null);
      return;
    }

    const batchInputs: StandardFrameInputPayload[] = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      onBatchStatus(`Đang xử lý ${i + 1}/${files.length} frame...`);
      const dataUrl = await readFileAsDataUrl(file);
      const analysis = await analyzeFrameImage(dataUrl, { maxSlots: 1 });
      const detected = analysis.detectedSlots[0];
      batchInputs.push({
        name: file.name.replace(/\.[^.]+$/, '') || `Frame ${i + 1}`,
        widthMm: defaultWidthMm,
        heightMm: defaultHeightMm,
        pixelWidth: analysis.pixelWidth,
        pixelHeight: analysis.pixelHeight,
        customSlots: detected ? [detected] : undefined,
        slotsLocked: Boolean(detected),
        slotDetectionMethod: detected
          ? toFrameSlotDetectionMethod(analysis.detectionMethod)
          : 'grid',
        slotArea: detected
          ? { top: 0, bottom: 0, left: 0, right: 0, gapX: 0, gapY: 0 }
          : { top: 0.05, bottom: 0.05, left: 0.05, right: 0.05, gapX: 0, gapY: 0 },
        punchSlotsOnOpaqueFrame: analysis.punchSlotsOnOpaqueFrame,
        overlayImageUrl: dataUrl,
      });
    }
    onAddFrames(batchInputs);
    onBatchCompleted?.();
    onBatchStatus(`✓ Đã thêm ${batchInputs.length} Frame vào kho`);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !overlayUrl) return;
    const detected = detectedSlots[0];
    onAddFrames([
      {
        name: trimmed,
        widthMm: defaultWidthMm,
        heightMm: defaultHeightMm,
        pixelWidth: pixelSize?.width,
        pixelHeight: pixelSize?.height,
        customSlots: detected ? [detected] : undefined,
        slotsLocked: Boolean(detected),
        slotDetectionMethod: detected
          ? toFrameSlotDetectionMethod(detectionMethod)
          : 'grid',
        slotArea: detected
          ? { top: 0, bottom: 0, left: 0, right: 0, gapX: 0, gapY: 0 }
          : { top: 0.05, bottom: 0.05, left: 0.05, right: 0.05, gapX: 0, gapY: 0 },
        punchSlotsOnOpaqueFrame: punchSlots,
        overlayImageUrl: overlayUrl,
      },
    ]);
    onBatchCompleted?.();
    onClose();
  };

  return (
    <BaseModal
      isOpen={isOpen}
      as="form"
      onSubmit={handleSubmit}
      onClose={onClose}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const dropped = Array.from(e.dataTransfer.files ?? []);
        void processFiles(dropped);
      }}
      icon={<Frame className="w-4 h-4" />}
      iconContainerClassName="p-1.5 rounded-lg bg-sky-100 text-sky-600"
      title="Thêm Khung Frame ảnh thường"
      subtitle="Tải 1 hoặc nhiều khung viền PNG/JPG"
      containerClassName="w-full max-w-md max-h-[90vh] rounded-2xl"
      bodyClassName="p-5 overflow-y-auto space-y-3"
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
            disabled={!overlayUrl || !name.trim()}
            className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-xs font-semibold"
          >
            Lưu Frame vào kho
          </button>
        </>
      }
    >
      <FileDropzoneButton
        tone="sky"
        onFilesSelected={processFiles}
        title={fileName ? `Đã chọn: ${fileName}` : 'Chọn 1 hoặc nhiều Frame cùng lúc'}
        subtitle="Chọn nhiều file PNG/JPG (hoặc kéo thả vào đây) để nạp hàng loạt"
      />

      {overlayUrl && (
        <>
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-700">
              Tên Frame
            </span>
            <input
              type="text"
              placeholder="vd: Frame 6x9 Vintage"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-sky-500 focus:outline-none"
              required
            />
          </label>
          <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-slate-600">
                Xem trước &amp; khoanh ô ảnh
              </span>
              <button
                type="button"
                onClick={() => setRegionActive((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                  regionActive
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-sky-700 border-sky-300 hover:bg-sky-50'
                }`}
              >
                <ScanSearch className="w-3 h-3" />
                {regionActive ? 'Đang bật khoanh vùng' : 'Khoanh vùng AI'}
              </button>
            </div>
            <div className="flex items-center gap-3">
              <div
                className={`relative rounded border border-slate-200 bg-white overflow-hidden shrink-0 ${
                  regionActive ? 'w-32 h-40' : 'w-20 h-24'
                }`}
              >
                <img
                  src={overlayUrl}
                  alt="Preview frame"
                  className="w-full h-full object-fill block select-none pointer-events-none"
                />
                {detectedSlots[0] && (
                  <FrameSlotOverlayPreview
                    slots={[detectedSlots[0]]}
                    labelMode="photo"
                    tone="emerald"
                    size="xs"
                  />
                )}
                <RegionDrawOverlay
                  active={regionActive}
                  accent="sky"
                  label="Ô ảnh"
                  onComplete={async (rect) => {
                    const analysis = await analyzeFrameFromSample(
                      overlayUrl,
                      rect,
                      { maxSlots: 1 }
                    );
                    setDetectedSlots(analysis.detectedSlots);
                    setDetectionMethod(analysis.detectionMethod);
                    setPunchSlots(analysis.punchSlotsOnOpaqueFrame);
                    setRegionActive(false);
                  }}
                />
              </div>
              <div className="text-[11px] text-slate-600 leading-relaxed min-w-0">
                {pixelSize && (
                  <div className="font-semibold text-slate-800">
                    {pixelSize.width} × {pixelSize.height} px
                  </div>
                )}
                {regionActive ? (
                  <div className="text-sky-700 font-medium">
                    Kéo chuột khoanh trực tiếp ô ảnh trên hình bên cạnh để AI căn chuẩn viền.
                  </div>
                ) : detectedSlots.length > 0 ? (
                  <div className="text-emerald-700 font-semibold">
                    ✓ Đã tự khoanh &amp; khóa ô ảnh (
                    {detectionMethod === 'alpha'
                      ? 'PNG trong suốt'
                      : 'Frame nền đặc'}
                    )
                  </div>
                ) : (
                  <div className="text-amber-700">
                    Chưa tự nhận diện được ô → bấm <b>Khoanh vùng AI</b> hoặc bật tự đục ô giữa
                  </div>
                )}
              </div>
            </div>
            {detectedSlots.length === 0 && (
              <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={punchSlots}
                  onChange={(e) => setPunchSlots(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600"
                />
                Tự đục ô trong suốt ở giữa để hiện ảnh bên dưới
              </label>
            )}
          </div>
        </>
      )}
    </BaseModal>
  );
}
