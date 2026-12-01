import { describe, expect, it } from 'vitest';
import { MATERIAL_MAP } from '../../config/materials';
import {
  alignAndDistributeSlots,
  buildGridSlots,
  buildGridSlotsFromMm,
  DEFAULT_SLOT_AREA,
  detectFrameSlotsFromRgba,
  detectFrameSlotsInRoi,
  detectSlotsFromSampleRegion,
  inspectSlotsSpacing,
  mirrorSlotsHorizontally,
  recordFrameUsage,
  regularizeDetectedGridSlots,
  selectFramesForPicker,
} from '../../config/photoboothFrames';
import type { PhotoItem, PhotoboothFrame } from '../../types';
import { detectPresetFromPath } from '../fileLoader';
import { calculateGridLayout } from '../gridCalculator';
import { assessPhotoDpi } from '../imageEnhancer';
import {
  getFrameSlots,
  getPhotoboothSlotRects,
  getStandardFrameInnerSlot,
  isPointInsideSlotShape,
  mapSlotNormToCellMm,
  paginatePhotoboothCards,
  punchSlotWindowsInRgba,
  resolveStandardCellFrame,
} from '../photoboothRenderer';
import { calculateQuote } from '../pricingEngine';
import {
  buildLibraryEntries,
  filterAndSortLibraryEntries,
} from '../frameLibraryUtils';
import { packPhotoboothQueueToSheets } from '../photoboothPacker';
import { paginatePhotosToSheets } from '../sheetPaginator';

function makeDummyPhoto(overrides: Partial<PhotoItem> = {}): PhotoItem {
  return {
    id: 'p1',
    name: 'sample.jpg',
    relativePath: 'sample.jpg',
    originalUrl: 'blob:orig',
    activeUrl: 'blob:orig',
    originalWidth: 1200,
    originalHeight: 1800,
    width: 1200,
    height: 1800,
    copies: 1,
    panX: 0,
    panY: 0,
    zoom: 1,
    rotationDeg: 0,
    isEnhanced: false,
    ...overrides,
  };
}

describe('fileLoader detectPresetFromPath', () => {
  it('detects common print size subfolders', () => {
    expect(detectPresetFromPath('khach-A/4x6/anh1.jpg')).toBe('4x6');
    expect(detectPresetFromPath('6x9/img_02.png')).toBe('6x9');
    expect(detectPresetFromPath('don-hang/tem 2x2/logo.webp')).toBe('tem-2x2');
    expect(detectPresetFromPath('10x15/family.jpeg')).toBe('10x15');
    expect(detectPresetFromPath('khach/89x127/pic.jpg')).toBe('89x127');
    expect(detectPresetFromPath('in-a6/card.png')).toBe('a6');
    expect(detectPresetFromPath('152x203/portrait.jpg')).toBe('152x203');
    expect(detectPresetFromPath('khach-B/random/pic.jpg')).toBeUndefined();
  });
});

describe('sheetPaginator', () => {
  it('expands photo copies across multiple A4 sheets', () => {
    const grid = calculateGridLayout({
      photoWidthMm: 60,
      photoHeightMm: 90,
      gutterMm: 3,
      safeMarginMm: 5,
      orientation: 'auto',
    }); // 9 per sheet

    const photos = [
      makeDummyPhoto({ id: 'a', copies: 5 }),
      makeDummyPhoto({ id: 'b', copies: 6 }),
    ];

    const sheets = paginatePhotosToSheets(photos, grid);
    expect(sheets).toHaveLength(2);
    expect(sheets[0].placements).toHaveLength(9);
    expect(sheets[1].placements).toHaveLength(2);
    expect(sheets[1].placements[0].cell.index).toBe(0);
  });
});

describe('imageEnhancer assessPhotoDpi', () => {
  it('flags blurry low-res images below 200 DPI and 150 DPI thresholds', () => {
    // 60x90mm at 300 DPI needs ~709x1063px
    const sharp = makeDummyPhoto({ width: 900, height: 1350 });
    expect(assessPhotoDpi(sharp, 60, 90, false).level).toBe('ok');

    // 420px wide on 60mm => 420 / (60 / 25.4) = 177.8 -> 178 DPI (warning)
    const warn = makeDummyPhoto({ width: 420, height: 630 });
    const warnRes = assessPhotoDpi(warn, 60, 90, false);
    expect(warnRes.level).toBe('warning');
    expect(warnRes.dpi).toBeGreaterThanOrEqual(150);
    expect(warnRes.dpi).toBeLessThan(200);

    // 300px wide on 60mm => 127 DPI (critical)
    const crit = makeDummyPhoto({ width: 300, height: 450 });
    expect(assessPhotoDpi(crit, 60, 90, false).level).toBe('critical');

    // contain + 2mm inner padding shrinks printable box to 56x86mm, raising effective DPI
    const landscapeInPortrait = makeDummyPhoto({ width: 600, height: 400 });
    const containRes = assessPhotoDpi(landscapeInPortrait, 60, 90, false, {
      fitMode: 'contain',
      innerPaddingMm: 2,
    });
    // 600 / (56 / 25.4) = 272 DPI
    expect(containRes.level).toBe('ok');
    expect(containRes.dpi).toBeGreaterThanOrEqual(270);
  });
});

describe('pricingEngine calculateQuote', () => {
  it('computes full sheets, partial sheet percentage, cost, retail, and Shopee prices', () => {
    const quote = calculateQuote({
      totalPhotos: 12,
      perSheet: 9,
      material: MATERIAL_MAP['kodak-270g'],
      sizeLabel: '6 × 9 cm',
      settings: {
        sheetsPerPack: 20, // 14000 / 20 = 700đ/tờ
        inkCostPerSheetVnd: 1500, // 2200đ/tờ tổng vốn
        retailMultiplier: 2.5,
        shopeeFeePct: 12,
        chargePartialSheetExact: true,
      },
    });

    expect(quote.fullSheets).toBe(1);
    expect(quote.remainderPhotos).toBe(3);
    expect(quote.partialSheetRatio).toBeCloseTo(0.333, 3);
    expect(quote.billedSheets).toBeCloseTo(1.333, 3);
    expect(quote.sheetCostVnd).toBe(2200);
    expect(quote.totalCostVnd).toBe(Math.round(1.333 * 2200));
    expect(quote.retailPriceVnd).toBeGreaterThan(quote.totalCostVnd);
    expect(quote.shopeePriceVnd).toBeGreaterThan(quote.retailPriceVnd);
    expect(quote.quoteMessage).toContain('Kodak RC Glossy 270g');
    expect(quote.quoteMessage).toContain('Số lượng: 12 ảnh');
    expect(quote.quoteMessage).toContain('Tổng thanh toán:');
  });
});

describe('photoboothRenderer', () => {
  it('groups uploaded photos into photobooth strips and repeats by copiesPerCard', () => {
    const frame: PhotoboothFrame = {
      id: 'test-strip-4',
      name: 'Test Frame',
      slotPreset: 'strip-4',
      slotCount: 4,
      widthMm: 50,
      heightMm: 150,
      backgroundColor: '#FFFFFF',
      textColor: '#1E293B',
    };
    const grid = calculateGridLayout({
      photoWidthMm: frame.widthMm,
      photoHeightMm: frame.heightMm,
      gutterMm: 3,
      safeMarginMm: 5,
      orientation: 'auto',
      layoutMode: 'equal-cells',
    });

    // 50x150 rotated to 150x50 fits 1x5 = 5 strips per A4
    expect(grid.perSheet).toBe(5);

    const photos = [1, 2, 3, 4, 5].map((n) =>
      makeDummyPhoto({ id: `p${n}`, name: `p${n}.jpg` })
    );

    // 5 photos with 4 slots/strip => 2 unique strips; x2 copiesPerCard => 4 strips on 1 A4
    const sheets = paginatePhotoboothCards(photos, frame, grid, 2);
    expect(sheets).toHaveLength(1);
    expect(sheets[0].cards).toHaveLength(4);
    expect(sheets[0].cards[0].slotPhotos[3]?.id).toBe('p4');
    expect(sheets[0].cards[2].slotPhotos[0]?.id).toBe('p5');
    expect(sheets[0].cards[2].slotPhotos[1]).toBeNull();
  });

  it('maps normalized slot coordinates accurately when strip is rotated 90 degrees', () => {
    const slots = getPhotoboothSlotRects('strip-4');
    expect(slots).toHaveLength(4);
    const mapped = mapSlotNormToCellMm(
      slots[0],
      { index: 0, row: 0, col: 0, xMm: 30, yMm: 10, widthMm: 150, heightMm: 50 },
      true
    );
    expect(mapped.xMm).toBeGreaterThan(100);
    expect(mapped.widthMm).toBeCloseTo(slots[0].height * 150, 3);
    expect(mapped.heightMm).toBeCloseTo(slots[0].width * 50, 3);
  });

  it('builds dynamic grid slots and prioritizes customSlots / gridRowsxCols for uploaded frames', () => {
    const grid2x3 = buildGridSlots(3, 2, DEFAULT_SLOT_AREA);
    expect(grid2x3).toHaveLength(6);
    expect(grid2x3[0].x).toBeCloseTo(DEFAULT_SLOT_AREA.left, 4);
    expect(grid2x3[1].x).toBeGreaterThan(grid2x3[0].x + grid2x3[0].width);
    expect(grid2x3[2].y).toBeGreaterThan(grid2x3[0].y + grid2x3[0].height);

    const gridFrame: PhotoboothFrame = {
      id: 'dalat-2026',
      name: 'DALAT 2026',
      slotPreset: 'custom-grid',
      slotCount: 6,
      widthMm: 100,
      heightMm: 150,
      gridRows: 3,
      gridCols: 2,
      slotArea: DEFAULT_SLOT_AREA,
      overlayMode: 'over-frame',
      backgroundColor: '#FFFFFF',
      textColor: '#1E293B',
    };
    expect(getFrameSlots(gridFrame)).toHaveLength(6);

    const holeFrame: PhotoboothFrame = {
      ...gridFrame,
      overlayMode: 'under-frame',
      punchSlotsOnOpaqueFrame: true,
      customSlots: [
        { x: 0.1, y: 0.2, width: 0.35, height: 0.3 },
        { x: 0.55, y: 0.2, width: 0.35, height: 0.3 },
      ],
    };
    expect(holeFrame.overlayMode).toBe('under-frame');
    expect(holeFrame.punchSlotsOnOpaqueFrame).toBe(true);
    expect(getFrameSlots(holeFrame)).toHaveLength(2);
    expect(getFrameSlots(holeFrame)[1].x).toBeCloseTo(0.55, 4);

    const grid = calculateGridLayout({
      photoWidthMm: gridFrame.widthMm,
      photoHeightMm: gridFrame.heightMm,
      gutterMm: 2,
      safeMarginMm: 5,
      orientation: 'auto',
      layoutMode: 'equal-cells',
    });
    const photos = [1, 2, 3, 4, 5, 6, 7].map((n) =>
      makeDummyPhoto({ id: `d${n}`, name: `d${n}.jpg` })
    );
    const sheets = paginatePhotoboothCards(photos, gridFrame, grid, 1);
    expect(sheets).toHaveLength(1);
    expect(sheets[0].cards).toHaveLength(2);
    expect(sheets[0].cards[0].slotPhotos[5]?.id).toBe('d6');
    expect(sheets[0].cards[1].slotPhotos[0]?.id).toBe('d7');
  });

  it('aligns crooked dragged slots and synchronizes horizontal and vertical spacing in mm', () => {
    const crookedSlots = [
      { x: 0.08, y: 0.22, width: 0.36, height: 0.2 },
      { x: 0.56, y: 0.23, width: 0.35, height: 0.19 },
      { x: 0.07, y: 0.48, width: 0.37, height: 0.2 },
      { x: 0.57, y: 0.47, width: 0.36, height: 0.21 },
      { x: 0.09, y: 0.72, width: 0.35, height: 0.19 },
      { x: 0.55, y: 0.73, width: 0.36, height: 0.2 },
    ];

    const balanced = alignAndDistributeSlots(crookedSlots, {
      frameWidthMm: 100,
      frameHeightMm: 150,
      gapXMm: 5,
      gapYMm: 5,
    });

    expect(balanced).toHaveLength(6);
    // Left column aligned identically, right column aligned identically
    expect(balanced[0].x).toBeCloseTo(balanced[2].x, 5);
    expect(balanced[2].x).toBeCloseTo(balanced[4].x, 5);
    expect(balanced[1].x).toBeCloseTo(balanced[3].x, 5);
    // Rows aligned identically horizontally
    expect(balanced[0].y).toBeCloseTo(balanced[1].y, 5);
    expect(balanced[2].y).toBeCloseTo(balanced[3].y, 5);
    expect(balanced[4].y).toBeCloseTo(balanced[5].y, 5);
    // Equal physical 5mm gaps in both axes
    const summary = inspectSlotsSpacing(balanced, 100, 150);
    expect(summary.isUniformGrid).toBe(true);
    expect(summary.rows).toBe(3);
    expect(summary.cols).toBe(2);
    expect(summary.gapXMm).toBeCloseTo(5, 1);
    expect(summary.gapYMm).toBeCloseTo(5, 1);

    // Build directly from exact mm measurements (no dragging required)
    const exactGrid = buildGridSlotsFromMm(100, 150, {
      rows: 3,
      cols: 2,
      startXMm: 8,
      startYMm: 34,
      slotWidthMm: 35,
      slotHeightMm: 28,
      gapXMm: 14,
      gapYMm: 4,
    });
    expect(exactGrid).toHaveLength(6);
    expect(exactGrid[0].x * 100).toBeCloseTo(8, 3);
    expect(exactGrid[0].y * 150).toBeCloseTo(34, 3);
    expect(exactGrid[0].width * 100).toBeCloseTo(35, 3);
    expect(exactGrid[1].x * 100).toBeCloseTo(8 + 35 + 14, 3);
    expect(exactGrid[2].y * 150).toBeCloseTo(34 + 28 + 4, 3);
  });

  it('packs 3 cards of 100x150mm onto 1 A4 sheet by placing 2 upright on top + 1 rotated below', () => {
    const grid = calculateGridLayout({
      photoWidthMm: 100,
      photoHeightMm: 150,
      gutterMm: 3,
      safeMarginMm: 3,
      orientation: 'auto',
      layoutMode: 'center-grid',
      allowMixedOrientation: true,
    });

    expect(grid.perSheet).toBe(3);
    expect(grid.isMixedOrientation).toBe(true);
    expect(grid.cells).toHaveLength(3);
    expect(grid.cells[0].rotated).toBe(false);
    expect(grid.cells[1].rotated).toBe(false);
    expect(grid.cells[2].rotated).toBe(true);
    expect(grid.cells[2].widthMm).toBe(150);
    expect(grid.cells[2].heightMm).toBe(100);
    // Dồn lên đầu giấy: hàng trên ở y = safeMarginMm (3), hàng dưới ở 3 + 150 + 3 = 156
    expect(grid.cells[0].yMm).toBe(3);
    expect(grid.cells[2].yMm).toBe(156);
    expect(grid.areaEfficiencyPct).toBeGreaterThan(70);
  });

  it('packs heterogeneous Photobooth templates and fills leftover waste area with bonus gift photos', () => {
    const frameA: PhotoboothFrame = {
      id: 'fA',
      name: 'Frame A',
      slotPreset: 'custom-grid',
      slotCount: 1,
      widthMm: 100,
      heightMm: 150,
      backgroundColor: '#FFFFFF',
      textColor: '#000000',
    };
    const frameB: PhotoboothFrame = {
      id: 'fB',
      name: 'Frame Strip',
      slotPreset: 'strip-4',
      slotCount: 4,
      widthMm: 50,
      heightMm: 150,
      backgroundColor: '#FFFFFF',
      textColor: '#000000',
    };

    const p1 = makeDummyPhoto({ id: 'g1', name: '1.jpg' });
    const p2 = makeDummyPhoto({ id: 'g2', name: '2.jpg' });
    const gift1 = makeDummyPhoto({ id: 'gift1', name: 'gift.jpg' });

    const { sheets } = packPhotoboothQueueToSheets({
      cards: [
        { frame: frameA, slotPhotos: [p1], specId: 's1' },
        { frame: frameA, slotPhotos: [p2], specId: 's2' },
        { frame: frameB, slotPhotos: [p1, p2, p1, p2], specId: 's3' },
      ],
      gutterMm: 3,
      safeMarginMm: 3,
      orientation: 'auto',
      giftConfig: {
        enabled: true,
        sizePresetId: '4x6',
        widthMm: 40,
        heightMm: 60,
        maxPerSheet: 0,
      },
      giftPhotos: [gift1],
      fallbackPhotos: [p1, p2],
    });

    // 2 tấm 100x150 đầu giấy + 1 dải 50x150 xoay ngang (150x50) ở dưới vừa khít 1 tờ A4
    expect(sheets).toHaveLength(1);
    expect(sheets[0].cards).toHaveLength(3);
    // Phần giấy thừa còn lại (51x138 và dưới 50mm strip) vẫn chèn được ít nhất 2 ảnh tặng 4x6cm
    expect((sheets[0].giftPlacements ?? []).length).toBeGreaterThanOrEqual(2);
    expect(sheets[0].giftPlacements?.[0].photo.id).toBe('gift1');

    // Kiểm tra kéo thả thủ công ảnh tặng vào chỗ trống + giữ đúng tọa độ/kích thước tùy chọn
    const manualRes = packPhotoboothQueueToSheets({
      cards: [
        { frame: frameA, slotPhotos: [p1], specId: 's1' },
        { frame: frameA, slotPhotos: [p2], specId: 's2' },
        { frame: frameB, slotPhotos: [p1, p2, p1, p2], specId: 's3' },
      ],
      gutterMm: 3,
      safeMarginMm: 3,
      orientation: 'auto',
      manualGifts: [
        {
          id: 'mg-1',
          sheetIndex: 0,
          photoId: gift1.id,
          photo: gift1,
          xMm: 158,
          yMm: 160,
          widthMm: 45,
          heightMm: 75,
        },
      ],
      manualOverrideSheetIndices: new Set([0]),
    });
    expect(manualRes.sheets[0].giftPlacements).toHaveLength(1);
    expect(manualRes.sheets[0].giftPlacements?.[0].cell.widthMm).toBe(45);
    expect(manualRes.sheets[0].giftPlacements?.[0].cell.heightMm).toBe(75);
    expect(manualRes.sheets[0].remainingFreeRects?.length).toBeGreaterThan(0);
  });

  it('resolves inner photo slot rect for standard cell frames (customSlots, slotArea, fallback)', () => {
    expect(getStandardFrameInnerSlot(undefined)).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });

    const detectedFrame: PhotoboothFrame = {
      id: 'std-1',
      name: 'Frame 6x9 Detected',
      slotPreset: 'custom-grid',
      slotCount: 1,
      widthMm: 60,
      heightMm: 90,
      backgroundColor: '#FFFFFF',
      textColor: '#000000',
      customSlots: [{ x: 0.08, y: 0.1, width: 0.84, height: 0.78 }],
    };
    expect(getStandardFrameInnerSlot(detectedFrame)).toEqual({
      x: 0.08,
      y: 0.1,
      width: 0.84,
      height: 0.78,
    });

    const insetFrame: PhotoboothFrame = {
      id: 'std-2',
      name: 'Frame 6x9 Insets',
      slotPreset: 'custom-grid',
      slotCount: 1,
      widthMm: 60,
      heightMm: 90,
      backgroundColor: '#FFFFFF',
      textColor: '#000000',
      slotArea: { top: 0.06, bottom: 0.14, left: 0.05, right: 0.05, gapX: 0, gapY: 0 },
    };
    const insetSlot = getStandardFrameInnerSlot(insetFrame);
    expect(insetSlot.x).toBeCloseTo(0.05, 5);
    expect(insetSlot.y).toBeCloseTo(0.06, 5);
    expect(insetSlot.width).toBeCloseTo(0.9, 5);
    expect(insetSlot.height).toBeCloseTo(0.8, 5);
  });

  it('resolves per-cell and per-photo standard frames across single and cycle modes', () => {
    const f1: PhotoboothFrame = {
      id: 'f1',
      name: 'Frame 1',
      slotPreset: 'custom-grid',
      slotCount: 1,
      widthMm: 60,
      heightMm: 90,
      backgroundColor: '#FFFFFF',
      textColor: '#000000',
    };
    const f2: PhotoboothFrame = { ...f1, id: 'f2', name: 'Frame 2' };
    const f3: PhotoboothFrame = { ...f1, id: 'f3', name: 'Frame 3' };
    const frames = [f1, f2, f3];

    expect(
      resolveStandardCellFrame({
        enabled: false,
        frames,
        defaultFrameId: 'f1',
        assignMode: 'cycle',
        cellGlobalIndex: 0,
      })
    ).toBeUndefined();

    // Auto-cycle: mỗi ô xoay vòng lần lượt Frame 1 -> 2 -> 3 -> 1
    expect(
      resolveStandardCellFrame({
        enabled: true,
        frames,
        defaultFrameId: 'f1',
        assignMode: 'cycle',
        cellGlobalIndex: 0,
      })?.id
    ).toBe('f1');
    expect(
      resolveStandardCellFrame({
        enabled: true,
        frames,
        defaultFrameId: 'f1',
        assignMode: 'cycle',
        cellGlobalIndex: 1,
      })?.id
    ).toBe('f2');
    expect(
      resolveStandardCellFrame({
        enabled: true,
        frames,
        defaultFrameId: 'f1',
        assignMode: 'cycle',
        cellGlobalIndex: 4,
      })?.id
    ).toBe('f2');

    // Ghi đè riêng trên ảnh & ghi đè riêng từng ô ưu tiên cao hơn
    const photoWithF3 = makeDummyPhoto({ standardFrameId: 'f3' });
    expect(
      resolveStandardCellFrame({
        enabled: true,
        frames,
        defaultFrameId: 'f1',
        assignMode: 'single',
        cellGlobalIndex: 0,
        photo: photoWithF3,
      })?.id
    ).toBe('f3');
    expect(
      resolveStandardCellFrame({
        enabled: true,
        frames,
        defaultFrameId: 'f1',
        assignMode: 'single',
        cellGlobalIndex: 0,
        photo: photoWithF3,
        cellOverrides: { 0: 'f2' },
      })?.id
    ).toBe('f2');
    expect(
      resolveStandardCellFrame({
        enabled: true,
        frames,
        defaultFrameId: 'f1',
        assignMode: 'cycle',
        cellGlobalIndex: 1,
        cellOverrides: { 1: 'none' },
      })
    ).toBeUndefined();

    // Chế độ Tự chọn từng ô (manual): chỉ ô/ảnh nào được tự chọn mới có Frame, không tự gán ngẫu nhiên
    expect(
      resolveStandardCellFrame({
        enabled: true,
        frames,
        defaultFrameId: 'f1',
        assignMode: 'manual',
        cellGlobalIndex: 0,
      })
    ).toBeUndefined();
    expect(
      resolveStandardCellFrame({
        enabled: true,
        frames,
        defaultFrameId: 'f1',
        assignMode: 'manual',
        cellGlobalIndex: 0,
        cellOverrides: { 0: 'f3' },
      })?.id
    ).toBe('f3');
    expect(
      resolveStandardCellFrame({
        enabled: true,
        frames,
        defaultFrameId: 'f1',
        assignMode: 'manual',
        cellGlobalIndex: 2,
        photo: photoWithF3,
      })?.id
    ).toBe('f3');
  });

  it('punches opaque window background inside slot while keeping overlapping colored Frame artwork on top', () => {
    const w = 20;
    const h = 20;
    const rgba = new Uint8ClampedArray(w * h * 4);
    // Tạo ảnh Frame 20x20: nền trắng bên trong ô [2..17, 2..17], viền đỏ ở ngoài và sticker đỏ tràn vào góc (2..5, 2..5)
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const off = (y * w + x) * 4;
        const isStickerCorner = x <= 5 && y <= 5;
        const isBorder = x < 2 || x > 17 || y < 2 || y > 17;
        if (isStickerCorner || isBorder) {
          // Họa tiết đỏ của Frame
          rgba[off] = 210;
          rgba[off + 1] = 20;
          rgba[off + 2] = 30;
          rgba[off + 3] = 255;
        } else {
          // Ô cửa sổ trắng cần đục để lộ ảnh bên dưới
          rgba[off] = 255;
          rgba[off + 1] = 255;
          rgba[off + 2] = 255;
          rgba[off + 3] = 255;
        }
      }
    }

    punchSlotWindowsInRgba(rgba, w, h, [
      { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
    ]);

    // Tâm ô cửa sổ (10,10) được đục trong suốt (alpha = 0) để thấy ảnh bên dưới
    expect(rgba[(10 * w + 10) * 4 + 3]).toBe(0);
    // Sticker đỏ góc trên-trái (4,4) nằm đè vào vùng chữ nhật ô vẫn giữ nguyên alpha = 255 (Frame luôn ở trên)
    expect(rgba[(4 * w + 4) * 4 + 3]).toBe(255);
    // Viền ngoài (0,0) giữ nguyên alpha = 255
    expect(rgba[3]).toBe(255);
  });

  it('auto-detects 6 photo slots on an opaque DALAT-style frame with header, stripes, and pastel stamp borders', () => {
    const w = 200;
    const h = 300;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const setPx = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const off = (y * w + x) * 4;
      rgba[off] = r;
      rgba[off + 1] = g;
      rgba[off + 2] = b;
      rgba[off + 3] = a;
    };

    // Nền kem hồng nhạt #FDF1F1
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        setPx(x, y, 253, 241, 241);
      }
    }

    // Sọc đỏ/xanh ở 2 bên mép và giữa (x=0..7, 96..103, 192..199)
    for (let y = 0; y < h; y += 1) {
      const isRed = Math.floor(y / 12) % 2 === 0;
      const [sr, sg, sb] = isRed ? [165, 28, 36] : [26, 62, 110];
      for (let x = 0; x < 7; x += 1) setPx(x, y, sr, sg, sb);
      for (let x = 96; x <= 103; x += 1) setPx(x, y, sr, sg, sb);
      for (let x = 193; x < 200; x += 1) setPx(x, y, sr, sg, sb);
    }

    // Chữ tiêu đề "DALAT 2026" vùng trên (y=18..75)
    for (let y = 20; y < 70; y += 6) {
      for (let x = 22; x < 85; x += 5) setPx(x, y, 165, 28, 36);
      for (let x = 115; x < 178; x += 5) setPx(x, y, 26, 62, 110);
    }

    // 6 ô ảnh (2 cột x 3 hàng) bên trong viền tem pastel #EBD7D4, lõi #EEF2F6
    const colXs = [18, 114];
    const rowYs = [96, 156, 216];
    const slotW = 68;
    const slotH = 48;
    for (const sy of rowYs) {
      for (const sx of colXs) {
        // Viền tem pastel dày 3px
        for (let y = sy - 3; y < sy + slotH + 3; y += 1) {
          for (let x = sx - 3; x < sx + slotW + 3; x += 1) {
            setPx(x, y, 232, 208, 204);
          }
        }
        // Lõi cửa sổ ảnh #EEF2F6 (kèm chữ placeholder nhỏ ở giữa)
        for (let y = sy; y < sy + slotH; y += 1) {
          for (let x = sx; x < sx + slotW; x += 1) {
            setPx(x, y, 238, 242, 246);
          }
        }
        for (let y = sy + 20; y < sy + 27; y += 1) {
          for (let x = sx + 28; x < sx + 39; x += 2) {
            setPx(x, y, 71, 85, 105);
          }
        }
      }
    }

    // Tem trang trí nhỏ góc dưới phải (nhỏ hơn ngưỡng ô ảnh)
    for (let y = 274; y < 292; y += 1) {
      for (let x = 166; x < 178; x += 1) {
        setPx(x, y, 220, 175, 130);
      }
    }

    const result = detectFrameSlotsFromRgba(rgba, w, h);
    expect(result.method).toBe('opaque');
    expect(result.detectedSlots).toHaveLength(6);

    // Kiểm tra thứ tự đọc (trên -> dưới, trái -> phải) và độ chính xác vị trí
    expect(result.detectedSlots[0].x * w).toBeCloseTo(18, 0);
    expect(result.detectedSlots[0].y * h).toBeCloseTo(96, 0);
    expect(result.detectedSlots[0].width * w).toBeCloseTo(slotW, 0);
    expect(result.detectedSlots[0].height * h).toBeCloseTo(slotH, 0);
    expect(result.detectedSlots[5].x * w).toBeCloseTo(114, 0);
    expect(result.detectedSlots[5].y * h).toBeCloseTo(216, 0);
  });

  it('detects white opaque slots on white background separated by thin 1px borders', () => {
    const w = 160;
    const h = 240;
    const rgba = new Uint8ClampedArray(w * h * 4);
    rgba.fill(255); // Toàn bộ nền trắng tinh (alpha = 255)

    const boxes = [
      { x: 20, y: 30, bw: 120, bh: 80 },
      { x: 20, y: 130, bw: 120, bh: 80 },
    ];
    for (const box of boxes) {
      for (let x = box.x; x < box.x + box.bw; x += 1) {
        for (const y of [box.y, box.y + box.bh - 1]) {
          const off = (y * w + x) * 4;
          rgba[off] = 30;
          rgba[off + 1] = 30;
          rgba[off + 2] = 30;
        }
      }
      for (let y = box.y; y < box.y + box.bh; y += 1) {
        for (const x of [box.x, box.x + box.bw - 1]) {
          const off = (y * w + x) * 4;
          rgba[off] = 30;
          rgba[off + 1] = 30;
          rgba[off + 2] = 30;
        }
      }
    }

    const result = detectFrameSlotsFromRgba(rgba, w, h);
    expect(result.method).toBe('opaque');
    expect(result.detectedSlots).toHaveLength(2);
    expect(result.detectedSlots[0].y * h).toBeGreaterThanOrEqual(30);
    expect(result.detectedSlots[1].y * h).toBeGreaterThanOrEqual(130);
  });

  it('detects transparent alpha holes while ignoring outer transparent rounded corners and supports maxSlots=1', () => {
    const w = 120;
    const h = 180;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const off = (y * w + x) * 4;
        const isOuterCorner = (x < 6 && y < 6) || (x > 113 && y < 6);
        const isHole1 = x >= 15 && x < 105 && y >= 20 && y < 85;
        const isHole2 = x >= 15 && x < 105 && y >= 95 && y < 160;
        rgba[off] = 250;
        rgba[off + 1] = 240;
        rgba[off + 2] = 240;
        rgba[off + 3] = isOuterCorner || isHole1 || isHole2 ? 0 : 255;
      }
    }

    const multi = detectFrameSlotsFromRgba(rgba, w, h);
    expect(multi.method).toBe('alpha');
    expect(multi.detectedSlots).toHaveLength(2);

    const single = detectFrameSlotsFromRgba(rgba, w, h, { maxSlots: 1 });
    expect(single.detectedSlots).toHaveLength(1);
  });

  it('regularizes slight grid jitter on uniform grids while leaving staggered collages untouched', () => {
    const jittered = [
      { x: 0.1, y: 0.2, width: 0.34, height: 0.2 },
      { x: 0.565, y: 0.204, width: 0.336, height: 0.196 },
      { x: 0.103, y: 0.502, width: 0.338, height: 0.202 },
      { x: 0.56, y: 0.498, width: 0.342, height: 0.198 },
    ];
    const aligned = regularizeDetectedGridSlots(jittered);
    expect(aligned[0].width).toBeCloseTo(aligned[1].width, 5);
    expect(aligned[0].height).toBeCloseTo(aligned[2].height, 5);
    expect(aligned[0].y).toBeCloseTo(aligned[1].y, 5);
    expect(aligned[0].x).toBeCloseTo(aligned[2].x, 5);

    const staggered = [
      { x: 0.08, y: 0.12, width: 0.4, height: 0.5 },
      { x: 0.56, y: 0.3, width: 0.32, height: 0.28 },
    ];
    expect(regularizeDetectedGridSlots(staggered)).toEqual(staggered);
  });

  it('ignores wide text-banner headers like PHOTOBOOTH on mockup frames and punches textured mockup photo slots cleanly', () => {
    const w = 160;
    const h = 240;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const setPx = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
      const off = (y * w + x) * 4;
      rgba[off] = r;
      rgba[off + 1] = g;
      rgba[off + 2] = b;
      rgba[off + 3] = a;
    };

    // Nền tối #363135 bao ngoài
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) setPx(x, y, 54, 49, 53);
    }

    // Dải ticket trắng bên trái (x=15..75, y=15..210)
    for (let y = 15; y < 210; y += 1) {
      for (let x = 15; x < 75; x += 1) setPx(x, y, 245, 246, 248);
    }
    // Đường đứt nét ngăn header (y=50)
    for (let x = 15; x < 75; x += 4) {
      setPx(x, 50, 60, 60, 60);
      setPx(x + 1, 50, 60, 60, 60);
    }
    // Chữ "PHOTOBOOTH" trải rộng giữa vùng header (y=30..36, x=22..68)
    for (let y = 30; y <= 36; y += 1) {
      for (let x = 22; x <= 68; x += 4) setPx(x, y, 30, 30, 30);
    }
    // Vùng ảnh mẫu nhiều màu sắc bên dưới (x=20..70, y=60..115)
    for (let y = 60; y < 115; y += 1) {
      for (let x = 20; x < 70; x += 1) {
        setPx(x, y, (x * 17) % 255, (y * 23) % 255, ((x + y) * 11) % 255);
      }
    }

    // Không nhận diện nhầm vùng chữ "PHOTOBOOTH" làm ô ảnh
    const detection = detectFrameSlotsFromRgba(rgba, w, h);
    expect(detection.detectedSlots).toHaveLength(0);

    // Khi người dùng khoanh thủ công lên vùng ảnh mẫu, punchSlotWindowsInRgba phải đục sạch toàn bộ ảnh mẫu
    punchSlotWindowsInRgba(rgba, w, h, [
      { x: 20 / w, y: 60 / h, width: 50 / w, height: 55 / h },
    ]);
    expect(rgba[(85 * w + 45) * 4 + 3]).toBe(0);
    expect(rgba[(65 * w + 25) * 4 + 3]).toBe(0);
    // Vùng nền trắng ngoài ô vẫn giữ nguyên alpha = 255
    expect(rgba[(18 * w + 20) * 4 + 3]).toBe(255);
  });

  it('finds all 6 textured sample-photo slots on a 2-strip mockup when user draws 1 sample region', () => {
    const w = 180;
    const h = 270;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const setPx = (x: number, y: number, r: number, g: number, b: number) => {
      const off = (y * w + x) * 4;
      rgba[off] = r;
      rgba[off + 1] = g;
      rgba[off + 2] = b;
      rgba[off + 3] = 255;
    };

    // Nền tối ngoài #363135
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) setPx(x, y, 54, 49, 53);
    }

    // 2 dải ticket trắng #FFFFFF
    const strips = [
      { x0: 14, x1: 82, y0: 15, y1: 235 },
      { x0: 96, x1: 164, y0: 35, y1: 255 },
    ];
    for (const st of strips) {
      for (let y = st.y0; y <= st.y1; y += 1) {
        for (let x = st.x0; x <= st.x1; x += 1) setPx(x, y, 252, 252, 252);
      }
      // Tiêu đề chữ ở đầu vé
      for (let y = st.y0 + 14; y <= st.y0 + 20; y += 1) {
        for (let x = st.x0 + 10; x <= st.x1 - 10; x += 4) setPx(x, y, 40, 40, 40);
      }
      // Barcode ở cuối vé
      for (let y = st.y1 - 18; y <= st.y1 - 8; y += 1) {
        for (let x = st.x0 + 10; x <= st.x1 - 10; x += 3) setPx(x, y, 30, 30, 30);
      }
      // 3 ảnh mẫu nhiều màu sắc cách nhau bằng khe trắng 6px
      const photoW = 54;
      const photoH = 44;
      const px0 = st.x0 + 7;
      for (let r = 0; r < 3; r += 1) {
        const py0 = st.y0 + 36 + r * (photoH + 6);
        for (let y = py0; y < py0 + photoH; y += 1) {
          for (let x = px0; x < px0 + photoW; x += 1) {
            setPx(x, y, 60 + ((x * 13) % 140), 70 + ((y * 17) % 120), 90 + (((x + y) * 7) % 110));
          }
        }
      }
    }

    // Người dùng khoanh hơi lệch/rộng quanh ô ảnh mẫu đầu tiên của dải trái
    const roughSample = {
      x: 18 / w,
      y: 48 / h,
      width: 60 / w,
      height: 50 / h,
    };
    const res = detectSlotsFromSampleRegion(rgba, w, h, roughSample);
    expect(res.detectedSlots).toHaveLength(6);
    expect(res.detectedSlots[0].width * w).toBeCloseTo(54, 0);
    expect(res.detectedSlots[0].height * h).toBeCloseTo(44, 0);
  });

  it('detects slots strictly inside a user-drawn ROI box while ignoring noisy regions outside ROI', () => {
    const w = 160;
    const h = 240;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const off = (y * w + x) * 4;
        rgba[off] = 245;
        rgba[off + 1] = 240;
        rgba[off + 2] = 240;
        rgba[off + 3] = 255;
      }
    }
    // Ô gây nhiễu ở vùng trên (ngoài ROI)
    for (let y = 20; y < 60; y += 1) {
      for (let x = 25; x < 135; x += 1) {
        const off = (y * w + x) * 4;
        rgba[off] = 210;
        rgba[off + 1] = 230;
        rgba[off + 2] = 255;
      }
    }
    // 2 ô ảnh thật nằm trong vùng dưới (bên trong ROI)
    for (const [sy, shBox] of [
      [90, 55],
      [160, 55],
    ]) {
      for (let y = sy; y < sy + shBox; y += 1) {
        for (let x = 25; x < 135; x += 1) {
          const off = (y * w + x) * 4;
          rgba[off] = 255;
          rgba[off + 1] = 255;
          rgba[off + 2] = 255;
        }
      }
    }

    const roi = { x: 10 / w, y: 75 / h, width: 140 / w, height: 155 / h };
    const res = detectFrameSlotsInRoi(rgba, w, h, roi);
    expect(res.detectedSlots).toHaveLength(2);
    expect(res.detectedSlots[0].y * h).toBeCloseTo(90, 0);
    expect(res.detectedSlots[1].y * h).toBeCloseTo(160, 0);
  });

  it('builds, filters, searches, and sorts unified photobooth and standard frames for the library page', () => {
    const pbFrames: PhotoboothFrame[] = [
      {
        id: 'pb-custom-1700000000100-0',
        name: 'Dalat Vintage 2026',
        slotPreset: 'custom-grid',
        slotCount: 6,
        widthMm: 100,
        heightMm: 150,
        customSlots: [
          { x: 0.1, y: 0.2, width: 0.3, height: 0.2 },
          { x: 0.5, y: 0.2, width: 0.3, height: 0.2 },
          { x: 0.1, y: 0.45, width: 0.3, height: 0.2 },
          { x: 0.5, y: 0.45, width: 0.3, height: 0.2 },
          { x: 0.1, y: 0.7, width: 0.3, height: 0.2 },
          { x: 0.5, y: 0.7, width: 0.3, height: 0.2 },
        ],
        slotsLocked: true,
        backgroundColor: '#FFFFFF',
        textColor: '#000000',
      },
      {
        id: 'pb-custom-1700000000200-0',
        name: 'Alpha Strip 4',
        slotPreset: 'strip-4',
        slotCount: 4,
        widthMm: 50,
        heightMm: 150,
        backgroundColor: '#FFFFFF',
        textColor: '#000000',
      },
    ];
    const stdFrames: PhotoboothFrame[] = [
      {
        id: 'std-frame-1700000000300-0',
        name: 'Khung hoa 6x9',
        slotPreset: 'custom-grid',
        slotCount: 1,
        widthMm: 60,
        heightMm: 90,
        customSlots: [{ x: 0.08, y: 0.08, width: 0.84, height: 0.84 }],
        slotsLocked: true,
        backgroundColor: '#FFFFFF',
        textColor: '#000000',
      },
    ];

    const entries = buildLibraryEntries(pbFrames, stdFrames);
    expect(entries).toHaveLength(3);

    const newest = filterAndSortLibraryEntries(entries, { sortBy: 'newest' });
    expect(newest.map((e) => e.frame.id)).toEqual([
      'std-frame-1700000000300-0',
      'pb-custom-1700000000200-0',
      'pb-custom-1700000000100-0',
    ]);

    const lockedOnly = filterAndSortLibraryEntries(entries, {
      lockFilter: 'locked',
      sortBy: 'slots',
    });
    expect(lockedOnly).toHaveLength(2);
    expect(lockedOnly[0].frame.name).toBe('Dalat Vintage 2026');

    const bySizeSearch = filterAndSortLibraryEntries(entries, {
      query: '50x150',
      kind: 'photobooth',
    });
    expect(bySizeSearch).toHaveLength(1);
    expect(bySizeSearch[0].frame.name).toBe('Alpha Strip 4');
  });

  it('finds all 6 white-bordered photo slots across two differently colored strips with overlapping stickers and header text', () => {
    const w = 180;
    const h = 270;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const setPx = (x: number, y: number, r: number, g: number, b: number) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const off = (y * w + x) * 4;
      rgba[off] = r;
      rgba[off + 1] = g;
      rgba[off + 2] = b;
      rgba[off + 3] = 255;
    };

    // Dải trái nền xanh ô-liu (x=0..89), dải phải nền nâu đậm (x=90..179)
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < 90; x += 1) setPx(x, y, 124, 129, 75);
      for (let x = 90; x < w; x += 1) setPx(x, y, 78, 50, 34);
    }

    // Chữ "Days" sát phía trên ô #1 (y=36..44)
    for (let y = 36; y <= 44; y += 1) {
      for (let x = 22; x <= 68; x += 3) setPx(x, y, 238, 226, 200);
    }

    const colXs = [14, 104];
    const rowYs = [52, 114, 176];
    const slotW = 64;
    const slotH = 52;

    for (const sy of rowYs) {
      for (const sx of colXs) {
        // Viền trắng mỏng 2px quanh từng ô ảnh
        for (let y = sy - 2; y < sy + slotH + 2; y += 1) {
          for (let x = sx - 2; x < sx + slotW + 2; x += 1) setPx(x, y, 255, 255, 255);
        }
        // Ảnh mẫu nhiều chi tiết bên trong
        for (let y = sy; y < sy + slotH; y += 1) {
          for (let x = sx; x < sx + slotW; x += 1) {
            setPx(x, y, 50 + ((x * 19) % 160), 60 + ((y * 23) % 150), 70 + (((x + y) * 13) % 140));
          }
        }
      }
    }

    // Sticker màu đè lên góc nối giữa các ô
    for (let y = 102; y < 118; y += 1) {
      for (let x = 10; x < 24; x += 1) setPx(x, y, 240, 120, 140);
      for (let x = 158; x < 174; x += 1) setPx(x, y, 250, 210, 90);
    }

    // Người dùng khoanh ô #1 hơi lẹm lên phía chữ "Days" (y=38..104)
    const roughSample = {
      x: 12 / w,
      y: 38 / h,
      width: 68 / w,
      height: 67 / h,
    };

    const res = detectSlotsFromSampleRegion(rgba, w, h, roughSample);
    expect(res.detectedSlots).toHaveLength(6);
    // Ô #1 phải bám sát cạnh trên của ảnh (y=52), không ăn lên chữ "Days" (y=36..44)
    expect(res.detectedSlots[0].y * h).toBeGreaterThanOrEqual(50);
    expect(res.detectedSlots[0].y * h).toBeLessThanOrEqual(54);
    expect(res.detectedSlots[0].height * h).toBeCloseTo(slotH, -1);
  });

  it('auto-detects and ROI-detects 6 textured photo slots without white inner rings across olive + brown strips', () => {
    const w = 180;
    const h = 270;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const setPx = (x: number, y: number, r: number, g: number, b: number) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const off = (y * w + x) * 4;
      rgba[off] = r;
      rgba[off + 1] = g;
      rgba[off + 2] = b;
      rgba[off + 3] = 255;
    };

    // Viền trắng ngoài + 2 dải nền khác màu (ô-liu trái, nâu đậm phải) + đường chia giữa
    rgba.fill(255);
    for (let y = 6; y < h - 6; y += 1) {
      for (let x = 6; x < 88; x += 1) setPx(x, y, 134, 136, 98);
      for (let x = 92; x < w - 6; x += 1) setPx(x, y, 89, 53, 35);
    }
    for (let y = 6; y < h - 6; y += 4) {
      setPx(90, y, 90, 90, 90);
      setPx(90, y + 1, 90, 90, 90);
    }

    // Tiêu đề "Groovy Days" / "GROOVY BABY" phía trên và chữ cuối phía dưới
    for (let y = 14; y <= 34; y += 2) {
      for (let x = 18; x <= 78; x += 4) setPx(x, y, 236, 224, 200);
      for (let x = 100; x <= 162; x += 4) setPx(x, y, 240, 145, 95);
    }
    for (let y = 235; y <= 252; y += 2) {
      for (let x = 20; x <= 76; x += 4) setPx(x, y, 240, 228, 206);
      for (let x = 104; x <= 160; x += 4) setPx(x, y, 240, 228, 206);
    }

    // 6 ảnh mẫu trực tiếp trên nền màu (không có viền trắng bao quanh ô)
    const colXs = [13, 99];
    const rowYs = [46, 108, 170];
    const slotW = 68;
    const slotH = 54;
    for (const sy of rowYs) {
      for (const sx of colXs) {
        for (let y = sy; y < sy + slotH; y += 1) {
          for (let x = sx; x < sx + slotW; x += 1) {
            setPx(
              x,
              y,
              45 + ((x * 23) % 175),
              55 + ((y * 19) % 165),
              65 + (((x + y) * 13) % 150)
            );
          }
        }
      }
    }

    // Sticker đè góc rìa giữa các hàng
    for (let y = 97; y < 112; y += 1) {
      for (let x = 9; x < 24; x += 1) setPx(x, y, 238, 125, 145);
      for (let x = 158; x < 172; x += 1) setPx(x, y, 245, 210, 95);
    }

    const fullRes = detectFrameSlotsFromRgba(rgba, w, h);
    expect(fullRes.method).toBe('opaque');
    expect(fullRes.detectedSlots).toHaveLength(6);
    expect(fullRes.detectedSlots[0].y * h).toBeGreaterThanOrEqual(43);

    const roiRes = detectFrameSlotsInRoi(rgba, w, h, {
      x: 10 / w,
      y: 42 / h,
      width: 162 / w,
      height: 188 / h,
    });
    expect(roiRes.method).toBe('opaque');
    expect(roiRes.detectedSlots).toHaveLength(6);

    const sampleRes = detectSlotsFromSampleRegion(rgba, w, h, {
      x: 12 / w,
      y: 44 / h,
      width: 70 / w,
      height: 58 / h,
    });
    expect(sampleRes.detectedSlots).toHaveLength(6);
  });
});

describe('non-rectangular slot shapes & horizontal mirroring', () => {
  it('checks geometric containment and preserves rounded/ellipse corners during punchSlotWindowsInRgba', () => {
    const rect = { x: 10, y: 10, width: 60, height: 60 };
    // Bo góc ('rounded'): 4 góc ngoài cung bo phải nằm ngoài hình dáng ô
    expect(isPointInsideSlotShape(11, 11, rect, 'rounded', 0.25)).toBe(false);
    expect(isPointInsideSlotShape(40, 20, rect, 'rounded', 0.25)).toBe(true);
    expect(isPointInsideSlotShape(40, 40, rect, 'rounded', 0.25)).toBe(true);

    // Ellipse loại bỏ cả 4 góc AABB
    expect(isPointInsideSlotShape(11, 11, rect, 'ellipse')).toBe(false);
    expect(isPointInsideSlotShape(40, 40, rect, 'ellipse')).toBe(true);

    // Đục lỗ mockup ellipse: 4 góc ngoài đường tròn phải giữ alpha=255, tâm ô phải bị đục alpha=0
    const w = 80;
    const h = 80;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        if (x >= 10 && x < 70 && y >= 10 && y < 70) {
          // Ảnh mẫu nhiều chi tiết bên trong AABB
          rgba[i] = 40 + ((x * 17) % 180);
          rgba[i + 1] = 50 + ((y * 23) % 170);
          rgba[i + 2] = 60 + (((x + y) * 13) % 160);
        } else {
          rgba[i] = 240;
          rgba[i + 1] = 235;
          rgba[i + 2] = 225;
        }
        rgba[i + 3] = 255;
      }
    }

    punchSlotWindowsInRgba(rgba, w, h, [
      {
        x: 10 / w,
        y: 10 / h,
        width: 60 / w,
        height: 60 / h,
        shape: 'ellipse',
      },
    ]);

    const topLeftCornerAlpha = rgba[(11 * w + 11) * 4 + 3];
    const bottomRightCornerAlpha = rgba[(68 * w + 68) * 4 + 3];
    const centerAlpha = rgba[(40 * w + 40) * 4 + 3];
    expect(topLeftCornerAlpha).toBe(255);
    expect(bottomRightCornerAlpha).toBe(255);
    expect(centerAlpha).toBe(0);
  });

  it('mirrors 3 mixed-shape left strip slots to 6 symmetric slots', () => {
    const leftSlots = [
      { x: 0.06, y: 0.1, width: 0.38, height: 0.25, shape: 'ellipse' as const },
      { x: 0.06, y: 0.38, width: 0.38, height: 0.24, shape: 'rect' as const },
      { x: 0.06, y: 0.65, width: 0.38, height: 0.25, shape: 'rounded' as const, borderRadius: 0.2 },
    ];
    const mirrored = mirrorSlotsHorizontally(leftSlots);
    expect(mirrored).toHaveLength(6);
    // Hàng 1: Ô 1 & Ô 2 đều ellipse, Ô 2 đối xứng x = 1 - 0.06 - 0.38 = 0.56
    expect(mirrored[0].shape).toBe('ellipse');
    expect(mirrored[1].shape).toBe('ellipse');
    expect(mirrored[1].x).toBeCloseTo(0.56, 3);
    // Hàng 2: Ô 3 & Ô 4 rect
    expect(mirrored[2].shape).toBe('rect');
    expect(mirrored[3].shape).toBe('rect');
    // Hàng 3: Ô 5 & Ô 6 rounded giữ nguyên borderRadius
    expect(mirrored[4].shape).toBe('rounded');
    expect(mirrored[5].shape).toBe('rounded');
    expect(mirrored[5].borderRadius).toBeCloseTo(0.2, 3);
  });

  it('detects circular slots using shapeHint in sample-guided detection', () => {
    const w = 180;
    const h = 240;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const setPx = (x: number, y: number, r: number, g: number, b: number) => {
      const i = (y * w + x) * 4;
      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = 255;
    };

    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) setPx(x, y, 235, 228, 215);
    }

    const centers = [
      { cx: 48, cy: 64 },
      { cx: 132, cy: 64 },
      { cx: 48, cy: 164 },
      { cx: 132, cy: 164 },
    ];
    const radius = 30;
    for (const { cx, cy } of centers) {
      for (let y = cy - radius; y <= cy + radius; y += 1) {
        for (let x = cx - radius; x <= cx + radius; x += 1) {
          if ((x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2) {
            setPx(x, y, 40 + ((x * 21) % 170), 60 + ((y * 19) % 150), 90 + (((x + y) * 11) % 130));
          }
        }
      }
    }

    const sampleEllipse = {
      x: (centers[0].cx - radius) / w,
      y: (centers[0].cy - radius) / h,
      width: (radius * 2) / w,
      height: (radius * 2) / h,
    };
    const res = detectSlotsFromSampleRegion(rgba, w, h, sampleEllipse, {
      shapeHint: 'ellipse',
    });
    expect(res.detectedSlots).toHaveLength(4);
    for (const slot of res.detectedSlots) {
      expect(slot.shape).toBe('ellipse');
    }
  });
});

describe('frame picker usage ranking & search', () => {
  it('returns top 5 most-used/recent frames by default and filters all frames on search query', () => {
    const makeFrame = (id: string, name: string, widthMm = 100, slotCount = 6): PhotoboothFrame => ({
      id,
      name,
      slotPreset: 'custom-grid',
      slotCount,
      widthMm,
      heightMm: 150,
      backgroundColor: '#FFFFFF',
      textColor: '#1E293B',
    });

    const frames = [
      makeFrame('f1', 'Classic White', 100, 6),
      makeFrame('f2', 'Pink Bow', 84, 3),
      makeFrame('f3', 'Vintage Ribbon', 100, 4),
      makeFrame('f4', 'Retro Film', 100, 6),
      makeFrame('f5', 'Pastel Blossom', 84, 6),
      makeFrame('f6', 'Graduation Blue', 100, 6),
      makeFrame('f7', 'Wedding Minimal', 84, 3),
    ];

    let usage = recordFrameUsage('f6', {}, 100);
    usage = recordFrameUsage('f6', usage, 200);
    usage = recordFrameUsage('f6', usage, 300);
    usage = recordFrameUsage('f4', usage, 250);
    usage = recordFrameUsage('f4', usage, 350);
    usage = recordFrameUsage('f2', usage, 500);
    usage = recordFrameUsage('f7', usage, 400);
    usage = recordFrameUsage('f3', usage, 150);

    // Top 5 khi không tìm kiếm: f6 (3 lần), f4 (2 lần), f2 (1 lần, ts 500), f7 (1 lần, ts 400), f3 (1 lần, ts 150)
    const top5 = selectFramesForPicker(frames, {
      usageMap: usage,
      limit: 5,
    });
    expect(top5.map((f) => f.id)).toEqual(['f6', 'f4', 'f2', 'f7', 'f3']);

    // Nếu frame đang chọn là f1 (chưa nằm trong top 5), vẫn giữ hiển thị trong 5 mục để không bị mất dấu
    const top5WithActive = selectFramesForPicker(frames, {
      usageMap: usage,
      selectedFrameId: 'f1',
      limit: 5,
    });
    expect(top5WithActive).toHaveLength(5);
    expect(top5WithActive.some((f) => f.id === 'f1')).toBe(true);

    // Tìm kiếm theo tên hoặc kích thước phải tìm xuyên suốt toàn bộ danh sách
    const bySize = selectFramesForPicker(frames, {
      query: '84',
      usageMap: usage,
      limit: 5,
    });
    expect(bySize.map((f) => f.id)).toEqual(['f2', 'f7', 'f5']);

    const byName = selectFramesForPicker(frames, {
      query: 'classic',
      usageMap: usage,
      limit: 5,
    });
    expect(byName.map((f) => f.id)).toEqual(['f1']);
  });
});
