import type { PhotoboothFrame, PhotoboothSlotRect } from '../types';
import { getFrameSlots, getStandardFrameInnerSlot } from './photoboothRenderer';

export type LibraryFrameKind = 'photobooth' | 'standard';
export type LibraryKindFilter = 'all' | LibraryFrameKind;
export type LibraryLockFilter = 'all' | 'locked' | 'unlocked';
export type LibrarySortBy = 'newest' | 'name' | 'slots';

export interface LibraryFrameEntry {
  kind: LibraryFrameKind;
  frame: PhotoboothFrame;
  slotCount: number;
  isLocked: boolean;
  resolvedSlots: PhotoboothSlotRect[];
  orderRank: number;
}

function extractFrameTimestamp(frame: PhotoboothFrame, fallbackIndex: number): number {
  const match = frame.id.match(/(\d{10,13})/);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackIndex;
}

/**
 * Gộp danh sách Frame Photobooth và Khung ảnh thường thành danh sách thống nhất để hiển thị trên trang Kho.
 */
export function buildLibraryEntries(
  photoboothFrames: PhotoboothFrame[],
  standardFrames: PhotoboothFrame[]
): LibraryFrameEntry[] {
  const pbEntries: LibraryFrameEntry[] = photoboothFrames.map((frame, idx) => {
    const resolvedSlots = getFrameSlots(frame);
    const isLocked = Boolean(
      frame.slotsLocked || (frame.customSlots && frame.customSlots.length > 0)
    );
    return {
      kind: 'photobooth',
      frame,
      slotCount: resolvedSlots.length,
      isLocked,
      resolvedSlots,
      orderRank: extractFrameTimestamp(frame, idx),
    };
  });

  const stdEntries: LibraryFrameEntry[] = standardFrames.map((frame, idx) => {
    const resolvedSlots = [getStandardFrameInnerSlot(frame)];
    const isLocked = Boolean(
      frame.slotsLocked || (frame.customSlots && frame.customSlots.length > 0)
    );
    return {
      kind: 'standard',
      frame,
      slotCount: 1,
      isLocked,
      resolvedSlots,
      orderRank: extractFrameTimestamp(frame, idx),
    };
  });

  return [...pbEntries, ...stdEntries];
}

export interface LibraryFilterOptions {
  query?: string;
  kind?: LibraryKindFilter;
  lockFilter?: LibraryLockFilter;
  sortBy?: LibrarySortBy;
}

/**
 * Lọc, tìm kiếm và sắp xếp danh sách Khung & Frame trong Kho.
 */
export function filterAndSortLibraryEntries(
  entries: LibraryFrameEntry[],
  options: LibraryFilterOptions
): LibraryFrameEntry[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const kind = options.kind ?? 'all';
  const lockFilter = options.lockFilter ?? 'all';
  const sortBy = options.sortBy ?? 'newest';

  const filtered = entries.filter((entry) => {
    if (kind !== 'all' && entry.kind !== kind) return false;
    if (lockFilter === 'locked' && !entry.isLocked) return false;
    if (lockFilter === 'unlocked' && entry.isLocked) return false;
    if (q) {
      const nameMatch = entry.frame.name.toLowerCase().includes(q);
      const sizeText = `${entry.frame.widthMm}x${entry.frame.heightMm}`.toLowerCase();
      if (!nameMatch && !sizeText.includes(q.replace(/\s+/g, ''))) {
        return false;
      }
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'name') {
      return a.frame.name.localeCompare(b.frame.name, 'vi');
    }
    if (sortBy === 'slots') {
      if (b.slotCount !== a.slotCount) return b.slotCount - a.slotCount;
      return b.orderRank - a.orderRank;
    }
    return b.orderRank - a.orderRank;
  });
}
