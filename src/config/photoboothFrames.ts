import type {
  PhotoboothFrame,
  PhotoboothOverlayMode,
  PhotoboothSlotArea,
  PhotoboothSlotPreset,
  PhotoboothSlotRect,
} from '../types';

export const PHOTOBOOTH_SLOT_LAYOUTS: {
  id: PhotoboothSlotPreset;
  label: string;
  slotCount: number;
  rows: number;
  cols: number;
  defaultWidthMm: number;
  defaultHeightMm: number;
}[] = [
  {
    id: 'strip-4',
    label: 'Strip 4 ảnh dọc (1×4)',
    slotCount: 4,
    rows: 4,
    cols: 1,
    defaultWidthMm: 50,
    defaultHeightMm: 150,
  },
  {
    id: 'strip-3',
    label: 'Strip 3 ảnh dọc (1×3)',
    slotCount: 3,
    rows: 3,
    cols: 1,
    defaultWidthMm: 50,
    defaultHeightMm: 150,
  },
  {
    id: 'grid-2x2',
    label: 'Lưới 4 ảnh (2×2)',
    slotCount: 4,
    rows: 2,
    cols: 2,
    defaultWidthMm: 100,
    defaultHeightMm: 150,
  },
  {
    id: 'single-1',
    label: 'Khung 1 ảnh (1×1)',
    slotCount: 1,
    rows: 1,
    cols: 1,
    defaultWidthMm: 60,
    defaultHeightMm: 90,
  },
];

export const DEFAULT_SLOT_AREA: PhotoboothSlotArea = {
  top: 0.08,
  bottom: 0.14,
  left: 0.07,
  right: 0.07,
  gapX: 0.05,
  gapY: 0.03,
};

/** Tạo danh sách các ô ảnh chuẩn hóa [0..1] theo số hàng × cột và phần trăm lề */
export function buildGridSlots(
  rows: number,
  cols: number,
  area: PhotoboothSlotArea
): PhotoboothSlotRect[] {
  const safeRows = Math.max(1, Math.floor(rows));
  const safeCols = Math.max(1, Math.floor(cols));
  const totalW = Math.max(0.1, 1 - area.left - area.right);
  const totalH = Math.max(0.1, 1 - area.top - area.bottom);
  const gapX = safeCols > 1 ? Math.max(0, area.gapX) : 0;
  const gapY = safeRows > 1 ? Math.max(0, area.gapY) : 0;

  const cellW = Math.max(0.02, (totalW - gapX * (safeCols - 1)) / safeCols);
  const cellH = Math.max(0.02, (totalH - gapY * (safeRows - 1)) / safeRows);

  const slots: PhotoboothSlotRect[] = [];
  for (let r = 0; r < safeRows; r += 1) {
    for (let c = 0; c < safeCols; c += 1) {
      slots.push({
        x: area.left + c * (cellW + gapX),
        y: area.top + r * (cellH + gapY),
        width: cellW,
        height: cellH,
      });
    }
  }
  return slots;
}

/** Danh sách frame mặc định để trống để người dùng tự thiết kế & thêm từ từ */
export const DEFAULT_PHOTOBOOTH_FRAMES: PhotoboothFrame[] = [];

/** Frame tạm chỉ dùng khi chưa có frame nào được thêm */
export const FALLBACK_PHOTOBOOTH_FRAME: PhotoboothFrame = {
  id: '__empty__',
  name: 'Chưa có Frame',
  slotPreset: 'strip-4',
  slotCount: 4,
  widthMm: 100,
  heightMm: 150,
  backgroundColor: '#FFFFFF',
  textColor: '#334155',
  accentColor: '#CBD5E1',
};

const CUSTOM_FRAMES_STORAGE_KEY = 'print-layout-a4-pro.photobooth-frames.v1';
const STANDARD_FRAMES_STORAGE_KEY = 'print-layout-a4-pro.standard-frames.v1';

function loadFramesByKey(storageKey: string): PhotoboothFrame[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PhotoboothFrame =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.widthMm === 'number' &&
          typeof item.heightMm === 'number'
      )
      .map((item) => ({
        ...item,
        overlayMode: 'under-frame',
      }));
  } catch {
    return [];
  }
}

function saveFramesByKey(storageKey: string, frames: PhotoboothFrame[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(frames));
  } catch {
    // Bỏ qua nếu vượt dung lượng localStorage
  }
}

export function loadCustomPhotoboothFrames(): PhotoboothFrame[] {
  return loadFramesByKey(CUSTOM_FRAMES_STORAGE_KEY);
}

export function saveCustomPhotoboothFrames(frames: PhotoboothFrame[]): void {
  saveFramesByKey(CUSTOM_FRAMES_STORAGE_KEY, frames);
}

export function loadStandardCellFrames(): PhotoboothFrame[] {
  return loadFramesByKey(STANDARD_FRAMES_STORAGE_KEY);
}

export function saveStandardCellFrames(frames: PhotoboothFrame[]): void {
  saveFramesByKey(STANDARD_FRAMES_STORAGE_KEY, frames);
}

export const MAX_CLOUD_FRAME_DATA_URL_BYTES = 900_000;

function hasImageTransparency(img: HTMLImageElement): boolean {
  const pw = img.naturalWidth || img.width || 1;
  const ph = img.naturalHeight || img.height || 1;
  const maxProbe = 96;
  const scale = Math.min(1, maxProbe / Math.max(pw, ph));
  const w = Math.max(1, Math.round(pw * scale));
  const h = Math.max(1, Math.round(ph * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 250) return true;
  }
  return false;
}

/**
 * Nén/thu gọn DataURL của Frame sao cho luôn nhỏ hơn giới hạn ~1 MB/field của Firestore
 * mà vẫn giữ nguyên độ trong suốt (WebP alpha) và sắc nét khi in.
 */
export function fitFrameDataUrlForCloud(
  dataUrl: string,
  maxBytes: number = MAX_CLOUD_FRAME_DATA_URL_BYTES
): Promise<string> {
  if (!dataUrl || dataUrl.length <= maxBytes || typeof document === 'undefined') {
    return Promise.resolve(dataUrl);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const pw = img.naturalWidth || img.width || 1000;
      const ph = img.naturalHeight || img.height || 1500;
      const hasAlpha = hasImageTransparency(img);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      const tryEncode = (
        maxDim: number,
        mime: string,
        quality?: number
      ): string | null => {
        const scale = Math.min(1, maxDim / Math.max(pw, ph));
        const w = Math.max(1, Math.round(pw * scale));
        const h = Math.max(1, Math.round(ph * scale));
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const encoded = canvas.toDataURL(mime, quality);
        if (mime === 'image/webp' && !encoded.startsWith('data:image/webp')) {
          return null;
        }
        return encoded;
      };

      let best = dataUrl;
      const updateBest = (candidate: string | null) => {
        if (candidate && candidate.length < best.length) {
          best = candidate;
        }
        return Boolean(candidate && candidate.length <= maxBytes);
      };

      const dims = [1800, 1400, 1100, 900, 720, 560];
      const webpQualities = [0.92, 0.84, 0.75, 0.65];

      for (const dim of dims) {
        for (const q of webpQualities) {
          const webpOut = tryEncode(dim, 'image/webp', q);
          if (updateBest(webpOut)) {
            resolve(webpOut!);
            return;
          }
        }
        if (!hasAlpha) {
          for (const q of [0.88, 0.78, 0.68]) {
            const jpgOut = tryEncode(dim, 'image/jpeg', q);
            if (updateBest(jpgOut)) {
              resolve(jpgOut!);
              return;
            }
          }
        } else {
          const pngOut = tryEncode(dim, 'image/png');
          if (updateBest(pngOut)) {
            resolve(pngOut!);
            return;
          }
        }
      }

      resolve(best);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Đọc file Frame giữ nguyên độ trong suốt; tự tối ưu dung lượng < 900 KB
 * để vừa sắc nét khi in 300 DPI vừa lưu được lên Firestore (< 1 MB/document).
 */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result);
      void fitFrameDataUrlForCloud(rawUrl).then(resolve);
    };
    reader.onerror = () => reject(new Error('Không đọc được file frame ảnh'));
    reader.readAsDataURL(file);
  });
}

export interface AnalyzedFrameResult {
  pixelWidth: number;
  pixelHeight: number;
  suggestedWidthMm: number;
  suggestedHeightMm: number;
  detectedSlots: PhotoboothSlotRect[];
  overlayMode: PhotoboothOverlayMode;
  punchSlotsOnOpaqueFrame: boolean;
}

/**
 * Tự động phân tích ảnh Frame vừa tải lên:
 * 1. Đọc đúng kích thước gốc (pixelWidth x pixelHeight) để đề xuất đúng tỷ lệ mm (không bị bóp méo).
 * 2. Quét các lỗ trong suốt (alpha < 128) để tự động nhận diện tọa độ từng ô ảnh bên trong Frame.
 */
export function analyzeFrameImage(dataUrl: string): Promise<AnalyzedFrameResult> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const pw = img.naturalWidth || img.width || 1000;
      const ph = img.naturalHeight || img.height || 1500;
      const ratio = pw / Math.max(1, ph);

      // Quy chuẩn kích thước in phổ biến theo đúng tỷ lệ ảnh
      let suggestedHeightMm = 150;
      let suggestedWidthMm = Math.round(suggestedHeightMm * ratio);
      if (suggestedWidthMm > 200) {
        suggestedWidthMm = 200;
        suggestedHeightMm = Math.round(suggestedWidthMm / ratio);
      }
      if (Math.abs(ratio - 1 / 3) < 0.04) {
        suggestedWidthMm = 50;
        suggestedHeightMm = 150;
      } else if (Math.abs(ratio - 2 / 3) < 0.04) {
        suggestedWidthMm = 100;
        suggestedHeightMm = 150;
      } else if (Math.abs(ratio - 3 / 2) < 0.05) {
        suggestedWidthMm = 150;
        suggestedHeightMm = 100;
      } else if (Math.abs(ratio - 210 / 297) < 0.03) {
        suggestedWidthMm = 148;
        suggestedHeightMm = 210;
      }

      // Quét tìm các ô cửa sổ trong suốt (nếu là PNG đã đục lỗ)
      const maxScan = 240;
      const scanScale = Math.min(1, maxScan / Math.max(pw, ph));
      const sw = Math.max(20, Math.round(pw * scanScale));
      const sh = Math.max(20, Math.round(ph * scanScale));
      const detectedSlots: PhotoboothSlotRect[] = [];

      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      let interiorTransparentRatio = 0;
      if (ctx) {
        ctx.drawImage(img, 0, 0, sw, sh);
        const { data } = ctx.getImageData(0, 0, sw, sh);
        const visited = new Uint8Array(sw * sh);
        const totalPixels = sw * sh;

        const isHole = (idx: number) => data[idx * 4 + 3] < 128;

        const ix0 = Math.max(1, Math.floor(sw * 0.08));
        const ix1 = Math.min(sw - 1, Math.ceil(sw * 0.92));
        const iy0 = Math.max(1, Math.floor(sh * 0.08));
        const iy1 = Math.min(sh - 1, Math.ceil(sh * 0.92));
        let interiorTotal = 0;
        let interiorTransparent = 0;
        for (let y = iy0; y < iy1; y += 1) {
          for (let x = ix0; x < ix1; x += 1) {
            interiorTotal += 1;
            if (isHole(y * sw + x)) interiorTransparent += 1;
          }
        }
        interiorTransparentRatio =
          interiorTotal > 0 ? interiorTransparent / interiorTotal : 0;

        for (let y = 1; y < sh - 1; y += 1) {
          for (let x = 1; x < sw - 1; x += 1) {
            const start = y * sw + x;
            if (visited[start] || !isHole(start)) continue;

            const queue = [start];
            visited[start] = 1;
            let head = 0;
            let minX = x;
            let maxX = x;
            let minY = y;
            let maxY = y;
            let count = 0;
            let touchesBorder = false;

            while (head < queue.length) {
              const cur = queue[head++];
              const cx = cur % sw;
              const cy = Math.floor(cur / sw);
              count += 1;
              if (cx < minX) minX = cx;
              if (cx > maxX) maxX = cx;
              if (cy < minY) minY = cy;
              if (cy > maxY) maxY = cy;
              if (cx === 0 || cy === 0 || cx === sw - 1 || cy === sh - 1) {
                touchesBorder = true;
              }

              const neighbors = [cur - 1, cur + 1, cur - sw, cur + sw];
              for (const n of neighbors) {
                if (n < 0 || n >= totalPixels || visited[n]) continue;
                const nx = n % sw;
                if (Math.abs(nx - cx) > 1) continue;
                if (isHole(n)) {
                  visited[n] = 1;
                  queue.push(n);
                }
              }
            }

            const boxW = (maxX - minX + 1) / sw;
            const boxH = (maxY - minY + 1) / sh;
            // Chỉ nhận vùng lỗ bên trong Frame có kích thước đáng kể (>= 8% chiều rộng/cao)
            if (!touchesBorder && count >= totalPixels * 0.012 && boxW >= 0.08 && boxH >= 0.06) {
              detectedSlots.push({
                x: minX / sw,
                y: minY / sh,
                width: boxW,
                height: boxH,
              });
            }
          }
        }
      }

      // Sắp xếp thứ tự đọc: từ trên xuống dưới, trái sang phải
      detectedSlots.sort((a, b) => {
        if (Math.abs(a.y - b.y) > 0.05) return a.y - b.y;
        return a.x - b.x;
      });

      resolve({
        pixelWidth: pw,
        pixelHeight: ph,
        suggestedWidthMm: Math.max(20, suggestedWidthMm),
        suggestedHeightMm: Math.max(20, suggestedHeightMm),
        detectedSlots,
        overlayMode: 'under-frame',
        punchSlotsOnOpaqueFrame:
          detectedSlots.length === 0 && interiorTransparentRatio < 0.03,
      });
    };
    img.onerror = () => reject(new Error('Không phân tích được ảnh Frame'));
    img.src = dataUrl;
  });
}

function groupSlotsIntoRows(slots: PhotoboothSlotRect[]): number[][] {
  if (slots.length === 0) return [];
  const avgH = slots.reduce((s, x) => s + x.height, 0) / slots.length;
  const rowTol = Math.max(0.03, avgH * 0.45);
  const indexed = slots
    .map((slot, index) => ({
      slot,
      index,
      cy: slot.y + slot.height / 2,
    }))
    .sort((a, b) => a.cy - b.cy);

  const rows: { indices: number[]; avgCy: number }[] = [];
  for (const item of indexed) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(item.cy - last.avgCy) <= rowTol) {
      last.indices.push(item.index);
      last.avgCy =
        last.indices.reduce(
          (sum, i) => sum + slots[i].y + slots[i].height / 2,
          0
        ) / last.indices.length;
    } else {
      rows.push({ indices: [item.index], avgCy: item.cy });
    }
  }

  return rows.map((r) => r.indices.sort((ia, ib) => slots[ia].x - slots[ib].x));
}

export interface SlotsSpacingSummary {
  isUniformGrid: boolean;
  rows: number;
  cols: number;
  gapXMm: number;
  gapYMm: number;
}

/**
 * Đo số hàng × cột và khe hở ngang/dọc thực tế (mm) của danh sách ô ảnh hiện tại.
 */
export function inspectSlotsSpacing(
  slots: PhotoboothSlotRect[],
  frameWidthMm: number,
  frameHeightMm: number
): SlotsSpacingSummary {
  if (slots.length === 0) {
    return { isUniformGrid: false, rows: 0, cols: 0, gapXMm: 0, gapYMm: 0 };
  }
  const rowGroups = groupSlotsIntoRows(slots);
  const rows = rowGroups.length;
  const cols = rowGroups[0]?.length ?? 1;
  const isUniformGrid =
    rows > 0 && cols > 0 && rowGroups.every((r) => r.length === cols);

  const minLeft = Math.min(...slots.map((s) => s.x));
  const maxRight = Math.max(...slots.map((s) => s.x + s.width));
  const minTop = Math.min(...slots.map((s) => s.y));
  const maxBottom = Math.max(...slots.map((s) => s.y + s.height));
  const avgW = slots.reduce((s, x) => s + x.width, 0) / slots.length;
  const avgH = slots.reduce((s, x) => s + x.height, 0) / slots.length;

  const rawGapXNorm =
    cols > 1 ? Math.max(0, (maxRight - minLeft - cols * avgW) / (cols - 1)) : 0;
  const rawGapYNorm =
    rows > 1 ? Math.max(0, (maxBottom - minTop - rows * avgH) / (rows - 1)) : 0;

  return {
    isUniformGrid,
    rows,
    cols,
    gapXMm: Math.round(rawGapXNorm * frameWidthMm * 10) / 10,
    gapYMm: Math.round(rawGapYNorm * frameHeightMm * 10) / 10,
  };
}

export interface GridSlotsMmSpec {
  rows: number;
  cols: number;
  startXMm: number;
  startYMm: number;
  slotWidthMm: number;
  slotHeightMm: number;
  gapXMm: number;
  gapYMm: number;
}

/**
 * Tạo danh sách tọa độ các ô ảnh chuẩn hóa [0..1] trực tiếp từ thông số milimét
 * (vị trí ô #1, kích thước mỗi ô, và khe hở ngang/dọc) để không cần kéo tay thủ công.
 */
export function buildGridSlotsFromMm(
  frameWidthMm: number,
  frameHeightMm: number,
  spec: GridSlotsMmSpec
): PhotoboothSlotRect[] {
  const safeFrameW = Math.max(10, frameWidthMm);
  const safeFrameH = Math.max(10, frameHeightMm);
  const rows = Math.max(1, Math.min(8, Math.round(spec.rows || 1)));
  const cols = Math.max(1, Math.min(8, Math.round(spec.cols || 1)));
  const wNorm = Math.max(0.03, Math.min(1, spec.slotWidthMm / safeFrameW));
  const hNorm = Math.max(0.03, Math.min(1, spec.slotHeightMm / safeFrameH));
  const startX = Math.max(0, Math.min(1 - wNorm, spec.startXMm / safeFrameW));
  const startY = Math.max(0, Math.min(1 - hNorm, spec.startYMm / safeFrameH));
  const gapX = Math.max(0, spec.gapXMm / safeFrameW);
  const gapY = Math.max(0, spec.gapYMm / safeFrameH);

  const slots: PhotoboothSlotRect[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = Math.max(0, Math.min(1 - wNorm, startX + c * (wNorm + gapX)));
      const y = Math.max(0, Math.min(1 - hNorm, startY + r * (hNorm + gapY)));
      slots.push({ x, y, width: wNorm, height: hNorm });
    }
  }
  return slots;
}

/**
 * Cân thẳng tất cả các hàng ngang & cột dọc và chia đều giãn cách giữa các ô
 * dựa trên khung bao ngoài hiện tại, hoặc áp mức khe hở ngang/dọc theo mm chính xác.
 */
export function alignAndDistributeSlots(
  slots: PhotoboothSlotRect[],
  options?: {
    frameWidthMm?: number;
    frameHeightMm?: number;
    gapXMm?: number;
    gapYMm?: number;
    rows?: number;
    cols?: number;
  }
): PhotoboothSlotRect[] {
  if (slots.length <= 1) return slots.map((s) => ({ ...s }));

  const rowGroups = groupSlotsIntoRows(slots);
  let rows = rowGroups.length;
  let cols = rowGroups[0]?.length ?? 1;
  let isUniformGrid = rowGroups.every((r) => r.length === cols);

  if (
    !isUniformGrid &&
    options?.rows &&
    options?.cols &&
    options.rows * options.cols === slots.length
  ) {
    rows = options.rows;
    cols = options.cols;
    isUniformGrid = true;
  }

  const next = slots.map((s) => ({ ...s }));

  if (isUniformGrid) {
    const minLeft = Math.min(...slots.map((s) => s.x));
    const maxRight = Math.max(...slots.map((s) => s.x + s.width));
    const minTop = Math.min(...slots.map((s) => s.y));
    const maxBottom = Math.max(...slots.map((s) => s.y + s.height));
    const boundW = Math.max(0.05 * cols, maxRight - minLeft);
    const boundH = Math.max(0.05 * rows, maxBottom - minTop);

    const frameW = Math.max(1, options?.frameWidthMm ?? 100);
    const frameH = Math.max(1, options?.frameHeightMm ?? 150);

    const avgW = slots.reduce((s, x) => s + x.width, 0) / slots.length;
    const avgH = slots.reduce((s, x) => s + x.height, 0) / slots.length;

    let slotW: number;
    let gapX: number;
    if (cols === 1) {
      slotW = Math.min(boundW, avgW);
      gapX = 0;
    } else if (options?.gapXMm !== undefined) {
      const requestedGapX = Math.max(0, options.gapXMm / frameW);
      const maxGapX = Math.max(0, (boundW - cols * 0.04) / (cols - 1));
      gapX = Math.min(requestedGapX, maxGapX);
      slotW = (boundW - (cols - 1) * gapX) / cols;
    } else {
      slotW = Math.min(avgW, (boundW - (cols - 1) * 0.005) / cols);
      gapX = (boundW - cols * slotW) / (cols - 1);
    }

    let slotH: number;
    let gapY: number;
    if (rows === 1) {
      slotH = Math.min(boundH, avgH);
      gapY = 0;
    } else if (options?.gapYMm !== undefined) {
      const requestedGapY = Math.max(0, options.gapYMm / frameH);
      const maxGapY = Math.max(0, (boundH - rows * 0.04) / (rows - 1));
      gapY = Math.min(requestedGapY, maxGapY);
      slotH = (boundH - (rows - 1) * gapY) / rows;
    } else {
      slotH = Math.min(avgH, (boundH - (rows - 1) * 0.005) / rows);
      gapY = (boundH - rows * slotH) / (rows - 1);
    }

    const startX =
      cols === 1 ? minLeft + (boundW - slotW) / 2 : minLeft;
    const startY =
      rows === 1 ? minTop + (boundH - slotH) / 2 : minTop;

    const ordered: PhotoboothSlotRect[] = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ordered.push({
          x: startX + c * (slotW + gapX),
          y: startY + r * (slotH + gapY),
          width: slotW,
          height: slotH,
        });
      }
    }
    return ordered;
  }

  // Trường hợp số ô mỗi hàng khác nhau (collage tự do): cân thẳng theo từng hàng
  for (const rIndices of rowGroups) {
    const avgY = rIndices.reduce((s, i) => s + slots[i].y, 0) / rIndices.length;
    const avgH =
      rIndices.reduce((s, i) => s + slots[i].height, 0) / rIndices.length;
    for (const idx of rIndices) {
      next[idx] = { ...next[idx], y: avgY, height: avgH };
    }
    if (rIndices.length >= 2) {
      const rMinX = Math.min(...rIndices.map((i) => slots[i].x));
      const rMaxX = Math.max(
        ...rIndices.map((i) => slots[i].x + slots[i].width)
      );
      const totalItemW = rIndices.reduce((s, i) => s + slots[i].width, 0);
      const stepGap = Math.max(
        0,
        (rMaxX - rMinX - totalItemW) / (rIndices.length - 1)
      );
      let cursorX = rMinX;
      for (const idx of rIndices) {
        next[idx] = { ...next[idx], x: cursorX };
        cursorX += next[idx].width + stepGap;
      }
    }
  }

  return next;
}
