function readCssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

/**
 * Bảng màu đồng bộ từ `:root` trong `src/index.css` dành cho Canvas 2D & logic render
 * (có giá trị dự phòng khi chạy trong Vitest / Node không có DOM).
 */
export const THEME_COLORS = {
  get paperBg() {
    return readCssVar('--color-paper-bg', '#FFFFFF');
  },
  get textSecondary() {
    return readCssVar('--color-text-secondary', '#1E293B');
  },
  get textBody() {
    return readCssVar('--color-text-body', '#334155');
  },
  get textMuted() {
    return readCssVar('--color-text-muted', '#475569');
  },
  get textSubtle() {
    return readCssVar('--color-text-subtle', '#64748B');
  },
  get borderStrong() {
    return readCssVar('--color-border-strong', '#CBD5E1');
  },
  get cutLine() {
    return readCssVar('--color-cut-line', '#9E9E9E');
  },
  get safeMargin() {
    return readCssVar('--color-safe-margin', '#38BDF8');
  },
  get safeMarginStroke() {
    return readCssVar('--color-safe-margin-stroke', 'rgba(56, 189, 248, 0.55)');
  },
  get cellGuideBorder() {
    return readCssVar('--color-cell-guide-border', 'rgba(148, 163, 184, 0.55)');
  },
  get cellGuideStroke() {
    return readCssVar('--color-cell-guide-stroke', 'rgba(148, 163, 184, 0.5)');
  },
  get cellGuideSubtle() {
    return readCssVar('--color-cell-guide-subtle', 'rgba(148, 163, 184, 0.45)');
  },
  get slotPlaceholderFill() {
    return readCssVar('--color-slot-placeholder-fill', 'rgba(226, 232, 240, 0.65)');
  },
  get slotEmptyFill() {
    return readCssVar('--color-slot-empty-fill', 'rgba(241, 245, 249, 0.85)');
  },
  get slotEmptyPreview() {
    return readCssVar('--color-slot-empty-preview', 'rgba(241, 245, 249, 0.78)');
  },
  get slotOverlayFill() {
    return readCssVar('--color-slot-overlay-fill', 'rgba(226, 232, 240, 0.7)');
  },
  get slotTransparentFill() {
    return readCssVar('--color-slot-transparent-fill', 'rgba(255, 255, 255, 0.08)');
  },
};
