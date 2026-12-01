import {
  DPI_CRITICAL_THRESHOLD,
  DPI_WARNING_THRESHOLD,
} from '../config/presets';
import type { DpiAssessment, EnhanceMethod, PhotoFitMode, PhotoItem } from '../types';

const MM_PER_INCH = 25.4;

/**
 * Đo DPI thực tế của ảnh khi đặt vào ô kích thước (cellWidthMm x cellHeightMm),
 * có tính đến độ xoay, hệ số zoom crop, chế độ fit và viền trắng trong ô.
 */
export function assessPhotoDpi(
  photo: Pick<
    PhotoItem,
    'width' | 'height' | 'zoom' | 'rotationDeg'
  >,
  cellWidthMm: number,
  cellHeightMm: number,
  gridRotated: boolean,
  options?: {
    fitMode?: PhotoFitMode;
    innerPaddingMm?: number;
  }
): DpiAssessment {
  const pad = Math.max(0, options?.innerPaddingMm ?? 0);
  const innerW = Math.max(1, cellWidthMm - pad * 2);
  const innerH = Math.max(1, cellHeightMm - pad * 2);

  const totalRotation = ((gridRotated ? 90 : 0) + photo.rotationDeg) % 360;
  const swapAxes = totalRotation === 90 || totalRotation === 270;
  const targetWmm = swapAxes ? innerH : innerW;
  const targetHmm = swapAxes ? innerW : innerH;

  const zoom = Math.max(1, photo.zoom || 1);
  const coverRatioW = photo.width / targetWmm;
  const coverRatioH = photo.height / targetHmm;
  const fitMode = options?.fitMode ?? 'cover';
  const effectivePxPerMm =
    (fitMode === 'contain'
      ? Math.max(coverRatioW, coverRatioH)
      : Math.min(coverRatioW, coverRatioH)) / zoom;
  const dpi = Math.max(0, Math.round(effectivePxPerMm * MM_PER_INCH));

  if (dpi < DPI_CRITICAL_THRESHOLD) {
    return {
      dpi,
      level: 'critical',
      label: `${dpi} DPI · Quá mờ`,
    };
  }
  if (dpi < DPI_WARNING_THRESHOLD) {
    return {
      dpi,
      level: 'warning',
      label: `${dpi} DPI · Thiếu nét`,
    };
  }
  return {
    dpi,
    level: 'ok',
    label: `${dpi} DPI · OK`,
  };
}

/**
 * Bộ lọc Unsharp Mask (3x3 Laplacian sharpen có kiểm soát) giúp cạnh ảnh, mắt, tóc sắc nét hơn khi in.
 */
export function applyUnsharpMask(
  canvas: HTMLCanvasElement,
  amount: number = 0.45
): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const { width, height } = canvas;
  const src = ctx.getImageData(0, 0, width, height);
  const dst = ctx.createImageData(width, height);
  const sData = src.data;
  const dData = dst.data;

  // Sao chép viền ngoài giữ nguyên
  dData.set(sData);

  const k = Math.max(0, Math.min(1.5, amount));
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const center = sData[idx + c];
        const blur =
          (sData[((y - 1) * width + x) * 4 + c] +
            sData[((y + 1) * width + x) * 4 + c] +
            sData[(y * width + (x - 1)) * 4 + c] +
            sData[(y * width + (x + 1)) * 4 + c]) *
          0.25;
        const sharpened = center + (center - blur) * k * 2.2;
        dData[idx + c] =
          sharpened < 0 ? 0 : sharpened > 255 ? 255 : Math.round(sharpened);
      }
      dData[idx + 3] = sData[idx + 3];
    }
  }

  ctx.putImageData(dst, 0, 0);
  return canvas;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không tải được ảnh để làm nét'));
    img.src = url;
  });
}

function canvasToBlobUrl(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Không thể đóng gói ảnh đã làm nét'));
          return;
        }
        resolve(URL.createObjectURL(blob));
      },
      'image/png',
      1
    );
  });
}

async function fallbackBicubicUnsharpX2(
  img: HTMLImageElement
): Promise<{ url: string; width: number; height: number; method: EnhanceMethod }> {
  const targetW = img.naturalWidth * 2;
  const targetH = img.naturalHeight * 2;
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);
  applyUnsharpMask(canvas, 0.5);

  const url = await canvasToBlobUrl(canvas);
  return { url, width: targetW, height: targetH, method: 'unsharp-x2' };
}

let cachedUpscalerPromise: Promise<{
  execute: (input: HTMLImageElement, opts?: Record<string, unknown>) => Promise<string>;
} | null> | null = null;

async function getBrowserUpscaler() {
  if (!cachedUpscalerPromise) {
    cachedUpscalerPromise = (async () => {
      try {
        const [{ default: Upscaler }, { default: defaultModel }] =
          await Promise.all([
            import('upscaler'),
            import('@upscalerjs/default-model'),
          ]);

        // Trỏ trực tiếp tới model cục bộ trong public/models/default-model/ để chạy offline
        const localModel = {
          ...defaultModel,
          path: '/models/default-model/model.json',
        };
        return new Upscaler({ model: localModel });
      } catch {
        return null;
      }
    })();
  }
  return cachedUpscalerPromise;
}

export interface EnhanceOptions {
  /** Bật Cấp độ 2: ưu tiên gọi API Real-ESRGAN cục bộ trước khi dùng trình duyệt */
  useLocalApi?: boolean;
  localApiUrl?: string;
}

async function tryLocalRealEsrganApi(
  imageUrl: string,
  apiUrl: string
): Promise<{ url: string; width: number; height: number; method: EnhanceMethod } | null> {
  try {
    const resp = await fetch(imageUrl);
    const blob = await resp.blob();
    const formData = new FormData();
    formData.append('file', blob, 'photo.png');

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const apiResp = await fetch(apiUrl, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });
      if (!apiResp.ok) return null;
      const outBlob = await apiResp.blob();
      const outUrl = URL.createObjectURL(outBlob);
      const outImg = await loadHtmlImage(outUrl);
      return {
        url: outUrl,
        width: outImg.naturalWidth,
        height: outImg.naturalHeight,
        method: 'realesrgan-local',
      };
    } finally {
      window.clearTimeout(timeout);
    }
  } catch {
    return null;
  }
}

/**
 * Làm nét & tăng độ phân giải x2 cho ảnh mờ:
 * - Cấp độ 2 (nếu bật): Gọi API Real-ESRGAN cục bộ (`localhost:8000`)
 * - Cấp độ 1 (mặc định trong trình duyệt): UpscalerJS (chạy model tại `/models/default-model/model.json`) + Unsharp Mask
 */
export async function enhancePhoto(
  photo: Pick<PhotoItem, 'originalUrl' | 'originalWidth' | 'originalHeight'>,
  options?: EnhanceOptions
): Promise<{ url: string; width: number; height: number; method: EnhanceMethod }> {
  if (options?.useLocalApi) {
    const apiResult = await tryLocalRealEsrganApi(
      photo.originalUrl,
      options.localApiUrl || 'http://localhost:8000/upscale'
    );
    if (apiResult) {
      return apiResult;
    }
  }

  const img = await loadHtmlImage(photo.originalUrl);
  const longestSide = Math.max(img.naturalWidth, img.naturalHeight);

  // Ảnh quá lớn (> 1400px) dùng nhanh 2x High-Quality + Unsharp Mask để tránh tràn RAM WebGL
  if (longestSide > 1400) {
    return fallbackBicubicUnsharpX2(img);
  }

  const upscaler = await getBrowserUpscaler();
  if (!upscaler) {
    return fallbackBicubicUnsharpX2(img);
  }

  try {
    const upscaledBase64 = await upscaler.execute(img, {
      patchSize: 64,
      padding: 4,
    });
    const upscaledImg = await loadHtmlImage(upscaledBase64);

    // Áp nhẹ Unsharp Mask để chi tiết in trên giấy ảnh sắc nét hơn
    const canvas = document.createElement('canvas');
    canvas.width = upscaledImg.naturalWidth;
    canvas.height = upscaledImg.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(upscaledImg, 0, 0);
      applyUnsharpMask(canvas, 0.3);
      const url = await canvasToBlobUrl(canvas);
      return {
        url,
        width: canvas.width,
        height: canvas.height,
        method: 'upscalerjs',
      };
    }

    return {
      url: upscaledBase64,
      width: upscaledImg.naturalWidth,
      height: upscaledImg.naturalHeight,
      method: 'upscalerjs',
    };
  } catch {
    return fallbackBicubicUnsharpX2(img);
  }
}
