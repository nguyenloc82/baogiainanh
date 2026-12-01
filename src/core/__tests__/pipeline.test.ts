import { describe, expect, it } from 'vitest';
import { MATERIAL_MAP } from '../../config/materials';
import {
  alignAndDistributeSlots,
  buildGridSlots,
  buildGridSlotsFromMm,
  DEFAULT_SLOT_AREA,
  inspectSlotsSpacing,
} from '../../config/photoboothFrames';
import type { PhotoItem, PhotoboothFrame } from '../../types';
import { detectPresetFromPath } from '../fileLoader';
import { calculateGridLayout } from '../gridCalculator';
import { assessPhotoDpi } from '../imageEnhancer';
import {
  getFrameSlots,
  getPhotoboothSlotRects,
  getStandardFrameInnerSlot,
  mapSlotNormToCellMm,
  paginatePhotoboothCards,
  punchSlotWindowsInRgba,
  resolveStandardCellFrame,
} from '../photoboothRenderer';
import { calculateQuote } from '../pricingEngine';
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
});
