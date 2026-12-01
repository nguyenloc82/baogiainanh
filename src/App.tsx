import { useEffect, useMemo, useRef, useState } from 'react';
import { A4SheetPreview } from './components/A4SheetPreview';
import {
  ControlSidebar,
  type PreviewOptions,
} from './components/ControlSidebar';
import { FrameLibraryView } from './components/FrameLibraryView';
import { ImageAdjustModal } from './components/ImageAdjustModal';
import { QuoteSummaryCard } from './components/QuoteSummaryCard';
import { SavedQuotesPanel } from './components/SavedQuotesPanel';
import {
  DEFAULT_MATERIAL_ID,
  loadStoredMaterials,
} from './config/materials';
import {
  FALLBACK_PHOTOBOOTH_FRAME,
  type FrameUsageMap,
  loadCustomPhotoboothFrames,
  loadFrameUsageMap,
  loadStandardCellFrames,
  recordFrameUsage,
  saveCustomPhotoboothFrames,
  saveStandardCellFrames,
} from './config/photoboothFrames';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  DEFAULT_GUTTER_MM,
  DEFAULT_PRESET_ID,
  DEFAULT_SAFE_MARGIN_MM,
  SIZE_PRESETS,
} from './config/presets';
import {
  extractFilesFromDataTransfer,
  loadPhotoItems,
} from './core/fileLoader';
import { calculateGridLayout } from './core/gridCalculator';
import { enhancePhoto } from './core/imageEnhancer';
import type { LibraryKindFilter } from './core/frameLibraryUtils';
import {
  exportPhotoboothFramesDirectToPdf,
  exportPhotoboothSheetsToPdf,
  exportSheetsToPdf,
} from './core/pdfExporter';
import {
  type FreeRect,
  packPhotoboothQueueToSheets,
  type QueuedPhotoboothCard,
} from './core/photoboothPacker';
import {
  getFrameSlots,
  getStandardFrameInnerSlot,
  paginatePhotoboothCards,
  resolveStandardCellFrame,
} from './core/photoboothRenderer';
import { calculateQuote } from './core/pricingEngine';
import {
  deletePhotoboothFrameFromCloud,
  deleteQuoteRecordFromCloud,
  deleteStandardFrameFromCloud,
  loadLocalPricingSettings,
  loadLocalSavedQuotes,
  saveLocalPricingSettings,
  savePhotoboothFrameToCloud,
  saveQuoteRecordToCloud,
  saveStandardFrameToCloud,
  subscribeAppState,
  subscribePhotoboothFrames,
  subscribeSavedQuotes,
  subscribeStandardFrames,
  syncMaterialsToCloud,
  syncPricingToCloud,
} from './core/realtimeDb';
import { paginatePhotosToSheets } from './core/sheetPaginator';
import type {
  AppMode,
  CloudSyncStatus,
  ManualGiftPlacement,
  MaterialConfig,
  MaterialId,
  OrientationMode,
  PhotoFitMode,
  PhotoItem,
  PhotoboothCardSpec,
  PhotoboothFrame,
  PhotoboothGiftConfig,
  PhotoboothPrintMode,
  PhotoboothSlotArea,
  PhotoboothSlotPreset,
  PhotoboothSlotRect,
  PhotoboothViewMode,
  PricingSettings,
  SavedQuoteRecord,
  StandardFrameAssignMode,
} from './types';

export function App() {
  const defaultPreset =
    SIZE_PRESETS.find((p) => p.id === DEFAULT_PRESET_ID) ?? SIZE_PRESETS[0];

  const [appMode, setAppMode] = useState<AppMode>('standard');
  const [activeView, setActiveView] = useState<'workspace' | 'library'>('workspace');
  const [libraryInitialFilter, setLibraryInitialFilter] =
    useState<LibraryKindFilter>('all');
  const [externalAddTrigger, setExternalAddTrigger] = useState<{
    kind: 'photobooth' | 'standard';
    nonce: number;
  } | null>(null);
  const [photoboothViewMode, setPhotoboothViewMode] =
    useState<PhotoboothViewMode>('frame');
  const [photoboothFrames, setPhotoboothFrames] = useState<PhotoboothFrame[]>(
    () => loadCustomPhotoboothFrames()
  );
  const [selectedFrameId, setSelectedFrameId] = useState<string>(
    () => photoboothFrames[0]?.id ?? FALLBACK_PHOTOBOOTH_FRAME.id
  );
  const selectedFrame =
    photoboothFrames.find((f) => f.id === selectedFrameId) ??
    photoboothFrames[0] ??
    FALLBACK_PHOTOBOOTH_FRAME;
  const [standardFrames, setStandardFrames] = useState<PhotoboothFrame[]>(() =>
    loadStandardCellFrames()
  );
  const [selectedStandardFrameId, setSelectedStandardFrameId] = useState<
    string | null
  >(() => standardFrames[0]?.id ?? null);
  const [standardFrameEnabled, setStandardFrameEnabled] =
    useState<boolean>(false);
  const [standardFrameAssignMode, setStandardFrameAssignMode] =
    useState<StandardFrameAssignMode>('single');
  const [standardCellFrameOverrides, setStandardCellFrameOverrides] = useState<
    Record<number, string>
  >({});
  const activeStandardFrame =
    standardFrames.find((f) => f.id === selectedStandardFrameId) ??
    standardFrames[0];
  const [photoboothCopiesPerCard, setPhotoboothCopiesPerCard] =
    useState<number>(1);
  const [photoboothPrintMode, setPhotoboothPrintMode] =
    useState<PhotoboothPrintMode>('single');
  const [photoboothCardSpecs, setPhotoboothCardSpecs] = useState<
    PhotoboothCardSpec[]
  >([]);
  const [giftConfig, setGiftConfig] = useState<PhotoboothGiftConfig>({
    enabled: false,
    sizePresetId: 'auto',
    widthMm: 40,
    heightMm: 60,
    maxPerSheet: 0,
  });
  const [giftPhotos, setGiftPhotos] = useState<PhotoItem[]>([]);
  const [manualGifts, setManualGifts] = useState<ManualGiftPlacement[]>([]);
  const [manualOverrideSheetIndices, setManualOverrideSheetIndices] = useState<
    number[]
  >([]);

  const [allMaterials, setAllMaterials] = useState<MaterialConfig[]>(() =>
    loadStoredMaterials()
  );

  const [materialId, setMaterialId] = useState<MaterialId>(
    () => allMaterials[0]?.id ?? DEFAULT_MATERIAL_ID
  );
  const defaultMaterial =
    allMaterials.find((m) => m.id === materialId) ?? allMaterials[0];
  const [presetId, setPresetId] = useState<string>(defaultPreset.id);
  const [photoWidthMm, setPhotoWidthMm] = useState<number>(
    defaultPreset.widthMm
  );
  const [photoHeightMm, setPhotoHeightMm] = useState<number>(
    defaultPreset.heightMm
  );
  const [gutterMm, setGutterMm] = useState<number>(DEFAULT_GUTTER_MM);
  const [safeMarginMm, setSafeMarginMm] = useState<number>(
    DEFAULT_SAFE_MARGIN_MM
  );
  const [orientation, setOrientation] = useState<OrientationMode>('auto');
  const [fitMode, setFitMode] = useState<PhotoFitMode>('contain');
  const [innerPaddingMm, setInnerPaddingMm] = useState<number>(2);
  const [previewOptions, setPreviewOptions] = useState<PreviewOptions>({
    showSafeMargin: true,
    showCutLines: true,
    showCellLabels: true,
  });

  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [selectedPhotoCellIndex, setSelectedPhotoCellIndex] = useState<
    number | null
  >(null);
  const [activeSheetIndex, setActiveSheetIndex] = useState<number>(0);
  const [photoboothSlotOverrides, setPhotoboothSlotOverrides] = useState<
    Record<string, string>
  >({});
  const [newlyAddedFrameId, setNewlyAddedFrameId] = useState<string | null>(
    null
  );
  const [frameUsageMap, setFrameUsageMap] = useState<FrameUsageMap>(() =>
    loadFrameUsageMap()
  );

  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [pdfProgressText, setPdfProgressText] = useState<string | null>(null);
  const [isWorkspaceDragging, setIsWorkspaceDragging] =
    useState<boolean>(false);

  const [pricingSettings, setPricingSettings] = useState<PricingSettings>(() => {
    const saved = loadLocalPricingSettings();
    return {
      sheetsPerPack: saved?.sheetsPerPack ?? defaultMaterial.defaultSheetsPerPack,
      inkCostPerSheetVnd:
        saved?.inkCostPerSheetVnd ?? defaultMaterial.defaultInkCostPerSheetVnd,
      retailMultiplier: saved?.retailMultiplier ?? 2.5,
      shopeeFeePct: saved?.shopeeFeePct ?? 12,
      chargePartialSheetExact: saved?.chargePartialSheetExact ?? true,
    };
  });

  const [savedQuotes, setSavedQuotes] = useState<SavedQuoteRecord[]>(() =>
    loadLocalSavedQuotes()
  );
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('connecting');
  const [cloudDetail, setCloudDetail] = useState<string | undefined>(undefined);
  const [cloudRetryCount, setCloudRetryCount] = useState<number>(0);

  const handleCloudStatus = (status: CloudSyncStatus, detail?: string) => {
    setCloudStatus(status);
    setCloudDetail(detail);
  };

  useEffect(() => {
    const unsubState = subscribeAppState(
      { materials: allMaterials, pricingSettings },
      (remote) => {
        if (remote.materials) {
          setAllMaterials(remote.materials);
          setMaterialId((currentId) =>
            remote.materials!.some((m) => m.id === currentId)
              ? currentId
              : remote.materials![0].id
          );
        }
        if (remote.pricingSettings) {
          setPricingSettings(remote.pricingSettings);
        }
      },
      handleCloudStatus
    );

    const unsubQuotes = subscribeSavedQuotes(
      (quotes) => setSavedQuotes(quotes),
      (status, detail) => {
        if (status === 'needs-setup') {
          handleCloudStatus(status, detail);
        }
      }
    );

    const unsubFrames = subscribePhotoboothFrames(
      (frames) => {
        setPhotoboothFrames(frames);
        setSelectedFrameId((currentId) =>
          frames.some((f) => f.id === currentId)
            ? currentId
            : frames[0]?.id ?? FALLBACK_PHOTOBOOTH_FRAME.id
        );
      },
      (status, detail) => {
        if (status === 'needs-setup') {
          handleCloudStatus(status, detail);
        }
      }
    );

    const unsubStdFrames = subscribeStandardFrames(
      (frames) => {
        setStandardFrames(frames);
        setSelectedStandardFrameId((currentId) =>
          currentId && frames.some((f) => f.id === currentId)
            ? currentId
            : frames[0]?.id ?? null
        );
      },
      (status, detail) => {
        if (status === 'needs-setup') {
          handleCloudStatus(status, detail);
        }
      }
    );

    return () => {
      unsubState();
      unsubQuotes();
      unsubFrames();
      unsubStdFrames();
    };
    // Chỉ đăng ký lại listener khi người dùng bấm Kiểm tra kết nối lại
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudRetryCount]);

  const photosRef = useRef<PhotoItem[]>([]);
  photosRef.current = photos;
  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        URL.revokeObjectURL(p.originalUrl);
        if (p.enhancedUrl) URL.revokeObjectURL(p.enhancedUrl);
      }
    };
  }, []);

  const selectedMaterial =
    allMaterials.find((m) => m.id === materialId) ?? allMaterials[0];

  const handleMaterialChange = (id: MaterialId) => {
    setMaterialId(id);
    const mat = allMaterials.find((m) => m.id === id);
    if (!mat) return;
    const nextSettings: PricingSettings = {
      ...pricingSettings,
      sheetsPerPack: mat.defaultSheetsPerPack,
      inkCostPerSheetVnd: mat.defaultInkCostPerSheetVnd,
    };
    setPricingSettings(nextSettings);
    void syncPricingToCloud(nextSettings, handleCloudStatus);
  };

  const handlePricingSettingsChange = (next: PricingSettings) => {
    setPricingSettings(next);
    saveLocalPricingSettings(next);
    void syncPricingToCloud(next, handleCloudStatus);
  };

  const handleAddMaterial = (input: {
    name: string;
    packPriceVnd: number;
    sheetsPerPack: number;
    inkCostPerSheetVnd: number;
  }) => {
    const newMat: MaterialConfig = {
      id: `custom-${Date.now()}`,
      name: input.name,
      shortName: input.name,
      description: 'Vật tư tự thêm.',
      packPriceVnd: input.packPriceVnd,
      defaultSheetsPerPack: input.sheetsPerPack,
      defaultInkCostPerSheetVnd: input.inkCostPerSheetVnd,
      printerProfile: 'Epson L8050',
      isCustom: true,
    };
    const next = [...allMaterials, newMat];
    setAllMaterials(next);
    void syncMaterialsToCloud(next, handleCloudStatus);
    setMaterialId(newMat.id);
    const nextSettings: PricingSettings = {
      ...pricingSettings,
      sheetsPerPack: newMat.defaultSheetsPerPack,
      inkCostPerSheetVnd: newMat.defaultInkCostPerSheetVnd,
    };
    setPricingSettings(nextSettings);
    void syncPricingToCloud(nextSettings, handleCloudStatus);
  };

  const handleUpdateMaterial = (
    id: MaterialId,
    input: {
      name: string;
      packPriceVnd: number;
      sheetsPerPack: number;
      inkCostPerSheetVnd: number;
    }
  ) => {
    const next = allMaterials.map((m) =>
      m.id === id
        ? {
            ...m,
            name: input.name,
            shortName: input.name,
            packPriceVnd: input.packPriceVnd,
            defaultSheetsPerPack: input.sheetsPerPack,
            defaultInkCostPerSheetVnd: input.inkCostPerSheetVnd,
          }
        : m
    );
    setAllMaterials(next);
    void syncMaterialsToCloud(next, handleCloudStatus);
    if (materialId === id) {
      const nextSettings: PricingSettings = {
        ...pricingSettings,
        sheetsPerPack: input.sheetsPerPack,
        inkCostPerSheetVnd: input.inkCostPerSheetVnd,
      };
      setPricingSettings(nextSettings);
      void syncPricingToCloud(nextSettings, handleCloudStatus);
    }
  };

  const handleDeleteMaterial = (id: MaterialId) => {
    if (allMaterials.length <= 1) return;
    const next = allMaterials.filter((m) => m.id !== id);
    setAllMaterials(next);
    void syncMaterialsToCloud(next, handleCloudStatus);
    if (materialId === id) {
      const fallback = next[0];
      setMaterialId(fallback.id);
      const nextSettings: PricingSettings = {
        ...pricingSettings,
        sheetsPerPack: fallback.defaultSheetsPerPack,
        inkCostPerSheetVnd: fallback.defaultInkCostPerSheetVnd,
      };
      setPricingSettings(nextSettings);
      void syncPricingToCloud(nextSettings, handleCloudStatus);
    }
  };

  const handleSelectPreset = (id: string) => {
    const preset = SIZE_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setPresetId(id);
    setPhotoWidthMm(preset.widthMm);
    setPhotoHeightMm(preset.heightMm);

    // Nếu kích thước mới (như 203x254 hoặc A4 210x297) vượt quá vùng có lề 5mm, tự chuyển lề về 0mm (tràn viền)
    const maxPrintW = A4_WIDTH_MM - safeMarginMm * 2;
    const maxPrintH = A4_HEIGHT_MM - safeMarginMm * 2;
    const fitsCurrentMargin =
      (preset.widthMm <= maxPrintW && preset.heightMm <= maxPrintH) ||
      (preset.heightMm <= maxPrintW && preset.widthMm <= maxPrintH);
    if (!fitsCurrentMargin) {
      setSafeMarginMm(0);
    }

    setActiveSheetIndex(0);
  };

  const handleCustomSizeChange = (widthMm: number, heightMm: number) => {
    setPresetId('custom');
    setPhotoWidthMm(widthMm);
    setPhotoHeightMm(heightMm);
    setActiveSheetIndex(0);
  };

  const handleSelectFrame = (frameId: string) => {
    const frame = photoboothFrames.find((f) => f.id === frameId);
    if (!frame) return;
    setSelectedFrameId(frameId);
    setFrameUsageMap((prev) => recordFrameUsage(frameId, prev));
    setNewlyAddedFrameId(null);
    const maxPrintW = A4_WIDTH_MM - safeMarginMm * 2;
    const maxPrintH = A4_HEIGHT_MM - safeMarginMm * 2;
    const fitsCurrentMargin =
      (frame.widthMm <= maxPrintW && frame.heightMm <= maxPrintH) ||
      (frame.heightMm <= maxPrintW && frame.widthMm <= maxPrintH);
    if (!fitsCurrentMargin) {
      setSafeMarginMm(0);
    }
    setActiveSheetIndex(0);
  };

  const handleAddCustomFrames = (
    inputs: {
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
    }[]
  ) => {
    if (inputs.length === 0) return;
    const baseTs = Date.now();
    const newFrames: PhotoboothFrame[] = inputs.map((input, idx) => {
      const hasDetectedSlots = Boolean(
        input.customSlots && input.customSlots.length > 0
      );
      const draftFrame: PhotoboothFrame = {
        id: `pb-custom-${baseTs}-${idx}`,
        name: input.name,
        slotPreset: input.slotPreset,
        slotCount: 1,
        widthMm: input.widthMm,
        heightMm: input.heightMm,
        pixelWidth: input.pixelWidth,
        pixelHeight: input.pixelHeight,
        customSlots: input.customSlots,
        slotsLocked: input.slotsLocked ?? hasDetectedSlots,
        slotDetectionMethod:
          input.slotDetectionMethod ?? (hasDetectedSlots ? 'alpha' : 'grid'),
        gridRows: input.gridRows,
        gridCols: input.gridCols,
        slotArea: input.slotArea,
        // Luôn giữ Frame ở lớp trên cùng, ảnh ở lớp dưới
        overlayMode: 'under-frame',
        punchSlotsOnOpaqueFrame: input.punchSlotsOnOpaqueFrame ?? true,
        backgroundColor: '#FFFFFF',
        textColor: '#1E293B',
        overlayImageUrl: input.overlayImageUrl,
        isCustom: true,
      };
      return {
        ...draftFrame,
        slotCount: getFrameSlots(draftFrame).length,
      };
    });
    const next = [...photoboothFrames, ...newFrames];
    setPhotoboothFrames(next);
    saveCustomPhotoboothFrames(next);
    newFrames.forEach((f) => {
      void savePhotoboothFrameToCloud(f, handleCloudStatus);
    });
    const firstAdded = newFrames[0];
    setSelectedFrameId(firstAdded.id);
    setFrameUsageMap((prev) => recordFrameUsage(firstAdded.id, prev));
    const shouldOpenManualEditor =
      inputs.length === 1 &&
      (Boolean(inputs[0].openManualEditor) ||
        !firstAdded.slotsLocked ||
        !inputs[0].customSlots ||
        inputs[0].customSlots.length === 0);
    if (shouldOpenManualEditor) {
      setAppMode('photobooth');
      setPhotoboothViewMode('frame');
      setNewlyAddedFrameId(firstAdded.id);
      setActiveView('workspace');
    } else {
      setNewlyAddedFrameId(null);
    }
    setActiveSheetIndex(0);
  };

  const handleUpdateCustomFrame = (
    frameId: string,
    patch: Partial<PhotoboothFrame>,
    options?: { openManualEditor?: boolean }
  ) => {
    let updatedFrame: PhotoboothFrame | null = null;
    const next = photoboothFrames.map((f) => {
      if (f.id !== frameId) return f;
      const merged: PhotoboothFrame = {
        ...f,
        ...patch,
        overlayMode: 'under-frame',
      };
      merged.slotCount = getFrameSlots(merged).length;
      updatedFrame = merged;
      return merged;
    });
    if (!updatedFrame) return;
    setPhotoboothFrames(next);
    saveCustomPhotoboothFrames(next);
    void savePhotoboothFrameToCloud(updatedFrame, handleCloudStatus);
    if (options?.openManualEditor) {
      setSelectedFrameId(frameId);
      setAppMode('photobooth');
      setPhotoboothViewMode('frame');
      setNewlyAddedFrameId(frameId);
      setActiveView('workspace');
    } else if (newlyAddedFrameId === frameId) {
      setNewlyAddedFrameId(null);
    }
  };

  const handleDeleteCustomFrame = (frameId: string) => {
    const next = photoboothFrames.filter((f) => f.id !== frameId);
    setPhotoboothFrames(next);
    saveCustomPhotoboothFrames(next);
    void deletePhotoboothFrameFromCloud(frameId, handleCloudStatus);
    if (selectedFrameId === frameId) {
      setSelectedFrameId(next[0]?.id ?? FALLBACK_PHOTOBOOTH_FRAME.id);
    }
  };

  const handleToggleStandardFrame = (enabled: boolean) => {
    if (enabled && !selectedStandardFrameId && standardFrames[0]) {
      setSelectedStandardFrameId(standardFrames[0].id);
    }
    setStandardFrameEnabled(enabled);
  };

  const handleSelectStandardFrame = (frameId: string) => {
    setSelectedStandardFrameId(frameId);
    setStandardFrameEnabled(true);
  };

  const handleChangeStandardFrameAssignMode = (
    mode: StandardFrameAssignMode
  ) => {
    setStandardFrameAssignMode(mode);
    if (standardFrames.length > 0) {
      setStandardFrameEnabled(true);
    }
  };

  const handleSetStandardCellFrame = (
    cellGlobalIndex: number,
    frameId: string
  ) => {
    if (frameId && frameId !== 'none' && !standardFrameEnabled) {
      setStandardFrameEnabled(true);
    }
    setStandardCellFrameOverrides((prev) => {
      const next = { ...prev };
      if (!frameId) {
        delete next[cellGlobalIndex];
      } else {
        next[cellGlobalIndex] = frameId;
      }
      return next;
    });
  };

  const handleResetStandardCellOverrides = () => {
    setStandardCellFrameOverrides({});
    setPhotos((prev) =>
      prev.map((p) =>
        p.standardFrameId ? { ...p, standardFrameId: undefined } : p
      )
    );
  };

  const handleAddStandardFrames = (
    inputs: {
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
    }[]
  ) => {
    if (inputs.length === 0) return;
    const baseTs = Date.now();
    const newFrames: PhotoboothFrame[] = inputs.map((input, idx) => {
      const hasSlots = Boolean(input.customSlots && input.customSlots.length > 0);
      return {
        id: `std-frame-${baseTs}-${idx}`,
        name: input.name,
        slotPreset: 'custom-grid',
        slotCount: 1,
        widthMm: input.widthMm,
        heightMm: input.heightMm,
        pixelWidth: input.pixelWidth,
        pixelHeight: input.pixelHeight,
        customSlots: input.customSlots,
        slotsLocked: input.slotsLocked ?? hasSlots,
        slotDetectionMethod:
          input.slotDetectionMethod ?? (hasSlots ? 'alpha' : 'grid'),
        gridRows: 1,
        gridCols: 1,
        slotArea: input.slotArea,
        overlayMode: 'under-frame',
        punchSlotsOnOpaqueFrame: input.punchSlotsOnOpaqueFrame ?? true,
        backgroundColor: '#FFFFFF',
        textColor: '#1E293B',
        overlayImageUrl: input.overlayImageUrl,
        isCustom: true,
      };
    });
    const next = [...standardFrames, ...newFrames];
    setStandardFrames(next);
    saveStandardCellFrames(next);
    newFrames.forEach((f) => {
      void saveStandardFrameToCloud(f, handleCloudStatus);
    });
    setSelectedStandardFrameId(newFrames[0].id);
    setStandardFrameEnabled(true);
  };

  const handleUpdateStandardFrame = (
    frameId: string,
    patch: Partial<PhotoboothFrame>
  ) => {
    let updatedFrame: PhotoboothFrame | null = null;
    const next = standardFrames.map((f) => {
      if (f.id !== frameId) return f;
      const merged: PhotoboothFrame = {
        ...f,
        ...patch,
        overlayMode: 'under-frame',
      };
      updatedFrame = merged;
      return merged;
    });
    if (!updatedFrame) return;
    setStandardFrames(next);
    saveStandardCellFrames(next);
    void saveStandardFrameToCloud(updatedFrame, handleCloudStatus);
  };

  const handleDeleteStandardFrame = (frameId: string) => {
    const next = standardFrames.filter((f) => f.id !== frameId);
    setStandardFrames(next);
    saveStandardCellFrames(next);
    void deleteStandardFrameFromCloud(frameId, handleCloudStatus);
    if (selectedStandardFrameId === frameId) {
      setSelectedStandardFrameId(next[0]?.id ?? null);
    }
    if (next.length === 0) {
      setStandardFrameEnabled(false);
    }
  };

  const activeCellWidthMm =
    appMode === 'photobooth' ? selectedFrame.widthMm : photoWidthMm;
  const activeCellHeightMm =
    appMode === 'photobooth' ? selectedFrame.heightMm : photoHeightMm;

  const layout = useMemo(
    () =>
      calculateGridLayout({
        photoWidthMm: activeCellWidthMm,
        photoHeightMm: activeCellHeightMm,
        gutterMm,
        safeMarginMm,
        orientation,
        layoutMode: appMode === 'photobooth' ? 'center-grid' : 'equal-cells',
        allowMixedOrientation: appMode === 'photobooth',
      }),
    [
      appMode,
      activeCellWidthMm,
      activeCellHeightMm,
      gutterMm,
      safeMarginMm,
      orientation,
    ]
  );

  const sheets = useMemo(
    () => paginatePhotosToSheets(photos, layout),
    [photos, layout]
  );

  const allPhotosCombined = useMemo(
    () => [...photos, ...giftPhotos],
    [photos, giftPhotos]
  );

  const photoMapById = useMemo(
    () => new Map(allPhotosCombined.map((p) => [p.id, p])),
    [allPhotosCombined]
  );

  const queuedPhotoboothCards: QueuedPhotoboothCard[] = useMemo(() => {
    if (photoboothPrintMode === 'single') {
      const expanded: PhotoItem[] = [];
      for (const p of photos) {
        const c = Math.max(1, Math.floor(p.copies || 1));
        for (let i = 0; i < c; i += 1) expanded.push(p);
      }
      const slotsPerCard = Math.max(
        1,
        getFrameSlots(selectedFrame).length || selectedFrame.slotCount
      );
      const uniqueCards: (PhotoItem | null)[][] = [];
      if (expanded.length === 0) {
        uniqueCards.push(Array.from({ length: slotsPerCard }, () => null));
      } else {
        for (let i = 0; i < expanded.length; i += slotsPerCard) {
          uniqueCards.push(
            Array.from({ length: slotsPerCard }, (_, s) => expanded[i + s] ?? null)
          );
        }
      }
      const repeat =
        expanded.length === 0 ? 1 : Math.max(1, Math.floor(photoboothCopiesPerCard));
      const list: QueuedPhotoboothCard[] = [];
      for (const slots of uniqueCards) {
        for (let r = 0; r < repeat; r += 1) {
          list.push({ frame: selectedFrame, slotPhotos: slots });
        }
      }
      return list;
    }

    const activeSpecs =
      photoboothCardSpecs.length > 0
        ? photoboothCardSpecs
        : [{ id: 'spec-default', frameId: selectedFrame.id, copies: 1 }];

    let autoCursor = 0;
    const expandedList: QueuedPhotoboothCard[] = [];

    for (const spec of activeSpecs) {
      const frame =
        photoboothFrames.find((f) => f.id === spec.frameId) ?? selectedFrame;
      const slotsCount = Math.max(
        1,
        getFrameSlots(frame).length || frame.slotCount
      );
      const repeat = Math.max(1, Math.floor(spec.copies || 1));

      for (let r = 0; r < repeat; r += 1) {
        const slotPhotos: (PhotoItem | null)[] = Array.from(
          { length: slotsCount },
          (_, slotIdx) => {
            const explicitId = spec.slotPhotoIds?.[slotIdx];
            if (explicitId) {
              return photoMapById.get(explicitId) ?? null;
            }
            if (photos.length === 0) return null;
            const picked = photos[autoCursor % photos.length];
            autoCursor += 1;
            return picked;
          }
        );
        expandedList.push({ frame, slotPhotos, specId: spec.id });
      }
    }
    return expandedList;
  }, [
    photoboothPrintMode,
    photoboothCardSpecs,
    photoboothFrames,
    selectedFrame,
    photos,
    photoboothCopiesPerCard,
    photoMapById,
  ]);

  const resolvedManualGifts = useMemo(
    () =>
      manualGifts
        .map((mg) => {
          const photo = photoMapById.get(mg.photoId);
          return photo ? { ...mg, photo } : null;
        })
        .filter(
          (item): item is ManualGiftPlacement & { photo: PhotoItem } =>
            item !== null
        ),
    [manualGifts, photoMapById]
  );

  const packedPhotobooth = useMemo(
    () =>
      packPhotoboothQueueToSheets({
        cards: queuedPhotoboothCards,
        gutterMm,
        safeMarginMm,
        orientation,
        giftConfig,
        giftPhotos,
        fallbackPhotos: photos,
        manualGifts: resolvedManualGifts,
        manualOverrideSheetIndices: new Set(manualOverrideSheetIndices),
      }),
    [
      queuedPhotoboothCards,
      gutterMm,
      safeMarginMm,
      orientation,
      giftConfig,
      giftPhotos,
      photos,
      resolvedManualGifts,
      manualOverrideSheetIndices,
    ]
  );

  const applyOverridesToCard = <
    T extends { cardIndex: number; slotPhotos: (PhotoItem | null)[] }
  >(
    card: T
  ): T => {
    const slotPhotos = card.slotPhotos.map((orig, slotIdx) => {
      const key = `${card.cardIndex}-${slotIdx}`;
      if (key in photoboothSlotOverrides) {
        const overrideId = photoboothSlotOverrides[key];
        return overrideId ? photoMapById.get(overrideId) ?? null : null;
      }
      return orig;
    });
    return { ...card, slotPhotos };
  };

  const photoboothSheets = useMemo(
    () =>
      packedPhotobooth.sheets.map((s) => ({
        ...s,
        cards: s.cards.map(applyOverridesToCard),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [packedPhotobooth.sheets, photoboothSlotOverrides, photoMapById]
  );

  const photoboothAllCards = useMemo(() => {
    if (photoboothSheets.length > 0 && photoboothPrintMode === 'multi') {
      return photoboothSheets.flatMap((s) => s.cards);
    }
    if (layout.perSheet > 0 && photoboothSheets.length > 0) {
      return photoboothSheets.flatMap((s) => s.cards);
    }
    const directGrid = {
      ...layout,
      perSheet: 1,
      cols: 1,
      rows: 1,
      rotated: false,
      cells: [
        {
          index: 0,
          row: 0,
          col: 0,
          xMm: 0,
          yMm: 0,
          widthMm: selectedFrame.widthMm,
          heightMm: selectedFrame.heightMm,
        },
      ],
    };
    return paginatePhotoboothCards(
      photos,
      selectedFrame,
      directGrid,
      photoboothCopiesPerCard
    )
      .flatMap((s) => s.cards)
      .map(applyOverridesToCard);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    photoboothPrintMode,
    layout,
    photoboothSheets,
    photos,
    selectedFrame,
    photoboothCopiesPerCard,
    photoboothSlotOverrides,
    photoMapById,
  ]);

  const activeTotalSheets =
    appMode === 'photobooth'
      ? photos.length === 0
        ? 0
        : photoboothViewMode === 'frame'
          ? photoboothAllCards.length
          : photoboothSheets.length
      : sheets.length;

  useEffect(() => {
    if (activeTotalSheets === 0) {
      setActiveSheetIndex(0);
    } else if (activeSheetIndex >= activeTotalSheets) {
      setActiveSheetIndex(activeTotalSheets - 1);
    }
  }, [activeTotalSheets, activeSheetIndex]);

  const totalPrintItems = useMemo(
    () => photos.reduce((sum, p) => sum + Math.max(1, p.copies || 1), 0),
    [photos]
  );

  const totalPhotoboothCards = useMemo(() => {
    if (photos.length === 0) return 0;
    return photoboothAllCards.length;
  }, [photos.length, photoboothAllCards]);

  const detectedFolderPresets = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of photos) {
      if (p.detectedPresetId) {
        counts.set(p.detectedPresetId, (counts.get(p.detectedPresetId) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries());
  }, [photos]);

  const activePreset = SIZE_PRESETS.find((p) => p.id === presetId);
  const sizeLabel =
    appMode === 'photobooth'
      ? photoboothPrintMode === 'multi'
        ? `Photobooth · Phối ${photoboothCardSpecs.length || 1} mẫu trên A4`
        : `Photobooth · ${selectedFrame.name} (${selectedFrame.widthMm}×${selectedFrame.heightMm}mm)`
      : activePreset
      ? activePreset.label
      : `${photoWidthMm} × ${photoHeightMm} mm`;

  const effectivePerSheet =
    appMode === 'photobooth'
      ? photoboothViewMode === 'frame'
        ? Math.max(1, layout.perSheet)
        : photoboothSheets.length > 0
          ? Math.max(1, Math.ceil(totalPhotoboothCards / photoboothSheets.length))
          : layout.perSheet
      : layout.perSheet;

  const quote = useMemo(
    () =>
      calculateQuote({
        totalPhotos:
          appMode === 'photobooth' ? totalPhotoboothCards : totalPrintItems,
        perSheet: effectivePerSheet,
        material: selectedMaterial,
        sizeLabel,
        preset: appMode === 'standard' ? activePreset : undefined,
        settings: pricingSettings,
      }),
    [
      appMode,
      totalPhotoboothCards,
      totalPrintItems,
      effectivePerSheet,
      selectedMaterial,
      sizeLabel,
      activePreset,
      pricingSettings,
    ]
  );

  const handleAddFiles = async (
    entries: { file: File; relativePath: string }[]
  ) => {
    const newItems = await loadPhotoItems(entries);
    if (newItems.length === 0) return;

    setPhotos((prev) => {
      const next = [...prev, ...newItems];
      // Nếu đây là lần nạp đầu tiên và thư mục có gợi ý kích thước đồng nhất, tự chuyển preset tương ứng
      if (prev.length === 0) {
        const firstPreset = newItems.find((i) => i.detectedPresetId)?.detectedPresetId;
        if (firstPreset) {
          const matched = SIZE_PRESETS.find((p) => p.id === firstPreset);
          if (matched) {
            setPresetId(matched.id);
            setPhotoWidthMm(matched.widthMm);
            setPhotoHeightMm(matched.heightMm);
          }
        }
      }
      return next;
    });
  };

  const handleUpdatePhoto = (photoId: string, patch: Partial<PhotoItem>) => {
    setPhotos((prev) =>
      prev.map((item) => (item.id === photoId ? { ...item, ...patch } : item))
    );
    setGiftPhotos((prev) =>
      prev.map((item) => (item.id === photoId ? { ...item, ...patch } : item))
    );
  };

  const handleDeletePhoto = (photoId: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) {
        URL.revokeObjectURL(target.originalUrl);
        if (target.enhancedUrl) URL.revokeObjectURL(target.enhancedUrl);
      }
      return prev.filter((p) => p.id !== photoId);
    });
    setGiftPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) {
        URL.revokeObjectURL(target.originalUrl);
        if (target.enhancedUrl) URL.revokeObjectURL(target.enhancedUrl);
      }
      return prev.filter((p) => p.id !== photoId);
    });
  };

  const handleClearPhotos = () => {
    for (const p of photos) {
      URL.revokeObjectURL(p.originalUrl);
      if (p.enhancedUrl) URL.revokeObjectURL(p.enhancedUrl);
    }
    setPhotos([]);
    setSelectedPhotoId(null);
    setActiveSheetIndex(0);
    setPhotoboothSlotOverrides({});
    setManualGifts([]);
    setManualOverrideSheetIndices([]);
  };

  const handleAddGiftFiles = async (
    entries: { file: File; relativePath: string }[]
  ) => {
    const newItems = await loadPhotoItems(entries);
    if (newItems.length === 0) return;
    setGiftPhotos((prev) => [...prev, ...newItems]);
  };

  const handleClearGiftPhotos = () => {
    for (const p of giftPhotos) {
      URL.revokeObjectURL(p.originalUrl);
      if (p.enhancedUrl) URL.revokeObjectURL(p.enhancedUrl);
    }
    setGiftPhotos([]);
    setManualGifts([]);
    setManualOverrideSheetIndices([]);
  };

  const seedManualFromCurrentSheet = (sheetIndex: number): ManualGiftPlacement[] => {
    if (manualOverrideSheetIndices.includes(sheetIndex)) {
      return manualGifts.filter((g) => g.sheetIndex === sheetIndex);
    }
    const existing =
      photoboothSheets.find((s) => s.sheetIndex === sheetIndex)?.giftPlacements ??
      [];
    return existing.map((g, idx) => ({
      id: g.giftId ?? `mg-${sheetIndex}-${idx}-${Date.now()}`,
      sheetIndex,
      photoId: g.photo.id,
      xMm: g.cell.xMm,
      yMm: g.cell.yMm,
      widthMm: g.cell.widthMm,
      heightMm: g.cell.heightMm,
      rotated: Boolean(g.cell.rotated),
    }));
  };

  const handleUpdateSheetGifts = (
    sheetIndex: number,
    nextForSheet: ManualGiftPlacement[]
  ) => {
    setManualGifts((prev) => [
      ...prev.filter((g) => g.sheetIndex !== sheetIndex),
      ...nextForSheet,
    ]);
    setManualOverrideSheetIndices((prev) =>
      prev.includes(sheetIndex) ? prev : [...prev, sheetIndex]
    );
  };

  const handleDeleteSheetGift = (sheetIndex: number, giftIdx: number) => {
    const seeded = seedManualFromCurrentSheet(sheetIndex);
    const nextForSheet = seeded.filter((_, idx) => idx !== giftIdx);
    handleUpdateSheetGifts(sheetIndex, nextForSheet);
  };

  const handleResetManualGiftsForSheet = (sheetIndex: number) => {
    setManualGifts((prev) => prev.filter((g) => g.sheetIndex !== sheetIndex));
    setManualOverrideSheetIndices((prev) =>
      prev.filter((idx) => idx !== sheetIndex)
    );
  };

  const placePhotosIntoFreeRect = (
    sheetIndex: number,
    freeRect: FreeRect,
    photoIds: string[],
    dropXMm: number,
    dropYMm: number
  ) => {
    if (photoIds.length === 0) return;
    let gw = Math.max(10, giftConfig.widthMm || 40);
    let gh = Math.max(10, giftConfig.heightMm || 60);
    let rotated = false;

    // Nếu xoay 90° vừa khuôn trống hơn thì tự xoay cho khớp
    if (!(gw <= freeRect.width + 0.1 && gh <= freeRect.height + 0.1)) {
      if (gh <= freeRect.width + 0.1 && gw <= freeRect.height + 0.1) {
        const tmp = gw;
        gw = gh;
        gh = tmp;
        rotated = true;
      } else {
        gw = Math.min(gw, freeRect.width);
        gh = Math.min(gh, freeRect.height);
      }
    }

    const seeded = seedManualFromCurrentSheet(sheetIndex);
    const added: ManualGiftPlacement[] = [];
    let cursorY = Math.max(
      freeRect.y,
      Math.min(freeRect.y + freeRect.height - gh, dropYMm - gh / 2)
    );
    const placedX = Math.max(
      freeRect.x,
      Math.min(freeRect.x + freeRect.width - gw, dropXMm - gw / 2)
    );

    photoIds.forEach((pid, i) => {
      if (i > 0) {
        const nextY = cursorY + gh + gutterMm;
        if (nextY + gh <= freeRect.y + freeRect.height + 0.1) {
          cursorY = nextY;
        }
      }
      added.push({
        id: `mg-${sheetIndex}-${Date.now()}-${i}`,
        sheetIndex,
        photoId: pid,
        xMm: Math.round(placedX * 10) / 10,
        yMm: Math.round(cursorY * 10) / 10,
        widthMm: Math.round(gw * 10) / 10,
        heightMm: Math.round(gh * 10) / 10,
        rotated,
      });
    });

    handleUpdateSheetGifts(sheetIndex, [...seeded, ...added]);
    if (!giftConfig.enabled) {
      setGiftConfig((prev) => ({ ...prev, enabled: true }));
    }
  };

  const handleDropPhotoToFreeRect = (
    sheetIndex: number,
    freeRect: FreeRect,
    photoId: string,
    dropXMm: number,
    dropYMm: number
  ) => {
    placePhotosIntoFreeRect(sheetIndex, freeRect, [photoId], dropXMm, dropYMm);
  };

  const handleDropFilesToFreeRect = async (
    sheetIndex: number,
    freeRect: FreeRect,
    entries: { file: File; relativePath: string }[],
    dropXMm: number,
    dropYMm: number
  ) => {
    const newItems = await loadPhotoItems(entries);
    if (newItems.length === 0) return;
    setGiftPhotos((prev) => [...prev, ...newItems]);
    placePhotosIntoFreeRect(
      sheetIndex,
      freeRect,
      newItems.map((i) => i.id),
      dropXMm,
      dropYMm
    );
  };

  const handlePhotoboothPrintModeChange = (mode: PhotoboothPrintMode) => {
    setPhotoboothPrintMode(mode);
    if (mode === 'multi' && photoboothCardSpecs.length === 0) {
      setPhotoboothCardSpecs([
        {
          id: `spec-${Date.now()}`,
          frameId: selectedFrame.id,
          copies: 1,
        },
      ]);
    }
    setActiveSheetIndex(0);
  };

  const handleAddCardSpec = () => {
    const nextIdx = photoboothCardSpecs.length;
    const altFrame =
      photoboothFrames[nextIdx % Math.max(1, photoboothFrames.length)] ??
      selectedFrame;
    setPhotoboothCardSpecs((prev) => [
      ...prev,
      {
        id: `spec-${Date.now()}-${nextIdx}`,
        frameId: altFrame.id,
        copies: 1,
      },
    ]);
    setActiveSheetIndex(0);
  };

  const handleUpdateCardSpec = (
    specId: string,
    patch: Partial<PhotoboothCardSpec>
  ) => {
    setPhotoboothCardSpecs((prev) =>
      prev.map((s) => (s.id === specId ? { ...s, ...patch } : s))
    );
    if (patch.frameId) {
      setFrameUsageMap((prev) => recordFrameUsage(patch.frameId!, prev));
    }
  };

  const handleDeleteCardSpec = (specId: string) => {
    setPhotoboothCardSpecs((prev) => prev.filter((s) => s.id !== specId));
  };

  const handleUploadPhotosForCardSpec = async (
    specId: string,
    entries: { file: File; relativePath: string }[]
  ) => {
    const newItems = await loadPhotoItems(entries);
    if (newItems.length === 0) return;
    setPhotos((prev) => [...prev, ...newItems]);
    setPhotoboothCardSpecs((prev) =>
      prev.map((s) =>
        s.id === specId
          ? { ...s, slotPhotoIds: newItems.map((item) => item.id) }
          : s
      )
    );
  };

  const handleDistributePhotosEvenly = () => {
    if (photos.length === 0) return;
    setPhotoboothSlotOverrides({});
    let cursor = 0;
    setPhotoboothCardSpecs((prev) =>
      prev.map((spec) => {
        const frame =
          photoboothFrames.find((f) => f.id === spec.frameId) ?? selectedFrame;
        const slotsCount = Math.max(
          1,
          getFrameSlots(frame).length || frame.slotCount
        );
        const ids: string[] = [];
        for (let i = 0; i < slotsCount; i += 1) {
          ids.push(photos[cursor % photos.length].id);
          cursor += 1;
        }
        return { ...spec, slotPhotoIds: ids };
      })
    );
  };

  const handleAssignPhotoToSlot = (
    cardIndex: number,
    slotIndex: number,
    photoId: string
  ) => {
    setPhotoboothSlotOverrides((prev) => ({
      ...prev,
      [`${cardIndex}-${slotIndex}`]: photoId,
    }));
  };

  const handleSwapSlotPhotos = (
    cardIndex: number,
    fromSlotIndex: number,
    toSlotIndex: number
  ) => {
    const card = photoboothAllCards.find((c) => c.cardIndex === cardIndex);
    if (!card) return;
    const fromId = card.slotPhotos[fromSlotIndex]?.id ?? '';
    const toId = card.slotPhotos[toSlotIndex]?.id ?? '';
    setPhotoboothSlotOverrides((prev) => ({
      ...prev,
      [`${cardIndex}-${fromSlotIndex}`]: toId,
      [`${cardIndex}-${toSlotIndex}`]: fromId,
    }));
  };

  const handleEnhanceOne = async (photoId: string) => {
    const target =
      photosRef.current.find((p) => p.id === photoId) ??
      giftPhotos.find((p) => p.id === photoId);
    if (!target || target.isEnhancing || target.isEnhanced) return;

    handleUpdatePhoto(photoId, { isEnhancing: true });
    try {
      const result = await enhancePhoto(target);
      handleUpdatePhoto(photoId, {
        enhancedUrl: result.url,
        activeUrl: result.url,
        width: result.width,
        height: result.height,
        isEnhanced: true,
        enhanceMethod: result.method,
        isEnhancing: false,
      });
    } catch {
      handleUpdatePhoto(photoId, { isEnhancing: false });
    }
  };

  const handleExportPdf = async () => {
    if (isExportingPdf) return;
    if (appMode === 'photobooth') {
      if (photos.length === 0) return;
      const usedIds = Array.from(
        new Set(photoboothAllCards.map((c) => c.frame.id).concat(selectedFrame.id))
      );
      setFrameUsageMap((prev) =>
        usedIds.reduce((acc, id) => recordFrameUsage(id, acc), prev)
      );
      if (photoboothViewMode === 'frame') {
        if (photoboothAllCards.length === 0) return;
        setIsExportingPdf(true);
        try {
          await exportPhotoboothFramesDirectToPdf(
            photoboothAllCards,
            selectedFrame,
            {
              onProgress: (cur, total) =>
                setPdfProgressText(`Đang xuất tấm ${cur}/${total}...`),
            }
          );
        } finally {
          setIsExportingPdf(false);
          setPdfProgressText(null);
        }
        return;
      }

      if (photoboothSheets.length === 0) return;
      setIsExportingPdf(true);
      try {
        await exportPhotoboothSheetsToPdf(photoboothSheets, {
          includeCutLines: previewOptions.showCutLines,
          onProgress: (cur, total) =>
            setPdfProgressText(`Đang xuất trang ${cur}/${total}...`),
        });
      } finally {
        setIsExportingPdf(false);
        setPdfProgressText(null);
      }
      return;
    }

    if (sheets.length === 0) return;
    setIsExportingPdf(true);
    try {
      await exportSheetsToPdf(sheets, {
        includeCutLines: previewOptions.showCutLines,
        fitMode,
        innerPaddingMm,
        standardFrame: standardFrameEnabled ? activeStandardFrame : undefined,
        standardFrames,
        standardFrameEnabled,
        standardFrameId: activeStandardFrame?.id ?? null,
        standardFrameAssignMode,
        standardCellFrameOverrides,
        onProgress: (cur, total) =>
          setPdfProgressText(`Đang xuất trang ${cur}/${total}...`),
      });
    } finally {
      setIsExportingPdf(false);
      setPdfProgressText(null);
    }
  };

  const handleWorkspaceDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsWorkspaceDragging(false);
    const entries = await extractFilesFromDataTransfer(e.dataTransfer);
    if (entries.length > 0) {
      await handleAddFiles(entries);
    }
  };

  const selectedPhoto =
    allPhotosCombined.find((p) => p.id === selectedPhotoId) ?? null;

  const resolvedModalFrame = useMemo(() => {
    if (appMode !== 'standard' || !standardFrameEnabled || !selectedPhoto) {
      return undefined;
    }
    return resolveStandardCellFrame({
      enabled: standardFrameEnabled,
      frames: standardFrames,
      defaultFrameId: activeStandardFrame?.id,
      assignMode: standardFrameAssignMode,
      cellGlobalIndex: selectedPhotoCellIndex ?? 0,
      photo: selectedPhoto,
      cellOverrides: standardCellFrameOverrides,
    });
  }, [
    appMode,
    standardFrameEnabled,
    selectedPhoto,
    standardFrames,
    activeStandardFrame?.id,
    standardFrameAssignMode,
    selectedPhotoCellIndex,
    standardCellFrameOverrides,
  ]);

  const modalLayout = useMemo(() => {
    if (appMode === 'photobooth') {
      const firstSlot = getFrameSlots(selectedFrame)[0];
      if (!firstSlot) return layout;
      return {
        ...layout,
        cellWidthMm: Math.round(firstSlot.width * selectedFrame.widthMm * 10) / 10,
        cellHeightMm:
          Math.round(firstSlot.height * selectedFrame.heightMm * 10) / 10,
        rotated: false,
      };
    }
    if (resolvedModalFrame) {
      const innerSlot = getStandardFrameInnerSlot(resolvedModalFrame);
      const baseCellW = layout.rotated ? layout.cellHeightMm : layout.cellWidthMm;
      const baseCellH = layout.rotated ? layout.cellWidthMm : layout.cellHeightMm;
      return {
        ...layout,
        cellWidthMm: Math.round(innerSlot.width * baseCellW * 10) / 10,
        cellHeightMm: Math.round(innerSlot.height * baseCellH * 10) / 10,
        rotated: false,
      };
    }
    return layout;
  }, [appMode, layout, selectedFrame, resolvedModalFrame]);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col lg:flex-row lg:overflow-hidden bg-slate-100">
      <ControlSidebar
        isHidden={activeView === 'library'}
        onOpenFrameLibrary={(kind = 'all') => {
          setLibraryInitialFilter(kind);
          setActiveView('library');
        }}
        externalAddTrigger={externalAddTrigger}
        appMode={appMode}
        onAppModeChange={(mode) => {
          setAppMode(mode);
          setActiveSheetIndex(0);
        }}
        photoboothViewMode={photoboothViewMode}
        photoboothFrames={photoboothFrames}
        frameUsageMap={frameUsageMap}
        selectedFrameId={selectedFrame.id}
        onSelectFrame={handleSelectFrame}
        onAddCustomFrames={handleAddCustomFrames}
        onUpdateCustomFrame={handleUpdateCustomFrame}
        onDeleteCustomFrame={handleDeleteCustomFrame}
        photoboothCopiesPerCard={photoboothCopiesPerCard}
        onPhotoboothCopiesPerCardChange={setPhotoboothCopiesPerCard}
        photoboothPrintMode={photoboothPrintMode}
        onPhotoboothPrintModeChange={handlePhotoboothPrintModeChange}
        photoboothCardSpecs={photoboothCardSpecs}
        onAddCardSpec={handleAddCardSpec}
        onUpdateCardSpec={handleUpdateCardSpec}
        onDeleteCardSpec={handleDeleteCardSpec}
        onUploadPhotosForCardSpec={handleUploadPhotosForCardSpec}
        onDistributePhotosEvenly={handleDistributePhotosEvenly}
        giftConfig={giftConfig}
        onGiftConfigChange={setGiftConfig}
        giftPhotosCount={giftPhotos.length}
        giftPoolPhotos={giftPhotos.length > 0 ? giftPhotos : photos}
        largestFreeRectMm={
          (photoboothSheets[activeSheetIndex] ?? photoboothSheets[0])
            ?.remainingFreeRects?.[0] ?? null
        }
        hasManualGiftsOnActiveSheet={manualOverrideSheetIndices.includes(
          (photoboothSheets[activeSheetIndex] ?? photoboothSheets[0])
            ?.sheetIndex ?? 0
        )}
        onResetManualGiftsForActiveSheet={() =>
          handleResetManualGiftsForSheet(
            (photoboothSheets[activeSheetIndex] ?? photoboothSheets[0])
              ?.sheetIndex ?? 0
          )
        }
        onAddGiftFiles={handleAddGiftFiles}
        onClearGiftPhotos={handleClearGiftPhotos}
        giftPlacedCountOnActiveSheet={
          (photoboothSheets[activeSheetIndex] ?? photoboothSheets[0])
            ?.giftPlacements?.length ?? 0
        }
        materials={allMaterials}
        materialId={materialId}
        onMaterialChange={handleMaterialChange}
        onAddMaterial={handleAddMaterial}
        onUpdateMaterial={handleUpdateMaterial}
        onDeleteMaterial={handleDeleteMaterial}
        presetId={presetId}
        onSelectPreset={handleSelectPreset}
        photoWidthMm={photoWidthMm}
        photoHeightMm={photoHeightMm}
        onCustomSizeChange={handleCustomSizeChange}
        standardFrames={standardFrames}
        selectedStandardFrameId={activeStandardFrame?.id ?? null}
        standardFrameEnabled={standardFrameEnabled}
        standardFrameAssignMode={standardFrameAssignMode}
        onChangeStandardFrameAssignMode={handleChangeStandardFrameAssignMode}
        hasStandardCellOverrides={
          Object.keys(standardCellFrameOverrides).length > 0 ||
          photos.some((p) => Boolean(p.standardFrameId))
        }
        onResetStandardCellOverrides={handleResetStandardCellOverrides}
        onToggleStandardFrame={handleToggleStandardFrame}
        onSelectStandardFrame={handleSelectStandardFrame}
        onAddStandardFrames={handleAddStandardFrames}
        onUpdateStandardFrame={handleUpdateStandardFrame}
        onDeleteStandardFrame={handleDeleteStandardFrame}
        gutterMm={gutterMm}
        onGutterChange={setGutterMm}
        safeMarginMm={safeMarginMm}
        onSafeMarginChange={setSafeMarginMm}
        orientation={orientation}
        onOrientationChange={setOrientation}
        fitMode={fitMode}
        onFitModeChange={setFitMode}
        innerPaddingMm={innerPaddingMm}
        onInnerPaddingChange={setInnerPaddingMm}
        layout={layout}
        previewOptions={previewOptions}
        onPreviewOptionsChange={setPreviewOptions}
        onAddFiles={handleAddFiles}
        onClearPhotos={handleClearPhotos}
        totalUniquePhotos={photos.length}
        totalPrintItems={totalPrintItems}
        isExportingPdf={isExportingPdf}
        pdfProgressText={pdfProgressText}
        onExportPdf={handleExportPdf}
      />

      {activeView === 'library' ? (
        <FrameLibraryView
          photoboothFrames={photoboothFrames}
          standardFrames={standardFrames}
          selectedPhotoboothFrameId={selectedFrame.id}
          selectedStandardFrameId={activeStandardFrame?.id ?? null}
          standardFrameEnabled={standardFrameEnabled}
          initialKindFilter={libraryInitialFilter}
          onBackToWorkspace={() => setActiveView('workspace')}
          onUsePhotoboothFrame={(frameId, openEditor) => {
            setSelectedFrameId(frameId);
            setAppMode('photobooth');
            setPhotoboothViewMode('frame');
            setActiveSheetIndex(0);
            setNewlyAddedFrameId(openEditor ? frameId : null);
            setActiveView('workspace');
          }}
          onUseStandardFrame={(frameId) => {
            setSelectedStandardFrameId(frameId);
            setStandardFrameEnabled(true);
            setAppMode('standard');
            setActiveView('workspace');
          }}
          onUpdatePhotoboothFrame={handleUpdateCustomFrame}
          onUpdateStandardFrame={handleUpdateStandardFrame}
          onDeletePhotoboothFrame={handleDeleteCustomFrame}
          onDeleteStandardFrame={handleDeleteStandardFrame}
          onOpenAddModal={(kind) =>
            setExternalAddTrigger({ kind, nonce: Date.now() })
          }
        />
      ) : (
      <main
        onDragOver={(e) => {
          e.preventDefault();
          setIsWorkspaceDragging(true);
        }}
        onDragLeave={() => setIsWorkspaceDragging(false)}
        onDrop={(e) => void handleWorkspaceDrop(e)}
        className={`flex-1 min-w-0 lg:h-full p-4 lg:p-6 overflow-y-auto flex flex-col gap-5 relative transition-colors ${isWorkspaceDragging ? 'bg-sky-50/70' : ''
          }`}
      >
        {(cloudStatus === 'needs-setup' || cloudStatus === 'error') && (
          <div className="max-w-4xl mx-auto w-full bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 text-xs text-amber-950 space-y-2 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-amber-900">
                Chưa lưu được lên Firebase ({cloudDetail || 'Firestore chưa sẵn sàng'})
              </div>
              <button
                type="button"
                onClick={() => setCloudRetryCount((c) => c + 1)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px]"
              >
                Kiểm tra kết nối lại
              </button>
            </div>
            {cloudStatus === 'needs-setup' && (
              <div className="text-[11px] leading-relaxed text-amber-900">
                1. Bật API Firestore tại:{' '}
                <a
                  href="https://console.developers.google.com/apis/api/firestore.googleapis.com/overview?project=databaogiainanh"
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold text-sky-700"
                >
                  Enable Cloud Firestore API
                </a>
                <br />
                2. Vào{' '}
                <a
                  href="https://console.firebase.google.com/project/databaogiainanh/firestore"
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold text-sky-700"
                >
                  Firebase Console → Firestore Database
                </a>{' '}
                bấm <strong>Create database → Start in test mode</strong> (hoặc trong tab Rules đổi thành <code>allow read, write: if true;</code>) rồi bấm <strong>Kiểm tra kết nối lại</strong>.
              </div>
            )}
          </div>
        )}

        {photos.length > 0 && (
          <div className="max-w-4xl mx-auto w-full space-y-4">
            {/* Gợi ý size từ thư mục con (chỉ ở chế độ in ảnh thường) */}
            {appMode === 'standard' && detectedFolderPresets.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-amber-900">
                  Phát hiện thư mục con theo kích thước:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {detectedFolderPresets.map(([detectedId, count]) => {
                    const preset = SIZE_PRESETS.find((p) => p.id === detectedId);
                    if (!preset) return null;
                    const active = presetId === detectedId;
                    return (
                      <button
                        key={detectedId}
                        type="button"
                        onClick={() => handleSelectPreset(detectedId)}
                        className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${active
                          ? 'bg-amber-600 text-white'
                          : 'bg-white border border-amber-300 text-amber-900 hover:bg-amber-100'
                          }`}
                      >
                        {preset.label} ({count} ảnh)
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Bảng báo giá tự động */}
            <QuoteSummaryCard
              material={selectedMaterial}
              quote={quote}
              settings={pricingSettings}
              onSettingsChange={handlePricingSettingsChange}
              onSaveQuote={async (customerName) => {
                const saved = await saveQuoteRecordToCloud(
                  {
                    customerName: customerName || 'Khách lẻ',
                    materialName: selectedMaterial.shortName,
                    sizeLabel,
                    totalPhotos: quote.totalPhotos,
                    perSheet: quote.perSheet,
                    billedSheets: quote.billedSheets,
                    totalCostVnd: quote.totalCostVnd,
                    retailPriceVnd: quote.retailPriceVnd,
                    shopeePriceVnd: quote.shopeePriceVnd,
                    quoteMessage: quote.quoteMessage,
                    createdAt: Date.now(),
                  },
                  handleCloudStatus
                );
                setSavedQuotes((prev) =>
                  prev.some((q) => q.id === saved.id) ? prev : [saved, ...prev]
                );
              }}
            />
          </div>
        )}

        {/* Xem trước theo Frame / tờ A4 */}
        <A4SheetPreview
          appMode={appMode}
          layout={layout}
          sheet={sheets[activeSheetIndex]}
          photoboothSheet={
            photoboothSheets[activeSheetIndex] ?? photoboothSheets[0]
          }
          photoboothAllCards={photoboothAllCards}
          selectedFrame={selectedFrame}
          newlyAddedFrameId={newlyAddedFrameId}
          onClearNewlyAddedFrame={() => setNewlyAddedFrameId(null)}
          hasCustomFrames={photoboothFrames.length > 0}
          photoboothViewMode={photoboothViewMode}
          onPhotoboothViewModeChange={(mode) => {
            setPhotoboothViewMode(mode);
            setActiveSheetIndex(0);
          }}
          totalSheets={activeTotalSheets}
          activeSheetIndex={activeSheetIndex}
          onChangeSheetIndex={setActiveSheetIndex}
          previewOptions={previewOptions}
          fitMode={fitMode}
          innerPaddingMm={innerPaddingMm}
          standardFrame={activeStandardFrame}
          standardFrames={standardFrames}
          standardFrameEnabled={standardFrameEnabled}
          standardFrameAssignMode={standardFrameAssignMode}
          standardCellFrameOverrides={standardCellFrameOverrides}
          onSetStandardCellFrame={handleSetStandardCellFrame}
          onSelectPhoto={(photo, cellIdx) => {
            setSelectedPhotoId(photo.id);
            setSelectedPhotoCellIndex(cellIdx ?? null);
          }}
          onRotatePhoto={(photoId) => {
            const target = allPhotosCombined.find((p) => p.id === photoId);
            if (!target) return;
            handleUpdatePhoto(photoId, {
              rotationDeg: ((target.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270,
            });
          }}
          onUpdateFrameSlots={(frameId, slots, meta) =>
            handleUpdateCustomFrame(frameId, {
              slotPreset: 'custom-grid',
              customSlots: slots,
              slotCount: slots.length,
              ...(meta?.slotsLocked !== undefined
                ? { slotsLocked: meta.slotsLocked }
                : {}),
              ...(meta?.slotDetectionMethod !== undefined
                ? { slotDetectionMethod: meta.slotDetectionMethod }
                : {}),
              ...(meta?.gridRows !== undefined ? { gridRows: meta.gridRows } : {}),
              ...(meta?.gridCols !== undefined ? { gridCols: meta.gridCols } : {}),
              ...(meta?.punchSlotsOnOpaqueFrame !== undefined
                ? { punchSlotsOnOpaqueFrame: meta.punchSlotsOnOpaqueFrame }
                : {}),
            })
          }
          onAssignPhotoToSlot={handleAssignPhotoToSlot}
          onSwapSlotPhotos={handleSwapSlotPhotos}
          onDropPhotoToFreeRect={handleDropPhotoToFreeRect}
          onDropFilesToFreeRect={handleDropFilesToFreeRect}
          onUpdateSheetGifts={handleUpdateSheetGifts}
          onDeleteSheetGift={handleDeleteSheetGift}
        />

        {/* Danh sách ảnh đã nạp (chỉnh nhanh số lượng / căn khung / làm nét) */}
        {(cloudStatus === 'needs-setup' || cloudStatus === 'error') && (
          <div className="max-w-4xl mx-auto w-full bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 text-xs text-amber-950 space-y-2 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-amber-900">
                Chưa lưu được lên Firebase ({cloudDetail || 'Firestore chưa sẵn sàng'})
              </div>
              <button
                type="button"
                onClick={() => setCloudRetryCount((c) => c + 1)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px]"
              >
                Kiểm tra kết nối lại
              </button>
            </div>
            {cloudStatus === 'needs-setup' && (
              <div className="text-[11px] leading-relaxed text-amber-900">
                1. Bật API Firestore tại:{' '}
                <a
                  href="https://console.developers.google.com/apis/api/firestore.googleapis.com/overview?project=databaogiainanh"
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold text-sky-700"
                >
                  Enable Cloud Firestore API
                </a>
                <br />
                2. Vào{' '}
                <a
                  href="https://console.firebase.google.com/project/databaogiainanh/firestore"
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold text-sky-700"
                >
                  Firebase Console → Firestore Database
                </a>{' '}
                bấm <strong>Create database → Start in test mode</strong> (hoặc trong tab Rules đổi thành <code>allow read, write: if true;</code>) rồi bấm <strong>Kiểm tra kết nối lại</strong>.
              </div>
            )}
          </div>
        )}

        <SavedQuotesPanel
          quotes={savedQuotes}
          onDeleteQuote={async (id) => {
            setSavedQuotes((prev) => prev.filter((q) => q.id !== id));
            await deleteQuoteRecordFromCloud(id, handleCloudStatus);
          }}
        />
      </main>
      )}

      {selectedPhoto && (
        <ImageAdjustModal
          photo={selectedPhoto}
          layout={modalLayout}
          fitMode={appMode === 'photobooth' ? 'cover' : fitMode}
          innerPaddingMm={appMode === 'photobooth' ? 0 : innerPaddingMm}
          frameOverlay={resolvedModalFrame}
          standardFrames={standardFrames}
          standardFrameEnabled={appMode === 'standard' && standardFrameEnabled}
          onClose={() => {
            setSelectedPhotoId(null);
            setSelectedPhotoCellIndex(null);
          }}
          onUpdate={(photoId, patch) => {
            if ('standardFrameId' in patch && selectedPhotoCellIndex !== null) {
              handleSetStandardCellFrame(selectedPhotoCellIndex, '');
            }
            handleUpdatePhoto(photoId, patch);
          }}
          onEnhanceOne={handleEnhanceOne}
          onDelete={handleDeletePhoto}
        />
      )}
    </div>
  );
}

export default App;
