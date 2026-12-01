import {
  CUT_LINE_COLOR,
  CUT_LINE_WIDTH_PX_300DPI,
} from '../config/presets';
import type { CutLineSegment, CutLineSpec, GridLayout } from '../types';
import { mmToPx } from './gridCalculator';

const DEDUPE_TOLERANCE_MM = 0.01;

function dedupeSorted(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const result: number[] = [];
  for (const val of sorted) {
    if (
      result.length === 0 ||
      Math.abs(val - result[result.length - 1]) > DEDUPE_TOLERANCE_MM
    ) {
      result.push(Math.round(val * 1000) / 1000);
    }
  }
  return result;
}

/**
 * Tạo đặc tả đường line kép chạm 4 mép tờ A4.
 * Với mỗi cột/hàng, vẽ 2 mép cắt (đầu ô và cuối ô), tạo thành cặp đường line kép
 * song song qua các khe hở (gutter) và chạy thẳng tắp chạm tới 4 mép tờ A4.
 */
export function buildCutLines(
  layout: GridLayout,
  options?: {
    color?: string;
    lineWidthPx300Dpi?: number;
  }
): CutLineSpec {
  const color = options?.color ?? CUT_LINE_COLOR;
  const lineWidthPx300Dpi =
    options?.lineWidthPx300Dpi ?? CUT_LINE_WIDTH_PX_300DPI;

  if (layout.perSheet === 0) {
    return {
      verticalPositionsMm: [],
      horizontalPositionsMm: [],
      segments: [],
      color,
      lineWidthPx300Dpi,
    };
  }

  const rawVerticals: number[] = [];
  const rawHorizontals: number[] = [];
  for (const cell of layout.cells) {
    rawVerticals.push(cell.xMm, cell.xMm + cell.widthMm);
    rawHorizontals.push(cell.yMm, cell.yMm + cell.heightMm);
  }

  const verticalPositionsMm = dedupeSorted(rawVerticals);
  const horizontalPositionsMm = dedupeSorted(rawHorizontals);

  const segments: CutLineSegment[] = [
    ...verticalPositionsMm.map((pos, idx): CutLineSegment => ({
      orientation: 'vertical',
      positionMm: pos,
      startMm: 0,
      endMm: layout.sheetHeightMm,
      role: idx % 2 === 0 ? 'cell-start' : 'cell-end',
    })),
    ...horizontalPositionsMm.map((pos, idx): CutLineSegment => ({
      orientation: 'horizontal',
      positionMm: pos,
      startMm: 0,
      endMm: layout.sheetWidthMm,
      role: idx % 2 === 0 ? 'cell-start' : 'cell-end',
    })),
  ];

  return {
    verticalPositionsMm,
    horizontalPositionsMm,
    segments,
    color,
    lineWidthPx300Dpi,
  };
}

export interface RenderLinesOptions {
  /** Số pixel bề rộng canvas đích (ví dụ 2480 cho 300 DPI, hoặc kích thước preview) */
  canvasWidthPx: number;
  /** Số pixel chiều cao canvas đích (ví dụ 3508 cho 300 DPI) */
  canvasHeightPx: number;
  /**
   * Khi bật true (dùng cho chế độ xem trước khi chưa có ảnh đè lên),
   * đường cắt chỉ hiển thị ở vùng lề & khe hở ngoài các ô ảnh để không cắt ngang qua ô xem trước.
   * Khi xuất PDF, các ô ảnh đục sẽ phủ lên phần bên trong nên kết quả giống hệt nhau.
   */
  skipCellInteriors?: boolean;
  /** Độ dày tối thiểu (px) trên màn hình preview để mắt thường nhìn rõ nét mảnh */
  minPreviewLineWidthPx?: number;
}

/**
 * Vẽ hệ thống đường line kép chạm 4 mép tờ A4 lên HTML5 Canvas (hỗ trợ cả 300 DPI lẫn preview).
 */
export function renderCutLinesToCanvas(
  ctx: CanvasRenderingContext2D,
  layout: GridLayout,
  spec: CutLineSpec,
  options: RenderLinesOptions
): void {
  if (spec.segments.length === 0) return;

  const scaleX = options.canvasWidthPx / layout.sheetWidthMm;
  const scaleY = options.canvasHeightPx / layout.sheetHeightMm;
  const dpiScale = options.canvasWidthPx / mmToPx(layout.sheetWidthMm);
  const rawLineWidth = spec.lineWidthPx300Dpi * dpiScale;
  const lineWidth = Math.max(
    options.minPreviewLineWidthPx ?? 0.5,
    rawLineWidth
  );

  ctx.save();

  if (options.skipCellInteriors && layout.cells.length > 0) {
    // Tạo vùng clip gồm toàn bộ tờ A4 trừ phần ruột các ô ảnh (even-odd rule)
    ctx.beginPath();
    ctx.rect(0, 0, options.canvasWidthPx, options.canvasHeightPx);
    for (const cell of layout.cells) {
      const cw = cell.widthMm * scaleX;
      const ch = cell.heightMm * scaleY;
      // Thu hẹp vùng loại trừ 0.5px để giữ nét viền ngoài 1px sắc nét mà ruột ô vẫn sạch hoàn toàn
      const inset = cw > 2 && ch > 2 ? 0.5 : 0;
      ctx.rect(
        cell.xMm * scaleX + inset,
        cell.yMm * scaleY + inset,
        cw - inset * 2,
        ch - inset * 2
      );
    }
    ctx.clip('evenodd');
  }

  ctx.strokeStyle = spec.color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'butt';

  ctx.beginPath();
  for (const seg of spec.segments) {
    if (seg.orientation === 'vertical') {
      // Căn tọa độ theo nửa pixel khi lineWidth ~ 1px để đường line sắc nét không bị mờ anti-alias
      const x =
        lineWidth <= 1.5
          ? Math.round(seg.positionMm * scaleX) + 0.5
          : seg.positionMm * scaleX;
      ctx.moveTo(x, seg.startMm * scaleY);
      ctx.lineTo(x, seg.endMm * scaleY);
    } else {
      const y =
        lineWidth <= 1.5
          ? Math.round(seg.positionMm * scaleY) + 0.5
          : seg.positionMm * scaleY;
      ctx.moveTo(seg.startMm * scaleX, y);
      ctx.lineTo(seg.endMm * scaleX, y);
    }
  }
  ctx.stroke();
  ctx.restore();
}
