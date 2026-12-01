import type {
  GridLayout,
  PhotoFitMode,
  PhotoItem,
  SheetLayout,
  SheetPlacement,
} from '../types';
import { clampNumber } from './imageUtils';

/**
 * Chia danh sách ảnh (nhân theo số bản copies) thành từng trang A4 nối tiếp nhau.
 */
export function paginatePhotosToSheets(
  photos: PhotoItem[],
  grid: GridLayout
): SheetLayout[] {
  if (grid.perSheet <= 0 || photos.length === 0) {
    return [];
  }

  const expanded: { photo: PhotoItem; copyIndex: number; globalIndex: number }[] =
    [];
  let globalIndex = 0;

  for (const photo of photos) {
    const copies = Math.max(1, Math.floor(photo.copies || 1));
    for (let c = 0; c < copies; c += 1) {
      expanded.push({ photo, copyIndex: c, globalIndex });
      globalIndex += 1;
    }
  }

  const totalSheets = Math.ceil(expanded.length / grid.perSheet);
  const sheets: SheetLayout[] = [];

  for (let sheetIndex = 0; sheetIndex < totalSheets; sheetIndex += 1) {
    const start = sheetIndex * grid.perSheet;
    const slice = expanded.slice(start, start + grid.perSheet);
    const placements: SheetPlacement[] = slice.map((item, idx) => ({
      cell: grid.cells[idx],
      photo: item.photo,
      copyIndex: item.copyIndex,
      globalIndex: item.globalIndex,
    }));

    sheets.push({
      sheetIndex,
      totalSheets,
      grid,
      placements,
    });
  }

  return sheets;
}

export interface DrawCellRectPx {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DrawCroppedOptions {
  fitMode?: PhotoFitMode;
  innerPaddingPx?: number;
}

/**
 * Vẽ một ảnh vào khung ô trên canvas với chế độ cover (tràn khít ô) hoặc contain (căn giữa đủ ảnh),
 * hỗ trợ chừa viền trắng bên trong ô + pan/zoom/xoay.
 * Dùng chung cho cả màn hình xem trước và xuất PDF 300 DPI để khớp 100% vị trí cắt.
 */
export function drawCroppedImageToCanvas(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  img: CanvasImageSource & {
    naturalWidth?: number;
    naturalHeight?: number;
    width: number;
    height: number;
  },
  cellRect: DrawCellRectPx,
  photo: Pick<PhotoItem, 'panX' | 'panY' | 'zoom' | 'rotationDeg'>,
  gridRotated: boolean,
  options?: DrawCroppedOptions
): void {
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  if (imgW <= 0 || imgH <= 0 || cellRect.width <= 0 || cellRect.height <= 0) {
    return;
  }

  const fitMode: PhotoFitMode = options?.fitMode ?? 'cover';
  const maxPad = Math.max(0, Math.min(cellRect.width, cellRect.height) / 2 - 2);
  const pad = clampNumber(options?.innerPaddingPx ?? 0, 0, maxPad, 0);

  const boxX = cellRect.x + pad;
  const boxY = cellRect.y + pad;
  const boxW = cellRect.width - pad * 2;
  const boxH = cellRect.height - pad * 2;
  if (boxW <= 0 || boxH <= 0) return;

  const totalRotationDeg = ((gridRotated ? 90 : 0) + photo.rotationDeg) % 360;
  const rad = (totalRotationDeg * Math.PI) / 180;

  // Khi xoay 90 hoặc 270 độ, vùng vẽ trước khi xoay có kích thước (boxH, boxW)
  const swapAxes = totalRotationDeg === 90 || totalRotationDeg === 270;
  const targetW = swapAxes ? boxH : boxW;
  const targetH = swapAxes ? boxW : boxH;

  const zoom = Math.max(1, photo.zoom || 1);
  const baseScale =
    fitMode === 'contain'
      ? Math.min(targetW / imgW, targetH / imgH)
      : Math.max(targetW / imgW, targetH / imgH);
  const drawScale = baseScale * zoom;
  const drawW = imgW * drawScale;
  const drawH = imgH * drawScale;

  // Giới hạn trượt panX/panY (trong contain khi ảnh nhỏ hơn khung vẫn cho phép nhích nhẹ nếu zoom > 1)
  const maxOffsetX =
    fitMode === 'contain'
      ? Math.abs(drawW - targetW) / 2
      : Math.max(0, (drawW - targetW) / 2);
  const maxOffsetY =
    fitMode === 'contain'
      ? Math.abs(drawH - targetH) / 2
      : Math.max(0, (drawH - targetH) / 2);
  const clampedPanX = clampNumber(photo.panX || 0, -1, 1, 0);
  const clampedPanY = clampNumber(photo.panY || 0, -1, 1, 0);

  const offsetX = clampedPanX * maxOffsetX;
  const offsetY = clampedPanY * maxOffsetY;

  ctx.save();
  ctx.beginPath();
  ctx.rect(boxX, boxY, boxW, boxH);
  ctx.clip();

  // Di chuyển về tâm ô ảnh rồi xoay theo tổng góc xoay
  ctx.translate(boxX + boxW / 2, boxY + boxH / 2);
  if (totalRotationDeg !== 0) {
    ctx.rotate(rad);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.drawImage(
    img,
    -drawW / 2 + offsetX,
    -drawH / 2 + offsetY,
    drawW,
    drawH
  );
  ctx.restore();
}
