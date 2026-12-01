import { useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  FileDown,
  FolderOpen,
  Frame,
  Gift,
  ImagePlus,
  Layers,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  Printer,
  RotateCw,
  Ruler,
  Scissors,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_SLOT_AREA,
  analyzeFrameImage,
  readFileAsDataUrl,
} from '../config/photoboothFrames';
import {
  MAX_GUTTER_MM,
  MIN_GUTTER_MM,
  SIZE_PRESETS,
} from '../config/presets';
import {
  extractFilesFromDataTransfer,
  extractFilesFromFileList,
} from '../core/fileLoader';
import { calculateGridLayout } from '../core/gridCalculator';
import { GIFT_SIZE_PRESETS } from '../core/photoboothPacker';
import type {
  AppMode,
  GiftSizePresetId,
  GridLayout,
  MaterialConfig,
  MaterialId,
  OrientationMode,
  PhotoFitMode,
  PhotoItem,
  PhotoboothCardSpec,
  PhotoboothFrame,
  PhotoboothGiftConfig,
  PhotoboothOverlayMode,
  PhotoboothPrintMode,
  PhotoboothSlotArea,
  PhotoboothSlotPreset,
  PhotoboothSlotRect,
  PhotoboothViewMode,
  StandardFrameAssignMode,
} from '../types';

export interface PreviewOptions {
  showSafeMargin: boolean;
  showCutLines: boolean;
  showCellLabels: boolean;
}

interface MaterialInput {
  name: string;
  packPriceVnd: number;
  sheetsPerPack: number;
  inkCostPerSheetVnd: number;
}

interface ControlSidebarProps {
  appMode: AppMode;
  onAppModeChange: (mode: AppMode) => void;
  photoboothViewMode: PhotoboothViewMode;
  photoboothFrames: PhotoboothFrame[];
  selectedFrameId: string;
  onSelectFrame: (frameId: string) => void;
  onAddCustomFrames: (
    inputs: {
      name: string;
      slotPreset: PhotoboothSlotPreset;
      widthMm: number;
      heightMm: number;
      pixelWidth?: number;
      pixelHeight?: number;
      customSlots?: PhotoboothSlotRect[];
      gridRows?: number;
      gridCols?: number;
      slotArea?: PhotoboothSlotArea;
      overlayMode?: PhotoboothOverlayMode;
      punchSlotsOnOpaqueFrame?: boolean;
      overlayImageUrl: string;
    }[]
  ) => void;
  onUpdateCustomFrame: (frameId: string, patch: Partial<PhotoboothFrame>) => void;
  onDeleteCustomFrame: (frameId: string) => void;
  photoboothCopiesPerCard: number;
  onPhotoboothCopiesPerCardChange: (copies: number) => void;
  photoboothPrintMode: PhotoboothPrintMode;
  onPhotoboothPrintModeChange: (mode: PhotoboothPrintMode) => void;
  photoboothCardSpecs: PhotoboothCardSpec[];
  onAddCardSpec: () => void;
  onUpdateCardSpec: (specId: string, patch: Partial<PhotoboothCardSpec>) => void;
  onDeleteCardSpec: (specId: string) => void;
  onUploadPhotosForCardSpec: (
    specId: string,
    entries: { file: File; relativePath: string }[]
  ) => Promise<void>;
  onDistributePhotosEvenly: () => void;
  giftConfig: PhotoboothGiftConfig;
  onGiftConfigChange: (next: PhotoboothGiftConfig) => void;
  giftPhotosCount: number;
  giftPoolPhotos: PhotoItem[];
  largestFreeRectMm?: { width: number; height: number } | null;
  hasManualGiftsOnActiveSheet?: boolean;
  onResetManualGiftsForActiveSheet?: () => void;
  onAddGiftFiles: (entries: { file: File; relativePath: string }[]) => Promise<void>;
  onClearGiftPhotos: () => void;
  giftPlacedCountOnActiveSheet: number;
  materials: MaterialConfig[];
  materialId: MaterialId;
  onMaterialChange: (id: MaterialId) => void;
  onAddMaterial: (input: MaterialInput) => void;
  onUpdateMaterial: (id: MaterialId, input: MaterialInput) => void;
  onDeleteMaterial: (id: MaterialId) => void;
  presetId: string;
  onSelectPreset: (id: string) => void;
  photoWidthMm: number;
  photoHeightMm: number;
  onCustomSizeChange: (widthMm: number, heightMm: number) => void;
  standardFrames: PhotoboothFrame[];
  selectedStandardFrameId: string | null;
  standardFrameEnabled: boolean;
  standardFrameAssignMode: StandardFrameAssignMode;
  onChangeStandardFrameAssignMode: (mode: StandardFrameAssignMode) => void;
  hasStandardCellOverrides: boolean;
  onResetStandardCellOverrides: () => void;
  onToggleStandardFrame: (enabled: boolean) => void;
  onSelectStandardFrame: (frameId: string) => void;
  onAddStandardFrames: (
    inputs: {
      name: string;
      widthMm: number;
      heightMm: number;
      pixelWidth?: number;
      pixelHeight?: number;
      customSlots?: PhotoboothSlotRect[];
      slotArea?: PhotoboothSlotArea;
      punchSlotsOnOpaqueFrame?: boolean;
      overlayImageUrl: string;
    }[]
  ) => void;
  onUpdateStandardFrame: (frameId: string, patch: Partial<PhotoboothFrame>) => void;
  onDeleteStandardFrame: (frameId: string) => void;
  gutterMm: number;
  onGutterChange: (mm: number) => void;
  safeMarginMm: number;
  onSafeMarginChange: (mm: number) => void;
  orientation: OrientationMode;
  onOrientationChange: (mode: OrientationMode) => void;
  fitMode: PhotoFitMode;
  onFitModeChange: (mode: PhotoFitMode) => void;
  innerPaddingMm: number;
  onInnerPaddingChange: (mm: number) => void;
  layout: GridLayout;
  previewOptions: PreviewOptions;
  onPreviewOptionsChange: (next: PreviewOptions) => void;
  onAddFiles: (entries: { file: File; relativePath: string }[]) => Promise<void>;
  onClearPhotos: () => void;
  totalUniquePhotos: number;
  totalPrintItems: number;
  isExportingPdf: boolean;
  pdfProgressText: string | null;
  onExportPdf: () => Promise<void>;
}

const ORIENTATION_OPTIONS: { value: OrientationMode; label: string }[] = [
  { value: 'auto', label: 'Tự động xoay tối ưu' },
  { value: 'portrait', label: 'Giữ khổ dọc' },
  { value: 'landscape', label: 'Xoay khổ ngang' },
];

export function ControlSidebar({
  appMode,
  onAppModeChange,
  photoboothViewMode,
  photoboothFrames,
  selectedFrameId,
  onSelectFrame,
  onAddCustomFrames,
  onUpdateCustomFrame,
  onDeleteCustomFrame,
  photoboothCopiesPerCard,
  onPhotoboothCopiesPerCardChange,
  photoboothPrintMode,
  onPhotoboothPrintModeChange,
  photoboothCardSpecs,
  onAddCardSpec,
  onUpdateCardSpec,
  onDeleteCardSpec,
  onUploadPhotosForCardSpec,
  onDistributePhotosEvenly,
  giftConfig,
  onGiftConfigChange,
  giftPhotosCount,
  giftPoolPhotos,
  largestFreeRectMm,
  hasManualGiftsOnActiveSheet,
  onResetManualGiftsForActiveSheet,
  onAddGiftFiles,
  onClearGiftPhotos,
  giftPlacedCountOnActiveSheet,
  materials,
  materialId,
  onMaterialChange,
  onAddMaterial,
  onUpdateMaterial,
  onDeleteMaterial,
  presetId,
  onSelectPreset,
  photoWidthMm,
  photoHeightMm,
  onCustomSizeChange,
  standardFrames,
  selectedStandardFrameId,
  standardFrameEnabled,
  standardFrameAssignMode,
  onChangeStandardFrameAssignMode,
  hasStandardCellOverrides,
  onResetStandardCellOverrides,
  onToggleStandardFrame,
  onSelectStandardFrame,
  onAddStandardFrames,
  onUpdateStandardFrame,
  onDeleteStandardFrame,
  gutterMm,
  onGutterChange,
  safeMarginMm,
  onSafeMarginChange,
  orientation,
  onOrientationChange,
  fitMode,
  onFitModeChange,
  innerPaddingMm,
  onInnerPaddingChange,
  layout,
  previewOptions,
  onPreviewOptionsChange,
  onAddFiles,
  onClearPhotos,
  totalUniquePhotos,
  totalPrintItems,
  isExportingPdf,
  pdfProgressText,
  onExportPdf,
}: ControlSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [showAddMaterial, setShowAddMaterial] = useState(false);
  const [newMatName, setNewMatName] = useState('');
  const [newMatPackPrice, setNewMatPackPrice] = useState(25000);
  const [newMatSheetsPerPack, setNewMatSheetsPerPack] = useState(20);
  const [newMatInkCost, setNewMatInkCost] = useState(1500);

  const [editingMatId, setEditingMatId] = useState<MaterialId | null>(null);
  const [editMatName, setEditMatName] = useState('');
  const [editMatPackPrice, setEditMatPackPrice] = useState(0);
  const [editMatSheetsPerPack, setEditMatSheetsPerPack] = useState(20);
  const [editMatInkCost, setEditMatInkCost] = useState(1500);

  const frameFileInputRef = useRef<HTMLInputElement | null>(null);
  const giftFileInputRef = useRef<HTMLInputElement | null>(null);
  const cardSpecFileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingSpecUploadId, setPendingSpecUploadId] = useState<string | null>(null);
  const [showAddFrame, setShowAddFrame] = useState(false);
  const [editingFrameId, setEditingFrameId] = useState<string | null>(null);
  const [newFrameName, setNewFrameName] = useState('');
  const [newFrameWidthMm, setNewFrameWidthMm] = useState(100);
  const [newFrameHeightMm, setNewFrameHeightMm] = useState(150);
  const [newFrameRows, setNewFrameRows] = useState(3);
  const [newFrameCols, setNewFrameCols] = useState(2);
  const [newFrameOverlayMode, setNewFrameOverlayMode] =
    useState<PhotoboothOverlayMode>('under-frame');
  const [newFramePunchSlots, setNewFramePunchSlots] = useState<boolean>(true);
  const [newFrameSlotArea, setNewFrameSlotArea] =
    useState<PhotoboothSlotArea>(DEFAULT_SLOT_AREA);
  const [newFramePixelSize, setNewFramePixelSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [newFrameDetectedSlots, setNewFrameDetectedSlots] = useState<
    PhotoboothSlotRect[]
  >([]);
  const [newFrameUseDetectedSlots, setNewFrameUseDetectedSlots] = useState(false);
  const [newFrameOverlayUrl, setNewFrameOverlayUrl] = useState('');
  const [newFrameFileName, setNewFrameFileName] = useState('');

  const stdFrameFileInputRef = useRef<HTMLInputElement | null>(null);
  const [stdSizeCollapsed, setStdSizeCollapsed] = useState(false);
  const [stdFrameExpanded, setStdFrameExpanded] = useState<boolean>(
    () => standardFrameEnabled
  );
  const [pbFrameExpanded, setPbFrameExpanded] = useState(true);
  const [showAddStdFrame, setShowAddStdFrame] = useState(false);
  const [editingStdFrameId, setEditingStdFrameId] = useState<string | null>(null);
  const [newStdFrameName, setNewStdFrameName] = useState('');
  const [newStdFrameOverlayUrl, setNewStdFrameOverlayUrl] = useState('');
  const [newStdFrameFileName, setNewStdFrameFileName] = useState('');
  const [newStdFramePixelSize, setNewStdFramePixelSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [newStdFrameDetectedSlots, setNewStdFrameDetectedSlots] = useState<
    PhotoboothSlotRect[]
  >([]);
  const [newStdFramePunchSlots, setNewStdFramePunchSlots] = useState<boolean>(true);
  const [stdFrameBatchStatus, setStdFrameBatchStatus] = useState<string | null>(null);
  const [isStdFrameDragging, setIsStdFrameDragging] = useState(false);
  const [pbFrameBatchStatus, setPbFrameBatchStatus] = useState<string | null>(null);

  const processStdFrameFiles = async (rawFiles: File[]) => {
    const files = rawFiles.filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name)
    );
    if (files.length === 0) return;

    if (files.length === 1) {
      const file = files[0];
      const dataUrl = await readFileAsDataUrl(file);
      const analysis = await analyzeFrameImage(dataUrl);
      setNewStdFrameOverlayUrl(dataUrl);
      setNewStdFrameFileName(file.name);
      if (!newStdFrameName.trim()) {
        setNewStdFrameName(file.name.replace(/\.[^.]+$/, ''));
      }
      setNewStdFramePixelSize({
        width: analysis.pixelWidth,
        height: analysis.pixelHeight,
      });
      setNewStdFrameDetectedSlots(analysis.detectedSlots);
      setNewStdFramePunchSlots(analysis.punchSlotsOnOpaqueFrame);
      setStdFrameBatchStatus(null);
      return;
    }

    // Nhiều file cùng lúc: phân tích và lưu hàng loạt trong 1 lượt
    const batchInputs: Parameters<ControlSidebarProps['onAddStandardFrames']>[0] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setStdFrameBatchStatus(`Đang xử lý ${i + 1}/${files.length} frame...`);
      const dataUrl = await readFileAsDataUrl(file);
      const analysis = await analyzeFrameImage(dataUrl);
      const detected = analysis.detectedSlots[0];
      batchInputs.push({
        name: file.name.replace(/\.[^.]+$/, '') || `Frame ${i + 1}`,
        widthMm: photoWidthMm,
        heightMm: photoHeightMm,
        pixelWidth: analysis.pixelWidth,
        pixelHeight: analysis.pixelHeight,
        customSlots: detected ? [detected] : undefined,
        slotArea: detected
          ? { top: 0, bottom: 0, left: 0, right: 0, gapX: 0, gapY: 0 }
          : { top: 0.05, bottom: 0.05, left: 0.05, right: 0.05, gapX: 0, gapY: 0 },
        punchSlotsOnOpaqueFrame: analysis.punchSlotsOnOpaqueFrame,
        overlayImageUrl: dataUrl,
      });
    }
    onAddStandardFrames(batchInputs);
    setNewStdFrameName('');
    setNewStdFrameOverlayUrl('');
    setNewStdFrameFileName('');
    setNewStdFramePixelSize(null);
    setNewStdFrameDetectedSlots([]);
    setShowAddStdFrame(false);
    setStdFrameExpanded(true);
    setStdFrameBatchStatus(`✓ Đã thêm ${batchInputs.length} Frame vào kho`);
  };

  const handlePickStdFrameFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    try {
      await processStdFrameFiles(files);
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveNewStdFrame = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newStdFrameName.trim();
    if (!trimmed || !newStdFrameOverlayUrl) return;
    const detected = newStdFrameDetectedSlots[0];
    onAddStandardFrames([
      {
        name: trimmed,
        widthMm: photoWidthMm,
        heightMm: photoHeightMm,
        pixelWidth: newStdFramePixelSize?.width,
        pixelHeight: newStdFramePixelSize?.height,
        customSlots: detected ? [detected] : undefined,
        slotArea: detected
          ? { top: 0, bottom: 0, left: 0, right: 0, gapX: 0, gapY: 0 }
          : { top: 0.05, bottom: 0.05, left: 0.05, right: 0.05, gapX: 0, gapY: 0 },
        punchSlotsOnOpaqueFrame: newStdFramePunchSlots,
        overlayImageUrl: newStdFrameOverlayUrl,
      },
    ]);
    setNewStdFrameName('');
    setNewStdFrameOverlayUrl('');
    setNewStdFrameFileName('');
    setNewStdFramePixelSize(null);
    setNewStdFrameDetectedSlots([]);
    setShowAddStdFrame(false);
    setStdFrameExpanded(true);
  };

  const inferRowsCols = (pixelWidth: number, pixelHeight: number) => {
    const ratio = pixelWidth / Math.max(1, pixelHeight);
    if (ratio < 0.48) return { rows: 4, cols: 1 };
    if (ratio > 1.2) return { rows: 2, cols: 3 };
    return { rows: 3, cols: 2 };
  };

  const handlePickFrameFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name)
    );
    if (files.length === 0) return;
    try {
      if (files.length === 1) {
        const file = files[0];
        const dataUrl = await readFileAsDataUrl(file);
        const analysis = await analyzeFrameImage(dataUrl);
        setNewFrameOverlayUrl(dataUrl);
        setNewFrameFileName(file.name);
        if (!newFrameName.trim()) {
          setNewFrameName(file.name.replace(/\.[^.]+$/, ''));
        }
        setNewFramePixelSize({
          width: analysis.pixelWidth,
          height: analysis.pixelHeight,
        });
        setNewFrameWidthMm(analysis.suggestedWidthMm);
        setNewFrameHeightMm(analysis.suggestedHeightMm);
        setNewFrameOverlayMode(analysis.overlayMode);
        setNewFramePunchSlots(analysis.punchSlotsOnOpaqueFrame);
        setNewFrameDetectedSlots(analysis.detectedSlots);
        setNewFrameUseDetectedSlots(analysis.detectedSlots.length > 0);
        if (analysis.detectedSlots.length === 0) {
          const { rows, cols } = inferRowsCols(analysis.pixelWidth, analysis.pixelHeight);
          setNewFrameRows(rows);
          setNewFrameCols(cols);
        }
        setPbFrameBatchStatus(null);
        return;
      }

      const batchInputs: Parameters<ControlSidebarProps['onAddCustomFrames']>[0] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setPbFrameBatchStatus(`Đang nạp ${i + 1}/${files.length} frame...`);
        const dataUrl = await readFileAsDataUrl(file);
        const analysis = await analyzeFrameImage(dataUrl);
        const useDetected = analysis.detectedSlots.length > 0;
        const { rows, cols } = inferRowsCols(analysis.pixelWidth, analysis.pixelHeight);
        batchInputs.push({
          name: file.name.replace(/\.[^.]+$/, '') || `Frame ${i + 1}`,
          slotPreset: 'custom-grid',
          widthMm: analysis.suggestedWidthMm,
          heightMm: analysis.suggestedHeightMm,
          pixelWidth: analysis.pixelWidth,
          pixelHeight: analysis.pixelHeight,
          customSlots: useDetected ? analysis.detectedSlots : undefined,
          gridRows: rows,
          gridCols: cols,
          slotArea: newFrameSlotArea,
          overlayMode: analysis.overlayMode,
          punchSlotsOnOpaqueFrame: analysis.punchSlotsOnOpaqueFrame,
          overlayImageUrl: dataUrl,
        });
      }
      onAddCustomFrames(batchInputs);
      setNewFrameName('');
      setNewFrameOverlayUrl('');
      setNewFrameFileName('');
      setNewFramePixelSize(null);
      setNewFrameDetectedSlots([]);
      setNewFrameUseDetectedSlots(false);
      setShowAddFrame(false);
      setPbFrameExpanded(true);
      setPbFrameBatchStatus(`✓ Đã thêm ${batchInputs.length} Frame Photobooth`);
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveNewFrame = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFrameName.trim();
    if (!trimmed || !newFrameOverlayUrl) return;
    const useDetected =
      newFrameUseDetectedSlots && newFrameDetectedSlots.length > 0;
    const rows = Math.max(1, Math.min(8, Math.round(newFrameRows || 1)));
    const cols = Math.max(1, Math.min(8, Math.round(newFrameCols || 1)));
    onAddCustomFrames([
      {
        name: trimmed,
        slotPreset: 'custom-grid',
        widthMm: Math.max(20, Math.min(300, newFrameWidthMm || 100)),
        heightMm: Math.max(20, Math.min(300, newFrameHeightMm || 150)),
        pixelWidth: newFramePixelSize?.width,
        pixelHeight: newFramePixelSize?.height,
        customSlots: useDetected ? newFrameDetectedSlots : undefined,
        gridRows: rows,
        gridCols: cols,
        slotArea: newFrameSlotArea,
        overlayMode: newFrameOverlayMode,
        punchSlotsOnOpaqueFrame: newFramePunchSlots,
        overlayImageUrl: newFrameOverlayUrl,
      },
    ]);
    setNewFrameName('');
    setNewFrameOverlayUrl('');
    setNewFrameFileName('');
    setNewFramePixelSize(null);
    setNewFrameDetectedSlots([]);
    setNewFrameUseDetectedSlots(false);
    setNewFramePunchSlots(true);
    setShowAddFrame(false);
  };

  const startEditingMaterial = (mat: MaterialConfig) => {
    setShowAddMaterial(false);
    setEditingMatId(mat.id);
    setEditMatName(mat.shortName);
    setEditMatPackPrice(mat.packPriceVnd);
    setEditMatSheetsPerPack(mat.defaultSheetsPerPack);
    setEditMatInkCost(mat.defaultInkCostPerSheetVnd);
  };

  const handleSaveEditMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMatId) return;
    const trimmed = editMatName.trim();
    if (!trimmed) return;
    onUpdateMaterial(editingMatId, {
      name: trimmed,
      packPriceVnd: Math.max(0, editMatPackPrice || 0),
      sheetsPerPack: Math.max(1, editMatSheetsPerPack || 1),
      inkCostPerSheetVnd: Math.max(0, editMatInkCost || 0),
    });
    setEditingMatId(null);
  };

  const handleSaveNewMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMatName.trim();
    if (!trimmed) return;
    onAddMaterial({
      name: trimmed,
      packPriceVnd: Math.max(0, newMatPackPrice || 0),
      sheetsPerPack: Math.max(1, newMatSheetsPerPack || 1),
      inkCostPerSheetVnd: Math.max(0, newMatInkCost || 0),
    });
    setNewMatName('');
    setShowAddMaterial(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const entries = await extractFilesFromDataTransfer(e.dataTransfer);
    if (entries.length > 0) {
      await onAddFiles(entries);
    }
  };

  return (
    <aside className="w-full lg:w-[400px] shrink-0 bg-white border-r border-slate-200 flex flex-col lg:h-full lg:overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-slate-200 bg-gradient-to-br from-slate-900 to-slate-800 text-white shrink-0 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-sky-500/20 border border-sky-400/30">
            <Printer className="w-5 h-5 text-sky-300" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight">
              Print Layout
            </h1>
          </div>
        </div>

        {/* Chuyển đổi 2 mục: In ảnh thường & In ảnh Photobooth */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-950/50 p-1 rounded-xl border border-slate-700/70">
          <button
            type="button"
            onClick={() => onAppModeChange('standard')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition-all ${
              appMode === 'standard'
                ? 'bg-sky-500 text-white shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            In ảnh thường
          </button>
          <button
            type="button"
            onClick={() => onAppModeChange('photobooth')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition-all ${
              appMode === 'photobooth'
                ? 'bg-pink-500 text-white shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            In ảnh Photobooth
          </button>
        </div>
      </div>

      {/* Scrollable controls */}
      <div className="p-4 space-y-5 overflow-y-auto flex-1">
        {/* 0. Nạp ảnh / Thư mục ảnh */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <ImagePlus className="w-3.5 h-3.5 text-sky-600" />
              Nạp ảnh / Thư mục khách
            </span>
            {totalUniquePhotos > 0 && (
              <button
                type="button"
                onClick={onClearPhotos}
                className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                Xóa hết ({totalUniquePhotos})
              </button>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => void handleDrop(e)}
            className={`rounded-xl border-2 border-dashed p-3.5 text-center transition-all ${isDraggingOver
              ? 'border-sky-500 bg-sky-50'
              : 'border-slate-300 bg-slate-50/70 hover:border-sky-400'
              }`}
          >
            <p className="text-xs font-medium text-slate-700">
              Kéo thả <strong>nhiều ảnh</strong> hoặc <strong>cả thư mục</strong> vào đây
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Hỗ trợ thư mục con theo size (ví dụ: 4x6/, 6x9/)
            </p>
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-white border border-slate-300 hover:border-sky-500 hover:text-sky-700 text-xs font-semibold text-slate-700 shadow-sm"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Chọn nhiều ảnh
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-xs font-semibold text-white shadow-sm"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Chọn thư mục
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onAddFiles(extractFilesFromFileList(e.target.files));
                }
                e.target.value = '';
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              accept="image/*"
              multiple
              // eslint-disable-next-line react/no-unknown-property
              {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onAddFiles(extractFilesFromFileList(e.target.files));
                }
                e.target.value = '';
              }}
            />
          </div>
        </section>

        {/* 1. Chọn vật tư in */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-sky-600" />
              1. Vật tư in
            </label>
            <button
              type="button"
              onClick={() => {
                setEditingMatId(null);
                setShowAddMaterial((v) => !v);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 hover:text-sky-700"
            >
              {showAddMaterial ? (
                <>
                  <X className="w-3 h-3" />
                  Đóng
                </>
              ) : (
                <>
                  <Plus className="w-3 h-3" />
                  Thêm vật tư
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-1.5">
            {materials.map((mat) => {
              const active = mat.id === materialId;
              const isEditing = editingMatId === mat.id;
              return (
                <div key={mat.id} className="space-y-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onMaterialChange(mat.id)}
                      className={`flex-1 min-w-0 text-left px-3 py-2 rounded-xl border transition-all ${active
                        ? 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/15'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                    >
                      <span className="text-xs font-bold text-slate-900 truncate block">
                        {mat.shortName}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        isEditing ? setEditingMatId(null) : startEditingMaterial(mat)
                      }
                      title="Sửa vật tư"
                      className={`p-2 rounded-xl border transition-colors ${
                        isEditing
                          ? 'border-sky-500 bg-sky-50 text-sky-700'
                          : 'border-slate-200 text-slate-400 hover:text-sky-700 hover:border-sky-300 hover:bg-sky-50/60'
                      }`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={materials.length <= 1}
                      onClick={() => {
                        if (isEditing) setEditingMatId(null);
                        onDeleteMaterial(mat.id);
                      }}
                      title={
                        materials.length <= 1
                          ? 'Cần giữ lại ít nhất 1 vật tư'
                          : 'Xóa vật tư này'
                      }
                      className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-35 disabled:pointer-events-none"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={handleSaveEditMaterial}
                      className="bg-slate-50 border border-sky-200 rounded-xl p-2.5 space-y-2"
                    >
                      <input
                        type="text"
                        required
                        placeholder="Tên vật tư"
                        value={editMatName}
                        onChange={(e) => setEditMatName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium focus:border-sky-500 focus:outline-none"
                      />
                      <div className="grid grid-cols-3 gap-1.5">
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Giá xấp (đ)</span>
                          <input
                            type="number"
                            min={0}
                            step={500}
                            value={editMatPackPrice}
                            onChange={(e) => setEditMatPackPrice(Number(e.target.value))}
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Tờ / xấp</span>
                          <input
                            type="number"
                            min={1}
                            max={500}
                            value={editMatSheetsPerPack}
                            onChange={(e) => setEditMatSheetsPerPack(Number(e.target.value))}
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Mực/tờ (đ)</span>
                          <input
                            type="number"
                            min={0}
                            step={100}
                            value={editMatInkCost}
                            onChange={(e) => setEditMatInkCost(Number(e.target.value))}
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                          />
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingMatId(null)}
                          className="py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold"
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          className="py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                        >
                          Lưu thay đổi
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>

          {showAddMaterial && (
            <form
              onSubmit={handleSaveNewMaterial}
              className="bg-slate-50 border border-sky-200 rounded-xl p-3 space-y-2"
            >
              <div className="text-xs font-bold text-slate-800">
                Thêm vật liệu mới
              </div>
              <input
                type="text"
                required
                placeholder="Tên vật tư (VD: Giấy lụa mờ 260g)"
                value={newMatName}
                onChange={(e) => setNewMatName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-sky-500 focus:outline-none"
              />
              <div className="grid grid-cols-3 gap-1.5">
                <label className="block">
                  <span className="text-[10px] text-slate-500">Giá xấp (đ)</span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={newMatPackPrice}
                    onChange={(e) => setNewMatPackPrice(Number(e.target.value))}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">Tờ / xấp</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={newMatSheetsPerPack}
                    onChange={(e) => setNewMatSheetsPerPack(Number(e.target.value))}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">Mực/tờ (đ)</span>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={newMatInkCost}
                    onChange={(e) => setNewMatInkCost(Number(e.target.value))}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="w-full py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-colors"
              >
                Lưu & Chọn vật tư này
              </button>
            </form>
          )}
        </section>

        {appMode === 'standard' ? (
          /* 2. Kích thước ảnh chuẩn */
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStdSizeCollapsed((v) => !v)}
                className="text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800 flex items-center gap-1.5"
              >
                <Maximize2 className="w-3.5 h-3.5 text-sky-600" />
                2. Kích thước ảnh
                {stdSizeCollapsed ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
              {stdSizeCollapsed && (
                <button
                  type="button"
                  onClick={() => setStdSizeCollapsed(false)}
                  className="text-[11px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full"
                >
                  {photoWidthMm} × {photoHeightMm} mm
                </button>
              )}
            </div>
            {!stdSizeCollapsed && (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  {SIZE_PRESETS.map((preset) => {
                    const active = presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectPreset(preset.id)}
                        className={`px-2.5 py-1.5 rounded-lg border text-left transition-all ${active
                          ? 'border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-500/20'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700'
                          }`}
                      >
                        <div className="text-xs font-semibold">{preset.label}</div>
                        <div className="text-[10px] text-slate-500">
                          {preset.widthMm} × {preset.heightMm} mm
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-slate-500">Rộng tùy chỉnh (mm)</span>
                    <input
                      type="number"
                      min={5}
                      max={210}
                      step={1}
                      value={photoWidthMm}
                      onChange={(e) => {
                        const nextW = Math.max(5, Math.min(210, Number(e.target.value) || 5));
                        onCustomSizeChange(nextW, photoHeightMm);
                      }}
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-500">Cao tùy chỉnh (mm)</span>
                    <input
                      type="number"
                      min={5}
                      max={297}
                      step={1}
                      value={photoHeightMm}
                      onChange={(e) => {
                        const nextH = Math.max(5, Math.min(297, Number(e.target.value) || 5));
                        onCustomSizeChange(photoWidthMm, nextH);
                      }}
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                </div>
              </>
            )}

            {/* Frame / Khung viền cho ảnh in thường (tự thu gọn khi tắt, tải nhiều frame cùng lúc) */}
            {(() => {
              const selectedStdFrame =
                standardFrames.find((f) => f.id === selectedStandardFrameId) ??
                standardFrames[0];
              const isExpanded = stdFrameExpanded || showAddStdFrame;
              const area = selectedStdFrame?.slotArea ?? {
                top: 0,
                bottom: 0,
                left: 0,
                right: 0,
                gapX: 0,
                gapY: 0,
              };
              const slot0 = selectedStdFrame?.customSlots?.[0];
              const effectiveArea = slot0
                ? {
                    top: slot0.y,
                    bottom: Math.max(0, 1 - (slot0.y + slot0.height)),
                    left: slot0.x,
                    right: Math.max(0, 1 - (slot0.x + slot0.width)),
                  }
                : area;
              const isEditingSelected =
                Boolean(selectedStdFrame) && editingStdFrameId === selectedStdFrame?.id;

              return (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStdFrameExpanded((v) => !v)}
                      className="text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800 flex items-center gap-1 min-w-0"
                    >
                      <Frame className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      <span className="truncate">Khung Frame</span>
                      {standardFrames.length > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                          {standardFrames.length}
                        </span>
                      )}
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const nextEnabled = !standardFrameEnabled;
                          onToggleStandardFrame(nextEnabled);
                          if (nextEnabled) {
                            setStdFrameExpanded(true);
                          } else {
                            setStdFrameExpanded(false);
                            setShowAddStdFrame(false);
                            setEditingStdFrameId(null);
                          }
                        }}
                        disabled={standardFrames.length === 0 && !standardFrameEnabled}
                        title={
                          standardFrames.length === 0
                            ? 'Hãy thêm ít nhất 1 Frame PNG trước'
                            : 'Bật / Tắt ghép Frame lên ảnh'
                        }
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${
                          standardFrameEnabled
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200 disabled:opacity-50'
                        }`}
                      >
                        {standardFrameEnabled ? 'Đang BẬT' : 'Đang TẮT'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextOpen = !showAddStdFrame;
                          setShowAddStdFrame(nextOpen);
                          if (nextOpen) setStdFrameExpanded(true);
                        }}
                        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-sky-600 hover:text-sky-700"
                      >
                        {showAddStdFrame ? (
                          <>
                            <X className="w-3 h-3" />
                            Đóng
                          </>
                        ) : (
                          <>
                            <Plus className="w-3 h-3" />
                            Thêm
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <input
                    ref={stdFrameFileInputRef}
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => void handlePickStdFrameFile(e)}
                  />

                  {stdFrameBatchStatus && (
                    <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 flex items-center justify-between">
                      <span>{stdFrameBatchStatus}</span>
                      <button
                        type="button"
                        onClick={() => setStdFrameBatchStatus(null)}
                        className="text-emerald-600 hover:text-emerald-800"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {/* Trạng thái thu gọn */}
                  {!isExpanded && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-[11px]">
                      {standardFrameEnabled && selectedStdFrame ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setStdFrameExpanded(true)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left"
                          >
                            {selectedStdFrame.overlayImageUrl && (
                              <img
                                src={selectedStdFrame.overlayImageUrl}
                                alt={selectedStdFrame.name}
                                className="w-5 h-7 object-contain rounded border border-slate-200 bg-white shrink-0"
                              />
                            )}
                            <span className="truncate font-semibold text-slate-800">
                              {standardFrameAssignMode === 'manual'
                                ? 'Tự chọn Frame từng ô trên A4'
                                : standardFrameAssignMode === 'cycle'
                                ? `Lần lượt ${standardFrames.length} Frame (1→N)`
                                : `Đang ghép: ${selectedStdFrame.name}`}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setStdFrameExpanded(true)}
                            className="text-[10px] font-semibold text-sky-600 hover:text-sky-700 shrink-0"
                          >
                            Đổi Frame
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="text-slate-500 truncate">
                            {standardFrames.length === 0
                              ? 'Chưa có Frame · Đang in ảnh thường'
                              : `Đã thu gọn · ${standardFrames.length} Frame trong kho`}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              standardFrames.length === 0
                                ? setShowAddStdFrame(true)
                                : setStdFrameExpanded(true)
                            }
                            className="text-[10px] font-semibold text-sky-600 hover:text-sky-700 shrink-0"
                          >
                            {standardFrames.length === 0 ? '+ Tải lên' : 'Mở kho'}
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {/* Khu vực mở rộng */}
                  {isExpanded && (
                    <div className="space-y-2">
                      {showAddStdFrame && (
                        <form
                          onSubmit={handleSaveNewStdFrame}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setIsStdFrameDragging(true);
                          }}
                          onDragLeave={(e) => {
                            e.stopPropagation();
                            setIsStdFrameDragging(false);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setIsStdFrameDragging(false);
                            const dropped = Array.from(e.dataTransfer.files ?? []);
                            void processStdFrameFiles(dropped);
                          }}
                          className={`border rounded-xl p-2.5 space-y-2 transition-colors ${
                            isStdFrameDragging
                              ? 'bg-sky-100/80 border-sky-500'
                              : 'bg-sky-50/70 border-sky-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => stdFrameFileInputRef.current?.click()}
                            className="w-full py-2.5 px-2.5 rounded-lg border border-dashed border-sky-400 bg-white hover:bg-sky-50 text-xs font-semibold text-sky-700 flex flex-col items-center justify-center gap-1"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Upload className="w-3.5 h-3.5" />
                              {newStdFrameFileName
                                ? `Đã chọn: ${newStdFrameFileName}`
                                : 'Chọn 1 hoặc nhiều Frame cùng lúc'}
                            </span>
                            <span className="text-[10px] font-normal text-slate-500">
                              Chọn nhiều file PNG/JPG (hoặc kéo thả vào đây) để nạp hàng loạt
                            </span>
                          </button>

                          {newStdFrameOverlayUrl && (
                            <>
                              <input
                                type="text"
                                placeholder="Tên Frame (vd: Frame 6x9 Vintage)"
                                value={newStdFrameName}
                                onChange={(e) => setNewStdFrameName(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-sky-500 focus:outline-none"
                                required
                              />
                              <div className="space-y-1.5 bg-white border border-sky-100 rounded-lg p-2">
                                <div className="flex items-center gap-2">
                                  <img
                                    src={newStdFrameOverlayUrl}
                                    alt="Preview frame"
                                    className="w-10 h-12 object-contain rounded border border-slate-200 bg-slate-50 shrink-0"
                                  />
                                  <div className="text-[10px] text-slate-600 leading-relaxed min-w-0">
                                    {newStdFramePixelSize && (
                                      <div className="font-semibold text-slate-800">
                                        {newStdFramePixelSize.width} × {newStdFramePixelSize.height} px
                                      </div>
                                    )}
                                    {newStdFrameDetectedSlots.length > 0 ? (
                                      <div className="text-emerald-700 font-semibold">
                                        ✓ Đã tự nhận diện ô ảnh trong suốt trên Frame
                                      </div>
                                    ) : (
                                      <div className="text-amber-700">
                                        Frame chưa đục lỗ PNG → bật tự đục ô giữa hoặc chỉnh lề
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {newStdFrameDetectedSlots.length === 0 && (
                                  <label className="flex items-center gap-1.5 text-[10px] text-slate-700 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={newStdFramePunchSlots}
                                      onChange={(e) =>
                                        setNewStdFramePunchSlots(e.target.checked)
                                      }
                                      className="rounded border-slate-300 text-sky-600"
                                    />
                                    Tự đục ô trong suốt ở giữa để hiện ảnh bên dưới
                                  </label>
                                )}
                              </div>
                              <button
                                type="submit"
                                disabled={!newStdFrameName.trim()}
                                className="w-full py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-xs font-semibold"
                              >
                                Lưu Frame vào kho
                              </button>
                            </>
                          )}
                        </form>
                      )}

                      {standardFrames.length === 0 ? (
                        !showAddStdFrame && (
                          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                            Chưa có Frame cho ảnh thường. Bấm <b>+ Thêm</b> để tải 1 hoặc nhiều khung viền (vd: bộ khung 6×9).
                          </div>
                        )
                      ) : (
                        <>
                          {/* Chế độ áp dụng: 1 Frame chung / Tự chọn từng ô / Lần lượt */}
                          {standardFrames.length > 0 && (
                            <div className="space-y-1">
                              <div className="grid grid-cols-3 gap-0.5 bg-slate-200/70 p-0.5 rounded-lg text-[10px] font-bold">
                                <button
                                  type="button"
                                  onClick={() => onChangeStandardFrameAssignMode('single')}
                                  className={`py-1 px-1 rounded-md transition-colors truncate ${
                                    standardFrameAssignMode === 'single'
                                      ? 'bg-white text-slate-900 shadow-sm'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  1 Frame chung
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onChangeStandardFrameAssignMode('manual')}
                                  className={`py-1 px-1 rounded-md transition-colors truncate ${
                                    standardFrameAssignMode === 'manual'
                                      ? 'bg-white text-sky-700 shadow-sm'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Tự chọn từng ô
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onChangeStandardFrameAssignMode('cycle')}
                                  className={`py-1 px-1 rounded-md transition-colors truncate ${
                                    standardFrameAssignMode === 'cycle'
                                      ? 'bg-white text-sky-700 shadow-sm'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Lần lượt 1→N
                                </button>
                              </div>
                              <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 px-0.5">
                                <span className="truncate">
                                  {standardFrameAssignMode === 'manual'
                                    ? 'Kéo Frame bên dưới thả vào ô A4 hoặc bấm «Chọn Frame» trên ô'
                                    : standardFrameAssignMode === 'cycle'
                                    ? 'Tự xếp lần lượt từng Frame · vẫn đổi riêng từng ô trên A4 được'
                                    : 'Áp dụng 1 Frame chung · rê vào ô A4 hoặc kéo Frame thả để đổi riêng'}
                                </span>
                                {hasStandardCellOverrides && (
                                  <button
                                    type="button"
                                    onClick={onResetStandardCellOverrides}
                                    className="text-sky-600 hover:text-sky-700 font-semibold shrink-0"
                                  >
                                    Đặt lại
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Lưới thumbnail gọn, hỗ trợ kéo trực tiếp vào từng ô trên A4 */}
                          <div className="grid grid-cols-3 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
                            {standardFrames.map((frame) => {
                              const isSelected = frame.id === selectedStdFrame?.id;
                              return (
                                <div
                                  key={frame.id}
                                  draggable
                                  onDragStart={(e) => {
                                    e.dataTransfer.setData(
                                      'application/x-std-frame-id',
                                      frame.id
                                    );
                                    e.dataTransfer.effectAllowed = 'copy';
                                  }}
                                  className={`relative group rounded-xl border transition-all overflow-hidden bg-white cursor-grab active:cursor-grabbing ${
                                    isSelected && standardFrameEnabled
                                      ? 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/20'
                                      : isSelected
                                      ? 'border-sky-300 bg-slate-50'
                                      : 'border-slate-200 hover:border-slate-300'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onSelectStandardFrame(frame.id)}
                                    className="w-full p-1.5 text-center flex flex-col items-center gap-1"
                                    title={`${frame.name} — Bấm để chọn hoặc kéo thả vào ô trên A4`}
                                  >
                                    {frame.overlayImageUrl && (
                                      <img
                                        src={frame.overlayImageUrl}
                                        alt={frame.name}
                                        className="w-full h-14 object-contain rounded bg-slate-50"
                                      />
                                    )}
                                    <div className="w-full text-[10px] font-bold text-slate-800 truncate">
                                      {frame.name}
                                    </div>
                                  </button>
                                  {isSelected && standardFrameEnabled && (
                                    <span className="absolute top-1 left-1 w-4 h-4 rounded-full bg-sky-600 text-white flex items-center justify-center shadow">
                                      <Check className="w-2.5 h-2.5" />
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (editingStdFrameId === frame.id) {
                                        setEditingStdFrameId(null);
                                      }
                                      onDeleteStandardFrame(frame.id);
                                    }}
                                    title="Xóa frame này"
                                    className="absolute top-1 right-1 w-4 h-4 rounded-full bg-white/90 border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-300 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                                  >
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>

                          {/* Thanh chỉnh nhanh Frame đang chọn */}
                          {selectedStdFrame && (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-bold text-slate-800 truncate">
                                    Đang chọn: {selectedStdFrame.name}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {standardFrameEnabled
                                      ? 'Đang áp dụng vào mỗi ô ảnh'
                                      : 'Đã chọn (đang tắt)'}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingStdFrameId(
                                      isEditingSelected ? null : selectedStdFrame.id
                                    )
                                  }
                                  title="Chỉnh viền lồng ảnh"
                                  className={`px-2 py-1 rounded-lg border text-[10px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                    isEditingSelected
                                      ? 'border-sky-500 bg-sky-50 text-sky-700'
                                      : 'border-slate-200 bg-white text-slate-600 hover:text-sky-600 hover:border-sky-200'
                                  }`}
                                >
                                  <Pencil className="w-3 h-3" />
                                  Chỉnh viền
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditingSelected) setEditingStdFrameId(null);
                                    onDeleteStandardFrame(selectedStdFrame.id);
                                  }}
                                  title="Xóa frame đang chọn"
                                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-200"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {isEditingSelected && (
                                <div className="bg-sky-50/60 border border-sky-200 rounded-xl p-2.5 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-bold text-sky-800">
                                      Căn vùng ảnh bên trong: {selectedStdFrame.name}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setEditingStdFrameId(null)}
                                      className="text-[10px] font-semibold text-slate-500 hover:text-slate-700"
                                    >
                                      Xong
                                    </button>
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    {(
                                      [
                                        ['top', 'Lề trên'],
                                        ['bottom', 'Lề dưới'],
                                        ['left', 'Lề trái'],
                                        ['right', 'Lề phải'],
                                      ] as const
                                    ).map(([side, label]) => {
                                      const pct = Math.round(
                                        (effectiveArea[side] ?? 0) * 100
                                      );
                                      return (
                                        <label key={side} className="block space-y-0.5">
                                          <div className="flex justify-between text-[10px] text-slate-600">
                                            <span>{label}</span>
                                            <span className="font-semibold text-slate-800">
                                              {pct}%
                                            </span>
                                          </div>
                                          <input
                                            type="range"
                                            min={0}
                                            max={35}
                                            step={1}
                                            value={pct}
                                            onChange={(e) => {
                                              const val =
                                                Math.max(
                                                  0,
                                                  Math.min(35, Number(e.target.value))
                                                ) / 100;
                                              onUpdateStandardFrame(
                                                selectedStdFrame.id,
                                                {
                                                  customSlots: undefined,
                                                  slotArea: {
                                                    top: effectiveArea.top,
                                                    bottom: effectiveArea.bottom,
                                                    left: effectiveArea.left,
                                                    right: effectiveArea.right,
                                                    gapX: 0,
                                                    gapY: 0,
                                                    [side]: val,
                                                  },
                                                }
                                              );
                                            }}
                                            className="w-full accent-sky-600"
                                          />
                                        </label>
                                      );
                                    })}
                                  </div>
                                  <label className="flex items-center gap-1.5 text-[10px] text-slate-700 cursor-pointer pt-0.5">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(
                                        selectedStdFrame.punchSlotsOnOpaqueFrame
                                      )}
                                      onChange={(e) =>
                                        onUpdateStandardFrame(selectedStdFrame.id, {
                                          punchSlotsOnOpaqueFrame: e.target.checked,
                                        })
                                      }
                                      className="rounded border-slate-300 text-sky-600"
                                    />
                                    Tự đục ô trong suốt ở vùng ảnh (dùng cho Frame JPG/nền kín)
                                  </label>
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </section>
        ) : (
          /* 2. Chọn Frame Photobooth & Thêm Frame PNG */
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPbFrameExpanded((v) => !v)}
                className="text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800 flex items-center gap-1.5"
              >
                <Frame className="w-3.5 h-3.5 text-pink-600" />
                2. Chọn Frame Photobooth
                {photoboothFrames.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-pink-50 text-pink-700 text-[10px] font-bold">
                    {photoboothFrames.length}
                  </span>
                )}
                {pbFrameExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !showAddFrame;
                  setShowAddFrame(next);
                  if (next) setPbFrameExpanded(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-pink-600 hover:text-pink-700"
              >
                {showAddFrame ? (
                  <>
                    <X className="w-3 h-3" />
                    Đóng
                  </>
                ) : (
                  <>
                    <Plus className="w-3 h-3" />
                    Thêm Frame PNG
                  </>
                )}
              </button>
            </div>

            {pbFrameBatchStatus && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 flex items-center justify-between">
                <span>{pbFrameBatchStatus}</span>
                <button
                  type="button"
                  onClick={() => setPbFrameBatchStatus(null)}
                  className="text-emerald-600 hover:text-emerald-800"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {!pbFrameExpanded && !showAddFrame && (() => {
              const activePb = photoboothFrames.find((f) => f.id === selectedFrameId);
              return (
                <button
                  type="button"
                  onClick={() => setPbFrameExpanded(true)}
                  className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-100/80 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="truncate font-semibold text-slate-700">
                    {activePb
                      ? `Đang chọn: ${activePb.name} (${activePb.widthMm}×${activePb.heightMm}mm)`
                      : `Chưa chọn Frame (${photoboothFrames.length} Frame)`}
                  </span>
                  <span className="text-[10px] font-semibold text-pink-600 shrink-0">
                    Mở danh sách
                  </span>
                </button>
              );
            })()}

            {(pbFrameExpanded || showAddFrame) && (
            <div className="grid grid-cols-1 gap-1.5 max-h-72 overflow-y-auto pr-0.5">
              {photoboothFrames.length === 0 && !showAddFrame && (
                <div className="rounded-xl border border-dashed border-pink-300 bg-pink-50/40 p-3.5 text-center space-y-2">
                  <p className="text-xs text-slate-600">
                    Chưa có Frame nào. Hãy tải Frame PNG bạn tự thiết kế lên hệ thống.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAddFrame(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-xs font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm Frame PNG
                  </button>
                </div>
              )}
              {photoboothFrames.map((frame) => {
                const active = frame.id === selectedFrameId;
                const isEditing = editingFrameId === frame.id;
                const frameArea = frame.slotArea ?? DEFAULT_SLOT_AREA;
                const frameRows = frame.gridRows ?? 3;
                const frameCols = frame.gridCols ?? 2;
                return (
                  <div key={frame.id} className="space-y-1.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectFrame(frame.id)}
                        className={`flex-1 min-w-0 text-left px-3 py-2 rounded-xl border transition-all flex items-center gap-2.5 ${
                          active
                            ? 'border-pink-500 bg-pink-50/70 ring-2 ring-pink-500/15'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        {frame.overlayImageUrl ? (
                          <img
                            src={frame.overlayImageUrl}
                            alt={frame.name}
                            className="w-7 h-9 object-contain rounded border border-slate-200 bg-slate-50 shrink-0"
                          />
                        ) : (
                          <span
                            className="w-7 h-9 rounded border shrink-0"
                            style={{
                              backgroundColor: frame.backgroundColor,
                              borderColor: frame.accentColor || '#CBD5E1',
                            }}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {frame.name}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {frame.widthMm} × {frame.heightMm} mm · {frame.slotCount} ô ảnh
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectFrame(frame.id);
                          setEditingFrameId(isEditing ? null : frame.id);
                        }}
                        title="Căn chỉnh ô ảnh trên Frame"
                        className={`p-2 rounded-xl border transition-colors ${
                          isEditing
                            ? 'border-pink-500 bg-pink-50 text-pink-600'
                            : 'border-slate-200 text-slate-500 hover:text-pink-600 hover:border-pink-200 hover:bg-pink-50'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) setEditingFrameId(null);
                          onDeleteCustomFrame(frame.id);
                        }}
                        title="Xóa frame này"
                        className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {isEditing && (
                      <div className="bg-pink-50/50 border border-pink-200 rounded-xl p-2.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-pink-800">
                            Căn ô ảnh trực tiếp trên Frame
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingFrameId(null)}
                            className="text-[10px] font-semibold text-slate-500 hover:text-slate-700"
                          >
                            Xong
                          </button>
                        </div>

                        <FrameGridControls
                          widthMm={frame.widthMm}
                          heightMm={frame.heightMm}
                          rows={frameRows}
                          cols={frameCols}
                          punchSlotsOnOpaqueFrame={Boolean(frame.punchSlotsOnOpaqueFrame)}
                          slotArea={frameArea}
                          hasDetectedCustomSlots={Boolean(
                            frame.customSlots && frame.customSlots.length > 0
                          )}
                          onChange={(patch) => {
                            const nextRows = patch.rows ?? frameRows;
                            const nextCols = patch.cols ?? frameCols;
                            const nextArea = patch.slotArea ?? frameArea;
                            const switchingFromDetected =
                              patch.rows !== undefined ||
                              patch.cols !== undefined ||
                              patch.slotArea !== undefined;
                            onUpdateCustomFrame(frame.id, {
                              ...(patch.widthMm !== undefined ? { widthMm: patch.widthMm } : {}),
                              ...(patch.heightMm !== undefined ? { heightMm: patch.heightMm } : {}),
                              ...(patch.punchSlotsOnOpaqueFrame !== undefined
                                ? { punchSlotsOnOpaqueFrame: patch.punchSlotsOnOpaqueFrame }
                                : {}),
                              ...(switchingFromDetected
                                ? {
                                    slotPreset: 'custom-grid',
                                    customSlots: undefined,
                                    gridRows: nextRows,
                                    gridCols: nextCols,
                                    slotArea: nextArea,
                                    slotCount: nextRows * nextCols,
                                  }
                                : {}),
                            });
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            )}

            {showAddFrame && (
              <form
                onSubmit={handleSaveNewFrame}
                className="bg-pink-50/60 border border-pink-200 rounded-xl p-3 space-y-2.5"
              >
                <div className="text-xs font-bold text-slate-800">
                  Thêm Frame ảnh tự thiết kế
                </div>

                <button
                  type="button"
                  onClick={() => frameFileInputRef.current?.click()}
                  className="w-full flex flex-col items-center justify-center gap-0.5 px-3 py-2 rounded-lg border border-dashed border-pink-400 bg-white hover:bg-pink-50 text-xs font-semibold text-pink-700"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    {newFrameFileName || 'Chọn 1 hoặc nhiều Frame (PNG / JPG)...'}
                  </span>
                  <span className="text-[10px] font-normal text-slate-500">
                    Chọn nhiều file để tải hàng loạt cùng lúc
                  </span>
                </button>
                <input
                  ref={frameFileInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/webp,image/*"
                  className="hidden"
                  onChange={(e) => void handlePickFrameFile(e)}
                />

                {newFramePixelSize && (
                  <div className="rounded-lg bg-white border border-pink-200 px-2.5 py-1.5 text-[10px] text-slate-700 space-y-1">
                    <div>
                      Ảnh gốc: <strong>{newFramePixelSize.width} × {newFramePixelSize.height} px</strong> · Đề xuất:{' '}
                      <strong>{newFrameWidthMm} × {newFrameHeightMm} mm</strong>
                    </div>
                    {newFrameDetectedSlots.length > 0 ? (
                      <label className="flex items-center gap-1.5 text-emerald-700 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newFrameUseDetectedSlots}
                          onChange={(e) => setNewFrameUseDetectedSlots(e.target.checked)}
                          className="accent-emerald-600"
                        />
                        Đã tự nhận diện {newFrameDetectedSlots.length} ô trong suốt trên PNG
                      </label>
                    ) : (
                      <div className="text-sky-700">
                        Frame sẽ đặt ở lớp trên cùng · ảnh nằm ở lớp dưới. Sau khi lưu bạn có thể bấm <strong>Kéo chỉnh ô trên Frame</strong> để kéo từng ô vào đúng vị trí.
                      </div>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  required
                  placeholder="Tên frame (VD: DALAT 2026)"
                  value={newFrameName}
                  onChange={(e) => setNewFrameName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-pink-500 focus:outline-none"
                />

                <FrameGridControls
                  widthMm={newFrameWidthMm}
                  heightMm={newFrameHeightMm}
                  rows={newFrameRows}
                  cols={newFrameCols}
                  punchSlotsOnOpaqueFrame={newFramePunchSlots}
                  slotArea={newFrameSlotArea}
                  hasDetectedCustomSlots={
                    newFrameUseDetectedSlots && newFrameDetectedSlots.length > 0
                  }
                  onChange={(patch) => {
                    if (patch.widthMm !== undefined) setNewFrameWidthMm(patch.widthMm);
                    if (patch.heightMm !== undefined) setNewFrameHeightMm(patch.heightMm);
                    if (patch.punchSlotsOnOpaqueFrame !== undefined) {
                      setNewFramePunchSlots(patch.punchSlotsOnOpaqueFrame);
                    }
                    if (
                      patch.rows !== undefined ||
                      patch.cols !== undefined ||
                      patch.slotArea !== undefined
                    ) {
                      setNewFrameUseDetectedSlots(false);
                    }
                    if (patch.rows !== undefined) setNewFrameRows(patch.rows);
                    if (patch.cols !== undefined) setNewFrameCols(patch.cols);
                    if (patch.slotArea !== undefined) setNewFrameSlotArea(patch.slotArea);
                  }}
                />

                <button
                  type="submit"
                  disabled={!newFrameOverlayUrl}
                  className="w-full py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300 text-white text-xs font-bold transition-colors"
                >
                  Lưu & Dùng Frame này
                </button>
              </form>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2.5">
              <div className="grid grid-cols-2 gap-1 bg-slate-200/70 p-0.5 rounded-lg text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => onPhotoboothPrintModeChange('single')}
                  className={`py-1 px-2 rounded-md transition-colors ${
                    photoboothPrintMode === 'single'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  1 mẫu (nhanh)
                </button>
                <button
                  type="button"
                  onClick={() => onPhotoboothPrintModeChange('multi')}
                  className={`py-1 px-2 rounded-md transition-colors ${
                    photoboothPrintMode === 'multi'
                      ? 'bg-pink-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Phối nhiều mẫu & ảnh
                </button>
              </div>

              {photoboothPrintMode === 'single' ? (
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      Số bản in mỗi tấm Photobooth
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={photoboothCopiesPerCard}
                      onChange={(e) =>
                        onPhotoboothCopiesPerCardChange(
                          Math.max(1, Math.min(50, Number(e.target.value) || 1))
                        )
                      }
                      className="w-16 text-center rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                    />
                  </label>
                  <p className="text-[10px] text-slate-500 leading-snug">
                    Mỗi bộ ảnh đầy đủ sẽ tự tạo 1 tấm mới không trùng. Chọn{' '}
                    <strong>Phối nhiều mẫu & ảnh</strong> để in nhiều mẫu Frame hoặc nhiều bộ ảnh khác nhau trên cùng 1 tờ A4.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={onAddCardSpec}
                      disabled={photoboothFrames.length === 0}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300 text-white text-[11px] font-bold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm tấm mới
                    </button>
                    <button
                      type="button"
                      onClick={onDistributePhotosEvenly}
                      disabled={totalUniquePhotos === 0 || photoboothCardSpecs.length === 0}
                      title="Chia lần lượt từng ảnh vào các tấm để không bị trùng lặp"
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 text-slate-800 text-[11px] font-semibold"
                    >
                      <Shuffle className="w-3 h-3" />
                      Chia không trùng
                    </button>
                  </div>

                  <input
                    ref={cardSpecFileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = e.target.files;
                      const targetId = pendingSpecUploadId;
                      if (files && files.length > 0 && targetId) {
                        void onUploadPhotosForCardSpec(
                          targetId,
                          extractFilesFromFileList(files)
                        );
                      }
                      setPendingSpecUploadId(null);
                      e.target.value = '';
                    }}
                  />

                  <div className="space-y-1.5">
                    {photoboothCardSpecs.map((spec, idx) => {
                      const assignedCount = (spec.slotPhotoIds ?? []).filter(Boolean).length;
                      return (
                        <div
                          key={spec.id}
                          className="rounded-lg border border-slate-200 bg-white p-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-slate-800">
                              Tấm #{idx + 1}
                            </span>
                            <div className="flex items-center gap-1">
                              <div className="inline-flex items-center border border-slate-200 rounded bg-slate-50">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateCardSpec(spec.id, {
                                      copies: Math.max(1, spec.copies - 1),
                                    })
                                  }
                                  className="p-0.5 hover:bg-slate-200 text-slate-600"
                                  aria-label="Giảm bản in tấm"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="px-1.5 text-[10px] font-bold">
                                  ×{spec.copies}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateCardSpec(spec.id, {
                                      copies: Math.min(20, spec.copies + 1),
                                    })
                                  }
                                  className="p-0.5 hover:bg-slate-200 text-slate-600"
                                  aria-label="Tăng bản in tấm"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                              {photoboothCardSpecs.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteCardSpec(spec.id)}
                                  className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                  title="Xóa tấm này"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <select
                              value={spec.frameId}
                              onChange={(e) =>
                                onUpdateCardSpec(spec.id, {
                                  frameId: e.target.value,
                                })
                              }
                              className="flex-1 min-w-0 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-semibold text-slate-800"
                            >
                              {photoboothFrames.map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.name} ({f.widthMm}×{f.heightMm}mm)
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                setPendingSpecUploadId(spec.id);
                                cardSpecFileInputRef.current?.click();
                              }}
                              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-pink-300 bg-pink-50 hover:bg-pink-100 text-pink-700 text-[10px] font-bold"
                              title="Chọn riêng bộ ảnh mới từ máy cho tấm này"
                            >
                              <Upload className="w-3 h-3" />
                              Ảnh riêng
                            </button>
                          </div>
                          {assignedCount > 0 && (
                            <div className="text-[10px] text-emerald-700 font-medium">
                              Đang dùng {assignedCount} ảnh riêng cho tấm này
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* 3. Khe hở cắt, lề an toàn & xoay chiều (dành cho dàn trang A4) */}
        {(appMode === 'standard' || photoboothViewMode === 'a4') && (
          <section className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Scissors className="w-3.5 h-3.5 text-sky-600" />
              3. Khe hở cắt & Xoay chiều
            </label>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700">Khe hở cắt (Gutter)</span>
                  <span className="font-bold text-sky-700">{gutterMm.toFixed(1)} mm</span>
                </div>
                <input
                  type="range"
                  min={MIN_GUTTER_MM}
                  max={MAX_GUTTER_MM}
                  step={0.5}
                  value={gutterMm}
                  onChange={(e) => onGutterChange(Number(e.target.value))}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>

              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700 flex items-center gap-1">
                    <Ruler className="w-3.5 h-3.5 text-slate-400" />
                    Lề an toàn Epson
                  </span>
                  <span className="font-bold text-slate-700">{safeMarginMm} mm</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={15}
                  step={1}
                  value={safeMarginMm}
                  onChange={(e) => onSafeMarginChange(Number(e.target.value))}
                  className="w-full accent-slate-700 cursor-pointer"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <span className="text-xs font-medium text-slate-700 flex items-center gap-1">
                  <RotateCw className="w-3.5 h-3.5 text-slate-400" />
                  Chế độ xoay ô ảnh
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {ORIENTATION_OPTIONS.map((opt) => {
                    const active = orientation === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onOrientationChange(opt.value)}
                        className={`px-1.5 py-1.5 rounded-lg text-[10px] font-medium border transition-colors ${active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                          }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {appMode === 'photobooth' &&
                photoboothViewMode === 'a4' &&
                (() => {
                  const activeFrame = photoboothFrames.find(
                    (f) => f.id === selectedFrameId
                  );
                  if (!activeFrame) return null;
                  const tightLayout = calculateGridLayout({
                    photoWidthMm: activeFrame.widthMm,
                    photoHeightMm: activeFrame.heightMm,
                    gutterMm: Math.min(gutterMm, 2),
                    safeMarginMm: Math.min(safeMarginMm, 3),
                    orientation: 'auto',
                    layoutMode: 'center-grid',
                    allowMixedOrientation: true,
                  });
                  return (
                    <div className="pt-2 border-t border-slate-200 space-y-1.5">
                      {layout.perSheet > 0 && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-800">
                          Đang xếp{' '}
                          <strong>{layout.perSheet} tấm / tờ A4</strong> (
                          {layout.isMixedOrientation
                            ? 'ghép dọc đầu giấy + xoay ngang tiết kiệm giấy'
                            : layout.rotated
                              ? 'xoay ngang dồn đầu giấy'
                              : 'dồn đầu giấy'}{' '}
                          · {layout.areaEfficiencyPct}% diện tích)
                        </div>
                      )}
                      {tightLayout.perSheet > layout.perSheet && (
                        <button
                          type="button"
                          onClick={() => {
                            onSafeMarginChange(Math.min(safeMarginMm, 3));
                            onGutterChange(Math.min(gutterMm, 2));
                            onOrientationChange('auto');
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-[10px] font-bold transition-colors text-center"
                        >
                          Tối ưu lề ({Math.min(safeMarginMm, 3)}mm) & khe (
                          {Math.min(gutterMm, 2)}mm) → Xếp được{' '}
                          {tightLayout.perSheet} tấm / tờ A4!
                        </button>
                      )}
                    </div>
                  );
                })()}

              {appMode === 'standard' && (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <span className="text-xs font-medium text-slate-700 block">
                    Cách đặt ảnh trong từng ô
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onFitModeChange('contain')}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${fitMode === 'contain'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                        }`}
                    >
                      Căn giữa (đủ ảnh)
                    </button>
                    <button
                      type="button"
                      onClick={() => onFitModeChange('cover')}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${fitMode === 'cover'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                        }`}
                    >
                      Tràn sát mép (Cover)
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700">
                        Chừa viền trắng trong ô
                      </span>
                      <span className="font-bold text-sky-700">
                        {innerPaddingMm.toFixed(1)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={6}
                      step={0.5}
                      value={innerPaddingMm}
                      onChange={(e) => onInnerPaddingChange(Number(e.target.value))}
                      className="w-full accent-sky-600 cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {(appMode === 'standard' || photoboothViewMode === 'a4') &&
          layout.perSheet === 0 && (
            <section className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
              Kích thước vượt quá vùng in an toàn ({layout.printableWidthMm} × {layout.printableHeightMm} mm).
            </section>
          )}

        {/* Ảnh tặng khách lấp vùng giấy thừa (Photobooth A4) */}
        {appMode === 'photobooth' && photoboothViewMode === 'a4' && (
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Gift className="w-3.5 h-3.5 text-emerald-600" />
                Tận dụng giấy thừa · Ảnh tặng khách
              </span>
            </div>
            <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3 space-y-2">
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span className="font-semibold text-slate-800">
                  Tự chèn ảnh tặng vào chỗ trống
                </span>
                <input
                  type="checkbox"
                  checked={giftConfig.enabled}
                  onChange={(e) =>
                    onGiftConfigChange({
                      ...giftConfig,
                      enabled: e.target.checked,
                    })
                  }
                  className="accent-emerald-600"
                />
              </label>

              {giftConfig.enabled && (
                <div className="space-y-2 pt-2 border-t border-emerald-200/80 text-xs">
                  {largestFreeRectMm && (
                    <div className="text-[10px] font-medium text-emerald-800 bg-white/80 border border-emerald-200 rounded-md px-2 py-1">
                      Khuôn trống lớn nhất còn lại:{' '}
                      <strong>
                        {Math.round(largestFreeRectMm.width)} ×{' '}
                        {Math.round(largestFreeRectMm.height)} mm
                      </strong>
                    </div>
                  )}

                  <label className="block">
                    <span className="text-[10px] font-medium text-slate-600">
                      Cỡ ảnh tặng khách
                    </span>
                    <select
                      value={giftConfig.sizePresetId}
                      onChange={(e) => {
                        const presetIdVal = e.target.value as GiftSizePresetId;
                        const found = GIFT_SIZE_PRESETS.find((p) => p.id === presetIdVal);
                        onGiftConfigChange({
                          ...giftConfig,
                          sizePresetId: presetIdVal,
                          widthMm: found?.widthMm ?? giftConfig.widthMm,
                          heightMm: found?.heightMm ?? giftConfig.heightMm,
                        });
                      }}
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                    >
                      {GIFT_SIZE_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                      <option value="custom">Tùy chỉnh kích thước (mm)</option>
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="block">
                      <span className="text-[10px] text-slate-500">Rộng ảnh tặng (mm)</span>
                      <input
                        type="number"
                        min={10}
                        max={200}
                        value={giftConfig.widthMm}
                        onChange={(e) =>
                          onGiftConfigChange({
                            ...giftConfig,
                            sizePresetId: 'custom',
                            widthMm: Math.max(10, Math.min(200, Number(e.target.value) || 10)),
                          })
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">Cao ảnh tặng (mm)</span>
                      <input
                        type="number"
                        min={10}
                        max={250}
                        value={giftConfig.heightMm}
                        onChange={(e) =>
                          onGiftConfigChange({
                            ...giftConfig,
                            sizePresetId: 'custom',
                            heightMm: Math.max(10, Math.min(250, Number(e.target.value) || 10)),
                          })
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-700 font-medium">
                      Tối đa / tờ A4 (0 = lấp hết)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={giftConfig.maxPerSheet}
                      onChange={(e) =>
                        onGiftConfigChange({
                          ...giftConfig,
                          maxPerSheet: Math.max(0, Math.min(20, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-16 text-center rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => giftFileInputRef.current?.click()}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-emerald-400 bg-white hover:bg-emerald-50 text-emerald-700 text-[11px] font-bold"
                    >
                      <Upload className="w-3 h-3" />
                      {giftPhotosCount > 0
                        ? `Thêm / Đổi ảnh tặng (${giftPhotosCount} ảnh)`
                        : 'Chọn ảnh tặng riêng (hoặc dùng ảnh khách)'}
                    </button>
                    {giftPhotosCount > 0 && (
                      <button
                        type="button"
                        onClick={onClearGiftPhotos}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600"
                        title="Xóa ảnh tặng riêng"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <input
                      ref={giftFileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          void onAddGiftFiles(extractFilesFromFileList(e.target.files));
                        }
                        e.target.value = '';
                      }}
                    />
                  </div>

                  {giftPoolPhotos.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-medium text-slate-600">
                        Kéo ảnh bên dưới thả vào <strong>chỗ khuôn trống</strong> trên tờ A4:
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {giftPoolPhotos.map((gp) => (
                          <div
                            key={`gift-thumb-${gp.id}`}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData(
                                'application/x-print-photo-id',
                                gp.id
                              );
                              e.dataTransfer.effectAllowed = 'copy';
                            }}
                            title={`Kéo "${gp.name}" thả vào khuôn trống trên A4`}
                            className="aspect-square rounded border border-emerald-300 bg-white overflow-hidden cursor-grab active:cursor-grabbing hover:ring-2 hover:ring-emerald-500"
                          >
                            <img
                              src={gp.activeUrl}
                              alt={gp.name}
                              className="w-full h-full object-cover pointer-events-none"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[10px] font-semibold text-emerald-800">
                      {giftPlacedCountOnActiveSheet > 0
                        ? `Đang có ${giftPlacedCountOnActiveSheet} ảnh tặng trên tờ này (kéo trực tiếp trên A4 để di chuyển / chỉnh cỡ).`
                        : 'Kéo ảnh từ trên hoặc từ máy tính thả vào ô trống trên tờ A4.'}
                    </div>
                    {hasManualGiftsOnActiveSheet && onResetManualGiftsForActiveSheet && (
                      <button
                        type="button"
                        onClick={onResetManualGiftsForActiveSheet}
                        className="shrink-0 px-2 py-1 rounded bg-white border border-emerald-300 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                      >
                        Tự lấp lại
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Tùy chọn hiển thị */}
        <section className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600" />
            Hiển thị kiểm tra
          </div>
          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs cursor-pointer hover:bg-slate-50">
            <span>Đường line kép chạm mép (#9E9E9E)</span>
            <input
              type="checkbox"
              checked={previewOptions.showCutLines}
              onChange={(e) =>
                onPreviewOptionsChange({
                  ...previewOptions,
                  showCutLines: e.target.checked,
                })
              }
              className="accent-sky-600"
            />
          </label>
          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs cursor-pointer hover:bg-slate-50">
            <span>Khung lề an toàn ({safeMarginMm} mm)</span>
            <input
              type="checkbox"
              checked={previewOptions.showSafeMargin}
              onChange={(e) =>
                onPreviewOptionsChange({
                  ...previewOptions,
                  showSafeMargin: e.target.checked,
                })
              }
              className="accent-sky-600"
            />
          </label>
          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs cursor-pointer hover:bg-slate-50">
            <span>Nhãn ô & cảnh báo DPI</span>
            <input
              type="checkbox"
              checked={previewOptions.showCellLabels}
              onChange={(e) =>
                onPreviewOptionsChange({
                  ...previewOptions,
                  showCellLabels: e.target.checked,
                })
              }
              className="accent-sky-600"
            />
          </label>
        </section>
      </div>

      {/* Footer Export PDF button */}
      <div className="p-4 border-t border-slate-200 bg-white shrink-0">
        <button
          type="button"
          disabled={
            totalPrintItems === 0 ||
            ((appMode === 'standard' || photoboothViewMode === 'a4') &&
              layout.perSheet === 0) ||
            isExportingPdf
          }
          onClick={() => void onExportPdf()}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-bold shadow-sm transition-colors"
        >
          <FileDown className="w-4 h-4" />
          {isExportingPdf
            ? pdfProgressText || 'Đang xuất PDF 300 DPI...'
            : appMode === 'photobooth' && photoboothViewMode === 'frame'
              ? 'Tải PDF theo kích thước Frame (300 DPI)'
              : appMode === 'photobooth'
                ? 'Tải PDF dàn trang A4 (300 DPI)'
                : 'Tải file PDF chuẩn in (300 DPI)'}
        </button>
      </div>
    </aside>
  );
}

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

function FrameGridControls({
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
        <label className="block">
          <span className="text-[10px] text-slate-500">Rộng frame (mm)</span>
          <input
            type="number"
            min={20}
            max={300}
            value={widthMm}
            onChange={(e) =>
              onChange({ widthMm: Math.max(20, Math.min(300, Number(e.target.value) || 20)) })
            }
            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
          />
        </label>
        <label className="block">
          <span className="text-[10px] text-slate-500">Cao frame (mm)</span>
          <input
            type="number"
            min={20}
            max={300}
            value={heightMm}
            onChange={(e) =>
              onChange({ heightMm: Math.max(20, Math.min(300, Number(e.target.value) || 20)) })
            }
            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
          />
        </label>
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
            className="accent-pink-600"
          />
          Tự đục ô trong suốt (khi Frame có nền ô sẵn)
        </label>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <label className="block">
          <span className="text-[10px] text-slate-500">Số hàng ô ảnh</span>
          <input
            type="number"
            min={1}
            max={8}
            value={rows}
            onChange={(e) =>
              onChange({ rows: Math.max(1, Math.min(8, Math.round(Number(e.target.value) || 1))) })
            }
            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
          />
        </label>
        <label className="block">
          <span className="text-[10px] text-slate-500">Số cột ô ảnh</span>
          <input
            type="number"
            min={1}
            max={8}
            value={cols}
            onChange={(e) =>
              onChange({ cols: Math.max(1, Math.min(8, Math.round(Number(e.target.value) || 1))) })
            }
            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
          />
        </label>
      </div>

      {hasDetectedCustomSlots && (
        <div className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-1">
          Đang dùng tọa độ lỗ trong suốt tự động. Kéo thanh bên dưới nếu muốn chia lại lưới {rows}×{cols}.
        </div>
      )}

      <div className="space-y-1 pt-1 border-t border-pink-200/70">
        {(
          [
            ['top', 'Lề trên (tiêu đề)', 0, 0.45],
            ['bottom', 'Lề dưới (chân trang)', 0, 0.45],
            ['left', 'Lề trái', 0, 0.25],
            ['right', 'Lề phải', 0, 0.25],
            ['gapX', 'Khoảng cách ngang', 0, 0.2],
            ['gapY', 'Khoảng cách dọc', 0, 0.2],
          ] as const
        ).map(([key, label, min, max]) => (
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
              className="flex-1 accent-pink-600 cursor-pointer"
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
