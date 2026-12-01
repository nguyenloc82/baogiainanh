import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignHorizontalSpaceAround,
  Check,
  ChevronLeft,
  ChevronRight,
  CopyCheck,
  Frame,
  LayoutGrid,
  Link2,
  Lock,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  ScanSearch,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  alignAndDistributeSlots,
  analyzeFrameFromSample,
  analyzeFrameImage,
  analyzeFrameInRoi,
  buildGridSlotsFromMm,
  inspectSlotsSpacing,
  mirrorSlotsHorizontally,
  toFrameSlotDetectionMethod,
} from '../config/photoboothFrames';
import { THEME_COLORS } from '../config/themeColors';
import { RegionDrawOverlay } from './RegionDrawOverlay';
import { assessPhotoDpi } from '../core/imageEnhancer';
import { extractFilesFromDataTransfer } from '../core/fileLoader';
import { clampNumber, loadHtmlImage } from '../core/imageUtils';
import { buildCutLines, renderCutLinesToCanvas } from '../core/lineRenderer';
import type { FreeRect } from '../core/photoboothPacker';
import {
  drawPhotoboothCardToCanvas,
  drawStandardCellWithFrame,
  getFrameSlots,
  getSlotCssShapeStyle,
  mapSlotNormToCellMm,
  resolveStandardCellFrame,
} from '../core/photoboothRenderer';
import { drawCroppedImageToCanvas } from '../core/sheetPaginator';
import type {
  AppMode,
  GridLayout,
  ManualGiftPlacement,
  PhotoFitMode,
  PhotoItem,
  PhotoboothCardPlacement,
  PhotoboothFrame,
  PhotoboothSheetLayout,
  PhotoboothSlotRect,
  PhotoboothSlotShape,
  PhotoboothViewMode,
  SheetLayout,
  StandardFrameAssignMode,
} from '../types';
import type { PreviewOptions } from './ControlSidebar';

interface A4SheetPreviewProps {
  appMode: AppMode;
  layout: GridLayout;
  sheet?: SheetLayout;
  photoboothSheet?: PhotoboothSheetLayout;
  photoboothAllCards?: PhotoboothCardPlacement[];
  standardFrame?: PhotoboothFrame;
  standardFrames?: PhotoboothFrame[];
  standardFrameEnabled?: boolean;
  standardFrameAssignMode?: StandardFrameAssignMode;
  standardCellFrameOverrides?: Record<number, string>;
  onSetStandardCellFrame?: (cellGlobalIndex: number, frameId: string) => void;
  selectedFrame?: PhotoboothFrame;
  newlyAddedFrameId?: string | null;
  onClearNewlyAddedFrame?: () => void;
  hasCustomFrames?: boolean;
  photoboothViewMode?: PhotoboothViewMode;
  onPhotoboothViewModeChange?: (mode: PhotoboothViewMode) => void;
  totalSheets: number;
  activeSheetIndex: number;
  onChangeSheetIndex: (index: number) => void;
  previewOptions: PreviewOptions;
  fitMode: PhotoFitMode;
  innerPaddingMm: number;
  onSelectPhoto: (photo: PhotoItem, cellGlobalIndex?: number) => void;
  onRotatePhoto: (photoId: string) => void;
  onUpdateFrameSlots?: (
    frameId: string,
    slots: PhotoboothSlotRect[],
    meta?: {
      slotsLocked?: boolean;
      slotDetectionMethod?: PhotoboothFrame['slotDetectionMethod'];
      gridRows?: number;
      gridCols?: number;
      punchSlotsOnOpaqueFrame?: boolean;
    }
  ) => void;
  onAssignPhotoToSlot?: (
    cardIndex: number,
    slotIndex: number,
    photoId: string
  ) => void;
  onSwapSlotPhotos?: (
    cardIndex: number,
    fromSlotIndex: number,
    toSlotIndex: number
  ) => void;
  onDropPhotoToFreeRect?: (
    sheetIndex: number,
    freeRect: FreeRect,
    photoId: string,
    dropXMm: number,
    dropYMm: number
  ) => void;
  onDropFilesToFreeRect?: (
    sheetIndex: number,
    freeRect: FreeRect,
    entries: { file: File; relativePath: string }[],
    dropXMm: number,
    dropYMm: number
  ) => Promise<void>;
  onUpdateSheetGifts?: (
    sheetIndex: number,
    nextGifts: ManualGiftPlacement[]
  ) => void;
  onDeleteSheetGift?: (sheetIndex: number, giftIdx: number) => void;
}

type PreviewRotation = 0 | -90 | 90;
type SlotDragHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

function clamp01(val: number, min = 0, max = 1): number {
  return clampNumber(val, min, max, min);
}

function findClosestSnap(
  values: number[],
  targets: number[],
  threshold = 0.012
): { delta: number; guide: number } | null {
  let bestDelta = 0;
  let bestGuide = 0;
  let bestDist = threshold;
  let found = false;
  for (const val of values) {
    for (const target of targets) {
      const dist = Math.abs(target - val);
      if (dist <= bestDist) {
        bestDist = dist;
        bestDelta = target - val;
        bestGuide = target;
        found = true;
      }
    }
  }
  return found ? { delta: bestDelta, guide: bestGuide } : null;
}

function mapRectToPreviewStyle(
  rect: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  sheetW: number,
  sheetH: number,
  rotation: PreviewRotation
): React.CSSProperties {
  if (rotation === -90) {
    return {
      left: `${(rect.yMm / sheetH) * 100}%`,
      top: `${((sheetW - (rect.xMm + rect.widthMm)) / sheetW) * 100}%`,
      width: `${(rect.heightMm / sheetH) * 100}%`,
      height: `${(rect.widthMm / sheetW) * 100}%`,
    };
  }
  if (rotation === 90) {
    return {
      left: `${((sheetH - (rect.yMm + rect.heightMm)) / sheetH) * 100}%`,
      top: `${(rect.xMm / sheetW) * 100}%`,
      width: `${(rect.heightMm / sheetH) * 100}%`,
      height: `${(rect.widthMm / sheetW) * 100}%`,
    };
  }
  return {
    left: `${(rect.xMm / sheetW) * 100}%`,
    top: `${(rect.yMm / sheetH) * 100}%`,
    width: `${(rect.widthMm / sheetW) * 100}%`,
    height: `${(rect.heightMm / sheetH) * 100}%`,
  };
}

function screenDeltaToSheetMm(
  dxNorm: number,
  dyNorm: number,
  sheetW: number,
  sheetH: number,
  rotation: PreviewRotation
): { dxMm: number; dyMm: number } {
  if (rotation === -90) {
    return { dxMm: -dyNorm * sheetW, dyMm: dxNorm * sheetH };
  }
  if (rotation === 90) {
    return { dxMm: dyNorm * sheetW, dyMm: -dxNorm * sheetH };
  }
  return { dxMm: dxNorm * sheetW, dyMm: dyNorm * sheetH };
}

function screenPointToSheetMm(
  nx: number,
  ny: number,
  sheetW: number,
  sheetH: number,
  rotation: PreviewRotation
): { xMm: number; yMm: number } {
  if (rotation === -90) {
    return { xMm: (1 - ny) * sheetW, yMm: nx * sheetH };
  }
  if (rotation === 90) {
    return { xMm: ny * sheetW, yMm: (1 - nx) * sheetH };
  }
  return { xMm: nx * sheetW, yMm: ny * sheetH };
}

export function A4SheetPreview({
  appMode,
  layout,
  sheet,
  photoboothSheet,
  photoboothAllCards = [],
  standardFrame,
  standardFrames = [],
  standardFrameEnabled = false,
  standardFrameAssignMode = 'single',
  standardCellFrameOverrides,
  onSetStandardCellFrame,
  selectedFrame,
  newlyAddedFrameId,
  onClearNewlyAddedFrame,
  hasCustomFrames = true,
  photoboothViewMode = 'frame',
  onPhotoboothViewModeChange,
  totalSheets,
  activeSheetIndex,
  onChangeSheetIndex,
  previewOptions,
  fitMode,
  innerPaddingMm,
  onSelectPhoto,
  onRotatePhoto,
  onUpdateFrameSlots,
  onAssignPhotoToSlot,
  onSwapSlotPhotos,
  onDropPhotoToFreeRect,
  onDropFilesToFreeRect,
  onUpdateSheetGifts,
  onDeleteSheetGift,
}: A4SheetPreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isFrameDirectView =
    appMode === 'photobooth' && photoboothViewMode === 'frame';
  const activeSheetGrid =
    appMode === 'photobooth' && !isFrameDirectView && photoboothSheet?.grid
      ? photoboothSheet.grid
      : layout;
  const cutLines = useMemo(
    () => buildCutLines(activeSheetGrid),
    [activeSheetGrid]
  );
  const [loadedImages, setLoadedImages] = useState<
    Record<string, HTMLImageElement>
  >({});
  const [canvasCssWidth, setCanvasCssWidth] = useState<number>(540);
  const [previewRotation, setPreviewRotation] = useState<PreviewRotation>(0);
  const [activeCardIndex, setActiveCardIndex] = useState<number>(0);
  const [isEditingSlots, setIsEditingSlots] = useState<boolean>(false);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(0);
  const [draftSlots, setDraftSlots] = useState<PhotoboothSlotRect[] | null>(null);
  const [dragOverSlotIdx, setDragOverSlotIdx] = useState<number | null>(null);
  const [dragOverStdCellIndex, setDragOverStdCellIndex] = useState<number | null>(
    null
  );
  const [pickingFrameCell, setPickingFrameCell] = useState<{
    globalIndex: number;
    cellNumber: number;
  } | null>(null);
  const [dragOverFreeRectIdx, setDragOverFreeRectIdx] = useState<number | null>(
    null
  );
  const [draftGiftDrag, setDraftGiftDrag] = useState<{
    giftIdx: number;
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
  } | null>(null);
  const [lockEqualGaps, setLockEqualGaps] = useState<boolean>(true);
  const [manualGapXMm, setManualGapXMm] = useState<number>(4);
  const [manualGapYMm, setManualGapYMm] = useState<number>(4);
  const [snapGuides, setSnapGuides] = useState<{
    vertical: number[];
    horizontal: number[];
  }>({ vertical: [], horizontal: [] });
  const [isAutoDetectingSlots, setIsAutoDetectingSlots] = useState(false);
  const [regionDrawMode, setRegionDrawMode] = useState<'off' | 'sample' | 'roi'>('off');
  const [autoDetectStatus, setAutoDetectStatus] = useState<{
    kind: 'success' | 'warn';
    text: string;
  } | null>(null);

  const activeDirectCard =
    photoboothAllCards[activeCardIndex] ?? photoboothAllCards[0];
  const activeDirectFrame = activeDirectCard?.frame ?? selectedFrame;

  const currentFrameSlots = useMemo(() => {
    if (draftSlots) return draftSlots;
    return activeDirectFrame ? getFrameSlots(activeDirectFrame) : [];
  }, [draftSlots, activeDirectFrame]);

  const spacingSummary = useMemo(
    () =>
      inspectSlotsSpacing(
        currentFrameSlots,
        activeDirectFrame?.widthMm ?? 100,
        activeDirectFrame?.heightMm ?? 150
      ),
    [currentFrameSlots, activeDirectFrame?.widthMm, activeDirectFrame?.heightMm]
  );

  useEffect(() => {
    setDraftSlots(null);
    setSnapGuides({ vertical: [], horizontal: [] });
    setSelectedSlotIdx(0);
    setAutoDetectStatus(null);
    setRegionDrawMode('off');
    if (!isFrameDirectView) {
      setIsEditingSlots(false);
    } else if (
      newlyAddedFrameId &&
      selectedFrame?.id === newlyAddedFrameId &&
      onUpdateFrameSlots
    ) {
      setIsEditingSlots(true);
    }
  }, [selectedFrame?.id, isFrameDirectView, newlyAddedFrameId, onUpdateFrameSlots]);

  const runFrameSlotDetection = async (
    mode: 'full' | 'sample' | 'roi',
    rect?: PhotoboothSlotRect
  ) => {
    if (!selectedFrame?.overlayImageUrl || !onUpdateFrameSlots || isAutoDetectingSlots) {
      return;
    }
    setIsAutoDetectingSlots(true);
    setAutoDetectStatus(null);
    try {
      const analysis =
        mode === 'sample' && rect
          ? await analyzeFrameFromSample(selectedFrame.overlayImageUrl, rect)
          : mode === 'roi' && rect
            ? await analyzeFrameInRoi(selectedFrame.overlayImageUrl, rect)
            : await analyzeFrameImage(selectedFrame.overlayImageUrl);
      if (analysis.detectedSlots.length > 0) {
        onUpdateFrameSlots(selectedFrame.id, analysis.detectedSlots, {
          slotsLocked: true,
          slotDetectionMethod: toFrameSlotDetectionMethod(analysis.detectionMethod),
          gridRows: analysis.inferredRows,
          gridCols: analysis.inferredCols,
          punchSlotsOnOpaqueFrame: analysis.punchSlotsOnOpaqueFrame,
        });
        setDraftSlots(null);
        setSelectedSlotIdx(0);
        setIsEditingSlots(false);
        setRegionDrawMode('off');
        onClearNewlyAddedFrame?.();
        setAutoDetectStatus({
          kind: 'success',
          text:
            mode === 'full'
              ? `✓ Đã tự khoanh & khóa ${analysis.detectedSlots.length} ô (${analysis.inferredRows}×${analysis.inferredCols})`
              : `✓ AI đã khoanh & khóa ${analysis.detectedSlots.length} ô theo vùng bạn chọn (${analysis.inferredRows}×${analysis.inferredCols})`,
        });
      } else {
        setIsEditingSlots(true);
        setRegionDrawMode('off');
        setAutoDetectStatus({
          kind: 'warn',
          text: 'Chưa tự nhận diện được ô trên vùng này — hãy kéo chỉnh thủ công hoặc thử Khoanh 1 ô mẫu.',
        });
      }
    } catch {
      setAutoDetectStatus({
        kind: 'warn',
        text: 'Không phân tích được ảnh Frame để tự khoanh ô.',
      });
    } finally {
      setIsAutoDetectingSlots(false);
    }
  };

  useEffect(() => {
    if (spacingSummary.isUniformGrid) {
      setManualGapXMm(spacingSummary.gapXMm);
      setManualGapYMm(spacingSummary.gapYMm);
    }
  }, [spacingSummary.isUniformGrid, spacingSummary.gapXMm, spacingSummary.gapYMm]);

  const startSlotInteraction = (
    e: React.PointerEvent,
    slotIdx: number,
    handle: SlotDragHandle
  ) => {
    if (!selectedFrame || !onUpdateFrameSlots || !containerRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    const baseSlots = draftSlots ?? getFrameSlots(selectedFrame);
    const initial = baseSlots[slotIdx];
    if (!initial) return;

    setSelectedSlotIdx(slotIdx);
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const vTargets = [0.5];
    const hTargets = [0.5];
    baseSlots.forEach((s, idx) => {
      if (idx === slotIdx) return;
      vTargets.push(s.x, s.x + s.width / 2, s.x + s.width);
      hTargets.push(s.y, s.y + s.height / 2, s.y + s.height);
    });

    const startX = e.clientX;
    const startY = e.clientY;
    const minSize = 0.04;
    let latestSlots = baseSlots;

    const computeNextSlot = (
      dx: number,
      dy: number
    ): {
      slot: PhotoboothSlotRect;
      vGuides: number[];
      hGuides: number[];
    } => {
      const vGuides: number[] = [];
      const hGuides: number[] = [];

      if (handle === 'move') {
        let nextX = clamp01(initial.x + dx, 0, 1 - initial.width);
        let nextY = clamp01(initial.y + dy, 0, 1 - initial.height);
        const snapX = findClosestSnap(
          [nextX, nextX + initial.width / 2, nextX + initial.width],
          vTargets
        );
        if (snapX) {
          nextX = clamp01(nextX + snapX.delta, 0, 1 - initial.width);
          vGuides.push(snapX.guide);
        }
        const snapY = findClosestSnap(
          [nextY, nextY + initial.height / 2, nextY + initial.height],
          hTargets
        );
        if (snapY) {
          nextY = clamp01(nextY + snapY.delta, 0, 1 - initial.height);
          hGuides.push(snapY.guide);
        }
        return {
          slot: {
            ...initial,
            x: nextX,
            y: nextY,
            width: initial.width,
            height: initial.height,
          },
          vGuides,
          hGuides,
        };
      }

      let left = initial.x;
      let right = initial.x + initial.width;
      let top = initial.y;
      let bottom = initial.y + initial.height;

      if (handle.includes('w')) {
        left = clamp01(initial.x + dx, 0, right - minSize);
        const snapL = findClosestSnap([left], vTargets, 0.01);
        if (snapL) {
          left = clamp01(left + snapL.delta, 0, right - minSize);
          vGuides.push(snapL.guide);
        }
      }
      if (handle.includes('e')) {
        right = clamp01(initial.x + initial.width + dx, left + minSize, 1);
        const snapR = findClosestSnap([right], vTargets, 0.01);
        if (snapR) {
          right = clamp01(right + snapR.delta, left + minSize, 1);
          vGuides.push(snapR.guide);
        }
      }
      if (handle.includes('n')) {
        top = clamp01(initial.y + dy, 0, bottom - minSize);
        const snapT = findClosestSnap([top], hTargets, 0.01);
        if (snapT) {
          top = clamp01(top + snapT.delta, 0, bottom - minSize);
          hGuides.push(snapT.guide);
        }
      }
      if (handle.includes('s')) {
        bottom = clamp01(initial.y + initial.height + dy, top + minSize, 1);
        const snapB = findClosestSnap([bottom], hTargets, 0.01);
        if (snapB) {
          bottom = clamp01(bottom + snapB.delta, top + minSize, 1);
          hGuides.push(snapB.guide);
        }
      }

      return {
        slot: {
          ...initial,
          x: left,
          y: top,
          width: right - left,
          height: bottom - top,
        },
        vGuides,
        hGuides,
      };
    };

    const onMove = (moveEv: PointerEvent) => {
      const dx = (moveEv.clientX - startX) / rect.width;
      const dy = (moveEv.clientY - startY) / rect.height;
      const res = computeNextSlot(dx, dy);
      latestSlots = baseSlots.map((s, idx) => (idx === slotIdx ? res.slot : s));
      setDraftSlots(latestSlots);
      setSnapGuides({ vertical: res.vGuides, horizontal: res.hGuides });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setSnapGuides({ vertical: [], horizontal: [] });
      onUpdateFrameSlots(selectedFrame.id, latestSlots);
      setDraftSlots(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startGiftInteraction = (
    e: React.PointerEvent,
    giftIdx: number,
    mode: 'move' | 'resize'
  ) => {
    if (
      !photoboothSheet ||
      !onUpdateSheetGifts ||
      !containerRef.current ||
      !photoboothSheet.giftPlacements?.[giftIdx]
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const gifts = photoboothSheet.giftPlacements;
    const targetGift = gifts[giftIdx];
    const startX = e.clientX;
    const startY = e.clientY;
    const sheetW = activeSheetGrid.sheetWidthMm;
    const sheetH = activeSheetGrid.sheetHeightMm;
    const init = {
      xMm: targetGift.cell.xMm,
      yMm: targetGift.cell.yMm,
      widthMm: targetGift.cell.widthMm,
      heightMm: targetGift.cell.heightMm,
    };
    let latest = { ...init };

    const onMove = (ev: PointerEvent) => {
      const dxNorm = (ev.clientX - startX) / rect.width;
      const dyNorm = (ev.clientY - startY) / rect.height;
      const { dxMm, dyMm } = screenDeltaToSheetMm(
        dxNorm,
        dyNorm,
        sheetW,
        sheetH,
        previewRotation
      );

      if (mode === 'move') {
        const nextX = Math.max(
          0,
          Math.min(sheetW - init.widthMm, init.xMm + dxMm)
        );
        const nextY = Math.max(
          0,
          Math.min(sheetH - init.heightMm, init.yMm + dyMm)
        );
        latest = {
          xMm: Math.round(nextX * 10) / 10,
          yMm: Math.round(nextY * 10) / 10,
          widthMm: init.widthMm,
          heightMm: init.heightMm,
        };
      } else if (previewRotation === -90) {
        const deltaH = dxNorm * sheetH;
        const deltaW = dyNorm * sheetW;
        const nextW = Math.max(
          10,
          Math.min(init.xMm + init.widthMm, init.widthMm + deltaW)
        );
        const nextX = init.xMm + init.widthMm - nextW;
        const nextH = Math.max(
          10,
          Math.min(sheetH - init.yMm, init.heightMm + deltaH)
        );
        latest = {
          xMm: Math.round(nextX * 10) / 10,
          yMm: init.yMm,
          widthMm: Math.round(nextW * 10) / 10,
          heightMm: Math.round(nextH * 10) / 10,
        };
      } else if (previewRotation === 90) {
        const deltaH = dxNorm * sheetH;
        const deltaW = dyNorm * sheetW;
        const nextH = Math.max(
          10,
          Math.min(init.yMm + init.heightMm, init.heightMm + deltaH)
        );
        const nextY = init.yMm + init.heightMm - nextH;
        const nextW = Math.max(
          10,
          Math.min(sheetW - init.xMm, init.widthMm + deltaW)
        );
        latest = {
          xMm: init.xMm,
          yMm: Math.round(nextY * 10) / 10,
          widthMm: Math.round(nextW * 10) / 10,
          heightMm: Math.round(nextH * 10) / 10,
        };
      } else {
        const nextW = Math.max(
          10,
          Math.min(sheetW - init.xMm, init.widthMm + dxMm)
        );
        const nextH = Math.max(
          10,
          Math.min(sheetH - init.yMm, init.heightMm + dyMm)
        );
        latest = {
          xMm: init.xMm,
          yMm: init.yMm,
          widthMm: Math.round(nextW * 10) / 10,
          heightMm: Math.round(nextH * 10) / 10,
        };
      }
      setDraftGiftDrag({ giftIdx, ...latest });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDraftGiftDrag(null);
      const nextManuals: ManualGiftPlacement[] = gifts.map((g, idx) => {
        const box = idx === giftIdx ? latest : g.cell;
        return {
          id: g.giftId ?? `mg-${photoboothSheet.sheetIndex}-${idx}-${Date.now()}`,
          sheetIndex: photoboothSheet.sheetIndex,
          photoId: g.photo.id,
          xMm: box.xMm,
          yMm: box.yMm,
          widthMm: box.widthMm,
          heightMm: box.heightMm,
          rotated: Boolean(g.cell.rotated),
        };
      });
      onUpdateSheetGifts(photoboothSheet.sheetIndex, nextManuals);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    if (photoboothAllCards.length === 0) {
      setActiveCardIndex(0);
    } else if (activeCardIndex >= photoboothAllCards.length) {
      setActiveCardIndex(photoboothAllCards.length - 1);
    }
  }, [photoboothAllCards.length, activeCardIndex]);

  // Theo dõi kích thước CSS thực tế để render canvas đúng tỷ lệ 1:1 × devicePixelRatio
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const w = el.clientWidth;
      if (w > 0) setCanvasCssWidth(w);
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [isFrameDirectView, previewRotation, selectedFrame?.widthMm, selectedFrame?.heightMm]);

  // Preload ảnh thường, ảnh photobooth & file Frame PNG
  useEffect(() => {
    const urlSet = new Set<string>();
    if (appMode === 'standard') {
      if (sheet) {
        sheet.placements.forEach((p) => urlSet.add(p.photo.activeUrl));
      }
      if (standardFrameEnabled) {
        if (standardFrame?.overlayImageUrl) {
          urlSet.add(standardFrame.overlayImageUrl);
        }
        standardFrames.forEach((f) => {
          if (f.overlayImageUrl) urlSet.add(f.overlayImageUrl);
        });
      }
    } else if (appMode === 'photobooth') {
      if (selectedFrame?.overlayImageUrl) {
        urlSet.add(selectedFrame.overlayImageUrl);
      }
      photoboothAllCards.forEach((card) => {
        if (card.frame.overlayImageUrl) {
          urlSet.add(card.frame.overlayImageUrl);
        }
        card.slotPhotos.forEach((p) => {
          if (p?.activeUrl) urlSet.add(p.activeUrl);
        });
      });
      photoboothSheet?.giftPlacements?.forEach((gift) => {
        if (gift.photo.activeUrl) urlSet.add(gift.photo.activeUrl);
      });
    }

    if (urlSet.size === 0) return;

    let cancelled = false;
    Array.from(urlSet).forEach((url) => {
      if (loadedImages[url]) return;
      void loadHtmlImage(url)
        .then((img) => {
          if (cancelled) return;
          setLoadedImages((prev) => ({ ...prev, [url]: img }));
        })
        .catch(() => {});
    });

    return () => {
      cancelled = true;
    };
  }, [
    appMode,
    sheet,
    standardFrame,
    standardFrameEnabled,
    photoboothAllCards,
    photoboothSheet,
    selectedFrame,
    loadedImages,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const imageCache = new Map(Object.entries(loadedImages));

    // Chế độ xem thẳng theo đúng kích thước Frame đã tải lên (không cố định A4)
    if (isFrameDirectView && activeDirectFrame) {
      const frameW = Math.max(10, activeDirectFrame.widthMm);
      const frameH = Math.max(10, activeDirectFrame.heightMm);
      const canvasW = Math.max(260, Math.round(canvasCssWidth * dpr));
      const canvasH = Math.round(canvasW * (frameH / frameW));
      canvas.width = canvasW;
      canvas.height = canvasH;

      ctx.fillStyle = THEME_COLORS.paperBg;
      ctx.fillRect(0, 0, canvasW, canvasH);

      const cardToRender: PhotoboothCardPlacement = activeDirectCard
        ? {
            ...activeDirectCard,
            frame: {
              ...activeDirectFrame,
              customSlots:
                activeDirectFrame.id === selectedFrame?.id
                  ? currentFrameSlots
                  : getFrameSlots(activeDirectFrame),
            },
          }
        : {
            cell: {
              index: 0,
              row: 0,
              col: 0,
              xMm: 0,
              yMm: 0,
              widthMm: frameW,
              heightMm: frameH,
            },
            cardIndex: 0,
            slotPhotos: currentFrameSlots.map(() => null),
            frame: {
              ...activeDirectFrame,
              customSlots: currentFrameSlots,
            },
          };

      drawPhotoboothCardToCanvas(
        ctx,
        { x: 0, y: 0, width: canvasW, height: canvasH },
        cardToRender,
        imageCache,
        false,
        {
          showEmptySlotGuides: !isEditingSlots,
          disablePunchOut: isEditingSlots,
          overlayAlpha: isEditingSlots ? 0.94 : 1,
        }
      );
      return;
    }

    const isLandscapePreview = previewRotation !== 0;
    const canvasW = Math.max(300, Math.round(canvasCssWidth * dpr));
    const canvasH = isLandscapePreview
      ? Math.round(canvasW * (layout.sheetWidthMm / layout.sheetHeightMm))
      : Math.round(canvasW * (layout.sheetHeightMm / layout.sheetWidthMm));
    canvas.width = canvasW;
    canvas.height = canvasH;

    const portraitW = isLandscapePreview ? canvasH : canvasW;
    const portraitH = isLandscapePreview ? canvasW : canvasH;
    const scaleX = portraitW / layout.sheetWidthMm;
    const scaleY = portraitH / layout.sheetHeightMm;

    ctx.save();
    if (previewRotation === -90) {
      ctx.translate(0, canvasH);
      ctx.rotate(-Math.PI / 2);
    } else if (previewRotation === 90) {
      ctx.translate(canvasW, 0);
      ctx.rotate(Math.PI / 2);
    }

    // 1. Nền giấy A4 trắng tinh
    ctx.fillStyle = THEME_COLORS.paperBg;
    ctx.fillRect(0, 0, portraitW, portraitH);

    // 2. Đường line kép chạm 4 mép tờ A4
    if (previewOptions.showCutLines) {
      renderCutLinesToCanvas(ctx, activeSheetGrid, cutLines, {
        canvasWidthPx: portraitW,
        canvasHeightPx: portraitH,
        skipCellInteriors: true,
        minPreviewLineWidthPx: Math.max(1, dpr),
      });
    }

    // 2b. Vạch chia ô đều nhạt (chỉ vẽ cho lưới chia đều đồng hướng)
    if (
      activeSheetGrid.layoutMode === 'equal-cells' &&
      !activeSheetGrid.isMixedOrientation &&
      activeSheetGrid.cols > 0 &&
      activeSheetGrid.rows > 0
    ) {
      ctx.save();
      ctx.strokeStyle = THEME_COLORS.cellGuideSubtle;
      ctx.lineWidth = Math.max(1, dpr * 0.75);
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      for (let c = 1; c < activeSheetGrid.cols; c += 1) {
        const x =
          Math.round((activeSheetGrid.safeMarginMm + c * activeSheetGrid.slotWidthMm) * scaleX) +
          0.5;
        ctx.beginPath();
        ctx.moveTo(x, activeSheetGrid.safeMarginMm * scaleY);
        ctx.lineTo(
          x,
          (activeSheetGrid.safeMarginMm + activeSheetGrid.printableHeightMm) * scaleY
        );
        ctx.stroke();
      }
      for (let r = 1; r < activeSheetGrid.rows; r += 1) {
        const y =
          Math.round((activeSheetGrid.safeMarginMm + r * activeSheetGrid.slotHeightMm) * scaleY) +
          0.5;
        ctx.beginPath();
        ctx.moveTo(activeSheetGrid.safeMarginMm * scaleX, y);
        ctx.lineTo(
          (activeSheetGrid.safeMarginMm + activeSheetGrid.printableWidthMm) * scaleX,
          y
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Khung lề an toàn Epson L8050
    if (previewOptions.showSafeMargin && activeSheetGrid.safeMarginMm > 0) {
      ctx.save();
      ctx.strokeStyle = THEME_COLORS.safeMargin;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(
        activeSheetGrid.safeMarginMm * scaleX,
        activeSheetGrid.safeMarginMm * scaleY,
        activeSheetGrid.printableWidthMm * scaleX,
        activeSheetGrid.printableHeightMm * scaleY
      );
      ctx.restore();
    }

    // 4. Vẽ từng ô
    const placementByCellIndex = new Map(
      (sheet?.placements ?? []).map((p) => [p.cell.index, p])
    );
    const photoboothCardByCellIndex = new Map(
      (photoboothSheet?.cards ?? []).map((c) => [c.cell.index, c])
    );
    const giftByCellIndex = new Map(
      (photoboothSheet?.giftPlacements ?? []).map((g) => [g.cell.index, g])
    );

    for (const cell of activeSheetGrid.cells) {
      const x = cell.xMm * scaleX;
      const y = cell.yMm * scaleY;
      const w = cell.widthMm * scaleX;
      const h = cell.heightMm * scaleY;

      if (appMode === 'photobooth') {
        const pbCard = photoboothCardByCellIndex.get(cell.index);
        if (pbCard) {
          drawPhotoboothCardToCanvas(
            ctx,
            { x, y, width: w, height: h },
            pbCard,
            imageCache,
            cell.rotated ?? activeSheetGrid.rotated
          );
          continue;
        }
        const giftItem = giftByCellIndex.get(cell.index);
        if (giftItem) {
          const giftImg = loadedImages[giftItem.photo.activeUrl];
          if (giftImg) {
            drawCroppedImageToCanvas(
              ctx,
              giftImg,
              { x, y, width: w, height: h },
              giftItem.photo,
              cell.rotated ?? false,
              { fitMode: 'cover', innerPaddingPx: 0 }
            );
          }
          continue;
        }
      }

      const placement =
        appMode === 'standard' ? placementByCellIndex.get(cell.index) : undefined;
      const img = placement ? loadedImages[placement.photo.activeUrl] : undefined;
      const cellGlobalIndex = placement
        ? placement.globalIndex
        : (sheet?.sheetIndex ?? activeSheetIndex) * Math.max(1, layout.perSheet) +
          cell.index;
      const cellStdFrame =
        appMode === 'standard'
          ? resolveStandardCellFrame({
              enabled: standardFrameEnabled,
              frames:
                standardFrames.length > 0
                  ? standardFrames
                  : standardFrame
                  ? [standardFrame]
                  : [],
              defaultFrameId: standardFrame?.id,
              assignMode: standardFrameAssignMode,
              cellGlobalIndex,
              photo: placement?.photo,
              cellOverrides: standardCellFrameOverrides,
            })
          : undefined;
      const activeStdFrameImg = cellStdFrame?.overlayImageUrl
        ? loadedImages[cellStdFrame.overlayImageUrl]
        : undefined;

      if (placement && img) {
        if (cellStdFrame && activeStdFrameImg) {
          drawStandardCellWithFrame(
            ctx,
            { x, y, width: w, height: h },
            img,
            placement.photo,
            layout.rotated,
            {
              fitMode,
              innerPaddingPx: innerPaddingMm * scaleX,
              frame: cellStdFrame,
              frameImg: activeStdFrameImg,
            }
          );
        } else {
          drawCroppedImageToCanvas(
            ctx,
            img,
            { x, y, width: w, height: h },
            placement.photo,
            layout.rotated,
            {
              fitMode,
              innerPaddingPx: innerPaddingMm * scaleX,
            }
          );
        }
      } else {
        if (cellStdFrame && activeStdFrameImg) {
          drawStandardCellWithFrame(
            ctx,
            { x, y, width: w, height: h },
            null,
            null,
            layout.rotated,
            {
              fitMode,
              innerPaddingPx: innerPaddingMm * scaleX,
              frame: cellStdFrame,
              frameImg: activeStdFrameImg,
              overlayAlpha: 0.9,
            }
          );
        }
        ctx.save();
        ctx.fillStyle = cellStdFrame && activeStdFrameImg
          ? THEME_COLORS.slotTransparentFill
          : placement
            ? THEME_COLORS.slotOverlayFill
            : THEME_COLORS.slotEmptyPreview;
        ctx.fillRect(x, y, w, h);

        ctx.strokeStyle = THEME_COLORS.cellGuideBorder;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));

        if (appMode === 'standard' && innerPaddingMm > 0) {
          const padPx = innerPaddingMm * scaleX;
          if (w - padPx * 2 > 8 && h - padPx * 2 > 8) {
            ctx.strokeStyle = THEME_COLORS.safeMarginStroke;
            ctx.setLineDash([4, 3]);
            ctx.strokeRect(
              x + padPx,
              y + padPx,
              w - padPx * 2,
              h - padPx * 2
            );
            ctx.setLineDash([]);
          }
        }

        if (previewOptions.showCellLabels && w >= 48 && h >= 48) {
          ctx.fillStyle = THEME_COLORS.textBody;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          const titleSize = Math.max(
            12,
            Math.min(22, Math.floor(Math.min(w, h) * 0.14))
          );
          ctx.font = `700 ${titleSize}px Inter, system-ui, sans-serif`;
          ctx.fillText(
            `#${cell.index + 1}`,
            x + w / 2,
            y + h / 2 - titleSize * 0.55
          );

          const subSize = Math.max(
            10,
            Math.min(15, Math.floor(titleSize * 0.68))
          );
          ctx.fillStyle = THEME_COLORS.textSubtle;
          ctx.font = `500 ${subSize}px Inter, system-ui, sans-serif`;
          ctx.fillText(
            `${cell.widthMm}×${cell.heightMm}mm`,
            x + w / 2,
            y + h / 2 + subSize * 0.75
          );
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }, [
    appMode,
    isFrameDirectView,
    selectedFrame,
    activeDirectFrame,
    activeDirectCard,
    isEditingSlots,
    currentFrameSlots,
    activeSheetGrid,
    layout,
    sheet,
    activeSheetIndex,
    standardFrame,
    standardFrames,
    standardFrameEnabled,
    standardFrameAssignMode,
    standardCellFrameOverrides,
    photoboothSheet,
    cutLines,
    previewOptions,
    loadedImages,
    fitMode,
    innerPaddingMm,
    canvasCssWidth,
    previewRotation,
  ]);

  if (appMode === 'photobooth' && !hasCustomFrames) {
    return (
      <div className="w-full max-w-xl mx-auto bg-white border-2 border-dashed border-pink-300 rounded-2xl p-8 text-center space-y-2 shadow-sm">
        <div className="mx-auto w-11 h-11 rounded-xl bg-pink-100 text-pink-600 flex items-center justify-center">
          <Frame className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-bold text-slate-900">
          Chưa có Frame Photobooth nào
        </h3>
        <p className="text-xs text-slate-500">
          Bấm <strong>+ Thêm Frame PNG</strong> ở mục <strong>2. Chọn Frame Photobooth</strong> bên trái để tải lên khung bạn đã thiết kế, hệ thống sẽ tự nhận tỷ lệ khung và các ô ảnh để bạn thả hình vào.
        </p>
      </div>
    );
  }

  const directAspectRatio = activeDirectFrame
    ? `${activeDirectFrame.widthMm} / ${activeDirectFrame.heightMm}`
    : '2 / 3';
  const directMaxWidthPx =
    activeDirectFrame && activeDirectFrame.widthMm >= activeDirectFrame.heightMm
      ? 620
      : activeDirectFrame && activeDirectFrame.widthMm / activeDirectFrame.heightMm < 0.45
      ? 300
      : 440;

  return (
    <div className="flex flex-col items-center w-full gap-3">
      {/* Thanh điều khiển góc nhìn & chuyển trang */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {appMode === 'photobooth' && onPhotoboothViewModeChange && (
          <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 text-xs shadow-sm">
            <button
              type="button"
              onClick={() => onPhotoboothViewModeChange('frame')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                photoboothViewMode === 'frame'
                  ? 'bg-pink-600 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <Frame className="w-3.5 h-3.5" />
              Xem theo Frame ({selectedFrame?.widthMm}×{selectedFrame?.heightMm}mm)
            </button>
            <button
              type="button"
              onClick={() => onPhotoboothViewModeChange('a4')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                photoboothViewMode === 'a4'
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Xếp lên tờ A4
            </button>
          </div>
        )}

        {isFrameDirectView && selectedFrame && onUpdateFrameSlots && (
          <div className="inline-flex flex-wrap items-center gap-1.5">
            {selectedFrame.overlayImageUrl && (
              <>
                <button
                  type="button"
                  disabled={isAutoDetectingSlots}
                  onClick={() => void runFrameSlotDetection('full')}
                  title="Quét toàn bộ ảnh Frame để tự động khoanh vùng và khóa vị trí các ô"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 shadow-sm transition-colors disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {isAutoDetectingSlots ? 'Đang khoanh...' : 'Tự khoanh & Khóa ô'}
                </button>
                <button
                  type="button"
                  disabled={isAutoDetectingSlots}
                  onClick={() => {
                    setRegionDrawMode((m) => {
                      const next = m === 'off' ? 'sample' : 'off';
                      if (next !== 'off') setIsEditingSlots(false);
                      return next;
                    });
                  }}
                  title="Kéo khoanh 1 ô ảnh mẫu hoặc vùng chứa lưới để AI nhận diện chính xác"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border shadow-sm transition-colors disabled:opacity-60 ${
                    regionDrawMode !== 'off'
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white text-sky-700 border-sky-300 hover:bg-sky-50'
                  }`}
                >
                  <ScanSearch className="w-3.5 h-3.5" />
                  {regionDrawMode !== 'off' ? 'Đang bật Khoanh vùng AI' : 'Khoanh vùng AI'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                if (isEditingSlots) {
                  onUpdateFrameSlots(selectedFrame.id, currentFrameSlots, {
                    slotsLocked: true,
                    slotDetectionMethod:
                      selectedFrame.slotDetectionMethod ?? 'manual',
                  });
                  onClearNewlyAddedFrame?.();
                } else {
                  setRegionDrawMode('off');
                }
                setIsEditingSlots((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border shadow-sm transition-colors ${
                isEditingSlots
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-white text-pink-700 border-pink-300 hover:bg-pink-50'
              }`}
            >
              {isEditingSlots ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Xong (Khóa vị trí ô)
                </>
              ) : (
                <>
                  <Move className="w-3.5 h-3.5" />
                  Chỉnh kích thước & vị trí ô
                </>
              )}
            </button>
            {!isEditingSlots &&
              (selectedFrame.slotsLocked ||
                (selectedFrame.customSlots && selectedFrame.customSlots.length > 0)) && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Lock className="w-3 h-3" />
                  Đã khóa {currentFrameSlots.length} ô
                </span>
              )}
          </div>
        )}

        {!isFrameDirectView && (
          <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 text-xs text-slate-600 shadow-sm">
            <button
              type="button"
              onClick={() => setPreviewRotation(0)}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                previewRotation === 0
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              Xem dọc
            </button>
            <button
              type="button"
              onClick={() => setPreviewRotation(-90)}
              title="Xoay ngang tờ giấy 90° ngược chiều kim đồng hồ để dễ nhìn hình"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                previewRotation === -90
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Xoay ngang
            </button>
            <button
              type="button"
              onClick={() => setPreviewRotation(90)}
              title="Xoay ngang tờ giấy 90° cùng chiều kim đồng hồ"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold transition-colors ${
                previewRotation === 90
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {isFrameDirectView && photoboothAllCards.length > 1 && (
          <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1 text-xs text-slate-600 shadow-sm">
            <button
              type="button"
              disabled={activeCardIndex <= 0}
              onClick={() => setActiveCardIndex(activeCardIndex - 1)}
              className="p-1 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
              aria-label="Tấm trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-bold text-slate-900 px-2">
              Tấm {activeCardIndex + 1} / {photoboothAllCards.length}
            </span>
            <button
              type="button"
              disabled={activeCardIndex >= photoboothAllCards.length - 1}
              onClick={() => setActiveCardIndex(activeCardIndex + 1)}
              className="p-1 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
              aria-label="Tấm sau"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {!isFrameDirectView && totalSheets > 1 && (
          <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1 text-xs text-slate-600 shadow-sm">
            <button
              type="button"
              disabled={activeSheetIndex <= 0}
              onClick={() => onChangeSheetIndex(activeSheetIndex - 1)}
              className="p-1 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
              aria-label="Trang trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-bold text-slate-900 px-2">
              Tờ {activeSheetIndex + 1} / {totalSheets}
            </span>
            <button
              type="button"
              disabled={activeSheetIndex >= totalSheets - 1}
              onClick={() => onChangeSheetIndex(activeSheetIndex + 1)}
              className="p-1 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
              aria-label="Trang sau"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {isFrameDirectView && autoDetectStatus && (
        <div
          className={`w-full max-w-2xl rounded-xl border px-3 py-1.5 text-xs font-semibold flex items-center justify-between gap-2 shadow-sm ${
            autoDetectStatus.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span>{autoDetectStatus.text}</span>
          <button
            type="button"
            onClick={() => setAutoDetectStatus(null)}
            className="p-0.5 rounded hover:bg-black/5"
            aria-label="Đóng thông báo"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {isFrameDirectView && regionDrawMode !== 'off' && (
        <div className="w-full max-w-2xl rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs text-sky-950 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRegionDrawMode('sample')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                regionDrawMode === 'sample'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-sky-200 hover:bg-sky-100'
              }`}
            >
              Khoanh 1 ô mẫu (tìm cả bộ)
            </button>
            <button
              type="button"
              onClick={() => setRegionDrawMode('roi')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                regionDrawMode === 'roi'
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-white text-slate-700 border-sky-200 hover:bg-sky-100'
              }`}
            >
              Khoanh vùng chứa lưới (bỏ tiêu đề)
            </button>
            <span className="text-[11px] text-sky-800 ml-1">
              {regionDrawMode === 'sample'
                ? 'Kéo chuột khoanh 1 ô ảnh trên hình bên dưới'
                : 'Kéo chuột bao quanh vùng chứa các ô ảnh'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRegionDrawMode('off')}
            className="px-2 py-1 rounded-lg border border-sky-300 bg-white hover:bg-sky-100 text-[11px] font-semibold text-sky-800"
          >
            Tắt
          </button>
        </div>
      )}

      {/* Thanh công cụ chỉnh kích thước & vị trí ô (nhập mm trực tiếp hoặc kéo thả trên Frame) */}
      {isFrameDirectView &&
        selectedFrame &&
        isEditingSlots &&
        onUpdateFrameSlots &&
        (() => {
          const fw = Math.max(10, selectedFrame.widthMm);
          const fh = Math.max(10, selectedFrame.heightMm);
          const activeSlot =
            currentFrameSlots[selectedSlotIdx] ?? currentFrameSlots[0];
          const gridRows =
            selectedFrame.gridRows ?? Math.max(1, spacingSummary.rows || 1);
          const gridCols =
            selectedFrame.gridCols ?? Math.max(1, spacingSummary.cols || 1);
          const toMm = (norm: number, axisMm: number) =>
            Math.round(norm * axisMm * 10) / 10;

          const updateSelectedSlotMm = (
            patch: Partial<{ xMm: number; yMm: number; wMm: number; hMm: number }>
          ) => {
            if (!activeSlot) return;
            const w = clamp01(
              (patch.wMm ?? activeSlot.width * fw) / fw,
              0.04,
              1
            );
            const h = clamp01(
              (patch.hMm ?? activeSlot.height * fh) / fh,
              0.04,
              1
            );
            const x = clamp01((patch.xMm ?? activeSlot.x * fw) / fw, 0, 1 - w);
            const y = clamp01((patch.yMm ?? activeSlot.y * fh) / fh, 0, 1 - h);
            const next = currentFrameSlots.map((s, idx) =>
              idx === selectedSlotIdx ? { ...s, x, y, width: w, height: h } : s
            );
            onUpdateFrameSlots(selectedFrame.id, next);
          };

          const updateSelectedSlotShape = (
            shape: PhotoboothSlotShape,
            borderRadius?: number
          ) => {
            const next = currentFrameSlots.map((s, idx) =>
              idx === selectedSlotIdx
                ? {
                    ...s,
                    shape,
                    ...(shape === 'rounded'
                      ? { borderRadius: borderRadius ?? s.borderRadius ?? 0.14 }
                      : { borderRadius: undefined }),
                  }
                : s
            );
            onUpdateFrameSlots(selectedFrame.id, next);
          };

          const applyFromSlot1WithGaps = (gapX: number, gapY: number) => {
            const first = currentFrameSlots[0] ?? activeSlot;
            if (!first) return;
            const next = buildGridSlotsFromMm(fw, fh, {
              rows: gridRows,
              cols: gridCols,
              startXMm: first.x * fw,
              startYMm: first.y * fh,
              slotWidthMm: first.width * fw,
              slotHeightMm: first.height * fh,
              gapXMm: gapX,
              gapYMm: gapY,
            }).map((s) => ({
              ...s,
              ...(first.shape ? { shape: first.shape } : {}),
              ...(first.borderRadius !== undefined
                ? { borderRadius: first.borderRadius }
                : {}),
            }));
            onUpdateFrameSlots(selectedFrame.id, next);
          };

          return (
            <div className="w-full max-w-2xl bg-amber-50 border border-amber-300 rounded-xl px-3 py-2.5 space-y-2.5 text-[11px] shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-amber-950 font-medium">
                  Chỉnh <strong>Ô #{selectedSlotIdx + 1}</strong> (kéo trực tiếp trên ảnh hoặc nhập số mm bên dưới)
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const aligned = alignAndDistributeSlots(currentFrameSlots, {
                        frameWidthMm: fw,
                        frameHeightMm: fh,
                        rows: selectedFrame.gridRows,
                        cols: selectedFrame.gridCols,
                      });
                      onUpdateFrameSlots(selectedFrame.id, aligned);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-600 hover:bg-pink-700 text-white font-bold shadow-sm"
                    title="Tự động căn thẳng mọi hàng/cột và chia đều khoảng cách trong khung bao"
                  >
                    <AlignHorizontalSpaceAround className="w-3.5 h-3.5" />
                    Cân đều hàng & cột
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const mirrored = mirrorSlotsHorizontally(currentFrameSlots);
                      if (mirrored.length > 0) {
                        onUpdateFrameSlots(selectedFrame.id, mirrored, {
                          gridCols: 2,
                          gridRows: Math.max(1, Math.round(mirrored.length / 2)),
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    title="Chỉnh xong 1 bên dải trái (hoặc phải) rồi bấm để đối xứng sang bên còn lại"
                  >
                    Đối xứng 2 dải
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFromSlot1WithGaps(manualGapXMm, manualGapYMm)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                    title="Lấy kích thước & vị trí Ô #1 xếp thành lưới thẳng hàng và đều khe"
                  >
                    <CopyCheck className="w-3 h-3" />
                    Xếp lưới từ Ô #1 ({gridRows}×{gridCols})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!activeSlot) return;
                      const synced = currentFrameSlots.map((s) => ({
                        ...s,
                        width: activeSlot.width,
                        height: activeSlot.height,
                        x: clamp01(s.x, 0, 1 - activeSlot.width),
                        y: clamp01(s.y, 0, 1 - activeSlot.height),
                      }));
                      onUpdateFrameSlots(selectedFrame.id, synced);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-semibold"
                  >
                    Đồng bộ cỡ Ô #{selectedSlotIdx + 1}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const refSlot = activeSlot;
                      const newSlot: PhotoboothSlotRect = {
                        x: clamp01((refSlot?.x ?? 0.25) + 0.04, 0, 0.7),
                        y: clamp01((refSlot?.y ?? 0.25) + 0.04, 0, 0.7),
                        width: refSlot?.width ?? 0.35,
                        height: refSlot?.height ?? 0.22,
                      };
                      const next = [...currentFrameSlots, newSlot];
                      onUpdateFrameSlots(selectedFrame.id, next);
                      setSelectedSlotIdx(next.length - 1);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 border border-sky-600 text-white font-semibold transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    Thêm ô
                  </button>
                  {currentFrameSlots.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = currentFrameSlots.filter(
                          (_, i) => i !== selectedSlotIdx
                        );
                        onUpdateFrameSlots(selectedFrame.id, next);
                        setSelectedSlotIdx(Math.max(0, selectedSlotIdx - 1));
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 font-semibold"
                    >
                      <Trash2 className="w-3 h-3" />
                      Xóa Ô #{selectedSlotIdx + 1}
                    </button>
                  )}
                </div>
              </div>

              {/* Hình dáng Ô đang chọn (hỗ trợ khung không vuông: bo góc, tròn / oval) */}
              {activeSlot && (
                <div className="pt-2 border-t border-amber-200/80 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-amber-950 mr-1">
                    Hình dáng Ô #{selectedSlotIdx + 1}:
                  </span>
                  {(
                    [
                      ['rect', 'Vuông'],
                      ['rounded', 'Bo góc'],
                      ['ellipse', 'Tròn / Oval'],
                    ] as const
                  ).map(([shapeVal, label]) => {
                    const active = (activeSlot.shape ?? 'rect') === shapeVal;
                    return (
                      <button
                        key={shapeVal}
                        type="button"
                        onClick={() => updateSelectedSlotShape(shapeVal)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                          active
                            ? 'bg-pink-600 text-white border-pink-600'
                            : 'bg-white text-slate-700 border-amber-300 hover:bg-amber-100'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      const shape = activeSlot.shape ?? 'rect';
                      const radius =
                        shape === 'rounded' ? activeSlot.borderRadius ?? 0.14 : undefined;
                      const next = currentFrameSlots.map((s) => ({
                        ...s,
                        shape,
                        borderRadius: radius,
                      }));
                      onUpdateFrameSlots(selectedFrame.id, next);
                    }}
                    className="ml-auto px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white border border-amber-300 hover:bg-amber-100 text-amber-900"
                  >
                    Áp dụng dáng cho cả bộ
                  </button>
                  {(activeSlot.shape ?? 'rect') === 'rounded' && (
                    <label className="w-full flex items-center gap-2 pt-1">
                      <span className="text-[10px] text-amber-950 shrink-0">
                        Độ bo góc:
                      </span>
                      <input
                        type="range"
                        min={0.04}
                        max={0.45}
                        step={0.02}
                        value={activeSlot.borderRadius ?? 0.14}
                        onChange={(e) =>
                          updateSelectedSlotShape('rounded', Number(e.target.value))
                        }
                        className="flex-1 accent-sky-600 cursor-pointer"
                      />
                      <span className="w-8 text-right text-[10px] font-bold text-amber-950">
                        {Math.round((activeSlot.borderRadius ?? 0.14) * 100)}%
                      </span>
                    </label>
                  )}
                </div>
              )}

              {/* Nhập trực tiếp kích thước & tọa độ Ô đang chọn (mm) */}
              {activeSlot && (
                <div className="pt-2 border-t border-amber-200/80 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <label className="block">
                    <span className="text-[10px] font-semibold text-amber-950">
                      Trái X Ô #{selectedSlotIdx + 1} (mm)
                    </span>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={fw}
                      value={toMm(activeSlot.x, fw)}
                      onChange={(e) =>
                        updateSelectedSlotMm({ xMm: Number(e.target.value) || 0 })
                      }
                      className="mt-0.5 w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-semibold text-amber-950">
                      Trên Y Ô #{selectedSlotIdx + 1} (mm)
                    </span>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={fh}
                      value={toMm(activeSlot.y, fh)}
                      onChange={(e) =>
                        updateSelectedSlotMm({ yMm: Number(e.target.value) || 0 })
                      }
                      className="mt-0.5 w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-semibold text-amber-950">
                      Rộng ô (mm)
                    </span>
                    <input
                      type="number"
                      step={0.5}
                      min={5}
                      max={fw}
                      value={toMm(activeSlot.width, fw)}
                      onChange={(e) =>
                        updateSelectedSlotMm({ wMm: Number(e.target.value) || 5 })
                      }
                      className="mt-0.5 w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-semibold text-amber-950">
                      Cao ô (mm)
                    </span>
                    <input
                      type="number"
                      step={0.5}
                      min={5}
                      max={fh}
                      value={toMm(activeSlot.height, fh)}
                      onChange={(e) =>
                        updateSelectedSlotMm({ hMm: Number(e.target.value) || 5 })
                      }
                      className="mt-0.5 w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-slate-900"
                    />
                  </label>
                </div>
              )}

              {/* Đồng bộ khe hở hàng ngang & dọc (mm) */}
              {(gridRows > 1 || gridCols > 1) && (
                <div className="pt-2 border-t border-amber-200/80 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const nextLock = !lockEqualGaps;
                      setLockEqualGaps(nextLock);
                      if (nextLock) {
                        const avgGap =
                          Math.round(((manualGapXMm + manualGapYMm) / 2) * 10) / 10;
                        setManualGapXMm(avgGap);
                        setManualGapYMm(avgGap);
                        applyFromSlot1WithGaps(avgGap, avgGap);
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border ${
                      lockEqualGaps
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-amber-300'
                    }`}
                  >
                    <Link2 className="w-3 h-3" />
                    {lockEqualGaps ? 'Đang khoá Ngang = Dọc' : 'Khoá Ngang = Dọc'}
                  </button>

                  {gridCols > 1 && (
                    <label className="flex items-center gap-1.5 flex-1 min-w-[165px]">
                      <span className="text-[10px] font-semibold text-amber-950 shrink-0">
                        Khe ngang (mm):
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        step={0.5}
                        value={manualGapXMm}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          const nextY = lockEqualGaps ? val : manualGapYMm;
                          setManualGapXMm(val);
                          if (lockEqualGaps) setManualGapYMm(val);
                          applyFromSlot1WithGaps(val, nextY);
                        }}
                        className="w-14 rounded-md border border-amber-300 bg-white px-1.5 py-0.5 text-xs font-bold text-center"
                      />
                      <input
                        type="range"
                        min={0}
                        max={30}
                        step={0.5}
                        value={manualGapXMm}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          const nextY = lockEqualGaps ? val : manualGapYMm;
                          setManualGapXMm(val);
                          if (lockEqualGaps) setManualGapYMm(val);
                          applyFromSlot1WithGaps(val, nextY);
                        }}
                        className="flex-1 accent-sky-600 cursor-pointer"
                      />
                    </label>
                  )}

                  {gridRows > 1 && (
                    <label className="flex items-center gap-1.5 flex-1 min-w-[165px]">
                      <span className="text-[10px] font-semibold text-amber-950 shrink-0">
                        Khe dọc (mm):
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        step={0.5}
                        value={manualGapYMm}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          const nextX = lockEqualGaps ? val : manualGapXMm;
                          setManualGapYMm(val);
                          if (lockEqualGaps) setManualGapXMm(val);
                          applyFromSlot1WithGaps(nextX, val);
                        }}
                        className="w-14 rounded-md border border-amber-300 bg-white px-1.5 py-0.5 text-xs font-bold text-center"
                      />
                      <input
                        type="range"
                        min={0}
                        max={30}
                        step={0.5}
                        value={manualGapYMm}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          const nextX = lockEqualGaps ? val : manualGapXMm;
                          setManualGapYMm(val);
                          if (lockEqualGaps) setManualGapXMm(val);
                          applyFromSlot1WithGaps(nextX, val);
                        }}
                        className="flex-1 accent-sky-600 cursor-pointer"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>
          );
        })()}

      {/* Khung xem trước (đúng kích thước Frame tải lên hoặc tờ giấy A4) */}
      <div className="w-full flex justify-center">
        <div
          ref={containerRef}
          className="relative bg-white shadow-xl border border-slate-300 rounded-sm overflow-hidden transition-all"
          style={
            isFrameDirectView
              ? {
                  width: `min(100%, ${directMaxWidthPx}px, calc(72vh * ${(
                    (activeDirectFrame?.widthMm ?? 100) /
                    Math.max(1, activeDirectFrame?.heightMm ?? 150)
                  ).toFixed(4)}))`,
                  aspectRatio: directAspectRatio,
                }
              : {
                  width:
                    previewRotation === 0
                      ? 'min(100%, 540px, calc(72vh * 210 / 297))'
                      : 'min(100%, 760px, calc(72vh * 297 / 210))',
                  aspectRatio:
                    previewRotation === 0 ? '210 / 297' : '297 / 210',
                }
          }
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full block"
            aria-label="Xem trước bố cục in"
          />

          {isFrameDirectView && selectedFrame?.overlayImageUrl && (
            <RegionDrawOverlay
              active={regionDrawMode !== 'off'}
              accent={regionDrawMode === 'roi' ? 'sky' : 'emerald'}
              label={regionDrawMode === 'roi' ? 'Vùng lưới AI' : 'Ô mẫu AI'}
              onComplete={(rect) => {
                const mode = regionDrawMode === 'roi' ? 'roi' : 'sample';
                void runFrameSlotDetection(mode, rect);
              }}
            />
          )}

          {/* Đường gióng nam châm khi kéo chỉnh ô */}
          {isFrameDirectView &&
            isEditingSlots &&
            snapGuides.vertical.map((vx, i) => (
              <div
                key={`vg-${i}-${vx}`}
                style={{ left: `${vx * 100}%` }}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-cyan-500 shadow-[0_0_4px_rgba(6,182,212,0.9)] z-30"
              />
            ))}
          {isFrameDirectView &&
            isEditingSlots &&
            snapGuides.horizontal.map((hy, i) => (
              <div
                key={`hg-${i}-${hy}`}
                style={{ top: `${hy * 100}%` }}
                className="pointer-events-none absolute left-0 right-0 h-px bg-cyan-500 shadow-[0_0_4px_rgba(6,182,212,0.9)] z-30"
              />
            ))}

          {/* Overlay tương tác trên từng ô (Chế độ xem thẳng theo Frame) */}
          {isFrameDirectView &&
            selectedFrame &&
            isEditingSlots &&
            currentFrameSlots.map((slot, slotIdx) => {
              const isSelected = slotIdx === selectedSlotIdx;
              const handles: { id: SlotDragHandle; cls: string }[] = [
                { id: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                { id: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                { id: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                { id: 'e', cls: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize' },
                { id: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                { id: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                { id: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                { id: 'w', cls: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize' },
              ];
              return (
                <div
                  key={`edit-slot-${slotIdx}`}
                  onPointerDown={(e) => startSlotInteraction(e, slotIdx, 'move')}
                  style={{
                    left: `${slot.x * 100}%`,
                    top: `${slot.y * 100}%`,
                    width: `${slot.width * 100}%`,
                    height: `${slot.height * 100}%`,
                  }}
                  className={`absolute select-none touch-none cursor-move transition-colors ${
                    isSelected
                      ? 'border border-pink-400/70 ring-2 ring-pink-500/20 z-20'
                      : 'border border-dashed border-sky-400/70 z-10'
                  }`}
                >
                  <div
                    style={getSlotCssShapeStyle(slot.shape, slot.borderRadius)}
                    className={`pointer-events-none absolute inset-0 border-2 ${
                      isSelected
                        ? 'bg-pink-500/20 border-pink-600'
                        : 'bg-sky-500/15 border-dashed border-sky-600'
                    }`}
                  />
                  <span
                    className={`pointer-events-none absolute top-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold shadow-sm ${
                      isSelected
                        ? 'bg-pink-600 text-white'
                        : 'bg-slate-900/80 text-white'
                    }`}
                  >
                    Ô #{slotIdx + 1}
                  </span>

                  {handles.map((h) => (
                    <span
                      key={h.id}
                      onPointerDown={(e) => startSlotInteraction(e, slotIdx, h.id)}
                      className={`absolute w-3 h-3 rounded-sm bg-white border-2 ${
                        isSelected ? 'border-pink-600' : 'border-sky-700'
                      } shadow ${h.cls}`}
                    />
                  ))}
                </div>
              );
            })}

          {isFrameDirectView &&
            selectedFrame &&
            !isEditingSlots &&
            currentFrameSlots.map((slot, slotIdx) => {
              const cardIdx = activeDirectCard?.cardIndex ?? 0;
              const photo = activeDirectCard?.slotPhotos[slotIdx] ?? null;
              const isDropHighlight = dragOverSlotIdx === slotIdx;
              return (
                <div
                  key={`direct-${cardIdx}-${slotIdx}-${photo?.id ?? 'empty'}`}
                  draggable={Boolean(photo)}
                  onDragStart={(e) => {
                    if (!photo) return;
                    e.dataTransfer.setData('application/x-pb-slot-idx', String(slotIdx));
                    e.dataTransfer.setData('application/x-print-photo-id', photo.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    if (dragOverSlotIdx !== slotIdx) {
                      setDragOverSlotIdx(slotIdx);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverSlotIdx === slotIdx) {
                      setDragOverSlotIdx(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverSlotIdx(null);
                    const fromSlotRaw = e.dataTransfer.getData('application/x-pb-slot-idx');
                    if (fromSlotRaw !== '' && onSwapSlotPhotos) {
                      const fromIdx = Number(fromSlotRaw);
                      if (!Number.isNaN(fromIdx) && fromIdx !== slotIdx) {
                        onSwapSlotPhotos(cardIdx, fromIdx, slotIdx);
                        return;
                      }
                    }
                    const photoId = e.dataTransfer.getData('application/x-print-photo-id');
                    if (photoId && onAssignPhotoToSlot) {
                      onAssignPhotoToSlot(cardIdx, slotIdx, photoId);
                    }
                  }}
                  style={{
                    left: `${slot.x * 100}%`,
                    top: `${slot.y * 100}%`,
                    width: `${slot.width * 100}%`,
                    height: `${slot.height * 100}%`,
                  }}
                  className={`absolute group transition-all ${
                    isDropHighlight
                      ? 'ring-3 ring-pink-500 bg-pink-500/20'
                      : 'hover:ring-2 hover:ring-pink-500'
                  }`}
                >
                  {photo ? (
                    <div className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-slate-900/35 flex flex-col items-center justify-center gap-1 transition-opacity">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectPhoto(photo)}
                          className="px-2 py-1 rounded-md bg-white/95 text-slate-900 text-[10px] font-bold shadow inline-flex items-center gap-1"
                        >
                          <Sliders className="w-3 h-3" />
                          Căn khung
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRotatePhoto(photo.id);
                          }}
                          className="px-2 py-1 rounded-md bg-slate-900/90 text-white text-[10px] font-bold shadow inline-flex items-center gap-1"
                        >
                          <RotateCw className="w-3 h-3" />
                          Xoay 90°
                        </button>
                      </div>
                      <span className="text-[9px] text-white/90 font-medium">
                        Kéo sang ô khác để đổi vị trí
                      </span>
                    </div>
                  ) : (
                    <div className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-pink-600/20 flex items-center justify-center transition-opacity pointer-events-none">
                      <span className="px-2 py-1 rounded bg-white/90 text-[10px] font-bold text-pink-700 shadow">
                        Thả ảnh vào Ô #{slotIdx + 1}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}

          {/* Overlay tương tác trên từng ô (In ảnh thường: cả ô đã có ảnh lẫn ô trống để tự chọn Frame) */}
          {appMode === 'standard' &&
            layout.cells.map((cell) => {
              const placement = sheet?.placements.find(
                (p) => p.cell.index === cell.index
              );
              const cellGlobalIndex = placement
                ? placement.globalIndex
                : (sheet?.sheetIndex ?? activeSheetIndex) *
                    Math.max(1, layout.perSheet) +
                  cell.index;
              const resolvedCellFrame = resolveStandardCellFrame({
                enabled: standardFrameEnabled,
                frames: standardFrames,
                defaultFrameId: standardFrame?.id,
                assignMode: standardFrameAssignMode,
                cellGlobalIndex,
                photo: placement?.photo,
                cellOverrides: standardCellFrameOverrides,
              });
              const isDragTarget = dragOverStdCellIndex === cell.index;
              const canPickFrame =
                standardFrames.length > 0 && Boolean(onSetStandardCellFrame);

              const handleFrameDragOver = (e: React.DragEvent<HTMLDivElement>) => {
                if (
                  !e.dataTransfer.types.includes('application/x-std-frame-id')
                ) {
                  return;
                }
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (dragOverStdCellIndex !== cell.index) {
                  setDragOverStdCellIndex(cell.index);
                }
              };

              const handleFrameDrop = (e: React.DragEvent<HTMLDivElement>) => {
                const frameId = e.dataTransfer.getData(
                  'application/x-std-frame-id'
                );
                if (!frameId || !onSetStandardCellFrame) return;
                e.preventDefault();
                e.stopPropagation();
                setDragOverStdCellIndex(null);
                onSetStandardCellFrame(cellGlobalIndex, frameId);
              };

              if (!placement) {
                return (
                  <div
                    key={`empty-cell-${cell.index}`}
                    onDragOver={handleFrameDragOver}
                    onDragLeave={() => {
                      if (dragOverStdCellIndex === cell.index) {
                        setDragOverStdCellIndex(null);
                      }
                    }}
                    onDrop={handleFrameDrop}
                    style={mapRectToPreviewStyle(
                      cell,
                      layout.sheetWidthMm,
                      layout.sheetHeightMm,
                      previewRotation
                    )}
                    className={`absolute group transition-all ${
                      isDragTarget
                        ? 'ring-2 ring-sky-500 bg-sky-500/15 z-20'
                        : 'hover:ring-2 hover:ring-sky-400'
                    }`}
                  >
                    {previewOptions.showCellLabels && resolvedCellFrame && (
                      <span className="pointer-events-none absolute top-1 right-1 px-1.5 py-0.5 rounded bg-slate-900/70 text-white text-[9px] font-semibold truncate max-w-[85%]">
                        {resolvedCellFrame.name}
                      </span>
                    )}
                    {canPickFrame && (
                      <div className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-slate-900/20 flex items-end justify-center p-2 transition-opacity">
                        <button
                          type="button"
                          onClick={() =>
                            setPickingFrameCell({
                              globalIndex: cellGlobalIndex,
                              cellNumber: cell.index + 1,
                            })
                          }
                          className="px-2 py-1 rounded-md bg-white/95 hover:bg-white text-sky-700 text-[10px] font-bold shadow inline-flex items-center gap-1"
                        >
                          <Frame className="w-3 h-3" />
                          Chọn Frame
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              const { photo } = placement;
              const dpiInfo = assessPhotoDpi(
                photo,
                layout.cellWidthMm,
                layout.cellHeightMm,
                layout.rotated,
                { fitMode, innerPaddingMm }
              );
              const badgeColor =
                dpiInfo.level === 'ok'
                  ? 'bg-emerald-600/90 text-white'
                  : dpiInfo.level === 'warning'
                  ? 'bg-amber-500/95 text-white'
                  : 'bg-rose-600/95 text-white';

              return (
                <div
                  key={`${cell.index}-${photo.id}-${placement.copyIndex}`}
                  onDragOver={handleFrameDragOver}
                  onDragLeave={() => {
                    if (dragOverStdCellIndex === cell.index) {
                      setDragOverStdCellIndex(null);
                    }
                  }}
                  onDrop={handleFrameDrop}
                  style={mapRectToPreviewStyle(
                    cell,
                    layout.sheetWidthMm,
                    layout.sheetHeightMm,
                    previewRotation
                  )}
                  className={`absolute group transition-all ${
                    isDragTarget
                      ? 'ring-2 ring-sky-500 bg-sky-500/15 z-20'
                      : 'hover:ring-2 hover:ring-sky-500'
                  }`}
                >
                  {previewOptions.showCellLabels && (
                    <div className="pointer-events-none absolute top-1 left-1 right-1 flex items-center justify-between gap-1">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold shadow-sm inline-flex items-center gap-0.5 ${badgeColor}`}
                      >
                        {photo.isEnhanced && <Sparkles className="w-2.5 h-2.5" />}
                        {dpiInfo.level === 'ok'
                          ? 'OK'
                          : `${dpiInfo.dpi} DPI`}
                      </span>
                      {resolvedCellFrame && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[9px] font-semibold truncate max-w-[65%]">
                          {resolvedCellFrame.name}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-slate-900/40 flex flex-col items-center justify-center gap-1.5 p-1.5 transition-opacity">
                    <button
                      type="button"
                      onClick={() => onSelectPhoto(photo, placement.globalIndex)}
                      className="px-2 py-1 rounded-md bg-white/95 hover:bg-white text-slate-900 text-[10px] font-bold shadow inline-flex items-center gap-1"
                    >
                      <Sliders className="w-3 h-3" />
                      Căn khung
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRotatePhoto(photo.id);
                      }}
                      className="px-2 py-1 rounded-md bg-slate-900/90 hover:bg-slate-900 text-white text-[10px] font-bold shadow inline-flex items-center gap-1"
                    >
                      <RotateCw className="w-3 h-3" />
                      Xoay 90°
                    </button>
                    {canPickFrame && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPickingFrameCell({
                            globalIndex: placement.globalIndex,
                            cellNumber: cell.index + 1,
                          });
                        }}
                        className="px-2 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold shadow inline-flex items-center gap-1"
                      >
                        <Frame className="w-3 h-3" />
                        Chọn Frame
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {/* Overlay tương tác trên từng ô ảnh bên trong các tấm Photobooth (khi xếp lên A4) */}
          {appMode === 'photobooth' &&
            !isFrameDirectView &&
            photoboothSheet && (
              <>
                {photoboothSheet.cards.flatMap((card) => {
                  const slots = getFrameSlots(card.frame);
                  return slots.map((slot, slotIdx) => {
                    const photo = card.slotPhotos[slotIdx];
                    if (!photo) return null;
                    const mapped = mapSlotNormToCellMm(
                      slot,
                      card.cell,
                      card.cell.rotated ?? activeSheetGrid.rotated
                    );
                    return (
                      <div
                        key={`pb-${card.cardIndex}-${slotIdx}-${photo.id}`}
                        style={mapRectToPreviewStyle(
                          mapped,
                          activeSheetGrid.sheetWidthMm,
                          activeSheetGrid.sheetHeightMm,
                          previewRotation
                        )}
                        className="absolute group hover:ring-2 hover:ring-pink-500 transition-all"
                      >
                        <div className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-slate-900/35 flex items-center justify-center gap-1 transition-opacity">
                          <button
                            type="button"
                            onClick={() => onSelectPhoto(photo)}
                            className="px-1.5 py-0.5 rounded bg-white/95 text-slate-900 text-[9px] font-bold shadow"
                          >
                            Căn
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRotatePhoto(photo.id);
                            }}
                            className="px-1.5 py-0.5 rounded bg-slate-900/90 text-white text-[9px] font-bold shadow"
                          >
                            Xoay
                          </button>
                        </div>
                      </div>
                    );
                  });
                })}
                {(photoboothSheet.remainingFreeRects ?? []).map((freeRect, frIdx) => {
                  const isDragOver = dragOverFreeRectIdx === frIdx;
                  return (
                    <div
                      key={`free-rect-${photoboothSheet.sheetIndex}-${frIdx}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        e.dataTransfer.dropEffect = 'copy';
                        if (dragOverFreeRectIdx !== frIdx) {
                          setDragOverFreeRectIdx(frIdx);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverFreeRectIdx === frIdx) {
                          setDragOverFreeRectIdx(null);
                        }
                      }}
                      onDrop={async (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setDragOverFreeRectIdx(null);
                        const boxRect = containerRef.current?.getBoundingClientRect();
                        const nx =
                          boxRect && boxRect.width > 0
                            ? clamp01((e.clientX - boxRect.left) / boxRect.width)
                            : 0.5;
                        const ny =
                          boxRect && boxRect.height > 0
                            ? clamp01((e.clientY - boxRect.top) / boxRect.height)
                            : 0.5;
                        const pt = screenPointToSheetMm(
                          nx,
                          ny,
                          activeSheetGrid.sheetWidthMm,
                          activeSheetGrid.sheetHeightMm,
                          previewRotation
                        );

                        const photoId =
                          e.dataTransfer.getData('application/x-print-photo-id');
                        if (photoId && onDropPhotoToFreeRect) {
                          onDropPhotoToFreeRect(
                            photoboothSheet.sheetIndex,
                            freeRect,
                            photoId,
                            pt.xMm,
                            pt.yMm
                          );
                          return;
                        }
                        if (onDropFilesToFreeRect) {
                          const entries = await extractFilesFromDataTransfer(
                            e.dataTransfer
                          );
                          if (entries.length > 0) {
                            await onDropFilesToFreeRect(
                              photoboothSheet.sheetIndex,
                              freeRect,
                              entries,
                              pt.xMm,
                              pt.yMm
                            );
                          }
                        }
                      }}
                      style={mapRectToPreviewStyle(
                        {
                          xMm: freeRect.x,
                          yMm: freeRect.y,
                          widthMm: freeRect.width,
                          heightMm: freeRect.height,
                        },
                        activeSheetGrid.sheetWidthMm,
                        activeSheetGrid.sheetHeightMm,
                        previewRotation
                      )}
                      className={`absolute border border-dashed rounded-sm flex items-center justify-center transition-colors ${
                        isDragOver
                          ? 'border-emerald-600 bg-emerald-500/20 ring-2 ring-emerald-500 z-20'
                          : 'border-emerald-400/60 bg-emerald-50/20 hover:bg-emerald-500/10'
                      }`}
                    >
                      <span
                        className={`pointer-events-none px-1.5 py-0.5 rounded text-[9px] font-bold text-center transition-opacity ${
                          isDragOver
                            ? 'bg-emerald-600 text-white opacity-100 shadow'
                            : 'bg-white/80 text-emerald-800 opacity-75'
                        }`}
                      >
                        + Thả ảnh ({Math.round(freeRect.width)}×{Math.round(freeRect.height)}mm)
                      </span>
                    </div>
                  );
                })}
                {(photoboothSheet.giftPlacements ?? []).map((gift, gIdx) => {
                  const activeBox =
                    draftGiftDrag && draftGiftDrag.giftIdx === gIdx
                      ? draftGiftDrag
                      : gift.cell;
                  return (
                    <div
                      key={`gift-${gift.giftId ?? gift.cell.index}-${gift.photo.id}`}
                      onPointerDown={(e) => startGiftInteraction(e, gIdx, 'move')}
                      style={mapRectToPreviewStyle(
                        activeBox,
                        activeSheetGrid.sheetWidthMm,
                        activeSheetGrid.sheetHeightMm,
                        previewRotation
                      )}
                      className={`absolute group touch-none cursor-move transition-shadow ${
                        draftGiftDrag?.giftIdx === gIdx
                          ? 'ring-2 ring-emerald-600 bg-emerald-500/20 z-30 shadow-lg'
                          : 'ring-1 ring-emerald-500/50 hover:ring-2 hover:ring-emerald-600 z-10'
                      }`}
                    >
                      {previewOptions.showCellLabels && (
                        <span className="pointer-events-none absolute top-1 left-1 px-1 py-0.5 rounded bg-emerald-600/90 text-white text-[8px] font-bold shadow-sm">
                          Tặng · {Math.round(activeBox.widthMm)}×{Math.round(activeBox.heightMm)}
                        </span>
                      )}
                      <div className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-slate-900/35 flex flex-wrap items-center justify-center gap-1 p-1 transition-opacity">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => onSelectPhoto(gift.photo)}
                          className="px-1.5 py-0.5 rounded bg-white/95 text-slate-900 text-[9px] font-bold shadow"
                        >
                          Căn
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onRotatePhoto(gift.photo.id);
                          }}
                          className="px-1.5 py-0.5 rounded bg-slate-900/90 text-white text-[9px] font-bold shadow"
                        >
                          Xoay
                        </button>
                        {onDeleteSheetGift && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteSheetGift(photoboothSheet.sheetIndex, gIdx);
                            }}
                            className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold shadow"
                            title="Xóa ảnh tặng này khỏi tờ giấy"
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                      {onUpdateSheetGifts && (
                        <span
                          onPointerDown={(e) =>
                            startGiftInteraction(e, gIdx, 'resize')
                          }
                          title="Kéo để thay đổi kích thước ảnh tặng"
                          className="opacity-0 group-hover:opacity-100 absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-white border-2 border-emerald-600 shadow cursor-nwse-resize z-20"
                        />
                      )}
                    </div>
                  );
                })}
              </>
            )}

          {/* Bảng chọn Frame trực quan theo ảnh mẫu cho từng ô trên A4 */}
          {appMode === 'standard' &&
            pickingFrameCell !== null &&
            standardFrames.length > 0 &&
            onSetStandardCellFrame && (
              <div
                onClick={() => setPickingFrameCell(null)}
                className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px] z-40 flex items-center justify-center p-3"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Frame className="w-4 h-4 text-sky-600" />
                      Chọn Frame cho Ô #{pickingFrameCell.cellNumber}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickingFrameCell(null)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        onSetStandardCellFrame(pickingFrameCell.globalIndex, 'none');
                        setPickingFrameCell(null);
                      }}
                      className={`py-1.5 px-2 rounded-lg border transition-colors ${
                        standardCellFrameOverrides?.[pickingFrameCell.globalIndex] ===
                        'none'
                          ? 'border-sky-500 bg-sky-50 text-sky-700'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Không gắn Frame
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSetStandardCellFrame(pickingFrameCell.globalIndex, '');
                        setPickingFrameCell(null);
                      }}
                      className={`py-1.5 px-2 rounded-lg border transition-colors ${
                        !standardCellFrameOverrides?.[pickingFrameCell.globalIndex]
                          ? 'border-sky-500 bg-sky-50 text-sky-700'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Theo mặc định chung
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-0.5">
                    {standardFrames.map((f) => {
                      const isCurrentOverride =
                        standardCellFrameOverrides?.[pickingFrameCell.globalIndex] ===
                        f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            onSetStandardCellFrame(pickingFrameCell.globalIndex, f.id);
                            setPickingFrameCell(null);
                          }}
                          className={`rounded-xl border p-1.5 text-center flex flex-col items-center gap-1 transition-all ${
                            isCurrentOverride
                              ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-500/20'
                              : 'border-slate-200 hover:border-sky-400 hover:bg-sky-50/40 bg-white'
                          }`}
                        >
                          {f.overlayImageUrl && (
                            <img
                              src={f.overlayImageUrl}
                              alt={f.name}
                              className="w-full h-16 object-contain rounded bg-slate-50"
                            />
                          )}
                          <span className="w-full text-[10px] font-bold text-slate-800 truncate">
                            {f.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
