import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Frame,
  Lock,
  Maximize2,
  Move,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  analyzeFrameImage,
  toFrameSlotDetectionMethod,
} from '../config/photoboothFrames';
import {
  buildLibraryEntries,
  filterAndSortLibraryEntries,
  type LibraryFrameEntry,
  type LibraryKindFilter,
  type LibraryLockFilter,
  type LibrarySortBy,
} from '../core/frameLibraryUtils';
import type { PhotoboothFrame } from '../types';
import { FrameSlotOverlayPreview } from './FrameSlotOverlayPreview';
import { BaseModal } from './ui/BaseModal';

interface FrameLibraryViewProps {
  photoboothFrames: PhotoboothFrame[];
  standardFrames: PhotoboothFrame[];
  selectedPhotoboothFrameId: string;
  selectedStandardFrameId: string | null;
  standardFrameEnabled: boolean;
  initialKindFilter?: LibraryKindFilter;
  onBackToWorkspace: () => void;
  onUsePhotoboothFrame: (frameId: string, openEditor?: boolean) => void;
  onUseStandardFrame: (frameId: string) => void;
  onUpdatePhotoboothFrame: (frameId: string, patch: Partial<PhotoboothFrame>) => void;
  onUpdateStandardFrame: (frameId: string, patch: Partial<PhotoboothFrame>) => void;
  onDeletePhotoboothFrame: (frameId: string) => void;
  onDeleteStandardFrame: (frameId: string) => void;
  onOpenAddModal: (kind: 'photobooth' | 'standard') => void;
}

function entryKey(entry: LibraryFrameEntry): string {
  return `${entry.kind}:${entry.frame.id}`;
}

export function FrameLibraryView({
  photoboothFrames,
  standardFrames,
  selectedPhotoboothFrameId,
  selectedStandardFrameId,
  standardFrameEnabled,
  initialKindFilter = 'all',
  onBackToWorkspace,
  onUsePhotoboothFrame,
  onUseStandardFrame,
  onUpdatePhotoboothFrame,
  onUpdateStandardFrame,
  onDeletePhotoboothFrame,
  onDeleteStandardFrame,
  onOpenAddModal,
}: FrameLibraryViewProps) {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<LibraryKindFilter>(initialKindFilter);
  const [lockFilter, setLockFilter] = useState<LibraryLockFilter>('all');
  const [sortBy, setSortBy] = useState<LibrarySortBy>('newest');
  const [showSlotOverlay, setShowSlotOverlay] = useState(true);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [inspectKey, setInspectKey] = useState<string | null>(null);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [isBatchRunning, setIsBatchRunning] = useState(false);

  useEffect(() => {
    setKindFilter(initialKindFilter);
  }, [initialKindFilter]);

  const allEntries = useMemo(
    () => buildLibraryEntries(photoboothFrames, standardFrames),
    [photoboothFrames, standardFrames]
  );

  const visibleEntries = useMemo(
    () =>
      filterAndSortLibraryEntries(allEntries, {
        query,
        kind: kindFilter,
        lockFilter,
        sortBy,
      }),
    [allEntries, query, kindFilter, lockFilter, sortBy]
  );

  const inspectedEntry = useMemo(
    () =>
      inspectKey ? allEntries.find((e) => entryKey(e) === inspectKey) ?? null : null,
    [allEntries, inspectKey]
  );

  useEffect(() => {
    if (!inspectedEntry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectKey(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedEntry]);

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleAutoDetectEntry = async (entry: LibraryFrameEntry): Promise<boolean> => {
    if (!entry.frame.overlayImageUrl) return false;
    const analysis = await analyzeFrameImage(
      entry.frame.overlayImageUrl,
      entry.kind === 'standard' ? { maxSlots: 1 } : undefined
    );
    if (analysis.detectedSlots.length === 0) return false;

    if (entry.kind === 'photobooth') {
      onUpdatePhotoboothFrame(entry.frame.id, {
        slotPreset: 'custom-grid',
        customSlots: analysis.detectedSlots,
        slotsLocked: true,
        slotDetectionMethod: toFrameSlotDetectionMethod(analysis.detectionMethod),
        gridRows: analysis.inferredRows,
        gridCols: analysis.inferredCols,
        slotCount: analysis.detectedSlots.length,
        punchSlotsOnOpaqueFrame: analysis.punchSlotsOnOpaqueFrame,
      });
    } else {
      const detected = analysis.detectedSlots[0];
      onUpdateStandardFrame(entry.frame.id, {
        customSlots: [detected],
        slotsLocked: true,
        slotDetectionMethod: toFrameSlotDetectionMethod(analysis.detectionMethod),
        slotArea: { top: 0, bottom: 0, left: 0, right: 0, gapX: 0, gapY: 0 },
        punchSlotsOnOpaqueFrame: analysis.punchSlotsOnOpaqueFrame,
      });
    }
    return true;
  };

  const handleBatchAutoDetect = async () => {
    if (selectedKeys.size === 0 || isBatchRunning) return;
    const targets = allEntries.filter((e) => selectedKeys.has(entryKey(e)));
    setIsBatchRunning(true);
    let okCount = 0;
    try {
      for (let i = 0; i < targets.length; i += 1) {
        setBatchStatus(`Đang tự khoanh & khóa ${i + 1}/${targets.length}...`);
        if (await handleAutoDetectEntry(targets[i])) {
          okCount += 1;
        }
      }
      setBatchStatus(
        `✓ Đã tự khoanh & khóa thành công ${okCount}/${targets.length} mẫu`
      );
      setSelectedKeys(new Set());
    } finally {
      setIsBatchRunning(false);
    }
  };

  const handleBatchDelete = () => {
    if (selectedKeys.size === 0) return;
    const targets = allEntries.filter((e) => selectedKeys.has(entryKey(e)));
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Xóa ${targets.length} Khung / Frame đã chọn khỏi kho?`)
    ) {
      return;
    }
    targets.forEach((entry) => {
      if (entry.kind === 'photobooth') onDeletePhotoboothFrame(entry.frame.id);
      else onDeleteStandardFrame(entry.frame.id);
    });
    setSelectedKeys(new Set());
    setBatchStatus(`Đã xóa ${targets.length} mẫu khỏi kho`);
  };

  const saveRename = (entry: LibraryFrameEntry) => {
    const trimmed = renameDraft.trim();
    if (trimmed && trimmed !== entry.frame.name) {
      if (entry.kind === 'photobooth') {
        onUpdatePhotoboothFrame(entry.frame.id, { name: trimmed });
      } else {
        onUpdateStandardFrame(entry.frame.id, { name: trimmed });
      }
    }
    setRenamingKey(null);
  };

  return (
    <div className="flex-1 min-w-0 h-full overflow-y-auto bg-slate-100 flex flex-col">
      {/* Header cố định */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 lg:px-6 py-3.5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToWorkspace}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Quay lại dàn trang
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 truncate">
                <Frame className="w-4 h-4 text-pink-600 shrink-0" />
                Kho Khung &amp; Frame ({allEntries.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                {photoboothFrames.length} Frame Photobooth · {standardFrames.length} Khung ảnh thường
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenAddModal('photobooth')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm Frame Photobooth
            </button>
            <button
              type="button"
              onClick={() => onOpenAddModal('standard')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm Khung thường
            </button>
          </div>
        </div>

        {/* Bộ lọc & tìm kiếm */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên hoặc kích thước (VD: Dalat, 100x150)..."
              className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-xs focus:border-pink-500 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label="Xóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-[11px] font-bold">
            {(
              [
                ['all', `Tất cả (${allEntries.length})`],
                ['photobooth', `Photobooth (${photoboothFrames.length})`],
                ['standard', `Khung thường (${standardFrames.length})`],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setKindFilter(val)}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  kindFilter === val
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={lockFilter}
            onChange={(e) => setLockFilter(e.target.value as LibraryLockFilter)}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="all">Mọi trạng thái ô</option>
            <option value="locked">Đã khóa vị trí ô</option>
            <option value="unlocked">Chưa khóa / Lưới mặc định</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as LibrarySortBy)}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="newest">Mới nhất trước</option>
            <option value="name">Theo tên A–Z</option>
            <option value="slots">Theo số ô ảnh</option>
          </select>

          <button
            type="button"
            onClick={() => setShowSlotOverlay((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
              showSlotOverlay
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {showSlotOverlay ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            Hiện đường khoanh ô
          </button>
        </div>

        {/* Thanh thao tác hàng loạt */}
        {(selectedKeys.size > 0 || batchStatus) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 text-white px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {selectedKeys.size > 0 && (
                <span className="font-bold">Đã chọn {selectedKeys.size} mẫu</span>
              )}
              {batchStatus && (
                <span className="text-emerald-300 font-medium">{batchStatus}</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedKeys.size > 0 && (
                <>
                  <button
                    type="button"
                    disabled={isBatchRunning}
                    onClick={() => void handleBatchAutoDetect()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold disabled:opacity-60"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Tự khoanh &amp; Khóa ({selectedKeys.size})
                  </button>
                  <button
                    type="button"
                    disabled={isBatchRunning}
                    onClick={handleBatchDelete}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 font-bold disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa ({selectedKeys.size})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedKeys(new Set())}
                    className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 font-semibold"
                  >
                    Bỏ chọn
                  </button>
                </>
              )}
              {batchStatus && selectedKeys.size === 0 && (
                <button
                  type="button"
                  onClick={() => setBatchStatus(null)}
                  className="text-slate-300 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Lưới hiển thị toàn bộ Khung & Frame */}
      <div className="p-4 lg:p-6 flex-1">
        {visibleEntries.length === 0 ? (
          <div className="max-w-lg mx-auto mt-12 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
            <Frame className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-800">
              {allEntries.length === 0
                ? 'Kho Khung & Frame đang trống'
                : 'Không tìm thấy Khung / Frame phù hợp bộ lọc'}
            </div>
            <p className="text-xs text-slate-500">
              {allEntries.length === 0
                ? 'Hãy thêm Frame Photobooth hoặc Khung ảnh thường mới để xem và quản lý tập trung tại đây.'
                : 'Thử xóa từ khóa tìm kiếm hoặc chuyển bộ lọc sang Tất cả.'}
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onOpenAddModal('photobooth')}
                className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-colors"
              >
                + Thêm Frame Photobooth
              </button>
              <button
                type="button"
                onClick={() => onOpenAddModal('standard')}
                className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
              >
                + Thêm Khung thường
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {visibleEntries.map((entry) => {
              const key = entryKey(entry);
              const { frame, kind, slotCount, isLocked, resolvedSlots } = entry;
              const isSelected = selectedKeys.has(key);
              const isInUse =
                kind === 'photobooth'
                  ? frame.id === selectedPhotoboothFrameId
                  : standardFrameEnabled && frame.id === selectedStandardFrameId;
              const isRenaming = renamingKey === key;

              return (
                <article
                  key={key}
                  className={`bg-white rounded-2xl border shadow-sm hover:shadow-md transition-all flex flex-col overflow-hidden ${
                    isSelected || isInUse
                      ? 'border-sky-600 ring-2 ring-sky-500/20'
                      : 'border-slate-200'
                  }`}
                >
                  {/* Vùng thumbnail + overlay */}
                  <div className="bg-checkerboard relative h-60 p-3 flex items-center justify-center border-b border-slate-100 group">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(key)}
                      aria-label={`Chọn ${frame.name}`}
                      className="absolute top-2.5 left-2.5 z-10 w-4 h-4 accent-sky-600 cursor-pointer rounded"
                    />

                    <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shadow-sm ${
                          kind === 'photobooth'
                            ? 'bg-pink-600 text-white'
                            : 'bg-sky-600 text-white'
                        }`}
                      >
                        {kind === 'photobooth' ? 'Photobooth' : 'Khung thường'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setInspectKey(key)}
                      title="Phóng to xem chi tiết"
                      className="relative max-h-full max-w-full shadow-md rounded overflow-hidden bg-white focus:outline-none"
                      style={{
                        aspectRatio: `${Math.max(10, frame.widthMm)} / ${Math.max(10, frame.heightMm)}`,
                        height:
                          frame.widthMm > frame.heightMm ? 'auto' : '100%',
                        width:
                          frame.widthMm > frame.heightMm ? '100%' : 'auto',
                      }}
                    >
                      {frame.overlayImageUrl ? (
                        <img
                          src={frame.overlayImageUrl}
                          alt={frame.name}
                          loading="lazy"
                          className="w-full h-full object-fill block"
                        />
                      ) : (
                        <div
                          className="w-full h-full"
                          style={{ backgroundColor: frame.backgroundColor }}
                        />
                      )}

                      {showSlotOverlay && (
                        <FrameSlotOverlayPreview
                          slots={resolvedSlots}
                          labelMode={kind === 'photobooth' ? 'numbered' : 'short'}
                          tone={isLocked ? 'emerald' : 'amber'}
                          size="xs"
                        />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setInspectKey(key)}
                      className="absolute bottom-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white"
                      title="Xem phóng to"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>

                    <span
                      className={`absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shadow-sm ${
                        isLocked
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {isLocked ? (
                        <>
                          <Lock className="w-2.5 h-2.5" />
                          Đã khóa {slotCount} ô
                        </>
                      ) : (
                        <>
                          <Unlock className="w-2.5 h-2.5" />
                          Chưa khóa ({slotCount} ô)
                        </>
                      )}
                    </span>
                  </div>

                  {/* Thông tin & nút hành động */}
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveRename(entry);
                              if (e.key === 'Escape') setRenamingKey(null);
                            }}
                            className="flex-1 min-w-0 rounded-lg border border-pink-400 px-2 py-1 text-xs font-bold focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => saveRename(entry)}
                            className="p-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                            title="Lưu tên"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-1">
                          <h3
                            className="text-xs font-bold text-slate-900 truncate"
                            title={frame.name}
                          >
                            {frame.name}
                          </h3>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingKey(key);
                              setRenameDraft(frame.name);
                            }}
                            title="Đổi tên"
                            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                        <span>
                          {frame.widthMm} × {frame.heightMm} mm
                        </span>
                        {frame.pixelWidth && frame.pixelHeight && (
                          <span>
                            · {frame.pixelWidth}×{frame.pixelHeight}px
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() =>
                          kind === 'photobooth'
                            ? onUsePhotoboothFrame(frame.id, false)
                            : onUseStandardFrame(frame.id)
                        }
                        className={`flex-1 py-1.5 px-2 rounded-xl text-[11px] font-bold transition-colors ${
                          isInUse
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        }`}
                      >
                        {isInUse ? 'Đang dùng' : 'Dùng ngay'}
                      </button>

                      {kind === 'photobooth' ? (
                        <button
                          type="button"
                          onClick={() => onUsePhotoboothFrame(frame.id, true)}
                          title="Mở bộ khoanh & chỉnh ô"
                          className="p-1.5 rounded-xl border border-pink-200 bg-pink-50 hover:bg-pink-100 text-pink-700"
                        >
                          <Move className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleAutoDetectEntry(entry)}
                          title="Tự khoanh & khóa lại ô ảnh"
                          className="p-1.5 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (
                            typeof window !== 'undefined' &&
                            !window.confirm(`Xóa "${frame.name}" khỏi kho?`)
                          ) {
                            return;
                          }
                          if (kind === 'photobooth') onDeletePhotoboothFrame(frame.id);
                          else onDeleteStandardFrame(frame.id);
                        }}
                        title="Xóa mẫu này"
                        className="p-1.5 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal phóng to xem chi tiết 1 Khung / Frame */}
      {inspectedEntry && (
        <BaseModal
          isOpen={Boolean(inspectedEntry)}
          onClose={() => setInspectKey(null)}
          title={inspectedEntry.frame.name}
          subtitle={`${
            inspectedEntry.kind === 'photobooth'
              ? 'Frame Photobooth'
              : 'Khung ảnh thường'
          } · ${inspectedEntry.frame.widthMm} × ${inspectedEntry.frame.heightMm} mm · ${
            inspectedEntry.slotCount
          } ô ảnh`}
          backdropClassName="bg-slate-900/70 p-4"
          containerClassName="w-full max-w-2xl max-h-[92vh] rounded-2xl"
          bodyClassName="bg-checkerboard p-6 overflow-y-auto flex items-center justify-center"
          footer={
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleAutoDetectEntry(inspectedEntry)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Tự khoanh &amp; Khóa lại ô
              </button>
              <div className="flex items-center gap-2">
                {inspectedEntry.kind === 'photobooth' && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = inspectedEntry.frame.id;
                      setInspectKey(null);
                      onUsePhotoboothFrame(id, true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-pink-300 bg-white hover:bg-pink-50 text-pink-700 text-xs font-bold"
                  >
                    <Move className="w-3.5 h-3.5" />
                    Mở chỉnh ô
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const { kind, frame } = inspectedEntry;
                    setInspectKey(null);
                    if (kind === 'photobooth') onUsePhotoboothFrame(frame.id, false);
                    else onUseStandardFrame(frame.id);
                  }}
                  className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                >
                  Dùng mẫu này
                </button>
              </div>
            </div>
          }
        >
          <div
            className="relative max-h-[58vh] shadow-xl rounded bg-white overflow-hidden"
            style={{
              aspectRatio: `${Math.max(10, inspectedEntry.frame.widthMm)} / ${Math.max(10, inspectedEntry.frame.heightMm)}`,
              width:
                inspectedEntry.frame.widthMm > inspectedEntry.frame.heightMm
                  ? 'min(100%, 480px)'
                  : 'auto',
              height:
                inspectedEntry.frame.widthMm > inspectedEntry.frame.heightMm
                  ? 'auto'
                  : 'min(58vh, 520px)',
            }}
          >
            {inspectedEntry.frame.overlayImageUrl && (
              <img
                src={inspectedEntry.frame.overlayImageUrl}
                alt={inspectedEntry.frame.name}
                className="w-full h-full object-fill block"
              />
            )}
            {showSlotOverlay && (
              <FrameSlotOverlayPreview
                slots={inspectedEntry.resolvedSlots}
                labelMode={inspectedEntry.kind === 'photobooth' ? 'numbered' : 'photo'}
                tone={inspectedEntry.isLocked ? 'emerald' : 'amber'}
                size="md"
              />
            )}
          </div>
        </BaseModal>
      )}
    </div>
  );
}
