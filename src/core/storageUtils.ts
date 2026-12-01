/**
 * Đọc an toàn một giá trị JSON từ `localStorage` (tự xử lý môi trường không có DOM hoặc JSON lỗi).
 */
export function readLocalJson<T>(storageKey: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Ghi an toàn một giá trị JSON xuống `localStorage` (bỏ qua lỗi vượt quota hoặc sandbox).
 */
export function writeLocalJson(storageKey: string, value: unknown): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    // Bỏ qua lỗi quota / sandbox
  }
}
