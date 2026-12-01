import { buildGridSlots, DEFAULT_SLOT_AREA } from '../config/photoboothFrames';
import { THEME_COLORS } from '../config/themeColors';
import type {
  GridCell,
  GridLayout,
  PhotoFitMode,
  PhotoItem,
  PhotoboothCardPlacement,
  PhotoboothFrame,
  PhotoboothSheetLayout,
  PhotoboothSlotPreset,
  PhotoboothSlotRect,
  PhotoboothSlotShape,
  StandardFrameAssignMode,
} from '../types';
import { clampNumber } from './imageUtils';
import { drawCroppedImageToCanvas, type DrawCellRectPx } from './sheetPaginator';

function resolveCornerRadius(w: number, h: number, borderRadius?: number): number {
  const ratio = clampNumber(borderRadius ?? 0.14, 0, 0.5, 0.14);
  return ratio * Math.min(w, h);
}

/**
 * Vẽ đường dẫn hình học trên Canvas 2D cho từng kiểu ô (vuông, bo góc, tròn/oval).
 */
function traceSlotShapePath(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  rect: { x: number; y: number; width: number; height: number },
  shape: PhotoboothSlotShape = 'rect',
  borderRadius?: number
): void {
  const { x, y, width: w, height: h } = rect;
  ctx.beginPath();
  if (shape === 'ellipse') {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }
  if (shape === 'rounded') {
    const r = resolveCornerRadius(w, h, borderRadius);
    if (r <= 0.5) {
      ctx.rect(x, y, w, h);
      return;
    }
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
    return;
  }
  ctx.rect(x, y, w, h);
}

/**
 * Kiểm tra điểm pixel (px, py) có nằm bên trong hình dáng của ô hay không.
 */
export function isPointInsideSlotShape(
  px: number,
  py: number,
  rect: { x: number; y: number; width: number; height: number },
  shape: PhotoboothSlotShape = 'rect',
  borderRadius?: number
): boolean {
  const { x, y, width: w, height: h } = rect;
  if (px < x || px > x + w || py < y || py > y + h) return false;
  if (shape === 'rect') return true;

  if (shape === 'ellipse') {
    const rx = Math.max(0.5, w / 2);
    const ry = Math.max(0.5, h / 2);
    const dx = (px - (x + rx)) / rx;
    const dy = (py - (y + ry)) / ry;
    return dx * dx + dy * dy <= 1.002;
  }

  const r = resolveCornerRadius(w, h, borderRadius);
  if (r <= 0.5) return true;
  const cx = px < x + r ? x + r : px > x + w - r ? x + w - r : px;
  const cy = py < y + r ? y + r : py > y + h - r ? y + h - r : py;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= r * r + 0.5;
}

/**
 * Style CSS bo viền tương ứng với hình dáng ô để hiển thị khung xem trước trên DOM.
 */
export function getSlotCssShapeStyle(
  shape: PhotoboothSlotShape = 'rect',
  borderRadius?: number
): {
  borderTopLeftRadius?: string;
  borderTopRightRadius?: string;
  borderBottomLeftRadius?: string;
  borderBottomRightRadius?: string;
} {
  if (shape === 'ellipse') {
    return {
      borderTopLeftRadius: '50%',
      borderTopRightRadius: '50%',
      borderBottomLeftRadius: '50%',
      borderBottomRightRadius: '50%',
    };
  }
  if (shape === 'rounded') {
    const pct = `${Math.round(Math.max(0, Math.min(0.5, borderRadius ?? 0.14)) * 100)}%`;
    return {
      borderTopLeftRadius: pct,
      borderTopRightRadius: pct,
      borderBottomLeftRadius: pct,
      borderBottomRightRadius: pct,
    };
  }
  return {};
}

/**
 * Quy đổi tọa độ chuẩn hóa của 1 ô trong Frame sang tọa độ mm trên tờ A4 (có xét xoay 90°).
 */
export function mapSlotNormToCellMm(
  slot: PhotoboothSlotRect,
  cell: GridCell,
  gridRotated: boolean
): { xMm: number; yMm: number; widthMm: number; heightMm: number } {
  if (!gridRotated) {
    return {
      xMm: cell.xMm + slot.x * cell.widthMm,
      yMm: cell.yMm + slot.y * cell.heightMm,
      widthMm: slot.width * cell.widthMm,
      heightMm: slot.height * cell.heightMm,
    };
  }

  return {
    xMm: cell.xMm + (1 - (slot.y + slot.height)) * cell.widthMm,
    yMm: cell.yMm + slot.x * cell.heightMm,
    widthMm: slot.height * cell.widthMm,
    heightMm: slot.width * cell.heightMm,
  };
}

/**
 * Trả về danh sách vị trí từng ô ảnh (tọa độ chuẩn hóa 0..1) bên trong 1 tấm Photobooth.
 */
export function getPhotoboothSlotRects(
  slotPreset: PhotoboothSlotPreset
): PhotoboothSlotRect[] {
  if (slotPreset === 'strip-4') {
    const padX = 0.08;
    const padTop = 0.04;
    const footerH = 0.13;
    const gapY = 0.025;
    const w = 1 - padX * 2;
    const totalAvailH = 1 - padTop - footerH - gapY * 3;
    const h = totalAvailH / 4;
    return [0, 1, 2, 3].map((i) => ({
      x: padX,
      y: padTop + i * (h + gapY),
      width: w,
      height: h,
    }));
  }

  if (slotPreset === 'strip-3') {
    const padX = 0.08;
    const padTop = 0.05;
    const footerH = 0.15;
    const gapY = 0.03;
    const w = 1 - padX * 2;
    const totalAvailH = 1 - padTop - footerH - gapY * 2;
    const h = totalAvailH / 3;
    return [0, 1, 2].map((i) => ({
      x: padX,
      y: padTop + i * (h + gapY),
      width: w,
      height: h,
    }));
  }

  if (slotPreset === 'grid-2x2') {
    const padX = 0.06;
    const padTop = 0.045;
    const footerH = 0.13;
    const gapX = 0.04;
    const gapY = 0.03;
    const w = (1 - padX * 2 - gapX) / 2;
    const h = (1 - padTop - footerH - gapY) / 2;
    return [
      { x: padX, y: padTop, width: w, height: h },
      { x: padX + w + gapX, y: padTop, width: w, height: h },
      { x: padX, y: padTop + h + gapY, width: w, height: h },
      { x: padX + w + gapX, y: padTop + h + gapY, width: w, height: h },
    ];
  }

  return [
    {
      x: 0.075,
      y: 0.055,
      width: 0.85,
      height: 0.74,
    },
  ];
}

/**
 * Lấy danh sách tọa độ các ô ảnh thực tế của một Frame (ưu tiên customSlots đã nhận diện hoặc tùy chỉnh).
 */
export function getFrameSlots(frame: PhotoboothFrame): PhotoboothSlotRect[] {
  if (frame.customSlots && frame.customSlots.length > 0) {
    return frame.customSlots;
  }
  if (frame.gridRows && frame.gridCols) {
    return buildGridSlots(
      frame.gridRows,
      frame.gridCols,
      frame.slotArea ?? DEFAULT_SLOT_AREA
    );
  }
  return getPhotoboothSlotRects(frame.slotPreset);
}

/**
 * Gom danh sách ảnh khách đã nạp (có xét `copies`) thành các tấm Photobooth hoàn chỉnh,
 * sau đó rải các tấm Photobooth lên các trang A4.
 */
export function paginatePhotoboothCards(
  photos: PhotoItem[],
  frame: PhotoboothFrame,
  grid: GridLayout,
  copiesPerCard: number = 1
): PhotoboothSheetLayout[] {
  if (grid.perSheet <= 0) return [];

  const expandedPhotos: PhotoItem[] = [];
  for (const photo of photos) {
    const c = Math.max(1, Math.floor(photo.copies || 1));
    for (let i = 0; i < c; i += 1) {
      expandedPhotos.push(photo);
    }
  }

  const slotsPerCard = Math.max(1, getFrameSlots(frame).length || frame.slotCount);
  const uniqueCardSlots: (PhotoItem | null)[][] = [];

  if (expandedPhotos.length === 0) {
    uniqueCardSlots.push(Array.from({ length: slotsPerCard }, () => null));
  } else {
    for (let i = 0; i < expandedPhotos.length; i += slotsPerCard) {
      const chunk: (PhotoItem | null)[] = [];
      for (let s = 0; s < slotsPerCard; s += 1) {
        chunk.push(expandedPhotos[i + s] ?? null);
      }
      uniqueCardSlots.push(chunk);
    }
  }

  const repeat = expandedPhotos.length === 0 ? 1 : Math.max(1, Math.floor(copiesPerCard));
  const allCards: { slotPhotos: (PhotoItem | null)[]; cardIndex: number }[] = [];
  let cardIdx = 0;
  for (const slots of uniqueCardSlots) {
    for (let r = 0; r < repeat; r += 1) {
      allCards.push({ slotPhotos: slots, cardIndex: cardIdx });
      cardIdx += 1;
    }
  }

  const totalSheets = Math.ceil(allCards.length / grid.perSheet);
  const sheets: PhotoboothSheetLayout[] = [];

  for (let sheetIndex = 0; sheetIndex < totalSheets; sheetIndex += 1) {
    const start = sheetIndex * grid.perSheet;
    const slice = allCards.slice(start, start + grid.perSheet);
    const cards: PhotoboothCardPlacement[] = slice.map((item, idx) => ({
      cell: grid.cells[idx],
      cardIndex: item.cardIndex,
      slotPhotos: item.slotPhotos,
      frame,
    }));

    sheets.push({
      sheetIndex,
      totalSheets,
      grid,
      cards,
    });
  }

  return sheets;
}

/**
 * Vẽ 1 tấm Photobooth hoàn chỉnh lên Canvas (hỗ trợ cả Frame PNG trong suốt đục lỗ lẫn Frame nền đặc).
 */
export function drawPhotoboothCardToCanvas(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  cellRect: DrawCellRectPx,
  card: PhotoboothCardPlacement,
  imageCache: Map<string, HTMLImageElement>,
  gridRotated: boolean,
  options?: {
    showEmptySlotGuides?: boolean;
    disablePunchOut?: boolean;
    overlayAlpha?: number;
  }
): void {
  const { frame, slotPhotos } = card;
  const slots = getFrameSlots(frame);
  const overlayImg = frame.overlayImageUrl
    ? imageCache.get(frame.overlayImageUrl)
    : undefined;
  const showGuides = options?.showEmptySlotGuides ?? true;
  const disablePunchOut = options?.disablePunchOut ?? false;
  const overlayAlpha = options?.overlayAlpha ?? 1;

  ctx.save();
  ctx.beginPath();
  ctx.rect(cellRect.x, cellRect.y, cellRect.width, cellRect.height);
  ctx.clip();

  const baseW = gridRotated ? cellRect.height : cellRect.width;
  const baseH = gridRotated ? cellRect.width : cellRect.height;

  ctx.translate(
    cellRect.x + cellRect.width / 2,
    cellRect.y + cellRect.height / 2
  );
  if (gridRotated) {
    ctx.rotate(Math.PI / 2);
  }
  ctx.translate(-baseW / 2, -baseH / 2);

  // 1. Nền trắng dưới cùng
  ctx.fillStyle = frame.overlayImageUrl ? THEME_COLORS.paperBg : frame.backgroundColor;
  ctx.fillRect(0, 0, baseW, baseH);

  // 2. Lớp dưới: Vẽ toàn bộ ảnh vào đúng tọa độ từng ô của frame
  slots.forEach((slot, idx) => {
    const sx = slot.x * baseW;
    const sy = slot.y * baseH;
    const sw = slot.width * baseW;
    const sh = slot.height * baseH;

    const photo = slotPhotos[idx] ?? null;
    const img = photo ? imageCache.get(photo.activeUrl) : undefined;

    if (photo && img) {
      ctx.save();
      traceSlotShapePath(
        ctx,
        { x: sx, y: sy, width: sw, height: sh },
        slot.shape,
        slot.borderRadius
      );
      ctx.clip();
      drawCroppedImageToCanvas(
        ctx,
        img,
        { x: sx, y: sy, width: sw, height: sh },
        photo,
        false,
        { fitMode: 'cover', innerPaddingPx: 0 }
      );
      ctx.restore();
    } else if (showGuides) {
      ctx.save();
      traceSlotShapePath(
        ctx,
        { x: sx, y: sy, width: sw, height: sh },
        slot.shape,
        slot.borderRadius
      );
      ctx.fillStyle = THEME_COLORS.slotPlaceholderFill;
      ctx.fill();
      ctx.strokeStyle = THEME_COLORS.cellGuideBorder;
      ctx.lineWidth = Math.max(1, baseW * 0.005);
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      if (sw >= 24 && sh >= 20) {
        ctx.fillStyle = THEME_COLORS.textMuted;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const fontSize = Math.max(
          10,
          Math.min(22, Math.floor(Math.min(sw, sh) * 0.2))
        );
        ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
        ctx.fillText(`Ô ${idx + 1}`, sx + sw / 2, sy + sh / 2);
      }
      ctx.restore();
    }
  });

  // 3. Lớp trên cùng: Luôn đặt Frame đè lên trên ảnh (tự đục ô nếu Frame nền đặc)
  if (overlayImg) {
    const shouldPunch =
      (frame.punchSlotsOnOpaqueFrame ?? frame.overlayMode === 'over-frame') &&
      !disablePunchOut &&
      slots.length > 0;
    drawFrameOverlayOnCanvas(
      ctx,
      baseW,
      baseH,
      overlayImg,
      slots,
      shouldPunch,
      overlayAlpha
    );
  }

  ctx.restore();
}

/**
 * Tự đục phần nền cửa sổ bên trong từng ô (giữ nguyên các họa tiết/viền màu của Frame đè lên trên ảnh,
 * không xóa mù toàn bộ hình chữ nhật gây che mất Frame).
 * Nếu ô ảnh đã có nền PNG trong suốt (alpha < 128), giữ nguyên ảnh Frame gốc.
 */
export function punchSlotWindowsInRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  slots: PhotoboothSlotRect[]
): void {
  if (width <= 0 || height <= 0 || slots.length === 0) return;

  const visited = new Uint8Array(width * height);

  for (const slot of slots) {
    const x0 = Math.max(0, Math.floor(slot.x * width));
    const y0 = Math.max(0, Math.floor(slot.y * height));
    const x1 = Math.min(width - 1, Math.ceil((slot.x + slot.width) * width) - 1);
    const y1 = Math.min(height - 1, Math.ceil((slot.y + slot.height) * height) - 1);
    const sw = x1 - x0 + 1;
    const sh = y1 - y0 + 1;
    if (sw < 3 || sh < 3) continue;

    // 1. Kiểm tra vùng lõi 50% bên trong ô: nếu PNG đã đục lỗ trong suốt thì KHÔNG đục thêm
    const cx0 = x0 + Math.floor(sw * 0.25);
    const cx1 = x0 + Math.floor(sw * 0.75);
    const cy0 = y0 + Math.floor(sh * 0.25);
    const cy1 = y0 + Math.floor(sh * 0.75);
    const stepX = Math.max(1, Math.floor((cx1 - cx0) / 10));
    const stepY = Math.max(1, Math.floor((cy1 - cy0) / 10));

    let totalSamples = 0;
    let transparentSamples = 0;
    let brightNeutralCount = 0;
    let darkNeutralCount = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let opaqueSamples = 0;

    for (let y = cy0; y <= cy1; y += stepY) {
      for (let x = cx0; x <= cx1; x += stepX) {
        const off = (y * width + x) * 4;
        const a = data[off + 3];
        totalSamples += 1;
        if (a < 128) {
          transparentSamples += 1;
          continue;
        }
        const r = data[off];
        const g = data[off + 1];
        const b = data[off + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const chroma = maxC - minC;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        opaqueSamples += 1;
        sumR += r;
        sumG += g;
        sumB += b;
        if (chroma <= 32) {
          if (minC >= 205) {
            brightNeutralCount += 1;
          } else if (lum <= 190) {
            darkNeutralCount += 1;
          }
        }
      }
    }

    if (totalSamples > 0 && transparentSamples / totalSamples >= 0.2) {
      continue;
    }
    if (opaqueSamples === 0) continue;

    const neutralRatio =
      (brightNeutralCount + darkNeutralCount) / opaqueSamples;
    const avgR = sumR / opaqueSamples;
    const avgG = sumG / opaqueSamples;
    const avgB = sumB / opaqueSamples;

    // Nếu vùng lõi không đồng màu (VD: Frame mockup có sẵn ảnh mẫu bên trong ô),
    // đục sạch toàn bộ hình chữ nhật ô để ảnh khách thay thế hoàn toàn ảnh mẫu.
    let uniformSamples = 0;
    for (let y = cy0; y <= cy1; y += stepY) {
      for (let x = cx0; x <= cx1; x += stepX) {
        const off = (y * width + x) * 4;
        if (data[off + 3] < 128) continue;
        const dist =
          Math.abs(data[off] - avgR) +
          Math.abs(data[off + 1] - avgG) +
          Math.abs(data[off + 2] - avgB);
        if (dist <= 65) uniformSamples += 1;
      }
    }
    const slotPxRect = {
      x: slot.x * width,
      y: slot.y * height,
      width: slot.width * width,
      height: slot.height * height,
    };
    const inSlotShape = (px: number, py: number) =>
      isPointInsideSlotShape(
        px + 0.5,
        py + 0.5,
        slotPxRect,
        slot.shape,
        slot.borderRadius
      );

    if (uniformSamples / opaqueSamples < 0.55) {
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          if (inSlotShape(x, y)) {
            data[(y * width + x) * 4 + 3] = 0;
          }
        }
      }
      continue;
    }

    let isWindowPixel: (r: number, g: number, b: number, a: number) => boolean;
    if (neutralRatio >= 0.65) {
      if (brightNeutralCount >= darkNeutralCount * 2) {
        // Ô cửa sổ nền trắng / xám rất nhạt
        isWindowPixel = (r, g, b, a) => {
          if (a < 128) return false;
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= 195 && chroma <= 34;
        };
      } else if (darkNeutralCount >= brightNeutralCount * 2) {
        // Ô cửa sổ nền caro tối / xám đậm (chừa lại viền trắng, chữ màu, sticker)
        isWindowPixel = (r, g, b, a) => {
          if (a < 128) return false;
          const chroma = Math.max(r, g, b) - Math.min(r, g, b);
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          return chroma <= 32 && lum <= 185;
        };
      } else {
        // Ô cửa sổ nền caro sáng + tối (chừa lại họa tiết có màu)
        isWindowPixel = (r, g, b, a) => {
          if (a < 128) return false;
          const chroma = Math.max(r, g, b) - Math.min(r, g, b);
          return chroma <= 30;
        };
      }
    } else {
      // Ô cửa sổ tô màu đồng nhất (xanh/hồng/kem)
      isWindowPixel = (r, g, b, a) => {
        if (a < 128) return false;
        const dist =
          Math.abs(r - avgR) + Math.abs(g - avgG) + Math.abs(b - avgB);
        return dist <= 90;
      };
    }

    // 2. Flood-fill từ vùng lõi trong giới hạn hình chữ nhật ô ảnh [x0..x1, y0..y1]
    const queue = new Int32Array(sw * sh);
    let head = 0;
    let tail = 0;
    visited.fill(0);

    for (let y = cy0; y <= cy1; y += 1) {
      for (let x = cx0; x <= cx1; x += 1) {
        const pIdx = y * width + x;
        if (visited[pIdx]) continue;
        const off = pIdx * 4;
        if (isWindowPixel(data[off], data[off + 1], data[off + 2], data[off + 3])) {
          visited[pIdx] = 1;
          queue[tail++] = pIdx;
        }
      }
    }

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % width;
      const cy = Math.floor(cur / width);
      if (inSlotShape(cx, cy)) {
        data[cur * 4 + 3] = 0;
      }

      if (cx > x0) {
        const left = cur - 1;
        if (!visited[left] && inSlotShape(cx - 1, cy)) {
          const off = left * 4;
          if (isWindowPixel(data[off], data[off + 1], data[off + 2], data[off + 3])) {
            visited[left] = 1;
            queue[tail++] = left;
          }
        }
      }
      if (cx < x1) {
        const right = cur + 1;
        if (!visited[right] && inSlotShape(cx + 1, cy)) {
          const off = right * 4;
          if (isWindowPixel(data[off], data[off + 1], data[off + 2], data[off + 3])) {
            visited[right] = 1;
            queue[tail++] = right;
          }
        }
      }
      if (cy > y0) {
        const up = cur - width;
        if (!visited[up] && inSlotShape(cx, cy - 1)) {
          const off = up * 4;
          if (isWindowPixel(data[off], data[off + 1], data[off + 2], data[off + 3])) {
            visited[up] = 1;
            queue[tail++] = up;
          }
        }
      }
      if (cy < y1) {
        const down = cur + width;
        if (!visited[down] && inSlotShape(cx, cy + 1)) {
          const off = down * 4;
          if (isWindowPixel(data[off], data[off + 1], data[off + 2], data[off + 3])) {
            visited[down] = 1;
            queue[tail++] = down;
          }
        }
      }
    }
  }
}

function drawFrameOverlayOnCanvas(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  baseW: number,
  baseH: number,
  overlayImg: HTMLImageElement,
  slots: PhotoboothSlotRect[],
  shouldPunch: boolean,
  overlayAlpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = overlayAlpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (shouldPunch && slots.length > 0 && typeof document !== 'undefined') {
    const pw = Math.max(1, Math.round(baseW));
    const ph = Math.max(1, Math.round(baseH));
    const punchCanvas = document.createElement('canvas');
    punchCanvas.width = pw;
    punchCanvas.height = ph;
    const pCtx = punchCanvas.getContext('2d');
    if (pCtx) {
      pCtx.imageSmoothingEnabled = true;
      pCtx.imageSmoothingQuality = 'high';
      pCtx.drawImage(overlayImg, 0, 0, pw, ph);
      const imageData = pCtx.getImageData(0, 0, pw, ph);
      punchSlotWindowsInRgba(imageData.data, pw, ph, slots);
      pCtx.putImageData(imageData, 0, 0);
      ctx.drawImage(punchCanvas, 0, 0, baseW, baseH);
    } else {
      ctx.drawImage(overlayImg, 0, 0, baseW, baseH);
    }
  } else {
    ctx.drawImage(overlayImg, 0, 0, baseW, baseH);
  }
  ctx.restore();
}

/**
 * Xác định Frame áp dụng cho từng ô ảnh ở chế độ In ảnh thường.
 * Thứ tự ưu tiên: ghi đè riêng theo từng ô -> Frame riêng trên từng ảnh -> chế độ xoay vòng hoặc 1 Frame chung.
 */
export function resolveStandardCellFrame(options: {
  enabled: boolean;
  frames: PhotoboothFrame[];
  defaultFrameId?: string | null;
  assignMode: StandardFrameAssignMode;
  cellGlobalIndex: number;
  photo?: Pick<PhotoItem, 'standardFrameId'> | null;
  cellOverrides?: Record<number, string>;
}): PhotoboothFrame | undefined {
  const {
    enabled,
    frames,
    defaultFrameId,
    assignMode,
    cellGlobalIndex,
    photo,
    cellOverrides,
  } = options;
  if (!enabled || frames.length === 0) return undefined;

  const cellOverride = cellOverrides?.[cellGlobalIndex];
  if (cellOverride === 'none') return undefined;
  if (cellOverride) {
    const found = frames.find((f) => f.id === cellOverride);
    if (found) return found;
  }

  if (photo?.standardFrameId === 'none') return undefined;
  if (photo?.standardFrameId) {
    const found = frames.find((f) => f.id === photo.standardFrameId);
    if (found) return found;
  }

  if (assignMode === 'manual') {
    return undefined;
  }

  if (assignMode === 'cycle') {
    const idx =
      ((cellGlobalIndex % frames.length) + frames.length) % frames.length;
    return frames[idx];
  }

  return frames.find((f) => f.id === defaultFrameId) ?? frames[0];
}

/**
 * Lấy vùng đặt ảnh bên trong 1 Frame của chế độ In ảnh thường (mặc định phủ 100% nếu PNG viền trong suốt).
 */
export function getStandardFrameInnerSlot(frame?: PhotoboothFrame): PhotoboothSlotRect {
  if (!frame) return { x: 0, y: 0, width: 1, height: 1 };
  if (frame.customSlots && frame.customSlots.length > 0) {
    return frame.customSlots[0];
  }
  if (frame.slotArea) {
    const { top, bottom, left, right } = frame.slotArea;
    return {
      x: Math.max(0, Math.min(0.45, left)),
      y: Math.max(0, Math.min(0.45, top)),
      width: Math.max(0.1, 1 - Math.max(0, left) - Math.max(0, right)),
      height: Math.max(0.1, 1 - Math.max(0, top) - Math.max(0, bottom)),
    };
  }
  return { x: 0, y: 0, width: 1, height: 1 };
}

/**
 * Vẽ 1 ô ảnh ở chế độ In ảnh thường kèm Frame PNG ở lớp trên cùng (hỗ trợ xoay 90° khi xếp trên A4).
 */
export function drawStandardCellWithFrame(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  cellRect: DrawCellRectPx,
  img: HTMLImageElement | null | undefined,
  photo: Pick<PhotoItem, 'panX' | 'panY' | 'zoom' | 'rotationDeg'> | null | undefined,
  gridRotated: boolean,
  options: {
    fitMode: PhotoFitMode;
    innerPaddingPx: number;
    frame: PhotoboothFrame;
    frameImg: HTMLImageElement;
    overlayAlpha?: number;
  }
): void {
  const { frame, frameImg, fitMode, innerPaddingPx, overlayAlpha = 1 } = options;
  const slot = getStandardFrameInnerSlot(frame);

  ctx.save();
  ctx.beginPath();
  ctx.rect(cellRect.x, cellRect.y, cellRect.width, cellRect.height);
  ctx.clip();

  const baseW = gridRotated ? cellRect.height : cellRect.width;
  const baseH = gridRotated ? cellRect.width : cellRect.height;

  ctx.translate(
    cellRect.x + cellRect.width / 2,
    cellRect.y + cellRect.height / 2
  );
  if (gridRotated) {
    ctx.rotate(Math.PI / 2);
  }
  ctx.translate(-baseW / 2, -baseH / 2);

  ctx.fillStyle = THEME_COLORS.paperBg;
  ctx.fillRect(0, 0, baseW, baseH);

  const sx = slot.x * baseW;
  const sy = slot.y * baseH;
  const sw = slot.width * baseW;
  const sh = slot.height * baseH;

  if (photo && img) {
    ctx.save();
    traceSlotShapePath(
      ctx,
      { x: sx, y: sy, width: sw, height: sh },
      slot.shape,
      slot.borderRadius
    );
    ctx.clip();
    drawCroppedImageToCanvas(
      ctx,
      img,
      { x: sx, y: sy, width: sw, height: sh },
      photo,
      false,
      { fitMode, innerPaddingPx }
    );
    ctx.restore();
  } else {
    ctx.save();
    traceSlotShapePath(
      ctx,
      { x: sx, y: sy, width: sw, height: sh },
      slot.shape,
      slot.borderRadius
    );
    ctx.fillStyle = THEME_COLORS.slotEmptyFill;
    ctx.fill();
    ctx.restore();
  }

  drawFrameOverlayOnCanvas(
    ctx,
    baseW,
    baseH,
    frameImg,
    [slot],
    Boolean(frame.punchSlotsOnOpaqueFrame),
    overlayAlpha
  );

  ctx.restore();
}
