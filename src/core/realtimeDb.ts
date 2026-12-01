import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  type CollectionReference,
  type DocumentData,
} from 'firebase/firestore';
import { firestoreDb } from '../config/firebase';
import { saveStoredMaterials } from '../config/materials';
import {
  fitFrameDataUrlForCloud,
  MAX_CLOUD_FRAME_DATA_URL_BYTES,
  saveCustomPhotoboothFrames,
  saveStandardCellFrames,
} from '../config/photoboothFrames';
import type {
  CloudSyncStatus,
  MaterialConfig,
  PhotoboothFrame,
  PricingSettings,
  SavedQuoteRecord,
} from '../types';

const CONFIG_DOC_REF = doc(firestoreDb, 'app_state', 'config');
const QUOTES_COLLECTION = collection(firestoreDb, 'quotes');
const FRAMES_COLLECTION = collection(firestoreDb, 'photobooth_frames');
const STANDARD_FRAMES_COLLECTION = collection(firestoreDb, 'standard_frames');

const PRICING_STORAGE_KEY = 'print-layout-a4-pro.pricing.v1';
const QUOTES_STORAGE_KEY = 'print-layout-a4-pro.quotes.v1';

export function loadLocalPricingSettings(): Partial<PricingSettings> | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PRICING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLocalPricingSettings(settings: PricingSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PRICING_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadLocalSavedQuotes(): SavedQuoteRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(QUOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalSavedQuotes(quotes: SavedQuoteRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(QUOTES_STORAGE_KEY, JSON.stringify(quotes));
  } catch {
    // ignore
  }
}

export function mapFirestoreError(err: unknown): {
  status: CloudSyncStatus;
  detail: string;
} {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const msg =
    typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message)
      : '';
  const lower = msg.toLowerCase();

  if (
    lower.includes('has not been used') ||
    lower.includes('is disabled') ||
    lower.includes('service_disabled') ||
    code === 'not-found'
  ) {
    return {
      status: 'needs-setup',
      detail:
        'Cloud Firestore API chưa được bật hoặc chưa tạo Database trong project databaogiainanh.',
    };
  }

  if (
    code === 'permission-denied' ||
    code === 'failed-precondition' ||
    lower.includes('permission') ||
    lower.includes('insufficient')
  ) {
    return {
      status: 'needs-setup',
      detail:
        'Firestore Rules đang chặn quyền đọc/ghi. Hãy mở Rules (Test mode hoặc allow read, write: if true).',
    };
  }

  return {
    status: 'error',
    detail: msg || 'Không kết nối được Firebase.',
  };
}

export interface RemoteAppState {
  materials?: MaterialConfig[];
  pricingSettings?: PricingSettings;
}

/**
 * Kết nối và xác thực đọc/ghi thật trên server Firestore trước khi báo trạng thái Realtime.
 */
export function subscribeAppState(
  initialState: {
    materials: MaterialConfig[];
    pricingSettings: PricingSettings;
  },
  onRemoteState: (state: RemoteAppState) => void,
  onStatus: (status: CloudSyncStatus, detail?: string) => void
): () => void {
  let cancelled = false;
  let unsubscribeSnapshot: (() => void) | null = null;

  onStatus('connecting');

  (async () => {
    try {
      // 1. Đọc trực tiếp từ server (bỏ qua cache cục bộ) để kiểm tra DB đã bật và có quyền đọc thật chưa
      const serverSnap = await getDocFromServer(CONFIG_DOC_REF);
      if (cancelled) return;

      if (!serverSnap.exists()) {
        // 2. Nếu chưa có document gốc, ghi thử dữ liệu khởi tạo để xác thực quyền ghi
        await setDoc(
          CONFIG_DOC_REF,
          {
            materials: initialState.materials,
            pricingSettings: initialState.pricingSettings,
            updatedAt: Date.now(),
          },
          { merge: true }
        );
      } else {
        const data = serverSnap.data() as RemoteAppState;
        if (Array.isArray(data.materials) && data.materials.length > 0) {
          saveStoredMaterials(data.materials);
        }
        if (data.pricingSettings) {
          saveLocalPricingSettings(data.pricingSettings);
        }
        onRemoteState({
          materials:
            Array.isArray(data.materials) && data.materials.length > 0
              ? data.materials
              : undefined,
          pricingSettings: data.pricingSettings,
        });
      }

      if (cancelled) return;
      onStatus('connected');

      // 3. Gắn listener realtime chỉ chấp nhận dữ liệu đã xác nhận từ server (không báo connected từ cache)
      unsubscribeSnapshot = onSnapshot(
        CONFIG_DOC_REF,
        (snap) => {
          if (snap.metadata.fromCache) return;
          onStatus('connected');
          if (!snap.exists()) return;

          const data = snap.data() as RemoteAppState;
          if (Array.isArray(data.materials) && data.materials.length > 0) {
            saveStoredMaterials(data.materials);
          }
          if (data.pricingSettings) {
            saveLocalPricingSettings(data.pricingSettings);
          }
          onRemoteState({
            materials:
              Array.isArray(data.materials) && data.materials.length > 0
                ? data.materials
                : undefined,
            pricingSettings: data.pricingSettings,
          });
        },
        (err) => {
          const mapped = mapFirestoreError(err);
          onStatus(mapped.status, mapped.detail);
        }
      );
    } catch (err) {
      if (cancelled) return;
      const mapped = mapFirestoreError(err);
      onStatus(mapped.status, mapped.detail);
    }
  })();

  return () => {
    cancelled = true;
    if (unsubscribeSnapshot) {
      unsubscribeSnapshot();
    }
  };
}

export async function syncMaterialsToCloud(
  materials: MaterialConfig[],
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): Promise<boolean> {
  saveStoredMaterials(materials);
  try {
    await setDoc(
      CONFIG_DOC_REF,
      { materials, updatedAt: Date.now() },
      { merge: true }
    );
    onStatus?.('connected');
    return true;
  } catch (err) {
    const mapped = mapFirestoreError(err);
    onStatus?.(mapped.status, mapped.detail);
    return false;
  }
}

export async function syncPricingToCloud(
  pricingSettings: PricingSettings,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): Promise<boolean> {
  saveLocalPricingSettings(pricingSettings);
  try {
    await setDoc(
      CONFIG_DOC_REF,
      { pricingSettings, updatedAt: Date.now() },
      { merge: true }
    );
    onStatus?.('connected');
    return true;
  } catch (err) {
    const mapped = mapFirestoreError(err);
    onStatus?.(mapped.status, mapped.detail);
    return false;
  }
}

/**
 * Lắng nghe danh sách báo giá đã lưu realtime từ Firestore.
 */
export function subscribeSavedQuotes(
  onQuotes: (quotes: SavedQuoteRecord[]) => void,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): () => void {
  const q = query(QUOTES_COLLECTION, orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.metadata.fromCache) return;
      const list: SavedQuoteRecord[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<SavedQuoteRecord, 'id'>),
        id: d.id,
      }));
      saveLocalSavedQuotes(list);
      onQuotes(list);
    },
    (err) => {
      if (onStatus) {
        const mapped = mapFirestoreError(err);
        onStatus(mapped.status, mapped.detail);
      }
    }
  );
}

export async function saveQuoteRecordToCloud(
  record: Omit<SavedQuoteRecord, 'id'>,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): Promise<SavedQuoteRecord> {
  const id = `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const fullRecord: SavedQuoteRecord = { ...record, id };

  const local = [fullRecord, ...loadLocalSavedQuotes()].slice(0, 50);
  saveLocalSavedQuotes(local);

  try {
    await setDoc(doc(QUOTES_COLLECTION, id), record);
    onStatus?.('connected');
  } catch (err) {
    const mapped = mapFirestoreError(err);
    onStatus?.(mapped.status, mapped.detail);
  }
  return fullRecord;
}

export async function deleteQuoteRecordFromCloud(
  id: string,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): Promise<void> {
  const local = loadLocalSavedQuotes().filter((q) => q.id !== id);
  saveLocalSavedQuotes(local);
  try {
    await deleteDoc(doc(QUOTES_COLLECTION, id));
    onStatus?.('connected');
  } catch (err) {
    const mapped = mapFirestoreError(err);
    onStatus?.(mapped.status, mapped.detail);
  }
}

function subscribeFrameCollection(
  colRef: CollectionReference<DocumentData>,
  saveLocal: (frames: PhotoboothFrame[]) => void,
  onFrames: (frames: PhotoboothFrame[]) => void,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): () => void {
  const q = query(colRef, orderBy('createdAt', 'asc'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.metadata.fromCache) return;
      const list: PhotoboothFrame[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<PhotoboothFrame, 'id'>),
        id: d.id,
        overlayMode: 'under-frame',
        isCustom: true,
      }));
      saveLocal(list);
      onFrames(list);
    },
    (err) => {
      if (onStatus) {
        const mapped = mapFirestoreError(err);
        onStatus(mapped.status, mapped.detail);
      }
    }
  );
}

async function saveFrameToCollection(
  colRef: CollectionReference<DocumentData>,
  frame: PhotoboothFrame,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): Promise<void> {
  try {
    let safeFrame = frame;
    if (
      frame.overlayImageUrl &&
      frame.overlayImageUrl.length > MAX_CLOUD_FRAME_DATA_URL_BYTES
    ) {
      const compactUrl = await fitFrameDataUrlForCloud(frame.overlayImageUrl);
      safeFrame = { ...frame, overlayImageUrl: compactUrl };
    }
    // Firestore từ chối giá trị undefined nên cần lọc bỏ trước khi setDoc
    const cleanFrame = Object.fromEntries(
      Object.entries(safeFrame).filter(([, value]) => value !== undefined)
    );
    await setDoc(doc(colRef, safeFrame.id), {
      ...cleanFrame,
      createdAt: Date.now(),
    });
    onStatus?.('connected');
  } catch (err) {
    const mapped = mapFirestoreError(err);
    onStatus?.(mapped.status, mapped.detail);
  }
}

async function deleteFrameFromCollection(
  colRef: CollectionReference<DocumentData>,
  frameId: string,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): Promise<void> {
  try {
    await deleteDoc(doc(colRef, frameId));
    onStatus?.('connected');
  } catch (err) {
    const mapped = mapFirestoreError(err);
    onStatus?.(mapped.status, mapped.detail);
  }
}

/**
 * Lắng nghe danh sách Frame Photobooth tự thêm realtime từ Firestore.
 */
export function subscribePhotoboothFrames(
  onFrames: (frames: PhotoboothFrame[]) => void,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): () => void {
  return subscribeFrameCollection(
    FRAMES_COLLECTION,
    saveCustomPhotoboothFrames,
    onFrames,
    onStatus
  );
}

export function savePhotoboothFrameToCloud(
  frame: PhotoboothFrame,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): Promise<void> {
  return saveFrameToCollection(FRAMES_COLLECTION, frame, onStatus);
}

export function deletePhotoboothFrameFromCloud(
  frameId: string,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): Promise<void> {
  return deleteFrameFromCollection(FRAMES_COLLECTION, frameId, onStatus);
}

/**
 * Lắng nghe danh sách Frame dành cho chế độ In ảnh thường (VD: Frame 6x9) realtime từ Firestore.
 */
export function subscribeStandardFrames(
  onFrames: (frames: PhotoboothFrame[]) => void,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): () => void {
  return subscribeFrameCollection(
    STANDARD_FRAMES_COLLECTION,
    saveStandardCellFrames,
    onFrames,
    onStatus
  );
}

export function saveStandardFrameToCloud(
  frame: PhotoboothFrame,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): Promise<void> {
  return saveFrameToCollection(STANDARD_FRAMES_COLLECTION, frame, onStatus);
}

export function deleteStandardFrameFromCloud(
  frameId: string,
  onStatus?: (status: CloudSyncStatus, detail?: string) => void
): Promise<void> {
  return deleteFrameFromCollection(STANDARD_FRAMES_COLLECTION, frameId, onStatus);
}
