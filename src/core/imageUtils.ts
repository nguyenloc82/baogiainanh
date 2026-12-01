/**
 * Giới hạn một giá trị số nằm gọn trong khoảng [min, max].
 */
export function clampNumber(
  value: number,
  min: number,
  max: number,
  fallback: number = min
): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/**
 * Chuyển giá trị nhập liệu (input text/number) sang số và clamp trong [min, max].
 */
export function parseClampedNumber(
  raw: unknown,
  min: number,
  max: number,
  fallback: number = min
): number {
  const num = Number(raw);
  return clampNumber(num || fallback, min, max, fallback);
}

/**
 * Tải một HTMLImageElement bất đồng bộ (dùng chung cho Canvas preview, xuất PDF, phân tích Frame...).
 */
export function loadHtmlImage(
  url: string,
  options?: {
    crossOrigin?: string | null;
    errorMessage?: string;
  }
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (options?.crossOrigin !== undefined) {
      if (options.crossOrigin !== null) {
        img.crossOrigin = options.crossOrigin;
      }
    } else {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error(options?.errorMessage ?? `Không thể tải ảnh: ${url}`));
    img.src = url;
  });
}
