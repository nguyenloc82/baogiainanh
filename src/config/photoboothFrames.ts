import { loadHtmlImage } from '../core/imageUtils';
import { readLocalJson, writeLocalJson } from '../core/storageUtils';
import type {
  PhotoboothFrame,
  PhotoboothSlotArea,
  PhotoboothSlotRect,
  PhotoboothSlotShape,
} from '../types';
import { THEME_COLORS } from './themeColors';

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

/** Frame tạm chỉ dùng khi chưa có frame nào được thêm */
export const FALLBACK_PHOTOBOOTH_FRAME: PhotoboothFrame = {
  id: '__empty__',
  name: 'Chưa có Frame',
  slotPreset: 'strip-4',
  slotCount: 4,
  widthMm: 100,
  heightMm: 150,
  backgroundColor: THEME_COLORS.paperBg,
  textColor: THEME_COLORS.textBody,
  accentColor: THEME_COLORS.borderStrong,
};

const CUSTOM_FRAMES_STORAGE_KEY = 'print-layout-a4-pro.photobooth-frames.v1';
const STANDARD_FRAMES_STORAGE_KEY = 'print-layout-a4-pro.standard-frames.v1';

function loadFramesByKey(storageKey: string): PhotoboothFrame[] {
  const parsed = readLocalJson<unknown>(storageKey, []);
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
}

function saveFramesByKey(storageKey: string, frames: PhotoboothFrame[]): void {
  writeLocalJson(storageKey, frames);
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

export type FrameSlotDetectionMethod = 'alpha' | 'opaque' | 'none';

export function toFrameSlotDetectionMethod(
  method: FrameSlotDetectionMethod
): PhotoboothFrame['slotDetectionMethod'] {
  return method === 'alpha' || method === 'opaque' ? method : 'grid';
}

const FRAME_USAGE_STORAGE_KEY = 'print-layout-a4-pro.frame-usage.v1';

export interface FrameUsageEntry {
  count: number;
  lastUsedAt: number;
}

export type FrameUsageMap = Record<string, FrameUsageEntry>;

export function loadFrameUsageMap(): FrameUsageMap {
  const parsed = readLocalJson<unknown>(FRAME_USAGE_STORAGE_KEY, null);
  if (!parsed || typeof parsed !== 'object') return {};
  const out: FrameUsageMap = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (v && typeof v === 'object') {
      const entry = v as { count?: unknown; lastUsedAt?: unknown };
      const count = Number(entry.count);
      const lastUsedAt = Number(entry.lastUsedAt);
      if (Number.isFinite(count) && count > 0) {
        out[k] = {
          count,
          lastUsedAt: Number.isFinite(lastUsedAt) ? lastUsedAt : 0,
        };
      }
    }
  }
  return out;
}

export function recordFrameUsage(
  frameId: string,
  prevMap?: FrameUsageMap,
  nowMs = Date.now()
): FrameUsageMap {
  if (!frameId || frameId === FALLBACK_PHOTOBOOTH_FRAME.id) {
    return prevMap ?? loadFrameUsageMap();
  }
  const base = prevMap ?? loadFrameUsageMap();
  const prev = base[frameId];
  const next: FrameUsageMap = {
    ...base,
    [frameId]: {
      count: (prev?.count ?? 0) + 1,
      lastUsedAt: Math.max(prev?.lastUsedAt ?? 0, nowMs),
    },
  };
  writeLocalJson(FRAME_USAGE_STORAGE_KEY, next);
  return next;
}

/**
 * Tìm kiếm frame theo từ khóa, hoặc trả về tối đa `limit` frame sử dụng gần đây / nhiều nhất.
 */
export function selectFramesForPicker(
  frames: PhotoboothFrame[],
  options: {
    query?: string;
    usageMap?: FrameUsageMap;
    selectedFrameId?: string;
    limit?: number;
  }
): PhotoboothFrame[] {
  const limit = Math.max(1, options.limit ?? 5);
  const usageMap = options.usageMap ?? {};
  const q = (options.query ?? '').trim().toLowerCase();

  const indexById = new Map<string, number>();
  frames.forEach((f, idx) => indexById.set(f.id, idx));

  const sortByUsage = (list: PhotoboothFrame[]): PhotoboothFrame[] =>
    [...list].sort((a, b) => {
      const ua = usageMap[a.id];
      const ub = usageMap[b.id];
      const countDiff = (ub?.count ?? 0) - (ua?.count ?? 0);
      if (countDiff !== 0) return countDiff;
      const timeDiff = (ub?.lastUsedAt ?? 0) - (ua?.lastUsedAt ?? 0);
      if (timeDiff !== 0) return timeDiff;
      return (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0);
    });

  if (q) {
    const matched = frames.filter((f) => {
      const hay = `${f.name} ${f.widthMm}x${f.heightMm} ${f.widthMm} ${f.heightMm} ${f.slotCount}`.toLowerCase();
      return hay.includes(q);
    });
    return sortByUsage(matched);
  }

  const sorted = sortByUsage(frames);
  const top = sorted.slice(0, limit);
  if (
    options.selectedFrameId &&
    top.length === limit &&
    !top.some((f) => f.id === options.selectedFrameId)
  ) {
    const active = frames.find((f) => f.id === options.selectedFrameId);
    if (active) {
      top[limit - 1] = active;
    }
  }
  return top;
}

export interface AnalyzedFrameResult {
  pixelWidth: number;
  pixelHeight: number;
  suggestedWidthMm: number;
  suggestedHeightMm: number;
  detectedSlots: PhotoboothSlotRect[];
  detectionMethod: FrameSlotDetectionMethod;
  inferredRows: number;
  inferredCols: number;
  punchSlotsOnOpaqueFrame: boolean;
}

interface DetectedSlotsResult {
  detectedSlots: PhotoboothSlotRect[];
  method: FrameSlotDetectionMethod;
  interiorTransparentRatio: number;
}

interface RawBoxCandidate {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  count: number;
  meanR: number;
  meanG: number;
  meanB: number;
  score: number;
  shape?: PhotoboothSlotShape;
}

function sortSlotsReadingOrder(slots: PhotoboothSlotRect[]): PhotoboothSlotRect[] {
  if (slots.length <= 1) return slots.map((s) => ({ ...s }));
  const rowGroups = groupSlotsIntoRows(slots);
  return rowGroups.flatMap((indices) => indices.map((i) => ({ ...slots[i] })));
}

/**
 * Chuẩn hóa nhẹ các ô đã nhận diện nếu chúng vốn tạo thành một lưới đều hàng × cột,
 * giúp các ô có kích thước đồng nhất và thẳng hàng tuyệt đối mà không làm lệch các bố cục tự do.
 */
export function regularizeDetectedGridSlots(
  slots: PhotoboothSlotRect[]
): PhotoboothSlotRect[] {
  if (slots.length <= 1) return slots.map((s) => ({ ...s }));
  const ordered = sortSlotsReadingOrder(slots);
  const rowGroups = groupSlotsIntoRows(ordered);
  const rows = rowGroups.length;
  const cols = rowGroups[0]?.length ?? 0;
  if (rows === 0 || cols === 0 || !rowGroups.every((r) => r.length === cols)) {
    return ordered;
  }

  const rowMetrics = rowGroups.map((indices) => {
    const ys = indices.map((i) => ordered[i].y);
    const hs = indices.map((i) => ordered[i].height);
    const avgY = ys.reduce((a, b) => a + b, 0) / indices.length;
    const avgH = hs.reduce((a, b) => a + b, 0) / indices.length;
    const aligned =
      ys.every((v) => Math.abs(v - avgY) <= 0.015) &&
      hs.every((v) => Math.abs(v - avgH) <= 0.018);
    return { avgY, avgH, aligned };
  });

  const colIndicesList = Array.from({ length: cols }, (_, c) =>
    rowGroups.map((r) => r[c])
  );
  const colMetrics = colIndicesList.map((indices) => {
    const xs = indices.map((i) => ordered[i].x);
    const ws = indices.map((i) => ordered[i].width);
    const avgX = xs.reduce((a, b) => a + b, 0) / indices.length;
    const avgW = ws.reduce((a, b) => a + b, 0) / indices.length;
    const aligned =
      xs.every((v) => Math.abs(v - avgX) <= 0.015) &&
      ws.every((v) => Math.abs(v - avgW) <= 0.018);
    return { avgX, avgW, aligned };
  });

  if (
    !rowMetrics.every((m) => m.aligned) ||
    !colMetrics.every((m) => m.aligned)
  ) {
    return ordered;
  }

  const allWs = colMetrics.map((m) => m.avgW);
  const allHs = rowMetrics.map((m) => m.avgH);
  const uniformSize =
    Math.max(...allWs) - Math.min(...allWs) <= 0.016 &&
    Math.max(...allHs) - Math.min(...allHs) <= 0.016;
  const globalW = allWs.reduce((a, b) => a + b, 0) / allWs.length;
  const globalH = allHs.reduce((a, b) => a + b, 0) / allHs.length;

  const result: PhotoboothSlotRect[] = new Array(ordered.length);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const idx = rowGroups[r][c];
      const w = uniformSize ? globalW : colMetrics[c].avgW;
      const h = uniformSize ? globalH : rowMetrics[r].avgH;
      const cx = colMetrics[c].avgX + colMetrics[c].avgW / 2;
      const cy = rowMetrics[r].avgY + rowMetrics[r].avgH / 2;
      result[idx] = {
        ...ordered[idx],
        x: Math.max(0, Math.min(1 - w, cx - w / 2)),
        y: Math.max(0, Math.min(1 - h, cy - h / 2)),
        width: w,
        height: h,
      };
    }
  }
  return result;
}

/**
 * Nhân bản & đối xứng các ô từ nửa khung có sẵn sang nửa đối diện (hữu ích cho Frame 2 dải trái-phải
 * khi mỗi hàng có hình dáng hoặc kích thước khác nhau).
 */
export function mirrorSlotsHorizontally(
  slots: PhotoboothSlotRect[]
): PhotoboothSlotRect[] {
  if (slots.length === 0) return [];
  const leftSlots = slots.filter((s) => s.x + s.width / 2 < 0.5);
  const rightSlots = slots.filter((s) => s.x + s.width / 2 >= 0.5);
  const source =
    leftSlots.length >= rightSlots.length && leftSlots.length > 0
      ? leftSlots
      : rightSlots;

  const mirrored = source.map((s) => ({
    ...s,
    x: Math.max(0, Math.min(1 - s.width, 1 - (s.x + s.width))),
  }));

  return sortSlotsReadingOrder([...source.map((s) => ({ ...s })), ...mirrored]);
}

function inferSlotShapeFromMask(
  isInside: (x: number, y: number) => boolean,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): PhotoboothSlotShape | undefined {
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  if (bw < 10 || bh < 10) return undefined;

  const cw = Math.max(2, Math.floor(bw * 0.14));
  const ch = Math.max(2, Math.floor(bh * 0.14));

  const regionFill = (x0: number, x1: number, y0: number, y1: number) => {
    let total = 0;
    let hits = 0;
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        total += 1;
        if (isInside(x, y)) hits += 1;
      }
    }
    return total > 0 ? hits / total : 0;
  };

  const tl = regionFill(minX, minX + cw - 1, minY, minY + ch - 1);
  const tr = regionFill(maxX - cw + 1, maxX, minY, minY + ch - 1);
  const bl = regionFill(minX, minX + cw - 1, maxY - ch + 1, maxY);
  const br = regionFill(maxX - cw + 1, maxX, maxY - ch + 1, maxY);

  const topAvg = (tl + tr) / 2;
  const botAvg = (bl + br) / 2;

  if (topAvg < 0.35 && botAvg < 0.35) return 'ellipse';
  if (tl < 0.72 && tr < 0.72 && bl < 0.72 && br < 0.72) return 'rounded';
  return undefined;
}

function boxOverlapRatio(a: PhotoboothSlotRect, b: PhotoboothSlotRect): {
  interOverA: number;
  interOverB: number;
  interOverMin: number;
} {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.min(a.y + a.height, b.y + b.height);
  if (x1 <= x0 || y1 <= y0) {
    return { interOverA: 0, interOverB: 0, interOverMin: 0 };
  }
  const inter = (x1 - x0) * (y1 - y0);
  const areaA = Math.max(1e-6, a.width * a.height);
  const areaB = Math.max(1e-6, b.width * b.height);
  return {
    interOverA: inter / areaA,
    interOverB: inter / areaB,
    interOverMin: inter / Math.min(areaA, areaB),
  };
}

function refineOpaqueBoxEdges(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cand: RawBoxCandidate
): RawBoxCandidate {
  let { minX, maxX, minY, maxY } = cand;
  const { meanR, meanG, meanB } = cand;

  const isMatch = (x: number, y: number) => {
    const off = (y * width + x) * 4;
    if (data[off + 3] < 128) return false;
    const dist =
      Math.abs(data[off] - meanR) +
      Math.abs(data[off + 1] - meanG) +
      Math.abs(data[off + 2] - meanB);
    return dist <= 32;
  };

  const colMatches = (x: number, yStart: number, yEnd: number) => {
    if (x <= 0 || x >= width - 1) return false;
    const span = Math.max(1, yEnd - yStart);
    const s0 = yStart + Math.floor(span * 0.15);
    const s1 = yEnd - Math.floor(span * 0.15);
    let total = 0;
    let matched = 0;
    for (let y = s0; y <= s1; y += 1) {
      total += 1;
      if (isMatch(x, y)) matched += 1;
    }
    return total > 0 && matched / total >= 0.65;
  };

  const rowMatches = (y: number, xStart: number, xEnd: number) => {
    if (y <= 0 || y >= height - 1) return false;
    const span = Math.max(1, xEnd - xStart);
    const s0 = xStart + Math.floor(span * 0.15);
    const s1 = xEnd - Math.floor(span * 0.15);
    let total = 0;
    let matched = 0;
    for (let x = s0; x <= s1; x += 1) {
      total += 1;
      if (isMatch(x, y)) matched += 1;
    }
    return total > 0 && matched / total >= 0.65;
  };

  for (let step = 0; step < 3; step += 1) {
    if (colMatches(minX - 1, minY, maxY)) minX -= 1;
    else break;
  }
  for (let step = 0; step < 3; step += 1) {
    if (colMatches(maxX + 1, minY, maxY)) maxX += 1;
    else break;
  }
  for (let step = 0; step < 3; step += 1) {
    if (rowMatches(minY - 1, minX, maxX)) minY -= 1;
    else break;
  }
  for (let step = 0; step < 3; step += 1) {
    if (rowMatches(maxY + 1, minX, maxX)) maxY += 1;
    else break;
  }

  return { ...cand, minX, maxX, minY, maxY };
}

function measureBorderContrast(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cand: RawBoxCandidate
): number {
  const { minX, maxX, minY, maxY, meanR, meanG, meanB } = cand;
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const samplesPerSide = 10;

  const hasContrastAt = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return true;
    const off = (y * width + x) * 4;
    if (data[off + 3] < 128) return true;
    const dist =
      Math.abs(data[off] - meanR) +
      Math.abs(data[off + 1] - meanG) +
      Math.abs(data[off + 2] - meanB);
    return dist >= 18;
  };

  let contrastSides = 0;
  let totalHits = 0;
  let totalChecks = 0;

  const checkEdgePoint = (px: number, py: number, dx: number, dy: number) => {
    for (let d = 1; d <= 3; d += 1) {
      if (hasContrastAt(px + dx * d, py + dy * d)) return true;
    }
    return false;
  };

  const sideSpecs: {
    getPoint: (t: number) => [number, number];
    dx: number;
    dy: number;
  }[] = [
    {
      getPoint: (t) => [Math.round(minX + t * (bw - 1)), minY],
      dx: 0,
      dy: -1,
    },
    {
      getPoint: (t) => [Math.round(minX + t * (bw - 1)), maxY],
      dx: 0,
      dy: 1,
    },
    {
      getPoint: (t) => [minX, Math.round(minY + t * (bh - 1))],
      dx: -1,
      dy: 0,
    },
    {
      getPoint: (t) => [maxX, Math.round(minY + t * (bh - 1))],
      dx: 1,
      dy: 0,
    },
  ];

  for (const side of sideSpecs) {
    let sideHits = 0;
    for (let i = 0; i < samplesPerSide; i += 1) {
      const t = 0.15 + (0.7 * i) / (samplesPerSide - 1);
      const [px, py] = side.getPoint(t);
      totalChecks += 1;
      if (checkEdgePoint(px, py, side.dx, side.dy)) {
        sideHits += 1;
        totalHits += 1;
      }
    }
    if (sideHits / samplesPerSide >= 0.4) {
      contrastSides += 1;
    }
  }

  const ratio = totalChecks > 0 ? totalHits / totalChecks : 0;
  return contrastSides >= 3 ? ratio : 0;
}

function detectAlphaHoleSlots(
  data: Uint8ClampedArray,
  sw: number,
  sh: number
): PhotoboothSlotRect[] {
  const totalPixels = sw * sh;
  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  const isHole = (idx: number) => data[idx * 4 + 3] < 128;
  const raw: { slot: PhotoboothSlotRect; area: number }[] = [];

  for (let y = 1; y < sh - 1; y += 1) {
    for (let x = 1; x < sw - 1; x += 1) {
      const start = y * sw + x;
      if (visited[start] || !isHole(start)) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;
      let touchesBorder = false;

      while (head < tail) {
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
          if (Math.abs((n % sw) - cx) > 1) continue;
          if (isHole(n)) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
      }

      const boxW = (maxX - minX + 1) / sw;
      const boxH = (maxY - minY + 1) / sh;
      if (
        !touchesBorder &&
        count >= totalPixels * 0.008 &&
        boxW >= 0.07 &&
        boxH >= 0.05
      ) {
        const shape = inferSlotShapeFromMask(
          (px, py) => isHole(py * sw + px),
          minX,
          maxX,
          minY,
          maxY
        );
        raw.push({
          slot: {
            x: minX / sw,
            y: minY / sh,
            width: boxW,
            height: boxH,
            ...(shape ? { shape } : {}),
          },
          area: boxW * boxH,
        });
      }
    }
  }

  if (raw.length >= 3) {
    const sortedAreas = [...raw.map((r) => r.area)].sort((a, b) => a - b);
    const medianArea = sortedAreas[Math.floor(sortedAreas.length / 2)];
    const filtered = raw.filter((r) => r.area >= medianArea * 0.25);
    if (filtered.length > 0) {
      return regularizeDetectedGridSlots(filtered.map((r) => r.slot));
    }
  }

  return regularizeDetectedGridSlots(raw.map((r) => r.slot));
}

function detectOpaqueWindowSlots(
  data: Uint8ClampedArray,
  sw: number,
  sh: number
): PhotoboothSlotRect[] {
  const totalPixels = sw * sh;
  const isBoundary = new Uint8Array(totalPixels);

  const pairExceeds = (idxA: number, idxB: number, manhattanMax: number, chanMax: number) => {
    const aOff = idxA * 4;
    const bOff = idxB * 4;
    const dR = Math.abs(data[aOff] - data[bOff]);
    const dG = Math.abs(data[aOff + 1] - data[bOff + 1]);
    const dB = Math.abs(data[aOff + 2] - data[bOff + 2]);
    return dR + dG + dB >= manhattanMax || Math.max(dR, dG, dB) >= chanMax;
  };

  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      const idx = y * sw + x;
      if (
        x === 0 ||
        y === 0 ||
        x === sw - 1 ||
        y === sh - 1 ||
        data[idx * 4 + 3] < 128
      ) {
        isBoundary[idx] = 1;
        continue;
      }
      if (
        pairExceeds(idx, idx + 1, 22, 11) ||
        pairExceeds(idx, idx + sw, 22, 11) ||
        pairExceeds(idx, idx + sw + 1, 24, 12) ||
        (x + 2 < sw && pairExceeds(idx, idx + 2, 30, 14)) ||
        (y + 2 < sh && pairExceeds(idx, idx + sw * 2, 30, 14))
      ) {
        isBoundary[idx] = 1;
      }
    }
  }

  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  const candidates: RawBoxCandidate[] = [];

  for (let y = 1; y < sh - 1; y += 1) {
    for (let x = 1; x < sw - 1; x += 1) {
      const start = y * sw + x;
      if (visited[start] || isBoundary[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;
      let touchesBorder = false;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumR2 = 0;
      let sumG2 = 0;
      let sumB2 = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % sw;
        const cy = Math.floor(cur / sw);
        const off = cur * 4;
        const r = data[off];
        const g = data[off + 1];
        const b = data[off + 2];
        count += 1;
        sumR += r;
        sumG += g;
        sumB += b;
        sumR2 += r * r;
        sumG2 += g * g;
        sumB2 += b * b;

        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        if (cx <= 1 || cy <= 1 || cx >= sw - 2 || cy >= sh - 2) {
          touchesBorder = true;
        }

        const neighbors = [cur - 1, cur + 1, cur - sw, cur + sw];
        for (const n of neighbors) {
          if (n < 0 || n >= totalPixels || visited[n] || isBoundary[n]) continue;
          if (Math.abs((n % sw) - cx) > 1) continue;
          visited[n] = 1;
          queue[tail++] = n;
        }
      }

      const bwPx = maxX - minX + 1;
      const bhPx = maxY - minY + 1;
      const boxW = bwPx / sw;
      const boxH = bhPx / sh;
      if (
        touchesBorder ||
        count < totalPixels * 0.008 ||
        boxW < 0.07 ||
        boxH < 0.05 ||
        boxW > 0.96 ||
        boxH > 0.96
      ) {
        continue;
      }

      const fillRatio = count / (bwPx * bhPx);
      if (fillRatio < 0.58) continue;

      const meanR = sumR / count;
      const meanG = sumG / count;
      const meanB = sumB / count;
      const varTotal =
        Math.max(0, sumR2 / count - meanR * meanR) +
        Math.max(0, sumG2 / count - meanG * meanG) +
        Math.max(0, sumB2 / count - meanB * meanB);
      if (varTotal > 1200) continue;

      // Kiểm tra độ đồng nhất dày đặc bên trong 76% vùng lõi & loại bỏ ô chứa dòng chữ banner (VD: "PHOTOBOOTH")
      const gx0 = minX + Math.floor(bwPx * 0.12);
      const gx1 = maxX - Math.floor(bwPx * 0.12);
      const gy0 = minY + Math.floor(bhPx * 0.12);
      const gy1 = maxY - Math.floor(bhPx * 0.12);
      const stepScanX = Math.max(1, Math.floor((gx1 - gx0 + 1) / 28));
      const stepScanY = Math.max(1, Math.floor((gy1 - gy0 + 1) / 28));
      let solidSamples = 0;
      let totalGridSamples = 0;
      let inkSamples = 0;
      let inkMinX = sw;
      let inkMaxX = -1;
      for (let py = gy0; py <= gy1; py += stepScanY) {
        for (let px = gx0; px <= gx1; px += stepScanX) {
          const off = (py * sw + px) * 4;
          totalGridSamples += 1;
          const dist =
            Math.abs(data[off] - meanR) +
            Math.abs(data[off + 1] - meanG) +
            Math.abs(data[off + 2] - meanB);
          if (data[off + 3] >= 128 && dist <= 36) {
            solidSamples += 1;
          } else if (dist > 45) {
            inkSamples += 1;
            if (px < inkMinX) inkMinX = px;
            if (px > inkMaxX) inkMaxX = px;
          }
        }
      }
      if (totalGridSamples === 0 || solidSamples / totalGridSamples < 0.86) {
        continue;
      }
      const inkSpanRatio =
        inkMaxX >= inkMinX ? (inkMaxX - inkMinX + 1) / Math.max(1, bwPx) : 0;
      if (inkSamples >= 8 && inkSpanRatio >= 0.36) {
        continue;
      }

      const refined = refineOpaqueBoxEdges(data, sw, sh, {
        minX,
        maxX,
        minY,
        maxY,
        count,
        meanR,
        meanG,
        meanB,
        score: fillRatio,
      });
      const borderScore = measureBorderContrast(data, sw, sh, refined);
      if (borderScore < 0.4) continue;

      const shape = inferSlotShapeFromMask(
        (px, py) => {
          const off = (py * sw + px) * 4;
          return (
            data[off + 3] >= 128 &&
            Math.abs(data[off] - meanR) +
              Math.abs(data[off + 1] - meanG) +
              Math.abs(data[off + 2] - meanB) <=
              34
          );
        },
        refined.minX,
        refined.maxX,
        refined.minY,
        refined.maxY
      );

      candidates.push({
        ...refined,
        score: fillRatio * 0.6 + borderScore * 0.4,
        shape,
      });
    }
  }

  if (candidates.length === 0) return [];

  const toNorm = (c: RawBoxCandidate): PhotoboothSlotRect => ({
    x: c.minX / sw,
    y: c.minY / sh,
    width: (c.maxX - c.minX + 1) / sw,
    height: (c.maxY - c.minY + 1) / sh,
    ...(c.shape ? { shape: c.shape } : {}),
  });

  const boxes = candidates.map((c) => ({
    cand: c,
    slot: toNorm(c),
    area: ((c.maxX - c.minX + 1) * (c.maxY - c.minY + 1)) / totalPixels,
  }));

  // Loại bỏ khung nền lớn chứa các ô con bên trong
  const nonContainers = boxes.filter((item, idx) => {
    const containsSmaller = boxes.some((other, otherIdx) => {
      if (idx === otherIdx || other.area >= item.area * 0.85) return false;
      return boxOverlapRatio(item.slot, other.slot).interOverB >= 0.85;
    });
    return !containsSmaller;
  });

  // Loại bỏ các vùng chồng lấn trùng lặp, giữ vùng có điểm chất lượng cao hơn
  const byScore = [...nonContainers].sort((a, b) => b.cand.score - a.cand.score);
  const kept: typeof boxes = [];
  for (const item of byScore) {
    const overlaps = kept.some(
      (k) => boxOverlapRatio(k.slot, item.slot).interOverMin > 0.45
    );
    if (!overlaps) kept.push(item);
  }

  let finalSlots = kept.map((k) => k.slot);
  if (kept.length >= 3) {
    const sortedAreas = [...kept.map((k) => k.area)].sort((a, b) => a - b);
    const medianArea = sortedAreas[Math.floor(sortedAreas.length / 2)];
    const filtered = kept.filter((k) => k.area >= medianArea * 0.25);
    if (filtered.length > 0) {
      finalSlots = filtered.map((k) => k.slot);
    }
  }

  return regularizeDetectedGridSlots(finalSlots);
}

/**
 * Tự động nhận diện các ô ảnh từ dữ liệu pixel RGBA:
 * - Ưu tiên quét lỗ trong suốt (PNG alpha < 128).
 * - Nếu Frame là nền đặc (JPG hoặc PNG chưa đục lỗ), tự tìm các ô cửa sổ đồng nhất có viền bao.
 */
export function detectFrameSlotsFromRgba(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  options?: { maxSlots?: number }
): DetectedSlotsResult {
  if (sw < 10 || sh < 10 || data.length < sw * sh * 4) {
    return { detectedSlots: [], method: 'none', interiorTransparentRatio: 0 };
  }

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
  const interiorTransparentRatio =
    interiorTotal > 0 ? interiorTransparent / interiorTotal : 0;

  let detectedSlots = detectAlphaHoleSlots(data, sw, sh);
  let method: FrameSlotDetectionMethod =
    detectedSlots.length > 0 ? 'alpha' : 'none';

  if (detectedSlots.length === 0 && interiorTransparentRatio < 0.25) {
    detectedSlots = detectOpaqueWindowSlots(data, sw, sh);
    if (detectedSlots.length > 0) {
      method = 'opaque';
    }
  }

  if (detectedSlots.length === 0 && interiorTransparentRatio < 0.25) {
    detectedSlots = detectMockupPhotoGridSlots(data, sw, sh, {
      bx0: 0,
      by0: 0,
      bx1: sw - 1,
      by1: sh - 1,
      minSlots: 2,
    });
    if (detectedSlots.length > 0) {
      method = 'opaque';
    }
  }

  if (options?.maxSlots === 1 && detectedSlots.length > 1) {
    detectedSlots = [
      [...detectedSlots].sort(
        (a, b) => b.width * b.height - a.width * a.height
      )[0],
    ];
  }

  return {
    detectedSlots,
    method,
    interiorTransparentRatio,
  };
}

/**
 * Nhận diện các ô ảnh chỉ bên trong một vùng khoanh (ROI) chuẩn hóa [0..1]
 * để bỏ qua tiêu đề, chữ trang trí hoặc các vùng gây nhiễu bên ngoài.
 */
export function detectFrameSlotsInRoi(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  roiNorm: PhotoboothSlotRect,
  options?: { maxSlots?: number }
): DetectedSlotsResult {
  const x0 = Math.max(0, Math.min(sw - 10, Math.floor(roiNorm.x * sw)));
  const y0 = Math.max(0, Math.min(sh - 10, Math.floor(roiNorm.y * sh)));
  const x1 = Math.max(x0 + 10, Math.min(sw, Math.ceil((roiNorm.x + roiNorm.width) * sw)));
  const y1 = Math.max(y0 + 10, Math.min(sh, Math.ceil((roiNorm.y + roiNorm.height) * sh)));
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw < 12 || rh < 12) {
    return { detectedSlots: [], method: 'none', interiorTransparentRatio: 0 };
  }

  const subData = new Uint8ClampedArray(rw * rh * 4);
  for (let y = 0; y < rh; y += 1) {
    const srcStart = ((y0 + y) * sw + x0) * 4;
    const dstStart = y * rw * 4;
    subData.set(data.subarray(srcStart, srcStart + rw * 4), dstStart);
  }

  const subRes = detectFrameSlotsFromRgba(subData, rw, rh, options);
  let mappedSlots = subRes.detectedSlots.map((s) => ({
    x: (x0 + s.x * rw) / sw,
    y: (y0 + s.y * rh) / sh,
    width: (s.width * rw) / sw,
    height: (s.height * rh) / sh,
  }));
  let method: FrameSlotDetectionMethod = subRes.method;

  if (mappedSlots.length === 0 && subRes.interiorTransparentRatio < 0.25) {
    const roiMockup = detectMockupPhotoGridSlots(data, sw, sh, {
      bx0: x0,
      by0: y0,
      bx1: x1 - 1,
      by1: y1 - 1,
      minSlots: 1,
      maxSlots: options?.maxSlots,
    });
    if (roiMockup.length > 0) {
      mappedSlots = roiMockup;
      method = 'opaque';
    }
  }

  return {
    detectedSlots: regularizeDetectedGridSlots(mappedSlots),
    method,
    interiorTransparentRatio: subRes.interiorTransparentRatio,
  };
}

function pixelManhattan(
  data: Uint8ClampedArray,
  idxA: number,
  idxB: number
): number {
  const a = idxA * 4;
  const b = idxB * 4;
  return (
    Math.abs(data[a] - data[b]) +
    Math.abs(data[a + 1] - data[b + 1]) +
    Math.abs(data[a + 2] - data[b + 2])
  );
}

function snapSampleToStraightBorders(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  rx0: number,
  rx1: number,
  ry0: number,
  ry1: number,
  padOutScale = 0.14,
  padInScale = 0.32
): { minX: number; maxX: number; minY: number; maxY: number } {
  const rw = rx1 - rx0 + 1;
  const rh = ry1 - ry0 + 1;
  const padOutX = Math.max(3, Math.min(18, Math.round(rw * padOutScale)));
  const padInX = Math.max(3, Math.min(36, Math.round(rw * padInScale)));
  const padOutY = Math.max(3, Math.min(18, Math.round(rh * padOutScale)));
  const padInY = Math.max(3, Math.min(36, Math.round(rh * padInScale)));

  const midX0 = Math.max(1, rx0 + Math.floor(rw * 0.16));
  const midX1 = Math.min(sw - 2, rx1 - Math.floor(rw * 0.16));
  const midY0 = Math.max(1, ry0 + Math.floor(rh * 0.16));
  const midY1 = Math.min(sh - 2, ry1 - Math.floor(rh * 0.16));

  const rowBorderScore = (y: number, dir: -1 | 1) => {
    const ny = y + dir;
    if (y < 1 || y >= sh - 1 || ny < 0 || ny >= sh) return 0;
    let edgeHits = 0;
    let flatOutHits = 0;
    let flatInHits = 0;
    let total = 0;
    for (let x = midX0; x <= midX1; x += 1) {
      total += 1;
      if (pixelManhattan(data, y * sw + x, ny * sw + x) >= 20) edgeHits += 1;
      if (x > midX0) {
        if (pixelManhattan(data, ny * sw + x, ny * sw + (x - 1)) <= 22) {
          flatOutHits += 1;
        }
        if (pixelManhattan(data, y * sw + x, y * sw + (x - 1)) <= 18) {
          flatInHits += 1;
        }
      }
    }
    if (total === 0) return 0;
    const edgeRatio = edgeHits / total;
    const flatRatio = flatOutHits / Math.max(1, total - 1);
    const flatInRatio = flatInHits / Math.max(1, total - 1);
    if (edgeRatio < 0.34 || flatRatio < 0.42) return 0;
    // Ưu tiên mép trong (giáp vùng ảnh bên trong) thay vì mép ngoài của đường viền phẳng
    const innerBias = 1 - 0.35 * flatInRatio;
    return (edgeRatio * 0.65 + flatRatio * 0.35) * innerBias;
  };

  const colBorderScore = (x: number, dir: -1 | 1) => {
    const nx = x + dir;
    if (x < 1 || x >= sw - 1 || nx < 0 || nx >= sw) return 0;
    let edgeHits = 0;
    let flatOutHits = 0;
    let flatInHits = 0;
    let total = 0;
    for (let y = midY0; y <= midY1; y += 1) {
      total += 1;
      if (pixelManhattan(data, y * sw + x, y * sw + nx) >= 20) edgeHits += 1;
      if (y > midY0) {
        if (pixelManhattan(data, y * sw + nx, (y - 1) * sw + nx) <= 22) {
          flatOutHits += 1;
        }
        if (pixelManhattan(data, y * sw + x, (y - 1) * sw + x) <= 18) {
          flatInHits += 1;
        }
      }
    }
    if (total === 0) return 0;
    const edgeRatio = edgeHits / total;
    const flatRatio = flatOutHits / Math.max(1, total - 1);
    const flatInRatio = flatInHits / Math.max(1, total - 1);
    if (edgeRatio < 0.34 || flatRatio < 0.42) return 0;
    const innerBias = 1 - 0.35 * flatInRatio;
    return (edgeRatio * 0.65 + flatRatio * 0.35) * innerBias;
  };

  const pickBestEdge = (
    target: number,
    lo: number,
    hi: number,
    measure: (pos: number) => number
  ) => {
    let bestPos = target;
    let bestScore = 0;
    const span = Math.max(1, hi - lo);
    for (let pos = lo; pos <= hi; pos += 1) {
      const strength = measure(pos);
      if (strength <= 0) continue;
      const proximity = 1 - 0.15 * (Math.abs(pos - target) / span);
      const score = strength * proximity;
      if (score > bestScore) {
        bestScore = score;
        bestPos = pos;
      }
    }
    return bestPos;
  };

  const minY = pickBestEdge(
    ry0,
    Math.max(1, ry0 - padOutY),
    Math.min(ry1 - 8, ry0 + padInY),
    (y) => rowBorderScore(y, -1)
  );
  const maxY = pickBestEdge(
    ry1,
    Math.max(minY + 8, ry1 - padInY),
    Math.min(sh - 2, ry1 + padOutY),
    (y) => rowBorderScore(y, 1)
  );
  const minX = pickBestEdge(
    rx0,
    Math.max(1, rx0 - padOutX),
    Math.min(rx1 - 8, rx0 + padInX),
    (x) => colBorderScore(x, -1)
  );
  const maxX = pickBestEdge(
    rx1,
    Math.max(minX + 8, rx1 - padInX),
    Math.min(sw - 2, rx1 + padOutX),
    (x) => colBorderScore(x, 1)
  );

  return { minX, maxX, minY, maxY };
}

function detectTightBorderRingColor(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  box: { minX: number; maxX: number; minY: number; maxY: number }
): { r: number; g: number; b: number; hasConsistentBorder: boolean } {
  const bins = new Map<
    number,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();
  let total = 0;

  const pushPx = (x: number, y: number) => {
    if (x < 0 || x >= sw || y < 0 || y >= sh) return;
    const off = (y * sw + x) * 4;
    if (data[off + 3] < 128) return;
    total += 1;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = bins.get(key);
    if (cur) {
      cur.count += 1;
      cur.sumR += r;
      cur.sumG += g;
      cur.sumB += b;
    } else {
      bins.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
    }
  };

  for (let d = 1; d <= 3; d += 1) {
    for (let x = box.minX; x <= box.maxX; x += 2) {
      pushPx(x, box.minY - d);
      pushPx(x, box.maxY + d);
    }
    for (let y = box.minY; y <= box.maxY; y += 2) {
      pushPx(box.minX - d, y);
      pushPx(box.maxX + d, y);
    }
  }

  let best: { count: number; sumR: number; sumG: number; sumB: number } | null =
    null;
  for (const b of bins.values()) {
    if (!best || b.count > best.count) best = b;
  }
  if (!best || total === 0) {
    return { r: 255, g: 255, b: 255, hasConsistentBorder: false };
  }
  return {
    r: best.sumR / best.count,
    g: best.sumG / best.count,
    b: best.sumB / best.count,
    hasConsistentBorder: best.count / total >= 0.42,
  };
}

function findMatchingBorderedBoxes(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  sampleBox: { minX: number; maxX: number; minY: number; maxY: number },
  shapeHint?: PhotoboothSlotShape
): PhotoboothSlotRect[] {
  const W = sampleBox.maxX - sampleBox.minX + 1;
  const H = sampleBox.maxY - sampleBox.minY + 1;
  if (W < 8 || H < 8 || W >= sw - 2 || H >= sh - 2) return [];

  const border = detectTightBorderRingColor(data, sw, sh, sampleBox);
  const stride = sw + 1;

  // Xây bảng cộng dồn 1D theo hàng cho hEdge/hFlat/hBorder và theo cột cho vEdge/vFlat/vBorder
  const hEdgeRowPref = new Int32Array(sh * stride);
  const hFlatRowPref = new Int32Array(sh * stride);
  const hBorderRowPref = new Int32Array(sh * stride);
  const vEdgeColPref = new Int32Array(sw * (sh + 1));
  const vFlatColPref = new Int32Array(sw * (sh + 1));
  const vBorderColPref = new Int32Array(sw * (sh + 1));
  const detailSat = new Int32Array((sh + 1) * stride);
  const borderSat = new Int32Array((sh + 1) * stride);

  for (let y = 0; y < sh; y += 1) {
    let hE = 0;
    let hF = 0;
    let hB = 0;
    let dRow = 0;
    let bRow = 0;
    const rBase = y * stride;
    const satRow = (y + 1) * stride;
    const satPrev = y * stride;
    for (let x = 0; x < sw; x += 1) {
      const idx = y * sw + x;
      const off = idx * 4;
      const opaque = data[off + 3] >= 128;
      const isB =
        border.hasConsistentBorder &&
        opaque &&
        Math.abs(data[off] - border.r) +
          Math.abs(data[off + 1] - border.g) +
          Math.abs(data[off + 2] - border.b) <=
          42;
      const hasHE = y > 0 && pixelManhattan(data, idx, idx - sw) >= 20;
      const hasHF = x > 0 && opaque && pixelManhattan(data, idx, idx - 1) <= 22;
      const hasD =
        x + 1 < sw &&
        y + 1 < sh &&
        pixelManhattan(data, idx, idx + 1) + pixelManhattan(data, idx, idx + sw) >= 22;

      if (hasHE) hE += 1;
      if (hasHF) hF += 1;
      if (isB) hB += 1;
      if (hasD) dRow += 1;
      if (isB) bRow += 1;

      hEdgeRowPref[rBase + x + 1] = hE;
      hFlatRowPref[rBase + x + 1] = hF;
      hBorderRowPref[rBase + x + 1] = hB;
      detailSat[satRow + x + 1] = detailSat[satPrev + x + 1] + dRow;
      borderSat[satRow + x + 1] = borderSat[satPrev + x + 1] + bRow;
    }
  }

  for (let x = 0; x < sw; x += 1) {
    let vE = 0;
    let vF = 0;
    let vB = 0;
    const cBase = x * (sh + 1);
    for (let y = 0; y < sh; y += 1) {
      const idx = y * sw + x;
      const off = idx * 4;
      const opaque = data[off + 3] >= 128;
      const isB =
        border.hasConsistentBorder &&
        opaque &&
        Math.abs(data[off] - border.r) +
          Math.abs(data[off + 1] - border.g) +
          Math.abs(data[off + 2] - border.b) <=
          42;
      const hasVE = x > 0 && pixelManhattan(data, idx, idx - 1) >= 20;
      const hasVF = y > 0 && opaque && pixelManhattan(data, idx, idx - sw) <= 22;
      if (hasVE) vE += 1;
      if (hasVF) vF += 1;
      if (isB) vB += 1;
      vEdgeColPref[cBase + y + 1] = vE;
      vFlatColPref[cBase + y + 1] = vF;
      vBorderColPref[cBase + y + 1] = vB;
    }
  }

  const rowSum = (pref: Int32Array, y: number, x0: number, x1: number) => {
    if (y < 0 || y >= sh) return 0;
    const base = y * stride;
    return pref[base + x1 + 1] - pref[base + x0];
  };
  const colSum = (pref: Int32Array, x: number, y0: number, y1: number) => {
    if (x < 0 || x >= sw) return 0;
    const base = x * (sh + 1);
    return pref[base + y1 + 1] - pref[base + y0];
  };
  const rectSum = (sat: Int32Array, x0: number, y0: number, x1: number, y1: number) => {
    if (x1 < x0 || y1 < y0) return 0;
    return (
      sat[(y1 + 1) * stride + x1 + 1] -
      sat[y0 * stride + x1 + 1] -
      sat[(y1 + 1) * stride + x0] +
      sat[y0 * stride + x0]
    );
  };

  const sampleArea = W * H;
  const sampleDetail =
    rectSum(detailSat, sampleBox.minX, sampleBox.minY, sampleBox.maxX, sampleBox.maxY) /
    sampleArea;

  const scoreBox = (x: number, y: number): number => {
    const x1 = x + W - 1;
    const y1 = y + H - 1;
    if (x < 1 || y < 1 || x1 >= sw - 1 || y1 >= sh - 1) return 0;

    if (border.hasConsistentBorder) {
      const innerBorderRatio = rectSum(borderSat, x, y, x1, y1) / sampleArea;
      if (innerBorderRatio >= 0.65) return 0;
    }

    const halfH = Math.max(2, Math.floor(H / 2));
    const topD = rectSum(detailSat, x, y, x1, y + halfH - 1) / (W * halfH);
    const botD =
      rectSum(detailSat, x, y + halfH, x1, y1) / (W * Math.max(1, H - halfH));
    const avgD = (topD + botD) / 2;
    if (sampleDetail >= 0.08) {
      if (avgD < sampleDetail * 0.28 || Math.min(topD, botD) < sampleDetail * 0.12) {
        return 0;
      }
    }

    const topE =
      Math.max(
        rowSum(hEdgeRowPref, y - 1, x, x1),
        rowSum(hEdgeRowPref, y, x, x1),
        rowSum(hEdgeRowPref, y + 1, x, x1)
      ) / W;
    const botE =
      Math.max(
        rowSum(hEdgeRowPref, y1, x, x1),
        rowSum(hEdgeRowPref, y1 + 1, x, x1),
        rowSum(hEdgeRowPref, y1 + 2, x, x1)
      ) / W;
    const leftE =
      Math.max(
        colSum(vEdgeColPref, x - 1, y, y1),
        colSum(vEdgeColPref, x, y, y1),
        colSum(vEdgeColPref, x + 1, y, y1)
      ) / H;
    const rightE =
      Math.max(
        colSum(vEdgeColPref, x1, y, y1),
        colSum(vEdgeColPref, x1 + 1, y, y1),
        colSum(vEdgeColPref, x1 + 2, y, y1)
      ) / H;

    const minEdge = Math.min(topE, botE, leftE, rightE);
    const avgEdge = (topE + botE + leftE + rightE) / 4;
    if (shapeHint === 'ellipse') {
      if (avgEdge < 0.22) return 0;
      const ecx = x + W / 2;
      const ecy = y + H / 2;
      const erx = W / 2;
      const ery = H / 2;
      let arcHits = 0;
      const arcSteps = 24;
      for (let k = 0; k < arcSteps; k += 1) {
        const ang = (k / arcSteps) * Math.PI * 2;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const ix = Math.max(0, Math.min(sw - 1, Math.round(ecx + (erx - 1.5) * cosA)));
        const iy = Math.max(0, Math.min(sh - 1, Math.round(ecy + (ery - 1.5) * sinA)));
        const ox = Math.max(0, Math.min(sw - 1, Math.round(ecx + (erx + 1.5) * cosA)));
        const oy = Math.max(0, Math.min(sh - 1, Math.round(ecy + (ery + 1.5) * sinA)));
        if (pixelManhattan(data, iy * sw + ix, oy * sw + ox) >= 20) {
          arcHits += 1;
        }
      }
      if (arcHits / arcSteps < 0.42) return 0;
      return Math.max(avgEdge, arcHits / arcSteps);
    } else {
      if (minEdge < 0.28 || avgEdge < 0.45) return 0;
    }

    const topF =
      Math.max(
        rowSum(hFlatRowPref, y - 3, x, x1),
        rowSum(hFlatRowPref, y - 2, x, x1),
        rowSum(hFlatRowPref, y - 1, x, x1)
      ) / W;
    const botF =
      Math.max(
        rowSum(hFlatRowPref, y1 + 1, x, x1),
        rowSum(hFlatRowPref, y1 + 2, x, x1),
        rowSum(hFlatRowPref, y1 + 3, x, x1)
      ) / W;
    const leftF =
      Math.max(
        colSum(vFlatColPref, x - 3, y, y1),
        colSum(vFlatColPref, x - 2, y, y1),
        colSum(vFlatColPref, x - 1, y, y1)
      ) / H;
    const rightF =
      Math.max(
        colSum(vFlatColPref, x1 + 1, y, y1),
        colSum(vFlatColPref, x1 + 2, y, y1),
        colSum(vFlatColPref, x1 + 3, y, y1)
      ) / H;
    const avgFlatOut = (topF + botF + leftF + rightF) / 4;
    if (avgFlatOut < 0.55) return 0;

    if (!border.hasConsistentBorder) return avgEdge * 0.65 + avgFlatOut * 0.35;

    const topB =
      Math.max(
        rowSum(hBorderRowPref, y - 3, x, x1),
        rowSum(hBorderRowPref, y - 2, x, x1),
        rowSum(hBorderRowPref, y - 1, x, x1)
      ) / W;
    const botB =
      Math.max(
        rowSum(hBorderRowPref, y1 + 1, x, x1),
        rowSum(hBorderRowPref, y1 + 2, x, x1),
        rowSum(hBorderRowPref, y1 + 3, x, x1)
      ) / W;
    const leftB =
      Math.max(
        colSum(vBorderColPref, x - 3, y, y1),
        colSum(vBorderColPref, x - 2, y, y1),
        colSum(vBorderColPref, x - 1, y, y1)
      ) / H;
    const rightB =
      Math.max(
        colSum(vBorderColPref, x1 + 1, y, y1),
        colSum(vBorderColPref, x1 + 2, y, y1),
        colSum(vBorderColPref, x1 + 3, y, y1)
      ) / H;

    const avgB = (topB + botB + leftB + rightB) / 4;
    return avgEdge * 0.58 + avgFlatOut * 0.32 + avgB * 0.1;
  };

  const sampleScore = Math.max(0.5, scoreBox(sampleBox.minX, sampleBox.minY));
  const minThreshold = Math.max(0.45, sampleScore * 0.68);
  const candidates: { x: number; y: number; score: number }[] = [
    { x: sampleBox.minX, y: sampleBox.minY, score: sampleScore + 0.05 },
  ];

  const step = 2;
  for (let y = 1; y <= sh - H - 2; y += step) {
    for (let x = 1; x <= sw - W - 2; x += step) {
      const s = scoreBox(x, y);
      if (s >= minThreshold) {
        candidates.push({ x, y, score: s });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked: PhotoboothSlotRect[] = [];
  for (const c of candidates) {
    const rect: PhotoboothSlotRect = {
      x: c.x / sw,
      y: c.y / sh,
      width: W / sw,
      height: H / sh,
    };
    const overlaps = picked.some(
      (p) => boxOverlapRatio(p, rect).interOverMin >= 0.08
    );
    if (!overlaps) {
      const tight = snapSampleToStraightBorders(
        data,
        sw,
        sh,
        c.x,
        c.x + W - 1,
        c.y,
        c.y + H - 1,
        0.04,
        0.04
      );
      picked.push({
        x: tight.minX / sw,
        y: tight.minY / sh,
        width: (tight.maxX - tight.minX + 1) / sw,
        height: (tight.maxY - tight.minY + 1) / sh,
        ...(shapeHint && shapeHint !== 'rect' ? { shape: shapeHint } : {}),
      });
    }
  }

  return regularizeDetectedGridSlots(picked);
}

function collectTrueRuns(
  flags: boolean[],
  offset: number,
  length: number,
  minSpan: number,
  maxBridgeGap = 1
): [number, number][] {
  const bridged = [...flags];
  let gap = 0;
  let seenTrue = false;
  for (let i = 0; i < length; i += 1) {
    if (bridged[i]) {
      if (seenTrue && gap > 0 && gap <= maxBridgeGap) {
        for (let k = i - gap; k < i; k += 1) bridged[k] = true;
      }
      seenTrue = true;
      gap = 0;
    } else if (seenTrue) {
      gap += 1;
    }
  }

  const runs: [number, number][] = [];
  let start = -1;
  for (let i = 0; i < length; i += 1) {
    if (bridged[i]) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      if (i - start >= minSpan) {
        runs.push([offset + start, offset + i - 1]);
      }
      start = -1;
    }
  }
  if (start !== -1 && length - start >= minSpan) {
    runs.push([offset + start, offset + length - 1]);
  }
  return runs;
}

function estimateColumnBgColor(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  cx0: number,
  cx1: number,
  by0: number,
  by1: number
): { r: number; g: number; b: number; valid: boolean } {
  const bins = new Map<
    number,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();
  let total = 0;
  const pushSmooth = (x: number, y: number) => {
    if (x < 1 || x >= sw - 1 || y < 1 || y >= sh - 1) return;
    const idx = y * sw + x;
    if (data[idx * 4 + 3] < 128) return;
    if (
      pixelManhattan(data, idx, idx + 1) > 18 ||
      pixelManhattan(data, idx, idx + sw) > 18
    ) {
      return;
    }
    total += 1;
    const off = idx * 4;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = bins.get(key);
    if (cur) {
      cur.count += 1;
      cur.sumR += r;
      cur.sumG += g;
      cur.sumB += b;
    } else {
      bins.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
    }
  };

  for (let y = by0; y <= by1; y += 2) {
    for (let dx = 1; dx <= 4; dx += 1) {
      pushSmooth(cx0 - dx, y);
      pushSmooth(cx1 + dx, y);
    }
    for (let x = cx0; x <= cx1; x += 4) {
      pushSmooth(x, y);
    }
  }

  let best: { count: number; sumR: number; sumG: number; sumB: number } | null =
    null;
  for (const b of bins.values()) {
    if (!best || b.count > best.count) best = b;
  }
  if (!best || total === 0) {
    return { r: 255, g: 255, b: 255, valid: false };
  }
  return {
    r: best.sumR / best.count,
    g: best.sumG / best.count,
    b: best.sumB / best.count,
    valid: best.count / total >= 0.28,
  };
}

function measureMockupSlotConfidence(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  box: { minX: number; maxX: number; minY: number; maxY: number },
  stripBg: { r: number; g: number; b: number; valid: boolean }
): boolean {
  const bw = box.maxX - box.minX + 1;
  const bh = box.maxY - box.minY + 1;
  if (bw / sw < 0.08 || bh / sh < 0.08) return false;
  const aspect = bw / Math.max(1, bh);
  if (aspect < 0.3 || aspect > 3.2) return false;

  const halfH = Math.max(2, Math.floor(bh / 2));
  let topDetail = 0;
  let topCount = 0;
  let botDetail = 0;
  let botCount = 0;
  let bgHits = 0;
  let total = 0;

  for (let y = box.minY; y <= box.maxY; y += 2) {
    for (let x = box.minX; x <= box.maxX; x += 2) {
      const idx = y * sw + x;
      const off = idx * 4;
      if (data[off + 3] < 128) continue;
      total += 1;
      const isD =
        (x + 1 < sw && pixelManhattan(data, idx, idx + 1) >= 20) ||
        (y + 1 < sh && pixelManhattan(data, idx, idx + sw) >= 20);
      if (y < box.minY + halfH) {
        topCount += 1;
        if (isD) topDetail += 1;
      } else {
        botCount += 1;
        if (isD) botDetail += 1;
      }
      if (
        stripBg.valid &&
        Math.abs(data[off] - stripBg.r) +
          Math.abs(data[off + 1] - stripBg.g) +
          Math.abs(data[off + 2] - stripBg.b) <=
          42
      ) {
        bgHits += 1;
      }
    }
  }

  if (total === 0) return false;
  const topR = topCount > 0 ? topDetail / topCount : 0;
  const botR = botCount > 0 ? botDetail / botCount : 0;
  const avgR = (topDetail + botDetail) / total;
  if (avgR < 0.14 || Math.min(topR, botR) < 0.06) return false;
  if (stripBg.valid && bgHits / total >= 0.52) return false;

  let topEdge = 0;
  let botEdge = 0;
  const xSpan = Math.max(1, box.maxX - box.minX - 1);
  for (let x = box.minX + 1; x < box.maxX; x += 1) {
    if (
      box.minY >= 1 &&
      pixelManhattan(data, box.minY * sw + x, (box.minY - 1) * sw + x) >= 18
    ) {
      topEdge += 1;
    }
    if (
      box.maxY + 1 < sh &&
      pixelManhattan(data, box.maxY * sw + x, (box.maxY + 1) * sw + x) >= 18
    ) {
      botEdge += 1;
    }
  }
  let leftEdge = 0;
  let rightEdge = 0;
  const ySpan = Math.max(1, box.maxY - box.minY - 1);
  for (let y = box.minY + 1; y < box.maxY; y += 1) {
    if (
      box.minX >= 1 &&
      pixelManhattan(data, y * sw + box.minX, y * sw + (box.minX - 1)) >= 18
    ) {
      leftEdge += 1;
    }
    if (
      box.maxX + 1 < sw &&
      pixelManhattan(data, y * sw + box.maxX, y * sw + (box.maxX + 1)) >= 18
    ) {
      rightEdge += 1;
    }
  }

  const sides = [
    topEdge / xSpan,
    botEdge / xSpan,
    leftEdge / ySpan,
    rightEdge / ySpan,
  ];
  const strongSides = sides.filter((s) => s >= 0.24).length;
  const avgEdge = sides.reduce((a, b) => a + b, 0) / 4;
  return strongSides >= 3 && avgEdge >= 0.34;
}

function detectMockupPhotoGridSlots(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  bounds: {
    bx0: number;
    by0: number;
    bx1: number;
    by1: number;
    minSlots: number;
    maxSlots?: number;
  }
): PhotoboothSlotRect[] {
  const { bx0, by0, bx1, by1, minSlots, maxSlots } = bounds;
  const regionW = bx1 - bx0 + 1;
  const regionH = by1 - by0 + 1;
  if (regionW < 18 || regionH < 18) return [];

  const colDetail = new Float32Array(regionW);
  for (let x = bx0; x <= bx1; x += 1) {
    let hits = 0;
    for (let y = by0; y <= by1; y += 1) {
      const idx = y * sw + x;
      if (data[idx * 4 + 3] < 128) continue;
      const dH = x > 0 ? pixelManhattan(data, idx, idx - 1) : 0;
      const dV = y > 0 ? pixelManhattan(data, idx, idx - sw) : 0;
      if (dH + dV >= 22) hits += 1;
    }
    colDetail[x - bx0] = hits / regionH;
  }

  let peakCol = 0;
  for (let i = 0; i < regionW; i += 1) {
    if (colDetail[i] > peakCol) peakCol = colDetail[i];
  }
  if (peakCol < 0.14) return [];

  const colThresh = Math.max(0.1, peakCol * 0.28);
  const colFlags = Array.from(
    { length: regionW },
    (_, i) => colDetail[i] >= colThresh
  );
  const minColW = Math.max(12, Math.round(sw * 0.08));
  const colRuns = collectTrueRuns(colFlags, bx0, regionW, minColW, 2);
  if (colRuns.length === 0) return [];

  const candidates: PhotoboothSlotRect[] = [];
  const minRowH = Math.max(12, Math.round(sh * 0.08));

  for (const [cx0, cx1] of colRuns) {
    const colW = cx1 - cx0 + 1;
    const stripBg = estimateColumnBgColor(data, sw, sh, cx0, cx1, by0, by1);
    const activeFlags = new Array<boolean>(regionH).fill(false);

    for (let y = by0; y <= by1; y += 1) {
      let smooth = 0;
      let detail = 0;
      let bgMatch = 0;
      for (let x = cx0; x <= cx1; x += 1) {
        const idx = y * sw + x;
        const off = idx * 4;
        if (x > cx0 && pixelManhattan(data, idx, idx - 1) <= 22) {
          smooth += 1;
        }
        const dH = x > 0 ? pixelManhattan(data, idx, idx - 1) : 0;
        const dV = y > 0 ? pixelManhattan(data, idx, idx - sw) : 0;
        if (dH + dV >= 22) detail += 1;
        if (
          stripBg.valid &&
          Math.abs(data[off] - stripBg.r) +
            Math.abs(data[off + 1] - stripBg.g) +
            Math.abs(data[off + 2] - stripBg.b) <=
            45
        ) {
          bgMatch += 1;
        }
      }
      const smoothR = smooth / Math.max(1, colW - 1);
      const detailR = detail / colW;
      const bgR = bgMatch / colW;
      const isGutter =
        (stripBg.valid && bgR >= 0.42 && detailR < 0.34) ||
        (smoothR >= 0.72 && detailR <= 0.16);
      activeFlags[y - by0] = !isGutter;
    }

    const rowRuns = collectTrueRuns(activeFlags, by0, regionH, minRowH, 1);
    for (const [ry0, ry1] of rowRuns) {
      const spanH = ry1 - ry0 + 1;
      const rowColFlags = new Array<boolean>(colW).fill(false);
      for (let x = cx0; x <= cx1; x += 1) {
        let colHits = 0;
        for (let y = ry0; y <= ry1; y += 1) {
          const idx = y * sw + x;
          const off = idx * 4;
          const matchesBg =
            stripBg.valid &&
            Math.abs(data[off] - stripBg.r) +
              Math.abs(data[off + 1] - stripBg.g) +
              Math.abs(data[off + 2] - stripBg.b) <=
              42;
          const dH = x > 0 ? pixelManhattan(data, idx, idx - 1) : 0;
          const dV = y > 0 ? pixelManhattan(data, idx, idx - sw) : 0;
          if (!matchesBg && dH + dV >= 18) colHits += 1;
        }
        rowColFlags[x - cx0] = colHits / spanH >= 0.16;
      }
      const refinedColRuns = collectTrueRuns(rowColFlags, cx0, colW, minColW, 2);
      const [rx0, rx1] =
        refinedColRuns.length > 0
          ? refinedColRuns.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0]
          : [cx0, cx1];

      const snapped = snapSampleToStraightBorders(
        data,
        sw,
        sh,
        rx0,
        rx1,
        ry0,
        ry1,
        0.08,
        0.16
      );
      if (measureMockupSlotConfidence(data, sw, sh, snapped, stripBg)) {
        candidates.push({
          x: snapped.minX / sw,
          y: snapped.minY / sh,
          width: (snapped.maxX - snapped.minX + 1) / sw,
          height: (snapped.maxY - snapped.minY + 1) / sh,
        });
      }
    }
  }

  let filtered = candidates;
  if (candidates.length >= 3) {
    let bestCluster = candidates;
    for (const seed of candidates) {
      const cluster = candidates.filter(
        (c) =>
          Math.abs(c.width - seed.width) <= seed.width * 0.24 &&
          Math.abs(c.height - seed.height) <= seed.height * 0.24
      );
      if (cluster.length > bestCluster.length) {
        bestCluster = cluster;
      }
    }
    filtered = bestCluster;
  }

  if (filtered.length < minSlots) return [];
  if (maxSlots === 1 && filtered.length > 1) {
    return [
      [...filtered].sort((a, b) => b.width * b.height - a.width * a.height)[0],
    ];
  }
  return regularizeDetectedGridSlots(filtered);
}

/**
 * Khoanh 1 ô ảnh mẫu để AI tự căn sát viền ô đó và tìm tất cả các ô tương tự trên toàn bộ Frame.
 * Hoạt động hiệu quả cho cả Frame trống, Frame nhiều màu nền khác nhau, lẫn Frame mockup có ảnh mẫu & sticker.
 */
export function detectSlotsFromSampleRegion(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  sampleNorm: PhotoboothSlotRect,
  options?: { maxSlots?: number; shapeHint?: PhotoboothSlotShape }
): DetectedSlotsResult {
  if (sw < 10 || sh < 10 || data.length < sw * sh * 4) {
    return { detectedSlots: [], method: 'none', interiorTransparentRatio: 0 };
  }

  const rx0 = Math.max(1, Math.min(sw - 6, Math.round(sampleNorm.x * sw)));
  const ry0 = Math.max(1, Math.min(sh - 6, Math.round(sampleNorm.y * sh)));
  const rx1 = Math.max(rx0 + 5, Math.min(sw - 2, Math.round((sampleNorm.x + sampleNorm.width) * sw)));
  const ry1 = Math.max(ry0 + 5, Math.min(sh - 2, Math.round((sampleNorm.y + sampleNorm.height) * sh)));
  const rw = rx1 - rx0 + 1;
  const rh = ry1 - ry0 + 1;

  // 1. Kiểm tra nếu ô mẫu là lỗ trong suốt
  let sampleTotal = 0;
  let sampleAlphaCount = 0;
  const cx0 = rx0 + Math.floor(rw * 0.2);
  const cx1 = rx1 - Math.floor(rw * 0.2);
  const cy0 = ry0 + Math.floor(rh * 0.2);
  const cy1 = ry1 - Math.floor(rh * 0.2);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let opaqueCoreCount = 0;

  for (let y = cy0; y <= cy1; y += 1) {
    for (let x = cx0; x <= cx1; x += 1) {
      const off = (y * sw + x) * 4;
      sampleTotal += 1;
      if (data[off + 3] < 128) {
        sampleAlphaCount += 1;
      } else {
        opaqueCoreCount += 1;
        sumR += data[off];
        sumG += data[off + 1];
        sumB += data[off + 2];
      }
    }
  }

  if (sampleTotal > 0 && sampleAlphaCount / sampleTotal >= 0.25) {
    const alphaSlots = detectAlphaHoleSlots(data, sw, sh);
    if (alphaSlots.length > 0) {
      const matched =
        options?.maxSlots === 1
          ? [
              alphaSlots.find(
                (s) => boxOverlapRatio(s, sampleNorm).interOverMin >= 0.35
              ) ?? alphaSlots[0],
            ]
          : alphaSlots;
      return {
        detectedSlots: matched,
        method: 'alpha',
        interiorTransparentRatio: sampleAlphaCount / sampleTotal,
      };
    }
  }

  const snappedSample = snapSampleToStraightBorders(data, sw, sh, rx0, rx1, ry0, ry1);

  // 2. Kiểm tra nếu ô mẫu là vùng màu đồng nhất (Frame trống chưa đục lỗ)
  if (opaqueCoreCount > 0) {
    const meanR = sumR / opaqueCoreCount;
    const meanG = sumG / opaqueCoreCount;
    const meanB = sumB / opaqueCoreCount;
    let uniformHits = 0;
    for (let y = cy0; y <= cy1; y += 1) {
      for (let x = cx0; x <= cx1; x += 1) {
        const off = (y * sw + x) * 4;
        if (data[off + 3] < 128) continue;
        const dist =
          Math.abs(data[off] - meanR) +
          Math.abs(data[off + 1] - meanG) +
          Math.abs(data[off + 2] - meanB);
        if (dist <= 36) uniformHits += 1;
      }
    }

    if (uniformHits / opaqueCoreCount >= 0.72) {
      const refW = (snappedSample.maxX - snappedSample.minX + 1) / sw;
      const refH = (snappedSample.maxY - snappedSample.minY + 1) / sh;

      const opaqueSlots = detectOpaqueWindowSlots(data, sw, sh);
      const matchingOpaque = opaqueSlots.filter(
        (s) =>
          s.width >= refW * 0.55 &&
          s.width <= refW * 1.55 &&
          s.height >= refH * 0.55 &&
          s.height <= refH * 1.55
      );
      if (matchingOpaque.length > 0) {
        const finalList =
          options?.maxSlots === 1
            ? [
                matchingOpaque.find(
                  (s) => boxOverlapRatio(s, sampleNorm).interOverMin >= 0.3
                ) ?? matchingOpaque[0],
              ]
            : matchingOpaque;
        return {
          detectedSlots: regularizeDetectedGridSlots(finalList),
          method: 'opaque',
          interiorTransparentRatio: 0,
        };
      }
    }
  }

  // 3. Ô mẫu có viền khung hoặc ảnh mẫu bên trong: dùng đối sánh viền 4 cạnh trên toàn ảnh
  const shapeHint = options?.shapeHint;
  const snappedRect: PhotoboothSlotRect = {
    x: snappedSample.minX / sw,
    y: snappedSample.minY / sh,
    width: (snappedSample.maxX - snappedSample.minX + 1) / sw,
    height: (snappedSample.maxY - snappedSample.minY + 1) / sh,
    ...(shapeHint && shapeHint !== 'rect' ? { shape: shapeHint } : {}),
  };

  if (options?.maxSlots === 1) {
    return {
      detectedSlots: [snappedRect],
      method: 'opaque',
      interiorTransparentRatio: 0,
    };
  }

  const matchedBoxes = findMatchingBorderedBoxes(
    data,
    sw,
    sh,
    snappedSample,
    shapeHint
  );
  return {
    detectedSlots: matchedBoxes.length > 0 ? matchedBoxes : [snappedRect],
    method: 'opaque',
    interiorTransparentRatio: 0,
  };
}

function loadImageRgbaForScan(
  dataUrl: string,
  maxScan = 480
): Promise<{
  pw: number;
  ph: number;
  sw: number;
  sh: number;
  data: Uint8ClampedArray;
}> {
  return loadHtmlImage(dataUrl, {
    crossOrigin: null,
    errorMessage: 'Không phân tích được ảnh Frame',
  }).then((img) => {
    const pw = img.naturalWidth || img.width || 1000;
    const ph = img.naturalHeight || img.height || 1500;
    const scanScale = Math.min(1, maxScan / Math.max(pw, ph));
    const sw = Math.max(20, Math.round(pw * scanScale));
    const sh = Math.max(20, Math.round(ph * scanScale));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        pw,
        ph,
        sw,
        sh,
        data: new Uint8ClampedArray(sw * sh * 4),
      };
    }
    ctx.drawImage(img, 0, 0, sw, sh);
    const { data } = ctx.getImageData(0, 0, sw, sh);
    return { pw, ph, sw, sh, data };
  });
}

function buildAnalyzedFrameResult(
  pw: number,
  ph: number,
  detection: DetectedSlotsResult
): AnalyzedFrameResult {
  const ratio = pw / Math.max(1, ph);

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

  const spacing = inspectSlotsSpacing(
    detection.detectedSlots,
    Math.max(20, suggestedWidthMm),
    Math.max(20, suggestedHeightMm)
  );
  const inferredRows =
    spacing.rows > 0
      ? spacing.rows
      : ratio < 0.48
      ? 4
      : ratio > 1.2
      ? 2
      : 3;
  const inferredCols =
    spacing.cols > 0
      ? spacing.cols
      : ratio < 0.48
      ? 1
      : ratio > 1.2
      ? 3
      : 2;

  return {
    pixelWidth: pw,
    pixelHeight: ph,
    suggestedWidthMm: Math.max(20, suggestedWidthMm),
    suggestedHeightMm: Math.max(20, suggestedHeightMm),
    detectedSlots: detection.detectedSlots,
    detectionMethod: detection.method,
    inferredRows,
    inferredCols,
    punchSlotsOnOpaqueFrame:
      detection.method === 'opaque' ||
      (detection.detectedSlots.length === 0 &&
        detection.interiorTransparentRatio < 0.03),
  };
}

/**
 * Tự động phân tích ảnh Frame vừa tải lên:
 * 1. Đọc đúng kích thước gốc (pixelWidth x pixelHeight) để đề xuất đúng tỷ lệ mm (không bị bóp méo).
 * 2. Tự khoanh vùng các ô ảnh (cả PNG có lỗ trong suốt lẫn Frame nền đặc có ô cửa sổ).
 */
export async function analyzeFrameImage(
  dataUrl: string,
  options?: { maxSlots?: number }
): Promise<AnalyzedFrameResult> {
  const { pw, ph, sw, sh, data } = await loadImageRgbaForScan(dataUrl);
  const detection = detectFrameSlotsFromRgba(data, sw, sh, options);
  return buildAnalyzedFrameResult(pw, ph, detection);
}

/**
 * Phân tích nhận diện ô ảnh chỉ trong vùng khoanh (ROI) do người dùng kéo chọn.
 */
export async function analyzeFrameInRoi(
  dataUrl: string,
  roiNorm: PhotoboothSlotRect,
  options?: { maxSlots?: number }
): Promise<AnalyzedFrameResult> {
  const { pw, ph, sw, sh, data } = await loadImageRgbaForScan(dataUrl);
  const detection = detectFrameSlotsInRoi(data, sw, sh, roiNorm, options);
  return buildAnalyzedFrameResult(pw, ph, detection);
}

/**
 * Dựa trên 1 ô mẫu do người dùng khoanh, căn sát viền ô đó và tìm tất cả ô tương tự trên Frame.
 */
export async function analyzeFrameFromSample(
  dataUrl: string,
  sampleNorm: PhotoboothSlotRect,
  options?: { maxSlots?: number; shapeHint?: PhotoboothSlotShape }
): Promise<AnalyzedFrameResult> {
  const { pw, ph, sw, sh, data } = await loadImageRgbaForScan(dataUrl);
  const detection = detectSlotsFromSampleRegion(data, sw, sh, sampleNorm, options);
  return buildAnalyzedFrameResult(pw, ph, detection);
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
        const srcIdx = rowGroups[r]?.[c];
        const srcSlot = srcIdx !== undefined ? slots[srcIdx] : undefined;
        ordered.push({
          ...(srcSlot?.shape ? { shape: srcSlot.shape } : {}),
          ...(srcSlot?.borderRadius !== undefined
            ? { borderRadius: srcSlot.borderRadius }
            : {}),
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
