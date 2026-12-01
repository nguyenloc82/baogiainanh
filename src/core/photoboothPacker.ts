import { A4_HEIGHT_MM, A4_WIDTH_MM } from '../config/presets';
import type {
  GiftSizePresetId,
  GridCell,
  GridLayout,
  ManualGiftPlacement,
  OrientationMode,
  PhotoItem,
  PhotoboothCardPlacement,
  PhotoboothFrame,
  PhotoboothGiftConfig,
  PhotoboothSheetLayout,
  SheetPlacement,
} from '../types';
import { calculateGridLayout } from './gridCalculator';

export interface FreeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface QueuedPhotoboothCard {
  frame: PhotoboothFrame;
  slotPhotos: (PhotoItem | null)[];
  specId?: string;
}

export const GIFT_SIZE_PRESETS: {
  id: Exclude<GiftSizePresetId, 'custom'>;
  label: string;
  widthMm: number;
  heightMm: number;
}[] = [
  { id: 'auto', label: 'Tự động vừa chỗ trống nhất', widthMm: 40, heightMm: 60 },
  { id: '6x9', label: '6 × 9 cm (60×90 mm)', widthMm: 60, heightMm: 90 },
  { id: '4x6', label: '4 × 6 cm (40×60 mm)', widthMm: 40, heightMm: 60 },
  { id: '3x4', label: '3 × 4 cm (30×40 mm)', widthMm: 30, heightMm: 40 },
  { id: '2x3', label: '2 × 3 cm (20×30 mm)', widthMm: 20, heightMm: 30 },
];

const EPS = 1e-4;

function roundMm(val: number): number {
  return Math.round(val * 1000) / 1000;
}

function splitFreeRectByObstacle(rect: FreeRect, obs: FreeRect): FreeRect[] {
  const ox1 = obs.x;
  const oy1 = obs.y;
  const ox2 = obs.x + obs.width;
  const oy2 = obs.y + obs.height;
  const rx1 = rect.x;
  const ry1 = rect.y;
  const rx2 = rect.x + rect.width;
  const ry2 = rect.y + rect.height;

  // Không giao nhau -> giữ nguyên
  if (ox2 <= rx1 + EPS || ox1 >= rx2 - EPS || oy2 <= ry1 + EPS || oy1 >= ry2 - EPS) {
    return [rect];
  }

  const out: FreeRect[] = [];
  // Dải bên trái
  if (ox1 > rx1 + EPS) {
    out.push({ x: rx1, y: ry1, width: ox1 - rx1, height: ry2 - ry1 });
  }
  // Dải bên phải
  if (ox2 < rx2 - EPS) {
    out.push({ x: ox2, y: ry1, width: rx2 - ox2, height: ry2 - ry1 });
  }
  // Dải phía trên
  if (oy1 > ry1 + EPS) {
    out.push({ x: rx1, y: ry1, width: rx2 - rx1, height: oy1 - ry1 });
  }
  // Dải phía dưới
  if (oy2 < ry2 - EPS) {
    out.push({ x: rx1, y: oy2, width: rx2 - rx1, height: ry2 - oy2 });
  }
  return out;
}

function pruneContainedRects(rects: FreeRect[]): FreeRect[] {
  const kept: FreeRect[] = [];
  for (let i = 0; i < rects.length; i += 1) {
    const a = rects[i];
    if (a.width < 1 || a.height < 1) continue;
    let contained = false;
    for (let j = 0; j < rects.length; j += 1) {
      if (i === j) continue;
      const b = rects[j];
      if (
        a.x >= b.x - EPS &&
        a.y >= b.y - EPS &&
        a.x + a.width <= b.x + b.width + EPS &&
        a.y + a.height <= b.y + b.height + EPS
      ) {
        if (
          Math.abs(a.x - b.x) < EPS &&
          Math.abs(a.y - b.y) < EPS &&
          Math.abs(a.width - b.width) < EPS &&
          Math.abs(a.height - b.height) < EPS &&
          i < j
        ) {
          continue;
        }
        contained = true;
        break;
      }
    }
    if (!contained) kept.push(a);
  }
  return kept;
}

/**
 * Tính danh sách các hình chữ nhật trống tối đa còn lại trên tờ giấy sau khi trừ đi các ô đã đặt (có chừa gutterMm).
 */
export function computeFreeRectangles(
  printable: FreeRect,
  occupiedCells: Pick<GridCell, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'>[],
  gutterMm: number
): FreeRect[] {
  let free: FreeRect[] = [{ ...printable }];

  for (const cell of occupiedCells) {
    const obs: FreeRect = {
      x: Math.max(printable.x, cell.xMm - gutterMm),
      y: Math.max(printable.y, cell.yMm - gutterMm),
      width: cell.widthMm + gutterMm * 2,
      height: cell.heightMm + gutterMm * 2,
    };
    const next: FreeRect[] = [];
    for (const r of free) {
      next.push(...splitFreeRectByObstacle(r, obs));
    }
    free = pruneContainedRects(next);
  }

  return free;
}

function findBestPlacementInFreeRects(
  freeRects: FreeRect[],
  rawW: number,
  rawH: number,
  orientation: OrientationMode
): { xMm: number; yMm: number; widthMm: number; heightMm: number; rotated: boolean } | null {
  const orientations: { w: number; h: number; rotated: boolean }[] = [];
  if (orientation === 'auto') {
    orientations.push({ w: rawW, h: rawH, rotated: false });
    if (Math.abs(rawW - rawH) > EPS) {
      orientations.push({ w: rawH, h: rawW, rotated: true });
    }
  } else if (orientation === 'landscape') {
    const rot = rawW < rawH;
    orientations.push({ w: rot ? rawH : rawW, h: rot ? rawW : rawH, rotated: rot });
  } else {
    const rot = rawW > rawH;
    orientations.push({ w: rot ? rawH : rawW, h: rot ? rawW : rawH, rotated: rot });
  }

  let best: {
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
    rotated: boolean;
    waste: number;
  } | null = null;

  for (const rect of freeRects) {
    for (const opt of orientations) {
      if (opt.w <= rect.width + EPS && opt.h <= rect.height + EPS) {
        const waste = Math.min(rect.width - opt.w, rect.height - opt.h);
        if (
          !best ||
          rect.y < best.yMm - EPS ||
          (Math.abs(rect.y - best.yMm) <= EPS && rect.x < best.xMm - EPS) ||
          (Math.abs(rect.y - best.yMm) <= EPS &&
            Math.abs(rect.x - best.xMm) <= EPS &&
            waste < best.waste)
        ) {
          best = {
            xMm: roundMm(rect.x),
            yMm: roundMm(rect.y),
            widthMm: opt.w,
            heightMm: opt.h,
            rotated: opt.rotated,
            waste,
          };
        }
      }
    }
  }

  if (!best) return null;
  return {
    xMm: best.xMm,
    yMm: best.yMm,
    widthMm: best.widthMm,
    heightMm: best.heightMm,
    rotated: best.rotated,
  };
}

function subtractPlacedCell(
  freeRects: FreeRect[],
  printable: FreeRect,
  placed: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  gutterMm: number
): FreeRect[] {
  const obs: FreeRect = {
    x: Math.max(printable.x, placed.xMm - gutterMm),
    y: Math.max(printable.y, placed.yMm - gutterMm),
    width: placed.widthMm + gutterMm * 2,
    height: placed.heightMm + gutterMm * 2,
  };
  const next: FreeRect[] = [];
  for (const r of freeRects) {
    next.push(...splitFreeRectByObstacle(r, obs));
  }
  return pruneContainedRects(next);
}

function resolveGiftSizeForSheet(
  freeRects: FreeRect[],
  giftConfig: PhotoboothGiftConfig,
  orientation: OrientationMode
): { widthMm: number; heightMm: number } | null {
  if (giftConfig.sizePresetId !== 'auto') {
    const chosen =
      giftConfig.sizePresetId === 'custom'
        ? { widthMm: giftConfig.widthMm, heightMm: giftConfig.heightMm }
        : GIFT_SIZE_PRESETS.find((p) => p.id === giftConfig.sizePresetId) ?? {
            widthMm: giftConfig.widthMm,
            heightMm: giftConfig.heightMm,
          };
    const fits = findBestPlacementInFreeRects(
      freeRects,
      Math.max(10, chosen.widthMm),
      Math.max(10, chosen.heightMm),
      orientation
    );
    return fits ? { widthMm: chosen.widthMm, heightMm: chosen.heightMm } : null;
  }

  // Chế độ 'auto': thử lần lượt từ cỡ lớn xuống nhỏ để lấy cỡ vừa khít hợp lý nhất
  const candidates = [
    { widthMm: 60, heightMm: 90 },
    { widthMm: 40, heightMm: 60 },
    { widthMm: 30, heightMm: 40 },
    { widthMm: 20, heightMm: 30 },
  ];
  for (const c of candidates) {
    if (findBestPlacementInFreeRects(freeRects, c.widthMm, c.heightMm, orientation)) {
      return c;
    }
  }
  return null;
}

/**
 * Xếp danh sách các tấm Photobooth (cho phép nhiều mẫu Frame khác nhau / nhiều kích thước khác nhau trên cùng tờ A4)
 * và tự động chèn thêm "Ảnh tặng khách" vào các khoảng trống giấy thừa trên từng tờ A4.
 */
export function packPhotoboothQueueToSheets(params: {
  cards: QueuedPhotoboothCard[];
  gutterMm: number;
  safeMarginMm: number;
  orientation: OrientationMode;
  giftConfig?: PhotoboothGiftConfig;
  giftPhotos?: PhotoItem[];
  fallbackPhotos?: PhotoItem[];
  manualGifts?: (ManualGiftPlacement & { photo: PhotoItem })[];
  manualOverrideSheetIndices?: Set<number>;
}): { sheets: PhotoboothSheetLayout[]; primaryGrid: GridLayout } {
  const {
    cards,
    gutterMm,
    safeMarginMm,
    orientation,
    giftConfig,
    giftPhotos = [],
    fallbackPhotos = [],
    manualGifts = [],
    manualOverrideSheetIndices,
  } = params;

  const printable: FreeRect = {
    x: safeMarginMm,
    y: safeMarginMm,
    width: Math.max(0, A4_WIDTH_MM - safeMarginMm * 2),
    height: Math.max(0, A4_HEIGHT_MM - safeMarginMm * 2),
  };

  if (cards.length === 0) {
    const emptyGrid = calculateGridLayout({
      photoWidthMm: 100,
      photoHeightMm: 150,
      gutterMm,
      safeMarginMm,
      orientation,
      layoutMode: 'center-grid',
      allowMixedOrientation: true,
    });
    return { sheets: [], primaryGrid: emptyGrid };
  }

  const firstW = cards[0].frame.widthMm;
  const firstH = cards[0].frame.heightMm;
  const allSameSize = cards.every(
    (c) => Math.abs(c.frame.widthMm - firstW) < 0.1 && Math.abs(c.frame.heightMm - firstH) < 0.1
  );

  let rawSheets: { grid: GridLayout; cards: PhotoboothCardPlacement[] }[] = [];
  let primaryGrid: GridLayout;

  if (allSameSize) {
    primaryGrid = calculateGridLayout({
      photoWidthMm: firstW,
      photoHeightMm: firstH,
      gutterMm,
      safeMarginMm,
      orientation,
      layoutMode: 'center-grid',
      allowMixedOrientation: true,
    });

    if (primaryGrid.perSheet > 0) {
      const totalSheets = Math.ceil(cards.length / primaryGrid.perSheet);
      for (let sIdx = 0; sIdx < totalSheets; sIdx += 1) {
        const start = sIdx * primaryGrid.perSheet;
        const slice = cards.slice(start, start + primaryGrid.perSheet);
        const placedCards: PhotoboothCardPlacement[] = slice.map((item, idx) => ({
          cell: primaryGrid.cells[idx],
          cardIndex: start + idx,
          slotPhotos: item.slotPhotos,
          frame: item.frame,
          specId: item.specId,
        }));
        rawSheets.push({
          grid: {
            ...primaryGrid,
            cells: placedCards.map((c) => c.cell),
          },
          cards: placedCards,
        });
      }
    }
  } else {
    // Phối nhiều kích thước Frame khác nhau trên cùng 1 tờ A4 (MaxRects Bin Packing)
    primaryGrid = calculateGridLayout({
      photoWidthMm: firstW,
      photoHeightMm: firstH,
      gutterMm,
      safeMarginMm,
      orientation,
      layoutMode: 'center-grid',
      allowMixedOrientation: true,
    });

    // Sắp xếp bản sao theo diện tích giảm dần để nhồi khít nhất
    const indexed = cards
      .map((card, origIdx) => ({ card, origIdx }))
      .sort(
        (a, b) =>
          b.card.frame.widthMm * b.card.frame.heightMm -
          a.card.frame.widthMm * a.card.frame.heightMm
      );

    interface WorkingSheet {
      freeRects: FreeRect[];
      cards: PhotoboothCardPlacement[];
    }
    const working: WorkingSheet[] = [];

    for (const item of indexed) {
      const fw = Math.max(10, item.card.frame.widthMm);
      const fh = Math.max(10, item.card.frame.heightMm);

      let placedOnSheet: WorkingSheet | null = null;
      let placedRect: {
        xMm: number;
        yMm: number;
        widthMm: number;
        heightMm: number;
        rotated: boolean;
      } | null = null;

      for (const sheet of working) {
        const fit = findBestPlacementInFreeRects(sheet.freeRects, fw, fh, orientation);
        if (fit) {
          placedOnSheet = sheet;
          placedRect = fit;
          break;
        }
      }

      if (!placedOnSheet || !placedRect) {
        const freshSheet: WorkingSheet = {
          freeRects: [{ ...printable }],
          cards: [],
        };
        const fit = findBestPlacementInFreeRects(
          freshSheet.freeRects,
          fw,
          fh,
          orientation
        );
        if (!fit) {
          continue;
        }
        working.push(freshSheet);
        placedOnSheet = freshSheet;
        placedRect = fit;
      }

      const cell: GridCell = {
        index: placedOnSheet.cards.length,
        row: placedOnSheet.cards.length,
        col: 0,
        xMm: placedRect.xMm,
        yMm: placedRect.yMm,
        widthMm: placedRect.widthMm,
        heightMm: placedRect.heightMm,
        rotated: placedRect.rotated,
      };
      placedOnSheet.cards.push({
        cell,
        cardIndex: item.origIdx,
        slotPhotos: item.card.slotPhotos,
        frame: item.card.frame,
        specId: item.card.specId,
      });
      placedOnSheet.freeRects = subtractPlacedCell(
        placedOnSheet.freeRects,
        printable,
        cell,
        gutterMm
      );
    }

    const printableArea = printable.width * printable.height;
    rawSheets = working.map((ws) => {
      const cells = ws.cards.map((c) => c.cell);
      const usedArea = cells.reduce((s, c) => s + c.widthMm * c.heightMm, 0);
      return {
        grid: {
          ...primaryGrid,
          perSheet: cells.length,
          cells,
          isMixedOrientation: true,
          areaEfficiencyPct:
            printableArea > 0 ? Math.round((usedArea / printableArea) * 1000) / 10 : 0,
        },
        cards: ws.cards,
      };
    });
  }

  // Lấp phần giấy thừa bằng "Ảnh tặng khách" nếu được bật
  const activeGiftPool = giftPhotos.length > 0 ? giftPhotos : fallbackPhotos;
  let giftPhotoCursor = 0;
  let globalGiftIdx = 0;

  const finalSheets: PhotoboothSheetLayout[] = rawSheets.map((rs, sheetIdx) => {
    const sheetCells = [...rs.cards.map((c) => c.cell)];
    const giftPlacements: SheetPlacement[] = [];

    const manualForSheet = manualGifts.filter((g) => g.sheetIndex === sheetIdx);
    const isManualControlled =
      manualForSheet.length > 0 || Boolean(manualOverrideSheetIndices?.has(sheetIdx));

    if (isManualControlled) {
      for (const mg of manualForSheet) {
        const giftCell: GridCell = {
          index: sheetCells.length,
          row: sheetCells.length,
          col: 0,
          xMm: roundMm(mg.xMm),
          yMm: roundMm(mg.yMm),
          widthMm: Math.max(8, roundMm(mg.widthMm)),
          heightMm: Math.max(8, roundMm(mg.heightMm)),
          rotated: Boolean(mg.rotated),
        };
        giftPlacements.push({
          cell: giftCell,
          photo: mg.photo,
          copyIndex: 0,
          globalIndex: globalGiftIdx,
          giftId: mg.id,
        });
        globalGiftIdx += 1;
        sheetCells.push(giftCell);
      }
    } else if (giftConfig?.enabled && activeGiftPool.length > 0) {
      let free = computeFreeRectangles(printable, sheetCells, gutterMm);
      const giftSize = resolveGiftSizeForSheet(free, giftConfig, orientation);

      if (giftSize) {
        const limit = giftConfig.maxPerSheet > 0 ? giftConfig.maxPerSheet : 24;
        for (let g = 0; g < limit; g += 1) {
          const fit = findBestPlacementInFreeRects(
            free,
            giftSize.widthMm,
            giftSize.heightMm,
            orientation
          );
          if (!fit) break;

          const giftCell: GridCell = {
            index: sheetCells.length,
            row: sheetCells.length,
            col: 0,
            xMm: fit.xMm,
            yMm: fit.yMm,
            widthMm: fit.widthMm,
            heightMm: fit.heightMm,
            rotated: fit.rotated,
          };
          const photo = activeGiftPool[giftPhotoCursor % activeGiftPool.length];
          giftPhotoCursor += 1;

          giftPlacements.push({
            cell: giftCell,
            photo,
            copyIndex: 0,
            globalIndex: globalGiftIdx,
            giftId: `auto-${sheetIdx}-${g}`,
          });
          globalGiftIdx += 1;
          sheetCells.push(giftCell);
          free = subtractPlacedCell(free, printable, giftCell, gutterMm);
        }
      }
    }

    const remainingFreeRects = computeFreeRectangles(
      printable,
      sheetCells,
      gutterMm
    )
      .filter((r) => r.width >= 15 && r.height >= 15)
      .sort((a, b) => b.width * b.height - a.width * a.height);

    const printableArea = printable.width * printable.height;
    const totalUsedArea = sheetCells.reduce(
      (sum, c) => sum + c.widthMm * c.heightMm,
      0
    );

    return {
      sheetIndex: sheetIdx,
      totalSheets: rawSheets.length,
      grid: {
        ...rs.grid,
        cells: sheetCells,
        areaEfficiencyPct:
          printableArea > 0
            ? Math.round((totalUsedArea / printableArea) * 1000) / 10
            : rs.grid.areaEfficiencyPct,
      },
      cards: rs.cards,
      giftPlacements,
      remainingFreeRects,
    };
  });

  if (finalSheets[0]) {
    primaryGrid = {
      ...primaryGrid,
      isMixedOrientation:
        primaryGrid.isMixedOrientation || !allSameSize || (finalSheets[0].giftPlacements?.length ?? 0) > 0,
    };
  }

  return { sheets: finalSheets, primaryGrid };
}
