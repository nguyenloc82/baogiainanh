import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FileDown,
  FolderOpen,
  Frame,
  Gift,
  ImagePlus,
  Layers,
  LayoutGrid,
  Lock,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  Printer,
  RotateCw,
  Ruler,
  Scissors,
  Search,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  type FrameUsageMap,
  selectFramesForPicker,
} from '../config/photoboothFrames';
import type { LibraryKindFilter } from '../core/frameLibraryUtils';
import { MaterialForm } from './MaterialForm';
import {
  PhotoboothFrameModal,
  type PhotoboothFrameInputPayload,
} from './PhotoboothFrameModal';
import {
  SidebarBarActionButton,
  SidebarSection,
} from './SidebarSection';
import {
  StandardFrameModal,
  type StandardFrameInputPayload,
} from './StandardFrameModal';
import { DismissibleBanner } from './ui/DismissibleBanner';
import { NumberField } from './ui/NumberField';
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
  PhotoboothPrintMode,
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
  frameUsageMap?: FrameUsageMap;
  selectedFrameId: string;
  onSelectFrame: (frameId: string) => void;
  onAddCustomFrames: (inputs: PhotoboothFrameInputPayload[]) => void;
  onUpdateCustomFrame: (
    frameId: string,
    patch: Partial<PhotoboothFrame>,
    options?: { openManualEditor?: boolean }
  ) => void;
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
  onAddStandardFrames: (inputs: StandardFrameInputPayload[]) => void;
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
  isHidden?: boolean;
  onOpenFrameLibrary: (kind?: LibraryKindFilter) => void;
  externalAddTrigger?: { kind: 'photobooth' | 'standard'; nonce: number } | null;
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
  frameUsageMap = {},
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
  isHidden = false,
  onOpenFrameLibrary,
  externalAddTrigger,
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

  const giftFileInputRef = useRef<HTMLInputElement | null>(null);
  const cardSpecFileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingSpecUploadId, setPendingSpecUploadId] = useState<string | null>(null);
  const [showAddFrame, setShowAddFrame] = useState(false);
  const [editingFrameId, setEditingFrameId] = useState<string | null>(null);

  const [uploadExpanded, setUploadExpanded] = useState(true);
  const [materialExpanded, setMaterialExpanded] = useState(true);
  const [stdSizeCollapsed, setStdSizeCollapsed] = useState(false);
  const [stdFrameExpanded, setStdFrameExpanded] = useState<boolean>(
    () => standardFrameEnabled
  );
  const [pbFrameExpanded, setPbFrameExpanded] = useState(true);
  const [frameSearchQuery, setFrameSearchQuery] = useState('');
  const [pbModeExpanded, setPbModeExpanded] = useState(true);
  const [layoutCutExpanded, setLayoutCutExpanded] = useState(true);
  const [giftExpanded, setGiftExpanded] = useState(true);
  const [previewChecksExpanded, setPreviewChecksExpanded] = useState(true);
  const [showAddStdFrame, setShowAddStdFrame] = useState(false);

  const openAddFramePopup = () => {
    setEditingFrameId(null);
    setShowAddFrame(true);
  };

  const openEditFramePopup = (frame: PhotoboothFrame) => {
    onSelectFrame(frame.id);
    setEditingFrameId(frame.id);
    setShowAddFrame(true);
  };

  const closeFramePopup = () => {
    setShowAddFrame(false);
    setEditingFrameId(null);
  };

  useEffect(() => {
    if (!externalAddTrigger) return;
    if (externalAddTrigger.kind === 'photobooth') {
      openAddFramePopup();
    } else {
      setShowAddStdFrame(true);
    }
  }, [externalAddTrigger]);

  const [editingStdFrameId, setEditingStdFrameId] = useState<string | null>(null);
  const [stdFrameBatchStatus, setStdFrameBatchStatus] = useState<string | null>(null);
  const [pbFrameBatchStatus, setPbFrameBatchStatus] = useState<string | null>(null);

  const editingFrame = editingFrameId
    ? photoboothFrames.find((f) => f.id === editingFrameId) ?? null
    : null;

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
    <>
    <aside
      className={
        isHidden
          ? 'hidden'
          : 'w-full lg:w-[400px] shrink-0 bg-white border-r border-slate-200 flex flex-col lg:h-full lg:overflow-hidden'
      }
    >
      {/* Header */}
      <div className="p-4 border-b border-slate-200 bg-gradient-to-br from-slate-900 to-slate-800 text-white shrink-0 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-slate-800 border border-slate-700">
            <Printer className="w-5 h-5 text-slate-300" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight">
              Print Layout
            </h1>
          </div>
        </div>

        {/* Chuyển đổi 2 mục: In ảnh thường & In ảnh Photobooth */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-950/60 p-1 rounded-xl border border-slate-700/80">
          <button
            type="button"
            onClick={() => onAppModeChange('standard')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold border transition-all ${
              appMode === 'standard'
                ? 'bg-sky-600 text-white border-sky-400/70 shadow-sm'
                : 'bg-slate-800/80 border-slate-600/80 text-slate-200 hover:text-white hover:bg-slate-700'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            In ảnh thường
          </button>
          <button
            type="button"
            onClick={() => onAppModeChange('photobooth')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold border transition-all ${
              appMode === 'photobooth'
                ? 'bg-sky-600 text-white border-sky-400/70 shadow-sm'
                : 'bg-slate-800/80 border-slate-600/80 text-slate-200 hover:text-white hover:bg-slate-700'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            In ảnh Photobooth
          </button>
        </div>

        <button
          type="button"
          onClick={() => onOpenFrameLibrary('all')}
          className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-xs font-semibold text-white transition-colors"
        >
          <span className="inline-flex items-center gap-1.5">
            <LayoutGrid className="w-3.5 h-3.5 text-sky-300" />
            Xem toàn bộ Kho Khung &amp; Frame
          </span>
          <span className="px-2 py-0.5 rounded-full bg-sky-600 text-white text-[10px] font-bold">
            {photoboothFrames.length + standardFrames.length}
          </span>
        </button>
      </div>

      {/* Scrollable controls */}
      <div className="overflow-y-auto flex-1 divide-y divide-slate-200">
        {/* 0. Nạp ảnh */}
        <SidebarSection
          icon={<ImagePlus className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
          title="Nạp ảnh"
          badge={
            totalUniquePhotos > 0 ? (
              <span className="h-5 px-1.5 rounded bg-white border border-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center shrink-0">
                {totalUniquePhotos}
              </span>
            ) : undefined
          }
          expanded={uploadExpanded}
          onToggle={() => setUploadExpanded((v) => !v)}
          actions={
            totalUniquePhotos > 0 ? (
              <SidebarBarActionButton tone="neutral" onClick={onClearPhotos}>
                <Trash2 className="w-3 h-3" />
                Xóa hết
              </SidebarBarActionButton>
            ) : undefined
          }
        >
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => void handleDrop(e)}
            className={`rounded-xl border-2 border-dashed p-3.5 text-center transition-all ${isDraggingOver
              ? 'border-slate-600 bg-slate-100'
              : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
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
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-white border border-slate-300 hover:border-slate-600 hover:text-slate-700 text-xs font-semibold text-slate-700 shadow-sm"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Chọn ảnh
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 border border-sky-600 text-xs font-semibold text-white shadow-sm transition-colors"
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
        </SidebarSection>

        {/* 1. Chọn vật tư in */}
        <SidebarSection
          icon={<Layers className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
          title="1. Vật tư"
          badge={
            !materialExpanded ? (
              <span className="h-5 px-1.5 rounded bg-white border border-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center truncate max-w-[130px]">
                {materials.find((m) => m.id === materialId)?.shortName ?? 'Giấy in'}
              </span>
            ) : undefined
          }
          expanded={materialExpanded}
          onToggle={() => setMaterialExpanded((v) => !v)}
          actions={
            <SidebarBarActionButton
              tone={showAddMaterial ? 'neutral' : 'solid'}
              onClick={() => {
                setMaterialExpanded(true);
                setEditingMatId(null);
                setShowAddMaterial((v) => !v);
              }}
            >
              {showAddMaterial ? (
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
            </SidebarBarActionButton>
          }
        >
          <div className="grid grid-cols-1 gap-1.5">
            {materials.map((mat) => {
              const active = mat.id === materialId;
              const isEditing = editingMatId === mat.id;
              return (
                <div key={mat.id} className="space-y-1.5">
                  <div
                    className={`rounded-xl border transition-all flex items-center gap-2 px-3 py-1.5 ${
                      active
                        ? 'border-sky-600 bg-sky-50/50 ring-2 ring-sky-500/20'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onMaterialChange(mat.id)}
                      className="flex-1 min-w-0 text-left py-0.5"
                    >
                      <span className="text-xs font-bold text-slate-900 truncate block">
                        {mat.shortName}
                      </span>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isEditing) setEditingMatId(null);
                          else startEditingMaterial(mat);
                        }}
                        title="Sửa vật tư"
                        className={`p-1.5 rounded-lg transition-colors ${
                          isEditing
                            ? 'bg-slate-200 text-slate-700'
                            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={materials.length <= 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isEditing) setEditingMatId(null);
                          onDeleteMaterial(mat.id);
                        }}
                        title={
                          materials.length <= 1
                            ? 'Cần giữ lại ít nhất 1 vật tư'
                            : 'Xóa vật tư này'
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <MaterialForm
                      mode="edit"
                      name={editMatName}
                      packPriceVnd={editMatPackPrice}
                      sheetsPerPack={editMatSheetsPerPack}
                      inkCostPerSheetVnd={editMatInkCost}
                      onNameChange={setEditMatName}
                      onPackPriceChange={setEditMatPackPrice}
                      onSheetsPerPackChange={setEditMatSheetsPerPack}
                      onInkCostChange={setEditMatInkCost}
                      onCancel={() => setEditingMatId(null)}
                      onSubmit={handleSaveEditMaterial}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {showAddMaterial && (
            <MaterialForm
              mode="add"
              name={newMatName}
              packPriceVnd={newMatPackPrice}
              sheetsPerPack={newMatSheetsPerPack}
              inkCostPerSheetVnd={newMatInkCost}
              onNameChange={setNewMatName}
              onPackPriceChange={setNewMatPackPrice}
              onSheetsPerPackChange={setNewMatSheetsPerPack}
              onInkCostChange={setNewMatInkCost}
              onSubmit={handleSaveNewMaterial}
            />
          )}
        </SidebarSection>

        {appMode === 'standard' ? (
          /* 2. Kích thước ảnh chuẩn */
          <>
          <SidebarSection
            icon={<Maximize2 className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
            title="2. Cỡ ảnh"
            badge={
              stdSizeCollapsed ? (
                <span className="h-5 px-1.5 rounded bg-white border border-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center shrink-0">
                  {photoWidthMm}×{photoHeightMm}mm
                </span>
              ) : undefined
            }
            expanded={!stdSizeCollapsed}
            onToggle={() => setStdSizeCollapsed((v) => !v)}
          >
            <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  {SIZE_PRESETS.map((preset) => {
                    const active = presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectPreset(preset.id)}
                        className={`px-2.5 py-1.5 rounded-lg border text-left transition-all ${active
                          ? 'border-sky-600 bg-sky-50/60 text-slate-900 ring-1 ring-sky-500/25'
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
                  <NumberField
                    label="Rộng tùy chỉnh (mm)"
                    min={5}
                    max={210}
                    fallback={5}
                    value={photoWidthMm}
                    onChangeValue={(nextW) => onCustomSizeChange(nextW, photoHeightMm)}
                  />
                  <NumberField
                    label="Cao tùy chỉnh (mm)"
                    min={5}
                    max={297}
                    fallback={5}
                    value={photoHeightMm}
                    onChangeValue={(nextH) => onCustomSizeChange(photoWidthMm, nextH)}
                  />
                </div>
            </div>
          </SidebarSection>

            {/* Frame / Khung viền cho ảnh in thường (tự thu gọn khi tắt, tải nhiều frame cùng lúc) */}
            {(() => {
              const selectedStdFrame =
                standardFrames.find((f) => f.id === selectedStandardFrameId) ??
                standardFrames[0];
              const isExpanded = stdFrameExpanded;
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
                <SidebarSection
                  icon={<Frame className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
                  title="Khung ảnh"
                  expanded={isExpanded}
                  onToggle={() => setStdFrameExpanded((v) => !v)}
                  actions={
                    <>
                      <SidebarBarActionButton
                        tone={standardFrameEnabled ? 'solid' : 'neutral'}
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
                      >
                        {standardFrameEnabled ? 'Bật' : 'Tắt'}
                      </SidebarBarActionButton>
                      <SidebarBarActionButton
                        tone="neutral"
                        onClick={() => onOpenFrameLibrary('standard')}
                        title="Mở trang xem toàn bộ Khung thường"
                      >
                        Kho
                      </SidebarBarActionButton>
                      <SidebarBarActionButton
                        tone="solid"
                        onClick={() => setShowAddStdFrame(true)}
                      >
                        <Plus className="w-3 h-3" />
                        Thêm
                      </SidebarBarActionButton>
                    </>
                  }
                >
                  {stdFrameBatchStatus && (
                    <DismissibleBanner
                      message={stdFrameBatchStatus}
                      onDismiss={() => setStdFrameBatchStatus(null)}
                    />
                  )}

                  <div className="space-y-2">
                      {standardFrames.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                          Chưa có Frame cho ảnh thường. Bấm <b>+ Thêm</b> để tải 1 hoặc nhiều khung viền (vd: bộ khung 6×9).
                        </div>
                      ) : (
                        <>
                          {/* Chế độ áp dụng: 1 Frame chung / Tự chọn từng ô / Lần lượt */}
                          {standardFrames.length > 0 && (
                            <div className="space-y-1">
                              <div className="grid grid-cols-3 gap-0.5 bg-slate-200/70 p-0.5 rounded-lg text-[10px] font-bold">
                                <button
                                  type="button"
                                  onClick={() => onChangeStandardFrameAssignMode('single')}
                                  className={`py-1 px-1 rounded-md border transition-colors truncate ${
                                    standardFrameAssignMode === 'single'
                                      ? 'bg-white border-sky-600 text-sky-700 shadow-sm'
                                      : 'border-transparent text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  1 Frame chung
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onChangeStandardFrameAssignMode('manual')}
                                  className={`py-1 px-1 rounded-md border transition-colors truncate ${
                                    standardFrameAssignMode === 'manual'
                                      ? 'bg-white border-sky-600 text-sky-700 shadow-sm'
                                      : 'border-transparent text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Tự chọn từng ô
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onChangeStandardFrameAssignMode('cycle')}
                                  className={`py-1 px-1 rounded-md border transition-colors truncate ${
                                    standardFrameAssignMode === 'cycle'
                                      ? 'bg-white border-sky-600 text-sky-700 shadow-sm'
                                      : 'border-transparent text-slate-600 hover:text-slate-900'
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
                                    className="text-slate-700 hover:text-slate-700 font-semibold shrink-0"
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
                                      ? 'border-sky-600 bg-sky-50/50 ring-2 ring-sky-500/20'
                                      : isSelected
                                      ? 'border-sky-400 bg-slate-50'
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
                                    className="absolute top-1 right-1 w-4 h-4 rounded-full bg-white/90 border border-slate-200 text-slate-400 hover:text-slate-700 hover:border-slate-300 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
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
                                      ? 'border-slate-600 bg-slate-100 text-slate-700'
                                      : 'border-slate-200 bg-white text-slate-600 hover:text-slate-700 hover:border-slate-200'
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
                                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-slate-700 hover:border-slate-200"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {isEditingSelected && (
                                <div className="bg-slate-100/60 border border-slate-200 rounded-xl p-2.5 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-bold text-slate-800">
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
                                      className="rounded border-slate-300 text-slate-700"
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
                </SidebarSection>
              );
            })()}
          </>
        ) : (
          /* 2. Chọn Frame Photobooth & Thêm Frame PNG */
          <>
          <SidebarSection
            icon={<Frame className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
            title="2. Chọn Frame"
            expanded={pbFrameExpanded}
            onToggle={() => setPbFrameExpanded((v) => !v)}
            actions={
              <>
                <SidebarBarActionButton
                  tone="neutral"
                  onClick={() => onOpenFrameLibrary('photobooth')}
                  title="Mở trang xem toàn bộ Frame Photobooth"
                >
                  Tất cả
                </SidebarBarActionButton>
                <SidebarBarActionButton tone="solid" onClick={openAddFramePopup}>
                  <Plus className="w-3 h-3" />
                  Thêm
                </SidebarBarActionButton>
              </>
            }
          >
            {pbFrameBatchStatus && (
              <DismissibleBanner
                message={pbFrameBatchStatus}
                onDismiss={() => setPbFrameBatchStatus(null)}
              />
            )}
            {(() => {
              const trimmedQuery = frameSearchQuery.trim();
              const displayedFrames = selectFramesForPicker(photoboothFrames, {
                query: trimmedQuery,
                usageMap: frameUsageMap,
                selectedFrameId,
                limit: 5,
              });
              return (
              <div className="space-y-1.5">
                {photoboothFrames.length > 0 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={frameSearchQuery}
                      onChange={(e) => setFrameSearchQuery(e.target.value)}
                      placeholder="Tìm frame theo tên, cỡ mm, số ô..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/80 focus:bg-white pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none transition-colors"
                    />
                    {trimmedQuery && (
                      <button
                        type="button"
                        onClick={() => setFrameSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700"
                        title="Xóa tìm kiếm"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-1.5 max-h-72 overflow-y-auto pr-0.5">
                  {photoboothFrames.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3.5 text-center space-y-2">
                      <p className="text-xs text-slate-600">
                        Chưa có Frame nào. Hãy tải Frame PNG bạn tự thiết kế lên hệ thống.
                      </p>
                      <button
                        type="button"
                        onClick={openAddFramePopup}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-600 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Thêm Frame
                      </button>
                    </div>
                  ) : displayedFrames.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center space-y-1.5">
                      <p className="text-xs text-slate-600">
                        Không tìm thấy Frame nào khớp với &ldquo;{trimmedQuery}&rdquo;
                      </p>
                      <button
                        type="button"
                        onClick={() => setFrameSearchQuery('')}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                      >
                        Xóa tìm kiếm
                      </button>
                    </div>
                  ) : (
                    displayedFrames.map((frame) => {
                      const active = frame.id === selectedFrameId;
                      const isEditing = editingFrameId === frame.id && showAddFrame;
                      return (
                        <div
                          key={frame.id}
                          className={`rounded-xl border transition-all flex items-center gap-2 px-2.5 py-2 ${
                            active
                              ? 'border-sky-600 bg-sky-50/50 ring-2 ring-sky-500/20'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectFrame(frame.id)}
                            className="flex-1 min-w-0 text-left flex items-center gap-2.5"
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
                              <div className="text-[10px] text-slate-500 flex items-center gap-1 flex-wrap">
                                <span>
                                  {frame.widthMm} × {frame.heightMm} mm · {frame.slotCount} ô ảnh
                                </span>
                                {(frame.slotsLocked || (frame.customSlots && frame.customSlots.length > 0)) && (
                                  <span className="inline-flex items-center gap-0.5 text-slate-700 font-semibold">
                                    · <Lock className="w-2.5 h-2.5" /> Đã khóa
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditFramePopup(frame);
                              }}
                              title="Sửa Frame (mở cửa sổ chi tiết)"
                              className={`p-1.5 rounded-lg transition-colors ${
                                isEditing
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200/70'
                              }`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (editingFrameId === frame.id) closeFramePopup();
                                onDeleteCustomFrame(frame.id);
                              }}
                              title="Xóa frame này"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {!trimmedQuery && photoboothFrames.length > 5 && (
                  <div className="flex items-center justify-between gap-2 px-1 pt-0.5 text-[10px] text-slate-500">
                    <span>
                      Top {displayedFrames.length}/{photoboothFrames.length} frame dùng gần đây nhiều nhất
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenFrameLibrary('photobooth')}
                      className="px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:border-slate-300 text-slate-700 font-semibold shrink-0"
                    >
                      Mở kho ({photoboothFrames.length})
                    </button>
                  </div>
                )}
              </div>
              );
            })()}
          </SidebarSection>

          <SidebarSection
            icon={<Printer className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
            title="Chế độ in"
            badge={
              !pbModeExpanded ? (
                <span className="h-5 px-1.5 rounded bg-white border border-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center shrink-0">
                  {photoboothPrintMode === 'single'
                    ? `1 mẫu ×${photoboothCopiesPerCard}`
                    : `Phối ${photoboothCardSpecs.length} tấm`}
                </span>
              ) : undefined
            }
            expanded={pbModeExpanded}
            onToggle={() => setPbModeExpanded((v) => !v)}
          >
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2.5">
              <div className="grid grid-cols-2 gap-1 bg-slate-200/70 p-0.5 rounded-lg text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => onPhotoboothPrintModeChange('single')}
                  className={`py-1 px-2 rounded-md border transition-colors ${
                    photoboothPrintMode === 'single'
                      ? 'bg-white border-sky-600 text-sky-700 shadow-sm'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  1 mẫu (nhanh)
                </button>
                <button
                  type="button"
                  onClick={() => onPhotoboothPrintModeChange('multi')}
                  className={`py-1 px-2 rounded-md border transition-colors ${
                    photoboothPrintMode === 'multi'
                      ? 'bg-white border-sky-600 text-sky-700 shadow-sm'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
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
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-[11px] font-bold transition-colors"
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
                                  className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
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
                              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold"
                              title="Chọn riêng bộ ảnh mới từ máy cho tấm này"
                            >
                              <Upload className="w-3 h-3" />
                              Ảnh riêng
                            </button>
                          </div>
                          {assignedCount > 0 && (
                            <div className="text-[10px] text-slate-700 font-medium">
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
          </SidebarSection>
          </>
        )}

        {/* 3. Khe hở cắt, lề an toàn & xoay chiều (dành cho dàn trang A4) */}
        {(appMode === 'standard' || photoboothViewMode === 'a4') && (
          <SidebarSection
            icon={<Scissors className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
            title="3. Cắt & Xoay"
            badge={
              !layoutCutExpanded ? (
                <span className="h-5 px-1.5 rounded bg-white border border-slate-300 text-slate-700 text-[10px] font-bold inline-flex items-center shrink-0">
                  {gutterMm.toFixed(1)}mm · lề {safeMarginMm}mm
                </span>
              ) : undefined
            }
            expanded={layoutCutExpanded}
            onToggle={() => setLayoutCutExpanded((v) => !v)}
          >
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700">Khe hở cắt (Gutter)</span>
                  <span className="font-bold text-slate-700">{gutterMm.toFixed(1)} mm</span>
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
                  className="w-full accent-sky-600 cursor-pointer"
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
                          ? 'bg-sky-50 text-sky-900 border-sky-600 ring-1 ring-sky-500/20 font-semibold'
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
                        <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-800">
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
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-[10px] font-bold transition-colors text-center"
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
                        ? 'bg-sky-50 text-sky-900 border-sky-600 ring-1 ring-sky-500/20'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                        }`}
                    >
                      Căn giữa (đủ ảnh)
                    </button>
                    <button
                      type="button"
                      onClick={() => onFitModeChange('cover')}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${fitMode === 'cover'
                        ? 'bg-sky-50 text-sky-900 border-sky-600 ring-1 ring-sky-500/20'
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
                      <span className="font-bold text-slate-700">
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
          </SidebarSection>
        )}

        {(appMode === 'standard' || photoboothViewMode === 'a4') &&
          layout.perSheet === 0 && (
            <section className="bg-slate-100 px-3.5 py-2.5 text-xs font-medium text-slate-700">
              Kích thước vượt quá vùng in an toàn ({layout.printableWidthMm} × {layout.printableHeightMm} mm).
            </section>
          )}

        {/* Ảnh tặng khách lấp vùng giấy thừa (Photobooth A4) */}
        {appMode === 'photobooth' && photoboothViewMode === 'a4' && (
          <SidebarSection
            icon={<Gift className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
            title="Ảnh tặng"
            badge={
              !giftExpanded ? (
                <span
                  className={`h-5 px-1.5 rounded border text-[10px] font-bold inline-flex items-center shrink-0 ${
                    giftConfig.enabled
                      ? 'bg-slate-100 border-slate-200 text-slate-700'
                      : 'bg-white border-slate-300 text-slate-600'
                  }`}
                >
                  {giftConfig.enabled ? 'Bật' : 'Tắt'}
                </span>
              ) : undefined
            }
            expanded={giftExpanded}
            onToggle={() => setGiftExpanded((v) => !v)}
          >
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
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
                  className="accent-sky-600"
                />
              </label>

              {giftConfig.enabled && (
                <div className="space-y-2 pt-2 border-t border-slate-200 text-xs">
                  {largestFreeRectMm && (
                    <div className="text-[10px] font-medium text-slate-800 bg-white/80 border border-slate-200 rounded-md px-2 py-1">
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
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-400 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold"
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
                        className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-slate-700"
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
                            className="aspect-square rounded border border-slate-300 bg-white overflow-hidden cursor-grab active:cursor-grabbing hover:ring-2 hover:ring-slate-600"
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
                    <div className="text-[10px] font-semibold text-slate-800">
                      {giftPlacedCountOnActiveSheet > 0
                        ? `Đang có ${giftPlacedCountOnActiveSheet} ảnh tặng trên tờ này (kéo trực tiếp trên A4 để di chuyển / chỉnh cỡ).`
                        : 'Kéo ảnh từ trên hoặc từ máy tính thả vào ô trống trên tờ A4.'}
                    </div>
                    {hasManualGiftsOnActiveSheet && onResetManualGiftsForActiveSheet && (
                      <button
                        type="button"
                        onClick={onResetManualGiftsForActiveSheet}
                        className="shrink-0 px-2 py-1 rounded bg-white border border-slate-300 text-[10px] font-bold text-slate-800 hover:bg-slate-200"
                      >
                        Tự lấp lại
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </SidebarSection>
        )}

        {/* Tùy chọn hiển thị */}
        <SidebarSection
          icon={<SlidersHorizontal className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
          title="Hiển thị"
          expanded={previewChecksExpanded}
          onToggle={() => setPreviewChecksExpanded((v) => !v)}
          bodyClassName="space-y-1.5"
        >
          <div className="space-y-1.5">
          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs cursor-pointer hover:bg-slate-50">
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
          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs cursor-pointer hover:bg-slate-50">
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
          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs cursor-pointer hover:bg-slate-50">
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
          </div>
        </SidebarSection>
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

    <PhotoboothFrameModal
      isOpen={showAddFrame}
      editingFrame={editingFrame}
      onClose={closeFramePopup}
      onAddFrames={onAddCustomFrames}
      onUpdateFrame={onUpdateCustomFrame}
      onBatchStatus={setPbFrameBatchStatus}
      onBatchCompleted={() => setPbFrameExpanded(true)}
    />

    <StandardFrameModal
      isOpen={showAddStdFrame}
      defaultWidthMm={photoWidthMm}
      defaultHeightMm={photoHeightMm}
      onClose={() => setShowAddStdFrame(false)}
      onAddFrames={onAddStandardFrames}
      onBatchStatus={setStdFrameBatchStatus}
      onBatchCompleted={() => setStdFrameExpanded(true)}
    />
    </>
  );
}
