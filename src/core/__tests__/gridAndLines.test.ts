import { describe, expect, it } from 'vitest';
import { A4_HEIGHT_MM, A4_HEIGHT_PX, A4_WIDTH_MM, A4_WIDTH_PX } from '../../config/presets';
import { calculateGridLayout, mmToPx, pxToMm } from '../gridCalculator';
import { buildCutLines } from '../lineRenderer';

describe('gridCalculator', () => {
  it('converts A4 dimensions accurately at 300 DPI', () => {
    expect(Math.round(mmToPx(A4_WIDTH_MM))).toBe(A4_WIDTH_PX);
    expect(Math.round(mmToPx(A4_HEIGHT_MM))).toBe(A4_HEIGHT_PX);
    expect(pxToMm(A4_WIDTH_PX)).toBeCloseTo(A4_WIDTH_MM, 1);
  });

  it('maximizes 60x90mm photos on A4 printable area 200x287mm with 3mm gutter', () => {
    const layout = calculateGridLayout({
      photoWidthMm: 60,
      photoHeightMm: 90,
      gutterMm: 3,
      safeMarginMm: 5,
      orientation: 'auto',
    });

    expect(layout.cols).toBe(3);
    expect(layout.rows).toBe(3);
    expect(layout.perSheet).toBe(9);
    expect(layout.rotated).toBe(false);
    // 3*60 + 2*3 = 186mm -> centered on 210mm => originX = 12mm
    expect(layout.gridWidthMm).toBe(186);
    expect(layout.originXMm).toBe(12);
    // 3*90 + 2*3 = 276mm -> centered on 297mm => originY = 10.5mm
    expect(layout.gridHeightMm).toBe(276);
    expect(layout.originYMm).toBe(10.5);
  });

  it('auto-rotates 90x60mm input to 60x90mm to fit 9 instead of 8 photos', () => {
    const layout = calculateGridLayout({
      photoWidthMm: 90,
      photoHeightMm: 60,
      gutterMm: 3,
      safeMarginMm: 5,
      orientation: 'auto',
    });

    expect(layout.rotated).toBe(true);
    expect(layout.cols).toBe(3);
    expect(layout.rows).toBe(3);
    expect(layout.perSheet).toBe(9);
    expect(layout.cellWidthMm).toBe(60);
    expect(layout.cellHeightMm).toBe(90);
  });

  it('respects forced landscape orientation when requested', () => {
    const layout = calculateGridLayout({
      photoWidthMm: 60,
      photoHeightMm: 90,
      gutterMm: 3,
      safeMarginMm: 5,
      orientation: 'landscape',
    });

    expect(layout.rotated).toBe(true);
    expect(layout.cols).toBe(2);
    expect(layout.rows).toBe(4);
    expect(layout.perSheet).toBe(8);
  });

  it('fits 100x150mm (10x15cm) with 3mm gutter by rotating to 2 photos', () => {
    const layout = calculateGridLayout({
      photoWidthMm: 100,
      photoHeightMm: 150,
      gutterMm: 3,
      safeMarginMm: 5,
      orientation: 'auto',
    });

    expect(layout.rotated).toBe(true);
    expect(layout.cols).toBe(1);
    expect(layout.rows).toBe(2);
    expect(layout.perSheet).toBe(2);
  });

  it('returns 0 cells when photo exceeds printable area', () => {
    const tooWideLandscape = calculateGridLayout({
      photoWidthMm: 205,
      photoHeightMm: 100,
      gutterMm: 3,
      safeMarginMm: 5,
      orientation: 'landscape',
    });

    expect(tooWideLandscape.perSheet).toBe(0);
    expect(tooWideLandscape.cols).toBe(0);
    expect(tooWideLandscape.rows).toBe(0);
    expect(tooWideLandscape.cells).toHaveLength(0);

    const exceedsBothAxes = calculateGridLayout({
      photoWidthMm: 290,
      photoHeightMm: 210,
      gutterMm: 3,
      safeMarginMm: 5,
      orientation: 'auto',
    });

    expect(exceedsBothAxes.perSheet).toBe(0);
    expect(exceedsBothAxes.cells).toHaveLength(0);
  });

  it('centers each cell inside evenly divided printable slots in equal-cells mode', () => {
    const layout = calculateGridLayout({
      photoWidthMm: 60,
      photoHeightMm: 90,
      gutterMm: 3,
      safeMarginMm: 5,
      orientation: 'auto',
      layoutMode: 'equal-cells',
    });

    expect(layout.layoutMode).toBe('equal-cells');
    expect(layout.cols).toBe(3);
    expect(layout.rows).toBe(3);
    expect(layout.slotWidthMm).toBeCloseTo(200 / 3, 2);
    expect(layout.slotHeightMm).toBeCloseTo(287 / 3, 2);

    // Cell #0 centered inside [5, 5 + 66.667] => x = 5 + (66.667 - 60)/2 = 8.333mm
    expect(layout.cells[0].xMm).toBeCloseTo(8.333, 2);
    // Cell #1 centered inside [71.667, 138.333] => x = 75mm
    expect(layout.cells[1].xMm).toBeCloseTo(75, 2);
    // Cell #2 centered inside [138.333, 205] => x = 141.667mm
    expect(layout.cells[2].xMm).toBeCloseTo(141.667, 2);

    const spec = buildCutLines(layout);
    expect(spec.verticalPositionsMm).toHaveLength(6);
    expect(spec.verticalPositionsMm[0]).toBeCloseTo(8.333, 2);
    expect(spec.verticalPositionsMm[5]).toBeCloseTo(201.667, 2);
  });
});

describe('lineRenderer buildCutLines', () => {
  it('generates double edge-to-edge cut lines across gutters', () => {
    const layout = calculateGridLayout({
      photoWidthMm: 60,
      photoHeightMm: 90,
      gutterMm: 3,
      safeMarginMm: 5,
      orientation: 'auto',
    });

    const spec = buildCutLines(layout);
    // 3 cols -> 6 vertical lines (start & end of each col)
    expect(spec.verticalPositionsMm).toEqual([12, 72, 75, 135, 138, 198]);
    // 3 rows -> 6 horizontal lines
    expect(spec.horizontalPositionsMm).toEqual([10.5, 100.5, 103.5, 193.5, 196.5, 286.5]);

    for (const seg of spec.segments) {
      expect(seg.startMm).toBe(0);
      if (seg.orientation === 'vertical') {
        expect(seg.endMm).toBe(A4_HEIGHT_MM);
      } else {
        expect(seg.endMm).toBe(A4_WIDTH_MM);
      }
    }
  });

  it('deduplicates coincident lines when gutter is 0mm', () => {
    const layout = calculateGridLayout({
      photoWidthMm: 60,
      photoHeightMm: 90,
      gutterMm: 0,
      safeMarginMm: 5,
      orientation: 'auto',
    });

    const spec = buildCutLines(layout);
    // 3 cols touching -> 4 unique vertical boundaries
    expect(spec.verticalPositionsMm).toHaveLength(4);
    expect(spec.horizontalPositionsMm).toHaveLength(4);
  });
});
