import { jsPDF } from 'jspdf';
import {
  A4_HEIGHT_MM,
  A4_HEIGHT_PX,
  A4_WIDTH_MM,
  A4_WIDTH_PX,
} from '../config/presets';
import type {
  PhotoFitMode,
  PhotoboothCardPlacement,
  PhotoboothFrame,
  PhotoboothSheetLayout,
  SheetLayout,
  StandardFrameAssignMode,
} from '../types';
import { mmToPx } from './gridCalculator';
import { buildCutLines, renderCutLinesToCanvas } from './lineRenderer';
import {
  drawPhotoboothCardToCanvas,
  drawStandardCellWithFrame,
  resolveStandardCellFrame,
} from './photoboothRenderer';
import { drawCroppedImageToCanvas } from './sheetPaginator';

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Không đọc được ảnh: ${url}`));
    img.src = url;
  });
}

function createExportCanvas(
  width: number,
  height: number
): {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
} {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (ctx) return { canvas, ctx };
  }
  const fallback = document.createElement('canvas');
  fallback.width = width;
  fallback.height = height;
  const ctx = fallback.getContext('2d');
  if (!ctx) {
    throw new Error('Không thể khởi tạo Canvas xuất PDF');
  }
  return { canvas: fallback, ctx };
}

async function canvasToDataUrl(
  canvas: OffscreenCanvas | HTMLCanvasElement
): Promise<string> {
  let blob: Blob;
  if ('convertToBlob' in canvas) {
    blob = await canvas.convertToBlob({ type: 'image/png' });
  } else {
    blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Lỗi chuyển đổi PNG'))),
        'image/png',
        1
      );
    });
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Lỗi đọc dữ liệu ảnh PDF'));
    reader.readAsDataURL(blob);
  });
}

export interface ExportPdfOptions {
  includeCutLines?: boolean;
  fitMode?: PhotoFitMode;
  innerPaddingMm?: number;
  standardFrame?: PhotoboothFrame;
  standardFrames?: PhotoboothFrame[];
  standardFrameEnabled?: boolean;
  standardFrameId?: string | null;
  standardFrameAssignMode?: StandardFrameAssignMode;
  standardCellFrameOverrides?: Record<number, string>;
  fileName?: string;
  onProgress?: (currentPage: number, totalPages: number) => void;
}

/**
 * Render từng tờ A4 ở chuẩn 300 DPI (2480 x 3508 px) bằng OffscreenCanvas
 * và đóng gói thành file PDF kích thước chuẩn milimet (210 x 297 mm) không nén suy giảm chất lượng.
 */
export async function exportSheetsToPdf(
  sheets: SheetLayout[],
  options?: ExportPdfOptions
): Promise<void> {
  if (sheets.length === 0) {
    throw new Error('Chưa có ảnh để xuất file PDF');
  }

  const includeCutLines = options?.includeCutLines ?? true;
  const fitMode = options?.fitMode ?? 'cover';
  const innerPaddingPx = mmToPx(Math.max(0, options?.innerPaddingMm ?? 0));

  // Cache HTMLImageElement theo activeUrl để ảnh lặp lại (nhiều bản copy) không phải decode nhiều lần
  const uniqueUrls = Array.from(
    new Set(sheets.flatMap((s) => s.placements.map((p) => p.photo.activeUrl)))
  );
  const imageCache = new Map<string, HTMLImageElement>();
  await Promise.all(
    uniqueUrls.map(async (url) => {
      const img = await loadHtmlImage(url);
      imageCache.set(url, img);
    })
  );

  const standardFramesList =
    options?.standardFrames && options.standardFrames.length > 0
      ? options.standardFrames
      : options?.standardFrame
      ? [options.standardFrame]
      : [];
  const standardFramesEnabled =
    options?.standardFrameEnabled ?? Boolean(options?.standardFrame);
  const standardAssignMode = options?.standardFrameAssignMode ?? 'single';
  const standardDefaultId =
    options?.standardFrameId ?? options?.standardFrame?.id ?? null;

  const frameImageCache = new Map<string, HTMLImageElement>();
  if (standardFramesEnabled && standardFramesList.length > 0) {
    const uniqueFrameUrls = Array.from(
      new Set(
        standardFramesList
          .map((f) => f.overlayImageUrl)
          .filter((u): u is string => Boolean(u))
      )
    );
    await Promise.all(
      uniqueFrameUrls.map(async (url) => {
        const img = await loadHtmlImage(url);
        frameImageCache.set(url, img);
      })
    );
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: false,
  });

  for (let i = 0; i < sheets.length; i += 1) {
    const sheet = sheets[i];
    options?.onProgress?.(i + 1, sheets.length);

    const { canvas, ctx } = createExportCanvas(A4_WIDTH_PX, A4_HEIGHT_PX);

    // 1. Nền trắng giấy in A4
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, A4_WIDTH_PX, A4_HEIGHT_PX);

    // 2. Vẽ đường line kép chạm 4 mép A4 ở dưới lớp ảnh (1px @ 300 DPI)
    if (includeCutLines) {
      const cutSpec = buildCutLines(sheet.grid);
      renderCutLinesToCanvas(
        ctx as unknown as CanvasRenderingContext2D,
        sheet.grid,
        cutSpec,
        {
          canvasWidthPx: A4_WIDTH_PX,
          canvasHeightPx: A4_HEIGHT_PX,
          skipCellInteriors: false,
          minPreviewLineWidthPx: 1,
        }
      );
    }

    // 3. Đặt từng ảnh đã crop lên đúng tọa độ milimet ở 300 DPI
    for (const placement of sheet.placements) {
      const img = imageCache.get(placement.photo.activeUrl);
      if (!img) continue;

      const x = mmToPx(placement.cell.xMm);
      const y = mmToPx(placement.cell.yMm);
      const width = mmToPx(placement.cell.widthMm);
      const height = mmToPx(placement.cell.heightMm);

      const cellFrame = resolveStandardCellFrame({
        enabled: standardFramesEnabled,
        frames: standardFramesList,
        defaultFrameId: standardDefaultId,
        assignMode: standardAssignMode,
        cellGlobalIndex: placement.globalIndex,
        photo: placement.photo,
        cellOverrides: options?.standardCellFrameOverrides,
      });
      const cellFrameImg = cellFrame?.overlayImageUrl
        ? frameImageCache.get(cellFrame.overlayImageUrl)
        : undefined;

      if (cellFrame && cellFrameImg) {
        drawStandardCellWithFrame(
          ctx,
          { x, y, width, height },
          img,
          placement.photo,
          sheet.grid.rotated,
          {
            fitMode,
            innerPaddingPx,
            frame: cellFrame,
            frameImg: cellFrameImg,
          }
        );
      } else {
        drawCroppedImageToCanvas(
          ctx,
          img,
          { x, y, width, height },
          placement.photo,
          sheet.grid.rotated,
          { fitMode, innerPaddingPx }
        );
      }
    }

    const pageDataUrl = await canvasToDataUrl(canvas);
    if (i > 0) {
      doc.addPage('a4', 'portrait');
    }
    doc.addImage(pageDataUrl, 'PNG', 0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, undefined, 'NONE');
  }

  const timestamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const fileName = options?.fileName ?? `epson-l8050-a4-300dpi-${timestamp}.pdf`;
  doc.save(fileName);
}

/**
 * Xuất các trang Photobooth A4 ở chuẩn 300 DPI (2480 x 3508 px) kèm đường line kép cắt và frame PNG.
 */
export async function exportPhotoboothSheetsToPdf(
  sheets: PhotoboothSheetLayout[],
  captionText: string,
  options?: Pick<ExportPdfOptions, 'includeCutLines' | 'fileName' | 'onProgress'>
): Promise<void> {
  if (sheets.length === 0) {
    throw new Error('Chưa có tấm Photobooth để xuất file PDF');
  }

  const includeCutLines = options?.includeCutLines ?? true;

  const urls = new Set<string>();
  for (const s of sheets) {
    for (const card of s.cards) {
      if (card.frame.overlayImageUrl) {
        urls.add(card.frame.overlayImageUrl);
      }
      for (const p of card.slotPhotos) {
        if (p?.activeUrl) urls.add(p.activeUrl);
      }
    }
    for (const gift of s.giftPlacements ?? []) {
      if (gift.photo.activeUrl) {
        urls.add(gift.photo.activeUrl);
      }
    }
  }

  const imageCache = new Map<string, HTMLImageElement>();
  await Promise.all(
    Array.from(urls).map(async (url) => {
      const img = await loadHtmlImage(url);
      imageCache.set(url, img);
    })
  );

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: false,
  });

  for (let i = 0; i < sheets.length; i += 1) {
    const sheet = sheets[i];
    options?.onProgress?.(i + 1, sheets.length);

    const { canvas, ctx } = createExportCanvas(A4_WIDTH_PX, A4_HEIGHT_PX);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, A4_WIDTH_PX, A4_HEIGHT_PX);

    if (includeCutLines) {
      const cutSpec = buildCutLines(sheet.grid);
      renderCutLinesToCanvas(
        ctx as unknown as CanvasRenderingContext2D,
        sheet.grid,
        cutSpec,
        {
          canvasWidthPx: A4_WIDTH_PX,
          canvasHeightPx: A4_HEIGHT_PX,
          skipCellInteriors: Boolean(sheet.grid.isMixedOrientation),
          minPreviewLineWidthPx: 1,
        }
      );
    }

    for (const card of sheet.cards) {
      const x = mmToPx(card.cell.xMm);
      const y = mmToPx(card.cell.yMm);
      const width = mmToPx(card.cell.widthMm);
      const height = mmToPx(card.cell.heightMm);

      drawPhotoboothCardToCanvas(
        ctx,
        { x, y, width, height },
        card,
        imageCache,
        captionText,
        card.cell.rotated ?? sheet.grid.rotated
      );
    }

    for (const gift of sheet.giftPlacements ?? []) {
      const img = imageCache.get(gift.photo.activeUrl);
      if (!img) continue;
      const gx = mmToPx(gift.cell.xMm);
      const gy = mmToPx(gift.cell.yMm);
      const gw = mmToPx(gift.cell.widthMm);
      const gh = mmToPx(gift.cell.heightMm);
      drawCroppedImageToCanvas(
        ctx,
        img,
        { x: gx, y: gy, width: gw, height: gh },
        gift.photo,
        gift.cell.rotated ?? false,
        { fitMode: 'cover', innerPaddingPx: 0 }
      );
    }

    const pageDataUrl = await canvasToDataUrl(canvas);
    if (i > 0) {
      doc.addPage('a4', 'portrait');
    }
    doc.addImage(pageDataUrl, 'PNG', 0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, undefined, 'NONE');
  }

  const timestamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const fileName = options?.fileName ?? `photobooth-a4-300dpi-${timestamp}.pdf`;
  doc.save(fileName);
}

/**
 * Xuất PDF đúng theo kích thước riêng của Frame Photobooth (ví dụ 100×150 mm) ở chuẩn 300 DPI, mỗi tấm 1 trang.
 */
export async function exportPhotoboothFramesDirectToPdf(
  cards: PhotoboothCardPlacement[],
  frame: PhotoboothFrame,
  captionText: string,
  options?: Pick<ExportPdfOptions, 'fileName' | 'onProgress'>
): Promise<void> {
  if (cards.length === 0) {
    throw new Error('Chưa có tấm Photobooth để xuất file PDF');
  }

  const urls = new Set<string>();
  if (frame.overlayImageUrl) {
    urls.add(frame.overlayImageUrl);
  }
  for (const card of cards) {
    if (card.frame.overlayImageUrl) {
      urls.add(card.frame.overlayImageUrl);
    }
    for (const p of card.slotPhotos) {
      if (p?.activeUrl) urls.add(p.activeUrl);
    }
  }

  const imageCache = new Map<string, HTMLImageElement>();
  await Promise.all(
    Array.from(urls).map(async (url) => {
      const img = await loadHtmlImage(url);
      imageCache.set(url, img);
    })
  );

  const firstFrame = cards[0]?.frame ?? frame;
  const firstW = Math.max(10, firstFrame.widthMm);
  const firstH = Math.max(10, firstFrame.heightMm);
  const firstOri = firstW > firstH ? 'landscape' : 'portrait';

  const doc = new jsPDF({
    orientation: firstOri,
    unit: 'mm',
    format: [firstW, firstH],
    compress: false,
  });

  for (let i = 0; i < cards.length; i += 1) {
    options?.onProgress?.(i + 1, cards.length);
    const cardFrame = cards[i].frame ?? frame;
    const wMm = Math.max(10, cardFrame.widthMm);
    const hMm = Math.max(10, cardFrame.heightMm);
    const wPx = Math.max(100, Math.round(mmToPx(wMm)));
    const hPx = Math.max(100, Math.round(mmToPx(hMm)));
    const orientation = wMm > hMm ? 'landscape' : 'portrait';

    const { canvas, ctx } = createExportCanvas(wPx, hPx);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, wPx, hPx);

    drawPhotoboothCardToCanvas(
      ctx,
      { x: 0, y: 0, width: wPx, height: hPx },
      cards[i],
      imageCache,
      captionText,
      false,
      { showEmptySlotGuides: false }
    );

    const pageDataUrl = await canvasToDataUrl(canvas);
    if (i > 0) {
      doc.addPage([wMm, hMm], orientation);
    }
    doc.addImage(pageDataUrl, 'PNG', 0, 0, wMm, hMm, undefined, 'NONE');
  }

  const timestamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const fileName =
    options?.fileName ??
    `photobooth-${firstW}x${firstH}mm-300dpi-${timestamp}.pdf`;
  doc.save(fileName);
}
