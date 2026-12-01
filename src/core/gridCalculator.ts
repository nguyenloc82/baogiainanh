import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  DEFAULT_GUTTER_MM,
  DEFAULT_SAFE_MARGIN_MM,
  PRINT_DPI,
} from '../config/presets';
import type { GridCell, GridConfig, GridLayout } from '../types';

const MM_PER_INCH = 25.4;
const EPSILON = 1e-6;

/** Quy đổi milimet sang pixel ở DPI chỉ định (mặc định 300 DPI) */
export function mmToPx(mm: number, dpi: number = PRINT_DPI): number {
  return (mm / MM_PER_INCH) * dpi;
}

/** Quy đổi pixel sang milimet ở DPI chỉ định */
export function pxToMm(px: number, dpi: number = PRINT_DPI): number {
  return (px / dpi) * MM_PER_INCH;
}

function fitAxis(availableMm: number, itemMm: number, gutterMm: number): number {
  if (itemMm <= 0 || availableMm + EPSILON < itemMm) {
    return 0;
  }
  return Math.max(0, Math.floor((availableMm + gutterMm + EPSILON) / (itemMm + gutterMm)));
}

function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function buildGridCellsBlock(params: {
  cols: number;
  rows: number;
  cellWidthMm: number;
  cellHeightMm: number;
  gutterMm: number;
  originXMm: number;
  originYMm: number;
  rotated: boolean;
  startIndex?: number;
}): GridCell[] {
  const {
    cols,
    rows,
    cellWidthMm,
    cellHeightMm,
    gutterMm,
    originXMm,
    originYMm,
    rotated,
    startIndex = 0,
  } = params;
  const cells: GridCell[] = [];
  let idx = startIndex;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      cells.push({
        index: idx,
        row,
        col,
        xMm: roundMm(originXMm + col * (cellWidthMm + gutterMm)),
        yMm: roundMm(originYMm + row * (cellHeightMm + gutterMm)),
        widthMm: cellWidthMm,
        heightMm: cellHeightMm,
        rotated,
      });
      idx += 1;
    }
  }
  return cells;
}

function findBestMixedPhotoboothPacking(params: {
  rawW: number;
  rawH: number;
  safeMarginMm: number;
  gutterMm: number;
  printableWidthMm: number;
  printableHeightMm: number;
}): {
  cells: GridCell[];
  cols: number;
  rows: number;
  rotated: boolean;
  isMixedOrientation: boolean;
  gridWidthMm: number;
  gridHeightMm: number;
} | null {
  const {
    rawW,
    rawH,
    safeMarginMm,
    gutterMm,
    printableWidthMm,
    printableHeightMm,
  } = params;

  const colsNormal = fitAxis(printableWidthMm, rawW, gutterMm);
  const rowsNormal = fitAxis(printableHeightMm, rawH, gutterMm);
  const colsRot = fitAxis(printableWidthMm, rawH, gutterMm);
  const rowsRot = fitAxis(printableHeightMm, rawW, gutterMm);

  interface Candidate {
    cells: GridCell[];
    cols: number;
    rows: number;
    rotated: boolean;
    isMixed: boolean;
    usedH: number;
  }
  const candidates: Candidate[] = [];

  const pushUniform = (
    c: number,
    r: number,
    cw: number,
    ch: number,
    rot: boolean
  ) => {
    if (c <= 0 || r <= 0) return;
    const gw = c * cw + (c - 1) * gutterMm;
    const gh = r * ch + (r - 1) * gutterMm;
    // Dồn sát lên đầu giấy để giữ phần giấy dư phía dưới liền mạch
    const ox = roundMm(safeMarginMm + (printableWidthMm - gw) / 2);
    const oy = roundMm(safeMarginMm);
    candidates.push({
      cells: buildGridCellsBlock({
        cols: c,
        rows: r,
        cellWidthMm: cw,
        cellHeightMm: ch,
        gutterMm,
        originXMm: ox,
        originYMm: oy,
        rotated: rot,
      }),
      cols: c,
      rows: r,
      rotated: rot,
      isMixed: false,
      usedH: gh,
    });
  };

  pushUniform(colsNormal, rowsNormal, rawW, rawH, false);
  pushUniform(colsRot, rowsRot, rawH, rawW, true);

  // Thử tách dải ngang trên (dồn đầu giấy) + dải ngang dưới xoay 90 độ
  const tryHorizontalSplit = (
    topW: number,
    topH: number,
    topRot: boolean,
    botW: number,
    botH: number,
    botRot: boolean
  ) => {
    const topCols = fitAxis(printableWidthMm, topW, gutterMm);
    const maxTopRows = fitAxis(printableHeightMm, topH, gutterMm);
    if (topCols <= 0 || maxTopRows <= 0) return;

    for (let r1 = 1; r1 <= maxTopRows; r1 += 1) {
      const usedH1 = r1 * topH + (r1 - 1) * gutterMm;
      const remH = printableHeightMm - usedH1 - gutterMm;
      const botCols = fitAxis(printableWidthMm, botW, gutterMm);
      const botRows = fitAxis(remH, botH, gutterMm);
      if (botCols <= 0 || botRows <= 0) continue;

      const topCells = buildGridCellsBlock({
        cols: topCols,
        rows: r1,
        cellWidthMm: topW,
        cellHeightMm: topH,
        gutterMm,
        originXMm: safeMarginMm,
        originYMm: safeMarginMm,
        rotated: topRot,
      });
      const botCells = buildGridCellsBlock({
        cols: botCols,
        rows: botRows,
        cellWidthMm: botW,
        cellHeightMm: botH,
        gutterMm,
        originXMm: safeMarginMm,
        originYMm: roundMm(safeMarginMm + usedH1 + gutterMm),
        rotated: botRot,
        startIndex: topCells.length,
      });
      const usedH = usedH1 + gutterMm + botRows * botH + (botRows - 1) * gutterMm;
      candidates.push({
        cells: [...topCells, ...botCells],
        cols: Math.max(topCols, botCols),
        rows: r1 + botRows,
        rotated: topRot,
        isMixed: topRot !== botRot,
        usedH,
      });
    }
  };

  // Thử tách dải dọc trái + dải dọc phải xoay 90 độ
  const tryVerticalSplit = (
    leftW: number,
    leftH: number,
    leftRot: boolean,
    rightW: number,
    rightH: number,
    rightRot: boolean
  ) => {
    const maxLeftCols = fitAxis(printableWidthMm, leftW, gutterMm);
    const leftRows = fitAxis(printableHeightMm, leftH, gutterMm);
    if (maxLeftCols <= 0 || leftRows <= 0) return;

    for (let c1 = 1; c1 <= maxLeftCols; c1 += 1) {
      const usedW1 = c1 * leftW + (c1 - 1) * gutterMm;
      const remW = printableWidthMm - usedW1 - gutterMm;
      const rightCols = fitAxis(remW, rightW, gutterMm);
      const rightRows = fitAxis(printableHeightMm, rightH, gutterMm);
      if (rightCols <= 0 || rightRows <= 0) continue;

      const leftCells = buildGridCellsBlock({
        cols: c1,
        rows: leftRows,
        cellWidthMm: leftW,
        cellHeightMm: leftH,
        gutterMm,
        originXMm: safeMarginMm,
        originYMm: safeMarginMm,
        rotated: leftRot,
      });
      const rightCells = buildGridCellsBlock({
        cols: rightCols,
        rows: rightRows,
        cellWidthMm: rightW,
        cellHeightMm: rightH,
        gutterMm,
        originXMm: roundMm(safeMarginMm + usedW1 + gutterMm),
        originYMm: safeMarginMm,
        rotated: rightRot,
        startIndex: leftCells.length,
      });
      const h1 = leftRows * leftH + (leftRows - 1) * gutterMm;
      const h2 = rightRows * rightH + (rightRows - 1) * gutterMm;
      candidates.push({
        cells: [...leftCells, ...rightCells],
        cols: c1 + rightCols,
        rows: Math.max(leftRows, rightRows),
        rotated: leftRot,
        isMixed: leftRot !== rightRot,
        usedH: Math.max(h1, h2),
      });
    }
  };

  if (Math.abs(rawW - rawH) > EPSILON) {
    tryHorizontalSplit(rawW, rawH, false, rawH, rawW, true);
    tryHorizontalSplit(rawH, rawW, true, rawW, rawH, false);
    tryVerticalSplit(rawW, rawH, false, rawH, rawW, true);
    tryVerticalSplit(rawH, rawW, true, rawW, rawH, false);
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (b.cells.length !== a.cells.length) return b.cells.length - a.cells.length;
    // Cùng số lượng thì ưu tiên phương án đồng hướng dễ cắt, rồi ưu tiên dồn gọn ít chiều cao
    if (a.isMixed !== b.isMixed) return a.isMixed ? 1 : -1;
    return a.usedH - b.usedH;
  });

  const best = candidates[0];
  const minX = Math.min(...best.cells.map((c) => c.xMm));
  const maxX = Math.max(...best.cells.map((c) => c.xMm + c.widthMm));
  const minY = Math.min(...best.cells.map((c) => c.yMm));
  const maxY = Math.max(...best.cells.map((c) => c.yMm + c.heightMm));

  return {
    cells: best.cells,
    cols: best.cols,
    rows: best.rows,
    rotated: best.rotated,
    isMixedOrientation: best.isMixed,
    gridWidthMm: roundMm(maxX - minX),
    gridHeightMm: roundMm(maxY - minY),
  };
}

/**
 * Tính toán lưới ảnh tối ưu trên tờ A4 (210 x 297 mm) với lề an toàn Epson L8050.
 * Tự động thử xoay 90° (hoặc ghép xen kẽ dọc + ngang khi allowMixedOrientation = true) để chọn phương án xếp được nhiều ảnh nhất.
 */
export function calculateGridLayout(config: Partial<GridConfig> & {
  photoWidthMm: number;
  photoHeightMm: number;
}): GridLayout {
  const safeMarginMm = Math.max(0, config.safeMarginMm ?? DEFAULT_SAFE_MARGIN_MM);
  const gutterMm = Math.max(0, config.gutterMm ?? DEFAULT_GUTTER_MM);
  const orientation = config.orientation ?? 'auto';
  const layoutMode = config.layoutMode ?? 'center-grid';

  const rawW = Math.max(1, config.photoWidthMm);
  const rawH = Math.max(1, config.photoHeightMm);

  const printableWidthMm = Math.max(0, A4_WIDTH_MM - safeMarginMm * 2);
  const printableHeightMm = Math.max(0, A4_HEIGHT_MM - safeMarginMm * 2);

  if (config.allowMixedOrientation && orientation === 'auto') {
    const packed = findBestMixedPhotoboothPacking({
      rawW,
      rawH,
      safeMarginMm,
      gutterMm,
      printableWidthMm,
      printableHeightMm,
    });
    if (packed) {
      const firstCell = packed.cells[0];
      const printableArea = printableWidthMm * printableHeightMm;
      const usedArea = packed.cells.length * rawW * rawH;
      return {
        sheetWidthMm: A4_WIDTH_MM,
        sheetHeightMm: A4_HEIGHT_MM,
        printableWidthMm: roundMm(printableWidthMm),
        printableHeightMm: roundMm(printableHeightMm),
        safeMarginMm,
        gutterMm,
        layoutMode: 'center-grid',
        cols: packed.cols,
        rows: packed.rows,
        perSheet: packed.cells.length,
        cellWidthMm: firstCell.widthMm,
        cellHeightMm: firstCell.heightMm,
        slotWidthMm: firstCell.widthMm,
        slotHeightMm: firstCell.heightMm,
        rotated: packed.rotated,
        isMixedOrientation: packed.isMixedOrientation,
        gridWidthMm: packed.gridWidthMm,
        gridHeightMm: packed.gridHeightMm,
        originXMm: roundMm(firstCell.xMm),
        originYMm: roundMm(firstCell.yMm),
        cells: packed.cells,
        areaEfficiencyPct:
          printableArea > 0 ? Math.round((usedArea / printableArea) * 1000) / 10 : 0,
      };
    }
  }

  // Phương án 1: giữ nguyên chiều (rawW x rawH)
  const colsNormal = fitAxis(printableWidthMm, rawW, gutterMm);
  const rowsNormal = fitAxis(printableHeightMm, rawH, gutterMm);
  const countNormal = colsNormal * rowsNormal;

  // Phương án 2: xoay 90 độ (rawH x rawW)
  const colsRotated = fitAxis(printableWidthMm, rawH, gutterMm);
  const rowsRotated = fitAxis(printableHeightMm, rawW, gutterMm);
  const countRotated = colsRotated * rowsRotated;

  let useRotated = false;
  if (orientation === 'auto') {
    useRotated = countRotated > countNormal;
  } else if (orientation === 'landscape') {
    // Khổ ngang: cạnh rộng nằm ngang (cellWidth >= cellHeight)
    useRotated = rawW < rawH;
  } else if (orientation === 'portrait') {
    // Khổ dọc: cạnh cao nằm dọc (cellHeight >= cellWidth)
    useRotated = rawW > rawH;
  }

  const rawCols = useRotated ? colsRotated : colsNormal;
  const rawRows = useRotated ? rowsRotated : rowsNormal;
  const perSheet = rawCols * rawRows;
  const cols = perSheet > 0 ? rawCols : 0;
  const rows = perSheet > 0 ? rawRows : 0;
  const cellWidthMm = useRotated ? rawH : rawW;
  const cellHeightMm = useRotated ? rawW : rawH;

  const slotWidthMm =
    layoutMode === 'equal-cells' && cols > 0
      ? roundMm(printableWidthMm / cols)
      : cellWidthMm;
  const slotHeightMm =
    layoutMode === 'equal-cells' && rows > 0
      ? roundMm(printableHeightMm / rows)
      : cellHeightMm;

  const gridWidthMm =
    cols > 0
      ? layoutMode === 'equal-cells'
        ? roundMm(printableWidthMm)
        : roundMm(cols * cellWidthMm + (cols - 1) * gutterMm)
      : 0;
  const gridHeightMm =
    rows > 0
      ? layoutMode === 'equal-cells'
        ? roundMm(printableHeightMm)
        : roundMm(rows * cellHeightMm + (rows - 1) * gutterMm)
      : 0;

  // Căn giữa khối lưới trên tờ A4 (hoặc lề an toàn khi equal-cells)
  const originXMm =
    layoutMode === 'equal-cells'
      ? roundMm(safeMarginMm)
      : roundMm((A4_WIDTH_MM - gridWidthMm) / 2);
  const originYMm =
    layoutMode === 'equal-cells'
      ? roundMm(safeMarginMm)
      : roundMm((A4_HEIGHT_MM - gridHeightMm) / 2);

  const cells: GridCell[] = [];
  let index = 0;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const xMm =
        layoutMode === 'equal-cells'
          ? roundMm(
              safeMarginMm +
                col * slotWidthMm +
                (slotWidthMm - cellWidthMm) / 2
            )
          : roundMm(originXMm + col * (cellWidthMm + gutterMm));
      const yMm =
        layoutMode === 'equal-cells'
          ? roundMm(
              safeMarginMm +
                row * slotHeightMm +
                (slotHeightMm - cellHeightMm) / 2
            )
          : roundMm(originYMm + row * (cellHeightMm + gutterMm));

      cells.push({
        index,
        row,
        col,
        xMm,
        yMm,
        widthMm: cellWidthMm,
        heightMm: cellHeightMm,
      });
      index += 1;
    }
  }

  const printableArea = printableWidthMm * printableHeightMm;
  const usedArea = perSheet * cellWidthMm * cellHeightMm;
  const areaEfficiencyPct =
    printableArea > 0 ? Math.round((usedArea / printableArea) * 1000) / 10 : 0;

  return {
    sheetWidthMm: A4_WIDTH_MM,
    sheetHeightMm: A4_HEIGHT_MM,
    printableWidthMm: roundMm(printableWidthMm),
    printableHeightMm: roundMm(printableHeightMm),
    safeMarginMm,
    gutterMm,
    layoutMode,
    cols,
    rows,
    perSheet,
    cellWidthMm,
    cellHeightMm,
    slotWidthMm,
    slotHeightMm,
    rotated: useRotated,
    gridWidthMm,
    gridHeightMm,
    originXMm,
    originYMm,
    cells,
    areaEfficiencyPct,
  };
}
